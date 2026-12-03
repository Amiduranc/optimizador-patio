"""Motor de plan de movimientos (E2, DERCAS P.09–P.15) sobre el layout v2.

Dadas las citas del día (ingresos, retiros por contenedor o por booking, traslados a M&R), el motor decide
qué equipo atiende cada cita, en qué orden, qué contenedor entrega y dónde deja cada contenedor, y cuenta
las remociones (de altura y «de fondo») que cuesta cada decisión. Compara dos políticas:

  - TRADICIONAL: orden de llegada, primer destino libre, contenedor más antiguo.
  - OPTIMIZADO : puntaje por cita y costo por destino (remociones, metros, demanda pendiente, reservas).

Complementa a ``optimizador.py`` (ubicación de un contenedor por fecha de salida en el gemelo de laboratorio):
aquí la unidad de trabajo es la cita y el patio se opera por el costado desde las calles.

Misma lógica que frontend/js/motores/motor_plan.js; tests/test_motor_plan.py verifica la paridad.
"""
from __future__ import annotations

import copy

from backend.app.dercas import Punto, Trazado
from backend.app.utiles import hhmm, minutos, redondear

VEL_M_MIN = 120.0      # velocidad de traslado de la grúa (m/min)
T_TOMAR = 1.5          # minutos por operación Tomar
T_DEJAR = 1.3          # minutos por operación Dejar
T_CUADRE = 0.5         # minutos para cuadrar el camión junto a la ruma
T_GATE_IN = 6.0        # minutos de trámite de ingreso en gate
T_GATE_OUT = 5.0       # minutos de trámite de salida en gate
# Condiciones de contenedor admitidas por bloque (AV disponible, FL lleno, DM dañado, RP en reparación, BL bloqueado)
COND_BLOQUE = {"PD": ["FL"], "PG": ["DM", "RP"], "PE": ["AV", "PTI"]}
COND_DEFECTO = ["AV", "BL", "DM"]
GATE: Punto = (52.0, -14.0)
# objetivo -> (peso por remoción, peso por metro recorrido)
PESOS = {"servicio": (60.0, 1.0), "costos": (150.0, 0.4), "equilibrio": (100.0, 0.7)}
EQUIPOS_DEFECTO = [
    {"codigo": "EH-01", "pool": "VACIOS", "tipo": "EH", "inicio": "PA03A"},
    {"codigo": "EH-02", "pool": "VACIOS", "tipo": "EH", "inicio": "PC03A"},
    {"codigo": "RS-01", "pool": "LLENOS", "tipo": "RS", "inicio": "PD03A"},
]


def _mismo(a: dict, b: dict) -> bool:
    return a["naviera"] == b["naviera"] and a["tipo_iso"] == b["tipo_iso"]


def _clave(naviera: str, tipo_iso: str) -> str:
    return f"{naviera}|{tipo_iso}"


def _ordinal(c: dict) -> int:
    """Antigüedad aproximada del contenedor a partir de su fecha de ingreso (más bajo = más antiguo)."""
    y, m, d = (int(x) for x in c["fecha_ingreso"].split("-"))
    return (y - 2026) * 372 + m * 31 + d


