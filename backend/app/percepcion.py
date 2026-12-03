"""Motor de percepción continua «8 ojos» (E3, DERCAS P.16–P.19): SIMULACIÓN con DATOS_SINTETICOS.

Reproduce lo que verían las ocho cámaras de cada grúa mientras ejecuta el plan del día: lee los códigos de
los contenedores que quedan a la vista, los compara con el gemelo del sistema y levanta alertas cuando el
patio físico no coincide (faltantes, no registrados, fuera de ubicación, mal alineados...).

IMPORTANTE (Ley 29733): este módulo NO procesa imágenes ni datos biométricos. No hay cámara, ni OCR, ni
reconocimiento facial: las «lecturas» salen de un modelo probabilístico determinista y los eventos de la
cámara de cabina (Face ID, somnolencia) son eventos de guion con operadores ficticios. La lectura real de
imágenes de contenedores está en ``vision/lector.py`` (OCR opcional).

Misma lógica que frontend/js/motores/percepcion.js; tests/test_percepcion.py verifica la paridad.
"""
from __future__ import annotations

import math

from backend.app.dercas import LADOS_DEFECTO, Punto, Trazado, ruma_de
from backend.app.patio import ErrorPatio
from backend.app.utiles import a_fijo, azar, hhmmss, redondear, texto_js

PASO_M = 4.0             # cada cuántos metros de recorrido «miran» las cámaras
PROF_PASILLO = 18.0      # alcance frontal (m)
ALCANCE_LAT = 22.0       # alcance lateral (m)
ALCANCE_TECHO = 16.0     # alcance de las cámaras altas de mástil (m)
ENFRIA_LECTURA = 10.0    # minutos antes de volver a leer el mismo contenedor desde el mismo equipo
ENFRIA_FALTANTE = 30.0
T_TOMAR, T_DEJAR = 1.5, 1.3
FASES_TOMAR = [("Posicionamiento", 30), ("Descenso del spreader", 20), ("Enganche y bloqueo", 10),
               ("Levantamiento del contenedor", 20), ("Registro", 10)]
FASES_DEJAR = [("Posicionamiento y validación de destino", 35), ("Descenso", 20), ("Desenganche", 8),
               ("Levantamiento del spreader", 15)]
CAMARAS = [
    {"id": "C1", "nombre": "Spreader", "uso": "Contenedor enganchado, ruma de origen y destino"},
    {"id": "C2", "nombre": "Frontal de mástil", "uso": "Costado de la ruma que se opera"},
    {"id": "C3", "nombre": "Lateral izquierda", "uso": "Caras al costado izquierdo"},
    {"id": "C4", "nombre": "Lateral derecha", "uso": "Caras al costado derecho"},
    {"id": "C5", "nombre": "Trasera", "uso": "Caras detrás del equipo y retroceso"},
    {"id": "C6", "nombre": "Mástil alto izq.", "uso": "Techos de rumas vecinas"},
    {"id": "C7", "nombre": "Mástil alto der.", "uso": "Techos de rumas vecinas"},
    {"id": "C8", "nombre": "Cabina", "uso": "Face ID y somnolencia del operador (simulado: sin imágenes)"},
]
# tipo de alerta -> (a quién se notifica, canal, nivel)
AVISO = {
    "FALTANTE": (["Jefe de patio", "Seguridad patrimonial", "Gerencia de operaciones"], "WhatsApp + correo", "Error"),
    "NO_REGISTRADO": (["Jefe de patio", "Documentación"], "WhatsApp + correo", "Advertencia"),
    "DISCREPANCIA_UBICACION": (["Jefe de patio", "Planner"], "WhatsApp", "Advertencia"),
    "MAL_ALINEADO": (["Jefe de patio", "Supervisor SSOMA"], "WhatsApp", "Advertencia"),
    "RESTRICCION": (["Planner"], "Panel", "Advertencia"),
    "TOMAR_RECHAZADO": (["Jefe de patio", "Planner"], "WhatsApp", "Advertencia"),
    "DESTINO_OCUPADO": (["Jefe de patio", "Planner"], "WhatsApp", "Advertencia"),
    "ZONA": (["Supervisor SSOMA"], "Panel", "Informativo"),
    "ZONA_PEATONAL": (["Supervisor SSOMA", "Jefe de patio"], "WhatsApp", "Advertencia"),
    "FATIGA": (["Jefe de patio", "Supervisor SSOMA"], "WhatsApp + alarma en cabina", "Error"),
    "FACE_ID": (["Jefe de patio"], "Panel", "Informativo"),
}
TEXTO_ZONA = {
    "mr": "lecturas en esta zona pasan el contenedor a «en reparación»", "gate": "lecturas asociadas a citas de gate",
    "pti": "reefers en conexión: lectura sin interrumpir PTI", "lavado": "contenedores en lavado",
    "aforo": "zona aduanera: contenedores bloqueados",
}


def _dist(ax: float, az: float, bx: float, bz: float) -> float:
    dx, dz = ax - bx, az - bz
    return math.sqrt(dx * dx + dz * dz)


def _r2(p: Punto) -> list[float]:
    return [redondear(p[0], 2), redondear(p[1], 2)]


class LayoutPercepcion(Trazado):
    """Trazado + las «caras» de cada bloque que una cámara puede ver desde las calles."""

    def __init__(self, dep: dict):
        super().__init__(dep)
        self.caras = self._caras()

    @staticmethod
    def paso_col(b: dict) -> float:
        return b["ancho_slot"] + b["sep_columnas"]

    def _caras(self) -> list[dict]:
        out = []
        for b in self.dep["bloques"]:
            c, cols = b["codigo"], b["columnas"]
            x0, z0, w, d = self.ext[c]
            for lado in (b.get("acceso") or LADOS_DEFECTO):
                orden = cols if lado == "FRENTE" else cols[::-1]
                for f in range(1, b["filas"] + 1):
                    out.append({"bloque": c, "rumas": [f"{c}{f:02d}{col}" for col in orden],
                                "x": self.centro(f"{c}{f:02d}{cols[0]}")[0], "z": z0 if lado == "FRENTE" else z0 + d,
                                "nx": 0.0, "nz": -1.0 if lado == "FRENTE" else 1.0, "tipo": "COSTADO", "lado": lado})
            for col in cols:
                ra, rb = f"{c}01{col}", f"{c}{b['filas']:02d}{col}"
                z = self.centro(ra)[1]
                out.append({"bloque": c, "rumas": [ra], "x": x0, "z": z, "nx": -1.0, "nz": 0.0, "tipo": "EXTREMO", "lado": "OESTE"})
                out.append({"bloque": c, "rumas": [rb], "x": x0 + w, "z": z, "nx": 1.0, "nz": 0.0, "tipo": "EXTREMO", "lado": "ESTE"})
        return out

    def columnas_vistas(self, cara: dict, fis: "EstadoPatio") -> list[tuple[str, int, int]]:
        """[(ruma, desde qué nivel se ve, índice de profundidad)]: una ruma tapa los niveles bajos de las de atrás."""
        if cara["tipo"] == "EXTREMO":
            return [(cara["rumas"][0], 0, 0)]
        nmax = self.bloques[cara["bloque"]]["niveles_max"]
        out, maxh = [], 0
        for k, r in enumerate(cara["rumas"]):
            out.append((r, maxh, k))
            maxh = max(maxh, len(fis.pila(r)))
            if maxh >= nmax:
                break
        return out