class PatioPlan(Trazado):
    """Estado de las rumas durante la planificación (copia de trabajo del gemelo)."""

    def __init__(self, dep: dict, contenedores: list[dict], cap: float = 100):
        super().__init__(dep)
        self.orden = self.rumas()
        self.pilas: dict[str, list[dict]] = {r: [] for r in self.orden}
        for c in sorted(contenedores, key=lambda c: (c["ruma"], c["nivel"])):
            self.pilas[c["ruma"]].append(dict(c))
        self.donde: dict[str, str] = {c["contenedor"]: c["ruma"] for c in contenedores}
        self.cap = cap

    def altura_max(self, r: str) -> int:
        return max(1, int(self.bloque_de(r)["niveles_max"] * self.cap / 100.0))

    def plan_extraccion(self, cid: str, lado: str, rs: bool) -> list[tuple[str, int]]:
        """Qué hay que remover para sacar cid por ese lado: [(ruma, cantidad)], primero el fondo y luego la altura.

        Un reach stacker (rs) alcanza por encima de las dos rumas más cercanas a él si son más bajas.
        """
        r = self.donde[cid]
        pila = self.pilas[r]
        n = next(i for i, c in enumerate(pila) if c["contenedor"] == cid) + 1
        pasos: list[tuple[str, int]] = []
        dl = self.delante(r, lado)
        for k, rc in enumerate(dl):
            h, cerca = len(self.pilas[rc]), len(dl) - k
            quitar = max(0, h - (n - 1)) if rs and cerca <= 2 else h
            if quitar:
                pasos.append((rc, quitar))
        if len(pila) - n:
            pasos.append((r, len(pila) - n))
        return pasos

    def bloqueos(self, cid: str, rs: bool) -> tuple[int, str]:
        """(remociones necesarias, mejor lado de acceso) para sacar el contenedor."""
        r = self.donde[cid]
        mejor = None
        for lado in self.lados(r):
            n = sum(q for _, q in self.plan_extraccion(cid, lado, rs))
            if mejor is None or n < mejor[0]:
                mejor = (n, lado)
        return mejor

    def colocable(self, r: str, lado: str, rs: bool, c: dict | None = None) -> bool:
        """¿Se puede dejar un contenedor en la ruma r entrando por ese lado?"""
        h = len(self.pilas[r])
        if h >= self.altura_max(r):
            return False
        if c is not None:
            b = self.bloque_de(r)
            if c["tipo_iso"] not in b["tipos_permitidos"] or c["condicion"] not in COND_BLOQUE.get(b["codigo"], COND_DEFECTO):
                return False
        dl = self.delante(r, lado)
        for k, rc in enumerate(dl):
            hc = len(self.pilas[rc])
            if hc == 0:
                continue
            if rs and len(dl) - k <= 2 and hc <= h:
                continue
            return False
        return True

    def sacar(self, r: str) -> dict:
        c = self.pilas[r].pop()
        del self.donde[c["contenedor"]]
        return c

    def poner(self, r: str, c: dict) -> None:
        self.pilas[r].append(c)
        c["ruma"], c["nivel"] = r, len(self.pilas[r])
        self.donde[c["contenedor"]] = r