class EstadoPatio:
    """Rumas con sus contenedores (del sistema o del patio físico)."""

    def __init__(self, contenedores: list[dict]):
        self.rumas: dict[str, list[dict]] = {}
        self.donde: dict[str, str] = {}
        for c in sorted(contenedores, key=lambda c: (c["ruma"], c["nivel"])):
            self.rumas.setdefault(c["ruma"], []).append(dict(c))
            self.donde[c["contenedor"]] = c["ruma"]

    def pila(self, r: str) -> list[dict]:
        return self.rumas.setdefault(r, [])

    def sacar(self, r: str) -> dict:
        c = self.pila(r).pop()
        del self.donde[c["contenedor"]]
        return c

    def poner(self, r: str, c: dict) -> None:
        p = self.pila(r)
        p.append(c)
        c["ruma"], c["nivel"] = r, len(p)
        self.donde[c["contenedor"]] = r

    def pos(self, cid: str) -> str | None:
        r = self.donde.get(cid)
        if r is None:
            return None
        return f"{r}.{next(i for i, c in enumerate(self.rumas[r]) if c['contenedor'] == cid) + 1}"


class Motor:
    """Ejecuta el plan sobre el patio físico y registra lecturas, alertas y movimientos Tomar–Dejar."""

    def __init__(self, dep: dict, sistema: list[dict], fisico: list[dict], plan: list[dict], citas: list[dict],
                 asignacion: list[dict], inicio: dict[str, str]):
        self.L = LayoutPercepcion(dep)
        self.sis, self.fis = EstadoPatio(sistema), EstadoPatio(fisico)
        self.plan = list(plan)
        self.citas = {c["id"]: c for c in citas}
        self.asig, self.inicio = asignacion, inicio
        self.lect: list[dict] = []
        self.alertas: list[dict] = []
        self.movs: list[dict] = []
        self.zona_ev: list[dict] = []
        self.ult_lect: dict[str, float] = {}
        self.ult_falt: dict[str, float] = {}
        self.vistos: set[str] = set()
        self.verif_ruma: dict[str, float] = {}
        self.verif_cont: dict[str, float] = {}
        self.observado: dict[str, tuple] = {}
        self.intentos = 0
        self.trayectos: dict[str, list[list[float]]] = {}
        self.zona_act: dict[str, str | None] = {}
        self.pos_eq: dict[str, Punto] = {}

    # ---------------- alertas y lecturas ----------------
    def alerta(self, t: float, eq: str, tipo: str, msg: str, cont: str | None = None, pos: str | None = None,
               clave: str | None = None, extra: dict | None = None) -> dict | None:
        """Registra una alerta una sola vez por clave (tipo|contenedor|posición por defecto)."""
        k = clave or f"{tipo}|{texto_js(cont)}|{texto_js(pos)}"
        if k in self.vistos:
            return None
        self.vistos.add(k)
        dest, canal, nivel = AVISO[tipo]
        a = {"t": redondear(t, 3), "hora": hhmmss(t), "equipo": eq, "tipo": tipo, "nivel": nivel, "mensaje": msg,
             "contenedor": cont, "posicion": pos, "notificar": list(dest), "canal": canal}
        if extra:
            a.update(extra)
        self.alertas.append(a)
        return a

    def leer(self, t: float, eq: str, cam: str, c: dict, pos: str, d: float, nivel: int) -> None:
        """Intento de lectura del código de un contenedor a distancia d (modelo probabilístico, no OCR real)."""
        cid = c["contenedor"]
        k = f"{eq}|{cid}"
        if k in self.ult_lect and t - self.ult_lect[k] < ENFRIA_LECTURA:
            return
        self.intentos += 1
        p = 0.985 - 0.005 * max(0.0, d - 6.0) - (0.03 if nivel >= 5 else 0.0) - (0.05 if c.get("condicion") == "DM" else 0.0)
        r = azar(f"{cid}|{eq}|{math.floor(t * 2)}")
        if r >= p:
            return
        self.ult_lect[k] = t
        conf = redondear(0.9 + 0.1 * (1.0 - r / p) - 0.002 * d, 3)
        sp = self.sis.pos(cid)
        if sp is None:
            res = "NO_REGISTRADO"
            self.alerta(t, eq, res, "Contenedor no registrado en el sistema.", cid, pos)
        elif sp != pos:
            res = "DISCREPANCIA_UBICACION"
            self.alerta(t, eq, res, f"Ubicación física no coincide con ubicación digital (sistema: {sp}).", cid, pos)
        else:
            res = "CONFIRMADO"
            self.verif_cont[cid] = t
            self.verif_ruma[ruma_de(pos)] = t
            zn = self.L.zona_en(*self.L.centro(ruma_de(pos)))
            cond = c.get("condicion")
            if cond in ("BL", "RP") or (cond == "DM" and not (zn and zn.get("tipo") == "mr")):
                self.alerta(t, eq, "RESTRICCION", "Contenedor con restricción operativa"
                            + (" (dañado fuera de M&R)." if cond == "DM" else " (bloqueado / hold)."), cid, pos)
        if c.get("desalineado"):
            self.alerta(t, eq, "MAL_ALINEADO", f"Contenedor mal alineado ({a_fijo(c['desalineado'], 1)} m fuera de eje).", cid, pos)
        self.observado[cid] = (pos, t, eq, cam)
        self.lect.append({"t": redondear(t, 3), "hora": hhmmss(t), "equipo": eq, "camara": cam, "contenedor": cid,
                          "posicion": pos, "confianza": conf, "distancia": redondear(d, 1), "resultado": res})

    @staticmethod
    def camara_de(hx: float, hz: float, vx: float, vz: float) -> str:
        """Qué cámara ve hacia (vx, vz) si el equipo avanza en la dirección (hx, hz)."""
        dot, crs = vx * hx + vz * hz, hx * vz - hz * vx
        if dot > abs(crs) * 1.2:
            return "C2"
        if dot < -abs(crs):
            return "C5"
        return "C4" if crs > 0 else "C3"

    def caras_visibles(self, x: float, z: float, hx: float, hz: float) -> list[tuple[dict, float, str]]:
        out = []
        for f in self.L.caras:
            vx, vz = x - f["x"], z - f["z"]
            dn = vx * f["nx"] + vz * f["nz"]
            if dn < 0.5 or dn > PROF_PASILLO:
                continue
            if abs(vx * f["nz"] - vz * f["nx"]) > ALCANCE_LAT:
                continue
            out.append((f, math.sqrt(vx * vx + vz * vz), self.camara_de(hx, hz, -vx, -vz)))
        return out

    def barrer(self, t: float, eq: str, x: float, z: float, hx: float, hz: float) -> None:
        """Lee todo lo visible desde (x, z) y detecta posiciones vacías que el sistema cree ocupadas."""
        for f, d, cam in self.caras_visibles(x, z, hx, hz):
            paso = self.L.paso_col(self.L.bloques[f["bloque"]])
            for r, desde, k in self.L.columnas_vistas(f, self.fis):
                dd, fp, sp = d + k * paso, self.fis.pila(r), self.sis.pila(r)
                for i in range(desde, len(fp)):
                    self.leer(t, eq, cam, fp[i], f"{r}.{i + 1}", dd, i + 1)
                for i in range(max(desde, len(fp)), len(sp)):
                    pos = f"{r}.{i + 1}"
                    kk = f"{eq}|{pos}"
                    if kk in self.ult_falt and t - self.ult_falt[kk] < ENFRIA_FALTANTE:
                        continue
                    self.ult_falt[kk] = t
                    cid = sp[i]["contenedor"]
                    if cid not in self.observado:
                        self.alerta(t, eq, "FALTANTE", f"Posición vacía: el sistema registra {cid} en {pos}. "
                                    "Posible salida no registrada o robo.", cid, pos)

    def techos(self, t: float, eq: str, rm: str, lado: str) -> None:
        """Las cámaras altas del mástil leen el tope de las rumas vecinas durante el levante."""
        cx, cz = self.L.centro(rm)
        ax, az = self.L.acceso(rm, lado)
        hx, hz = cx - ax, cz - az
        n = math.sqrt(hx * hx + hz * hz) or 1.0
        hx, hz = hx / n, hz / n
        for r in self.L.rumas():
            x, z = self.L.centro(r)
            d = _dist(x, z, cx, cz)
            if d > ALCANCE_TECHO or r == rm:
                continue
            p = self.fis.pila(r)
            if p:
                crs = hx * (z - az) - hz * (x - ax)
                self.leer(t, eq, "C7" if crs > 0 else "C6", p[-1], f"{r}.{len(p)}", d, len(p))

    def recorrer(self, eq: str, pts: list[Punto], t0: float, t1: float, reg: list) -> None:
        """Avanza por la ruta barriendo con las cámaras cada PASO_M metros y registra el trayecto."""
        tramos, largo = [], 0.0
        for a, b in zip(pts, pts[1:]):
            l = _dist(a[0], a[1], b[0], b[1])
            if l > 0:
                tramos.append((a, b, l))
                largo += l
        if largo <= 0:
            return
        reg.append([redondear(t0, 3), redondear(pts[0][0], 2), redondear(pts[0][1], 2)])
        s = 0.0
        for a, b, l in tramos:
            hx, hz = (b[0] - a[0]) / l, (b[1] - a[1]) / l
            k = 0.0
            while k < l:
                x, z, t = a[0] + hx * k, a[1] + hz * k, t0 + (t1 - t0) * (s + k) / largo
                self.barrer(t, eq, x, z, hx, hz)
                self.zona(t, eq, x, z)
                k += PASO_M
            s += l
            reg.append([redondear(t0 + (t1 - t0) * s / largo, 3), redondear(b[0], 2), redondear(b[1], 2)])

    def zona(self, t: float, eq: str, x: float, z: float) -> None:
        zn = self.L.zona_en(x, z)
        idz = zn["id"] if zn else None
        if eq in self.zona_act and self.zona_act[eq] == idz:
            return
        self.zona_act[eq] = idz
        if zn is None:
            return
        self.zona_ev.append({"t": redondear(t, 3), "hora": hhmmss(t), "equipo": eq, "zona": zn["id"], "nombre": zn["nombre"]})
        if zn.get("tipo") == "oficina":
            self.alerta(t, eq, "ZONA_PEATONAL", f"Equipo {eq} en zona peatonal ({zn['nombre']}).", None, None, f"ZP|{eq}|{int(t)}")
        else:
            txt = TEXTO_ZONA.get(zn.get("tipo"), "")
            self.alerta(t, eq, "ZONA", f"{eq} ingresa a {zn['nombre']}" + (f": {txt}." if txt else "."), None, None, f"Z|{eq}|{zn['id']}")

    @staticmethod
    def fases(t: float, lista: list[tuple[str, int]]) -> list[dict]:
        out, s = [], t
        for nombre, seg in lista:
            out.append({"fase": nombre, "inicio": hhmmss(s)})
            s += seg / 60.0
        return out

    # ---------------- ciclo Tomar–Dejar validado por la cámara del spreader (C1) ----------------
    def intercambiar(self, a: str, b: str) -> None:
        """Corrige el gemelo: intercambia los registros de dos contenedores digitados al revés."""
        ra, rb = self.sis.donde[a], self.sis.donde[b]
        ia = next(i for i, c in enumerate(self.sis.rumas[ra]) if c["contenedor"] == a)
        ib = next(i for i, c in enumerate(self.sis.rumas[rb]) if c["contenedor"] == b)
        ca, cb = self.sis.rumas[ra][ia], self.sis.rumas[rb][ib]
        self.sis.rumas[ra][ia], self.sis.rumas[rb][ib] = cb, ca
        cb["ruma"], cb["nivel"], ca["ruma"], ca["nivel"] = ra, ia + 1, rb, ib + 1
        self.sis.donde[a], self.sis.donde[b] = rb, ra

    def tomar(self, t: float, eq: str, rm: str, cid: str) -> tuple[dict, dict]:
        fases, val = self.fases(t, FASES_TOMAR), ["Movimiento autorizado."]
        pila = self.fis.pila(rm)
        tope = pila[-1] if pila else None
        real, rech = rm, None
        if tope is None or tope["contenedor"] != cid:
            leido = tope["contenedor"] if tope else None
            ob, fp = self.observado.get(cid), self.fis.pos(cid)
            msg = f"Contenedor fuera de ubicación registrada: en {rm}.{len(pila)} la cámara del spreader lee {texto_js(leido)}."
            if ob:
                msg += f" {cid} fue visto en {ob[0]} a las {hhmmss(ob[1])} ({ob[2]} · {ob[3]})."
            rech = self.alerta(t, eq, "TOMAR_RECHAZADO", msg, cid, f"{rm}.{len(pila)}", None, {"leido": leido, "real": fp})
            val.append("Contenedor fuera de ubicación registrada.")
            if fp:
                real = ruma_de(fp)
                if leido and self.sis.donde.get(leido) and self.sis.donde.get(cid):
                    self.intercambiar(cid, leido)
                val.append(f"Gemelo corregido: {cid} se toma de {fp}.")
        pr = self.fis.pila(real)
        if not pr:
            raise ErrorPatio(f"{cid} no está físicamente en {real}: no se puede tomar")
        self.leer(t + 50 / 60.0, eq, "C1", pr[-1], f"{real}.{len(pr)}", 2.0, len(pr))
        c = self.fis.sacar(real)
        sp = self.sis.pila(real)
        if self.sis.donde.get(c["contenedor"]) == real and sp and sp[-1]["contenedor"] == c["contenedor"]:
            self.sis.sacar(real)
        val += ["Contenedor tomado correctamente.", "Inicio de traslado registrado."]
        return c, {"t_tomar": t, "fases_tomar": fases, "val_tomar": val, "origen": f"{real}.{c['nivel']}",
                   "rechazo": rech is not None, "levante": t + 80 / 60.0}

    def dejar(self, t: float, eq: str, rm: str, c: dict) -> dict:
        fases, val = self.fases(t, FASES_DEJAR), []
        b, fp, sp = self.L.bloques[rm[:2]], self.fis.pila(rm), self.sis.pila(rm)
        if len(fp) > len(sp):
            for e in fp[len(sp):]:
                self.alerta(t, eq, "DESTINO_OCUPADO", f"Espacio ocupado: en {rm} hay {e['contenedor']} no registrado. "
                            "Se registra y se deja encima.", e["contenedor"], f"{rm}.{e['nivel']}")
                self.sis.poner(rm, dict(e))
            val.append("Espacio ocupado.")
        if len(fp) >= b["niveles_max"]:
            val.append("Ubicación destino no disponible.")
        else:
            val.append(f"Ubicación destino validada: nivel {len(fp) + 1} libre (espacio vacío confirmado por C1).")
        if fp:
            self.leer(t + 20 / 60.0, eq, "C1", fp[-1], f"{rm}.{len(fp)}", 2.0, len(fp))
        self.fis.poner(rm, c)
        self.sis.poner(rm, dict(c))
        val += ["Contenedor ubicado correctamente.", "Movimiento finalizado.", "Inventario actualizado."]
        return {"t_dejar": t, "fases_dejar": fases, "val_dejar": val, "destino": f"{rm}.{c['nivel']}", "desenganche": t + 55 / 60.0}

    # ---------------- simulación del turno ----------------
    def simular(self) -> dict:
        gruero: dict[str, str | None] = {}
        for p in self.plan:
            if p["estado"] != "PLANIFICADA":
                continue
            eq = p["equipo"]
            if eq not in self.pos_eq:
                q = self.pos_eq[eq] = self.L.acceso(self.inicio[eq])
                self.trayectos[eq] = [[redondear(p["inicio"], 3), redondear(q[0], 2), redondear(q[1], 2)]]
                gruero[eq] = next((a["gruero"] for a in self.asig if a["equipo"] == eq), None)
                # Evento de guion: no hay cámara ni biometría (ver nota del módulo).
                self.alerta(p["inicio"], eq, "FACE_ID", f"Face ID simulado (sin cámara ni biometría): operador verificado en {eq} ({gruero[eq]}).", None, None, f"F|{eq}")
            self.ejecutar_item(p, eq, gruero[eq])
        if "EH-02" in self.pos_eq:
            self.alerta(13 * 60 + 20, "EH-02", "FATIGA", "Cámara de cabina (evento simulado, sin imágenes): ojos cerrados 1.8 s (microsueño probable). "
                        "Alarma sonora en cabina y aviso al jefe de patio.", None, None, "FATIGA|EH-02")
        self.alertas.sort(key=lambda a: (a["t"], a["tipo"], texto_js(a["contenedor"])))
        self.lect.sort(key=lambda l: (l["t"], l["equipo"], l["contenedor"]))
        self.movs.sort(key=lambda m: (m["t_tomar"], m["equipo"]))
        return self.resumen()

    def ejecutar_item(self, p: dict, eq: str, g: str | None) -> None:
        cita = self.citas.get(p["cita"]) or {}
        reg, pos = self.trayectos[eq], self.pos_eq[eq]
        pasos: list[tuple] = []
        for m in p["movs"]:
            if m["tipo"] == "CAMION_A_RUMA":
                d = ruma_de(m["hacia"])
                pasos += [("IR", d, m["lado"]), ("TOMAR_CAMION", d, m["lado"], m), ("DEJAR", d, m["lado"], m)]
            elif m["tipo"] in ("REMOCION", "TRASLADO"):
                o, d = ruma_de(m["desde"]), ruma_de(m["hacia"])
                pasos += [("IR", o, m["lado"]), ("TOMAR", o, m["lado"], m), ("IR", d, m["lado_destino"]), ("DEJAR", d, m["lado_destino"], m)]
            else:
                o = ruma_de(m["desde"])
                pasos += [("IR", o, m["lado"]), ("TOMAR", o, m["lado"], m), ("CAMION", o, m["lado"], m)]
        largos, cur, larg = [], pos, 0.0
        for st in pasos:
            if st[0] == "IR":
                q = self.L.acceso(st[1], st[2])
                r = self.L.ruta(cur, q)
                l = 0.0
                for a, b in zip(r, r[1:]):
                    l += _dist(a[0], a[1], b[0], b[1])
                largos.append(l)
                larg += l
                cur = q
        n_t = sum(1 for st in pasos if st[0] in ("TOMAR", "TOMAR_CAMION"))
        n_d = sum(1 for st in pasos if st[0] in ("DEJAR", "CAMION"))
        disp = max(0.2, (p["fin"] - p["inicio"]) - (n_t * T_TOMAR + n_d * T_DEJAR))
        t, ir, carga, mov, actual = p["inicio"], 0, None, None, pos
        placa = cita.get("placa", "")
        for st in pasos:
            if st[0] == "IR":
                l = largos[ir]
                ir += 1
                dur = disp * (l / larg) if larg > 0 else 0.0
                r = self.L.ruta(actual, self.L.acceso(st[1], st[2]))
                actual = r[-1]
                self.recorrer(eq, r, t, t + dur, reg)
                t += dur
            elif st[0] in ("TOMAR", "TOMAR_CAMION"):
                m, lado = st[3], st[2]
                ac = self.L.acceso(st[1], lado)
                if st[0] == "TOMAR":
                    carga, info = self.tomar(t, eq, st[1], m["contenedor"])
                    real = ruma_de(info["origen"])
                    if real != st[1]:   # la grúa se reubica frente a la posición real del contenedor
                        q2 = self.L.acceso(real, lado)
                        reg.append([redondear(t + 26 / 60.0, 3), *_r2(actual)])
                        reg.append([redondear(t + 40 / 60.0, 3), *_r2(q2)])
                        actual = q2
                    self.techos(t + 75 / 60.0, eq, real, lado)
                else:
                    carga = {"contenedor": m["contenedor"], "naviera": cita.get("naviera"), "tipo_iso": cita.get("tipo_iso"),
                             "condicion": cita.get("condicion") or "AV", "fecha_ingreso": cita.get("fecha") or ""}
                    info = {"t_tomar": t, "fases_tomar": self.fases(t, FASES_TOMAR),
                            "val_tomar": ["Movimiento autorizado.",
                                          f"Contenedor tomado correctamente (desde camión {placa}, cuadrado al costado de la ruma)."],
                            "origen": f"Camión {placa}", "rechazo": False, "levante": t + 80 / 60.0}
                mov = {"cita": p["cita"], "equipo": eq, "gruero": g, "contenedor": carga["contenedor"], "tipo": m["tipo"],
                       "lado": lado, "acceso": _r2(ac),
                       "placa": placa if st[0] == "TOMAR_CAMION" or m["tipo"] == "RUMA_A_CAMION" else "", **info}
                t += T_TOMAR
            else:
                m, lado = st[3], st[2]
                ac = self.L.acceso(st[1], lado)
                if st[0] == "DEJAR":
                    info = self.dejar(t, eq, st[1], carga)
                else:
                    info = {"t_dejar": t, "fases_dejar": self.fases(t, FASES_DEJAR),
                            "val_dejar": [f"Contenedor ubicado correctamente (camión {placa}, cuadrado entre la grúa y la ruma).",
                                          "Movimiento finalizado.", "Inventario actualizado."],
                            "destino": f"Camión {placa}", "desenganche": t + 55 / 60.0}
                mov.update(info)
                mov["lado_destino"], mov["acceso_destino"] = lado, _r2(ac)
                mov["ciclo_min"] = redondear(info["desenganche"] - mov["levante"], 2)
                mov["productivo"] = m["tipo"] != "REMOCION"
                for k in ("t_tomar", "t_dejar", "levante", "desenganche"):
                    mov[k] = redondear(mov[k], 3)
                self.movs.append(mov)
                t += T_DEJAR
                carga = None
        self.pos_eq[eq] = actual

    def resumen(self) -> dict:
        n_fis = sum(len(p) for p in self.fis.rumas.values())
        rumas_fis = [r for r, p in self.fis.rumas.items() if p]
        conf = sum(1 for x in self.lect if x["resultado"] == "CONFIRMADO")
        prod = sum(1 for m in self.movs if m["productivo"])
        n_ver = len(self.verif_cont)
        rv = sum(1 for r in rumas_fis if r in self.verif_ruma)
        kpi = {
            "lecturas": len(self.lect), "intentos_ocr": self.intentos,
            "tasa_ocr": redondear(100.0 * len(self.lect) / max(1, self.intentos), 1), "lecturas_confirmadas": conf,
            "contenedores_verificados": n_ver, "contenedores_en_patio": n_fis,
            "pct_contenedores_verificados": redondear(100.0 * n_ver / max(1, n_fis), 1),
            "rumas_verificadas": rv, "rumas_con_contenedores": len(rumas_fis),
            "pct_rumas_verificadas": redondear(100.0 * rv / max(1, len(rumas_fis)), 1),
            "alertas": len(self.alertas), "movimientos": len(self.movs), "productivos": prod,
            "improductivos": len(self.movs) - prod,
            "ciclo_prom_min": redondear(sum(m["ciclo_min"] for m in self.movs) / max(1, len(self.movs)), 2),
        }
        return {"kpi": kpi, "lecturas": self.lect, "alertas": self.alertas, "movimientos": self.movs, "zonas": self.zona_ev,
                "trayectos": self.trayectos, "verif_ruma": {r: redondear(self.verif_ruma[r], 3) for r in sorted(self.verif_ruma)}}