class Motor:
    def __init__(self, dep: dict, contenedores: list[dict], citas: list[dict], parametros: dict,
                 equipos: list[dict] | None = None):
        self.dep, self.cont0, self.citas, self.par = dep, contenedores, citas, parametros
        self.equipos = equipos or EQUIPOS_DEFECTO
        self.pesos = PESOS.get(parametros.get("objetivo") or "equilibrio", PESOS["equilibrio"])
        self.reservados: set[str] = set()   # contenedores pedidos por citas pendientes: no taparlos ni entregarlos a otro
        self.demanda: dict[str, int] = {}   # retiros por booking pendientes, por naviera|tipo

    # ---------------- decisiones ----------------
    def elegir_booking(self, P: PatioPlan, cita: dict, pos: Punto, opt: bool, rs: bool) -> dict | None:
        """Contenedor a entregar para un retiro por booking (naviera + tipo, sin número)."""
        cands = [c for r in P.orden for c in P.pilas[r]
                 if c["naviera"] == cita["naviera"] and c["tipo_iso"] == cita["tipo_iso"]
                 and c["condicion"] == "AV" and c["contenedor"] not in self.reservados]
        if not cands:
            return None
        if not opt:   # tradicional: el más antiguo entre los que están libres
            libres = [c for c in cands if P.bloqueos(c["contenedor"], rs)[0] == 0]
            return min(libres or cands, key=lambda c: (c["fecha_ingreso"], c["contenedor"]))
        wr, wd = self.pesos
        wa = 3.0 if self.par.get("servicio") == "F" else 0.5
        mejor, bc = None, None
        for c in cands:
            n, lado = P.bloqueos(c["contenedor"], rs)
            costo = n * wr + P.distancia(pos, P.acceso(P.donde[c["contenedor"]], lado)) * wd + wa * _ordinal(c)
            if bc is None or costo < bc:
                mejor, bc = c, costo
        return mejor

    def demanda_pendiente(self, c: dict) -> bool:
        return self.demanda.get(_clave(c["naviera"], c["tipo_iso"]), 0) > 0 and c["condicion"] == "AV"

    def tapa_reservado(self, P: PatioPlan, r: str, lado: str) -> bool:
        if any(c["contenedor"] in self.reservados for c in P.pilas[r]):
            return True
        cols = P.columnas(r)
        i = cols.index(r)
        detras = cols[i + 1:] if lado == "FRENTE" else cols[:i]
        return any(c["contenedor"] in self.reservados for rc in detras for c in P.pilas[rc])

    def elegir_destino(self, P: PatioPlan, cont: dict, evitar_bahia: str | None, ref: Punto, opt: bool,
                       mismo_bloque: str | None, rs: bool) -> tuple[str, str] | None:
        """(ruma, lado) donde dejar el contenedor, o None si no hay sitio."""
        mejor, bc = None, None
        for r in P.orden:
            if evitar_bahia and r[:4] == evitar_bahia:
                continue
            if mismo_bloque and r[:2] != mismo_bloque:
                continue
            for lado in P.lados(r):
                if not P.colocable(r, lado, rs, cont):
                    continue
                d = P.distancia(ref, P.acceso(r, lado))
                if not opt:
                    if not mismo_bloque:
                        return (r, lado)   # tradicional: el primer sitio libre
                    costo = d
                else:
                    pila = P.pilas[r]
                    costo = d * self.pesos[1]
                    if pila:
                        tope = pila[-1]
                        if not _mismo(tope, cont):
                            costo += 35                      # mezclar naviera/tipo genera remociones futuras
                        if self.demanda_pendiente(tope) and not _mismo(tope, cont):
                            costo += 25                      # taparía un contenedor con retiro pendiente
                    else:
                        costo += 10                          # abrir una ruma vacía
                    if self.tapa_reservado(P, r, lado):
                        costo += 80
                    costo += 3.0 * (len(P.columnas(r)) - 1 - len(P.delante(r, lado)))   # preferir el fondo
                if bc is None or costo < bc:
                    mejor, bc = (r, lado), costo
        return mejor

    # ---------------- ejecución de una cita ----------------
    def ejecutar(self, P: PatioPlan, cita: dict, eq: dict, opt: bool) -> dict | None:
        """Simula la atención de una cita y devuelve sus movimientos, o None si no se puede atender."""
        movs: list[dict] = []
        acum = {"metros": 0.0, "t": 0.0}
        rs = eq["tipo"] == "RS"

        def viaje(a: Punto, b: Punto) -> None:
            d = P.distancia(a, b)
            acum["metros"] += d
            acum["t"] += d / VEL_M_MIN

        if cita.get("clase") == "EXTERNA":
            acum["t"] += T_CUADRE
        if cita["tipo"] == "INGRESO":
            cont = {"contenedor": cita["contenedor"], "naviera": cita["naviera"], "tipo_iso": cita["tipo_iso"],
                    "condicion": cita.get("condicion"), "fecha_ingreso": cita.get("fecha")}
            dest = self.elegir_destino(P, cont, None, GATE, opt, None, rs)
            if dest is None:
                return None
            r, lado = dest
            viaje(eq["pos"], P.acceso(r, lado))
            acum["t"] += T_TOMAR + T_DEJAR
            P.poner(r, cont)
            movs.append({"tipo": "CAMION_A_RUMA", "contenedor": cont["contenedor"], "desde": "Camión",
                         "hacia": f"{r}.{cont['nivel']}", "lado": lado})
            eq["pos"] = P.acceso(r, lado)
            return {"movs": movs, "metros": acum["metros"], "dur": acum["t"], "contenedor": cont["contenedor"],
                    "remociones": 0, "rem_fondo": 0}
        if cita["tipo"] == "RETIRO" and not cita.get("contenedor"):
            tg = self.elegir_booking(P, cita, eq["pos"], opt, rs)
            if not tg:
                return None
            cid = tg["contenedor"]
        else:
            cid = cita.get("contenedor")
            if cid not in P.donde:
                return None
        origen = P.donde[cid]
        lado = P.bloqueos(cid, rs)[1]
        bahia = origen[:4]
        viaje(eq["pos"], P.acceso(origen, lado))
        rem = rem_f = 0
        for rc, q in P.plan_extraccion(cid, lado, rs):
            for _ in range(q):
                b = P.pilas[rc][-1]
                dest = (self.elegir_destino(P, b, bahia, P.acceso(rc, lado), opt, rc[:2], rs)
                        or self.elegir_destino(P, b, bahia, P.acceso(rc, lado), opt, None, rs))
                if dest is None:
                    return None
                dr, dl = dest
                P.sacar(rc)
                acum["t"] += T_TOMAR
                viaje(P.acceso(rc, lado), P.acceso(dr, dl))
                acum["t"] += T_DEJAR
                P.poner(dr, b)
                viaje(P.acceso(dr, dl), P.acceso(origen, lado))
                rem += 1
                if rc != origen:
                    rem_f += 1
                movs.append({"tipo": "REMOCION", "contenedor": b["contenedor"], "desde": f"{rc}.{len(P.pilas[rc]) + 1}",
                             "hacia": f"{dr}.{b['nivel']}", "lado": lado, "lado_destino": dl, "fondo": rc != origen})
        nivel = len(P.pilas[origen])
        c = P.sacar(origen)
        acum["t"] += T_TOMAR
        if cita["tipo"] == "TRASLADO_MR":
            dest = self.elegir_destino(P, c, bahia, P.acceso(origen, lado), opt, cita.get("destino_bloque") or "PG", rs)
            if dest is None:
                return None
            dr, dl = dest
            viaje(P.acceso(origen, lado), P.acceso(dr, dl))
            acum["t"] += T_DEJAR
            P.poner(dr, c)
            movs.append({"tipo": "TRASLADO", "contenedor": cid, "desde": f"{origen}.{nivel}", "hacia": f"{dr}.{c['nivel']}",
                         "lado": lado, "lado_destino": dl})
            eq["pos"] = P.acceso(dr, dl)
        else:
            acum["t"] += T_DEJAR
            movs.append({"tipo": "RUMA_A_CAMION", "contenedor": cid, "desde": f"{origen}.{nivel}", "hacia": "Camión", "lado": lado})
            eq["pos"] = P.acceso(origen, lado)
        return {"movs": movs, "metros": acum["metros"], "dur": acum["t"], "contenedor": cid, "remociones": rem, "rem_fondo": rem_f}

    # ---------------- secuenciación ----------------
    @staticmethod
    def pool(c: dict) -> str:
        return "LLENOS" if c.get("condicion") == "FL" else "VACIOS"

    @staticmethod
    def llegada(c: dict) -> float:
        return minutos(c["hora_llegada"]) + (T_GATE_IN if c.get("clase") == "EXTERNA" else 0.0)

    def puntaje(self, P: PatioPlan, cita: dict, eq: dict, opt: bool) -> float:
        """Menor puntaje = se atiende antes."""
        lleg = self.llegada(cita)
        if not opt:
            return lleg
        s = lleg
        if self.par.get("servicio") == "E" and cita.get("prioridad") == "Urgente":
            s -= 30
        ef = self.par.get("eficiencia") or "B"
        r = P.donde.get(cita.get("contenedor") or "")
        ref = P.acceso(r, P.lados(r)[0]) if r is not None else (GATE if cita["tipo"] == "INGRESO" else eq["pos"])
        d = P.distancia(eq["pos"], ref)
        if ef == "C":
            s += d / 25.0
        elif ef == "B":
            s += d / 60.0
        if cita.get("clase") == "INTERNA":
            s += 20
        return s

    def simular(self, politica: str = "OPTIMIZADO") -> dict:
        opt = politica == "OPTIMIZADO"
        self.pesos = PESOS.get(self.par.get("objetivo") or "equilibrio", PESOS["equilibrio"])
        cap = self.par.get("capacidad_depot_pct")
        P = PatioPlan(self.dep, copy.deepcopy(self.cont0), (100 if cap is None else cap) if opt else 100)
        pend = list(self.citas)
        self.reservados = {c["contenedor"] for c in pend if c.get("contenedor") and c["tipo"] != "INGRESO"}
        self.demanda = {}
        for c in pend:
            if c["tipo"] == "RETIRO" and not c.get("contenedor"):
                k = _clave(c["naviera"], c["tipo_iso"])
                self.demanda[k] = self.demanda.get(k, 0) + 1
        eqs = [{"codigo": e["codigo"], "pool": e["pool"],
                "tipo": e.get("tipo") or ("RS" if e["codigo"].startswith("RS") else "EH"),
                "pos": P.acceso(e["inicio"], P.lados(e["inicio"])[0]), "libre": minutos("07:00"), "ocupado": 0.0}
               for e in self.equipos]
        plan: list[dict] = []
        while pend:
            mejor = None
            for eq in eqs:
                compat = [c for c in pend if eq["pool"] == self.pool(c) or eq["pool"] == "AMBOS"]
                if not compat:
                    continue
                disp = [x for x in compat if self.llegada(x) <= eq["libre"]]
                if not disp:
                    c = compat[0]
                    for x in compat[1:]:
                        if self.llegada(x) < self.llegada(c):
                            c = x
                else:
                    c, sc = None, None
                    for x in disp:
                        v = self.puntaje(P, x, eq, opt)
                        if sc is None or v < sc:
                            c, sc = x, v
                ini = max(eq["libre"], self.llegada(c))
                if mejor is None or ini < mejor[0]:
                    mejor = (ini, eq, c)
            if mejor is None:
                break
            ini, eq, cita = mejor
            pend.remove(cita)
            if cita.get("contenedor") and cita["tipo"] != "INGRESO":
                self.reservados.discard(cita["contenedor"])
            if cita["tipo"] == "RETIRO" and not cita.get("contenedor"):
                k = _clave(cita["naviera"], cita["tipo_iso"])
                self.demanda[k] = self.demanda.get(k, 0) - 1
            res = self.ejecutar(P, cita, eq, opt)
            if res is None:
                plan.append({"cita": cita["id"], "equipo": eq["codigo"], "estado": "NO_ATENDIDA", "inicio": ini, "fin": ini,
                             "movs": [], "metros": 0, "remociones": 0, "rem_fondo": 0, "contenedor": None, "ttt": None})
                continue
            fin = ini + res["dur"]
            eq["libre"] = fin
            eq["ocupado"] += res["dur"]
            ttt = fin - minutos(cita["hora_llegada"]) + T_GATE_OUT if cita.get("clase") == "EXTERNA" else None
            plan.append({"cita": cita["id"], "equipo": eq["codigo"], "estado": "PLANIFICADA",
                         "inicio": redondear(ini, 2), "fin": redondear(fin, 2), "movs": res["movs"],
                         "metros": redondear(res["metros"], 1), "remociones": res["remociones"], "rem_fondo": res["rem_fondo"],
                         "contenedor": res["contenedor"], "ttt": None if ttt is None else redondear(ttt, 2),
                         "fuera_ventana": fin > minutos(cita["ventana_fin"]) + 15})
        return {"politica": politica, "plan": plan, "kpi": self.kpis(plan, eqs), "patio": P}

    def kpis(self, plan: list[dict], eqs: list[dict]) -> dict:
        meta = self.par.get("meta_ttt_min")
        meta = 40 if meta is None else meta
        ok = [p for p in plan if p["estado"] == "PLANIFICADA"]
        ext = [p for p in ok if p["ttt"] is not None]
        ret = [p for p in ok if any(m["tipo"] == "RUMA_A_CAMION" for m in p["movs"])]
        return {
            "citas": len(plan), "atendidas": len(ok),
            "remociones": sum(p["remociones"] for p in ok), "remociones_fondo": sum(p["rem_fondo"] for p in ok),
            "remociones_por_retiro": redondear(sum(p["remociones"] for p in ret) / max(1, len(ret)), 2),
            "movimientos": sum(len(p["movs"]) for p in ok),
            "metros": redondear(sum(p["metros"] for p in ok)),
            "horas_maquina": redondear(sum(e["ocupado"] for e in eqs) / 60.0, 2),
            "ttt_prom": redondear(sum(p["ttt"] for p in ext) / max(1, len(ext)), 1),
            "cumplimiento_ttt": redondear(100.0 * sum(1 for p in ext if p["ttt"] <= meta) / max(1, len(ext)), 1),
            "fin_turno": hhmm(max([p["fin"] for p in ok] or [0])),
        }


def comparar(dep: dict, contenedores: list[dict], citas: list[dict], parametros: dict,
             equipos: list[dict] | None = None) -> tuple[dict, dict]:
    """Devuelve (resultado tradicional, resultado optimizado) para las mismas citas y el mismo patio."""
    m = Motor(dep, contenedores, citas, parametros, equipos)
    return m.simular("TRADICIONAL"), m.simular("OPTIMIZADO")


def mejora_pct(tradicional: float, optimizado: float) -> float:
    """Reducción porcentual del optimizado frente al tradicional (positivo = mejora)."""
    return 0.0 if not tradicional else redondear(100.0 * (tradicional - optimizado) / tradicional, 1)
