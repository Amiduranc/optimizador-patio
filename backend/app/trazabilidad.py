"""Trazabilidad, cadena de custodia y control BASC (E4).

Cada hecho del turno (cita registrada, ingreso por gate, Tomar, Dejar, verificación por cámara, incidencia...)
es un evento de un registro ENCADENADO: cada evento guarda la huella SHA-256 del anterior, de modo que
modificar un evento ya escrito rompe la cadena exactamente en ese punto (``verificar``).

El backend usa ``hashlib``; el navegador usa su propia implementación de SHA-256. Ambos calculan la huella
sobre el mismo texto canónico, por eso el servidor puede verificar de forma independiente una cadena
generada en el navegador (POST /api/v1/trazabilidad/verificar).

Misma lógica que frontend/js/motores/trazabilidad.js; tests/test_trazabilidad.py verifica la paridad.
"""
from __future__ import annotations

import hashlib

from backend.app.utiles import a_fijo, azar, hhmmss, minutos, redondear, texto_js

FECHA, FECHA_ANT = "2026-12-02", "2026-12-01"      # día simulado (DATOS_SINTETICOS)
T_GATE_IN, T_GATE_OUT = 6.0, 5.0
GENESIS = "0" * 64
# Personas ficticias por rol (DATOS_SINTETICOS)
PERSONAS = {"Planner": "M. Ruiz", "Jefe de patio": "J. Valdiviezo", "Checker de gate": "L. Ramos", "Documentación": "C. Silva",
            "Seguridad patrimonial": "P. Navarro", "Supervisor SSOMA": "E. Zapata", "Gerencia de operaciones": "R. Castillo"}
TIPOS_INCIDENCIA = ["DISCREPANCIA_UBICACION", "NO_REGISTRADO", "FALTANTE", "MAL_ALINEADO", "TOMAR_RECHAZADO", "DESTINO_OCUPADO",
                    "FATIGA", "ZONA_PEATONAL", "RESTRICCION"]
# tipo -> (rol responsable, minutos hasta el cierre o None, estado final, resolución)
RESPUESTA = {
    "DISCREPANCIA_UBICACION": ("Planner", 22.0, "Programada", "Foto revisada: posición marcada en revisión; el gemelo se corrige con la evidencia de la grúa al manipularlo."),
    "NO_REGISTRADO": ("Documentación", 41.0, "Resuelta", "Ingreso regularizado: el contenedor llegó sin cita digitada; se registra con su EIR."),
    "FALTANTE": ("Seguridad patrimonial", None, "En investigación", "Revisión de CCTV y de salidas de gate del día anterior; reporte BASC abierto."),
    "MAL_ALINEADO": ("Jefe de patio", 48.0, "Resuelta", "Contenedor reacomodado en eje; ruma liberada para operar."),
    "TOMAR_RECHAZADO": ("Sistema", 40.0 / 60.0, "Resuelta", "Gemelo corregido automáticamente con la posición vista por las cámaras; toma en la posición real."),
    "DESTINO_OCUPADO": ("Sistema", 1.0, "Resuelta", "Contenedor intruso registrado; el ingreso se dejó encima y el inventario quedó actualizado."),
    "FATIGA": ("Supervisor SSOMA", 6.0, "Resuelta", "Pausa activa de 15 minutos y relevo del operador; equipo detenido durante la pausa."),
    "ZONA_PEATONAL": ("Supervisor SSOMA", 10.0, "Resuelta", "Recorrido reconvenido; se refuerza señalización."),
    "RESTRICCION": ("Planner", 30.0, "Programada", "Traslado a M&R incluido en las citas internas del día siguiente."),
    "FALLA_ACOPLE": ("Jefe de patio", 18.0, "Resuelta", "Mantenimiento revisó el twistlock; equipo liberado tras prueba de giro."),
    "PUERTA_ABIERTA": ("Jefe de patio", 12.0, "Resuelta", "Puerta cerrada y precinto de control colocado; evidencia fotográfica adjunta."),
    "DANO_VISIBLE": ("Planner", 25.0, "Programada", "Contenedor marcado para inspección IICL y traslado a M&R."),
}
NOMBRE_TIPO = {
    "DISCREPANCIA_UBICACION": "Ubicación no coincide", "NO_REGISTRADO": "Contenedor no registrado", "FALTANTE": "Faltante (posible robo)",
    "MAL_ALINEADO": "Contenedor mal alineado", "TOMAR_RECHAZADO": "Tomar bloqueado", "DESTINO_OCUPADO": "Destino ocupado",
    "FATIGA": "Somnolencia del operador", "ZONA_PEATONAL": "Ingreso a zona peatonal", "RESTRICCION": "Restricción operativa",
    "FALLA_ACOPLE": "Falla de acoplamiento", "PUERTA_ABIERTA": "Puerta del contenedor abierta", "DANO_VISIBLE": "Daño visible",
}
PRIORIDAD = {"FALTANTE": "Alta", "FATIGA": "Alta", "NO_REGISTRADO": "Media", "DISCREPANCIA_UBICACION": "Media", "TOMAR_RECHAZADO": "Media",
             "DESTINO_OCUPADO": "Media", "MAL_ALINEADO": "Media", "ZONA_PEATONAL": "Media", "FALLA_ACOPLE": "Media",
             "PUERTA_ABIERTA": "Media", "DANO_VISIBLE": "Baja", "RESTRICCION": "Baja"}
TIPO_CITA = {"INGRESO": "Ingreso", "RETIRO": "Retiro", "TRASLADO_MR": "Traslado a M&R"}
# Incidencias reportadas por los grúeros desde la cabina (guion): (equipo, n.º de movimiento, tipo, vía, texto)
MANUALES = [
    ("EH-01", 31, "FALLA_ACOPLE", "Catálogo", "Falla de acoplamiento: un twistlock no giró al primer intento."),
    ("RS-01", 9, "PUERTA_ABIERTA", "Dictado por voz", "«La puerta derecha del contenedor está abierta, no tiene precinto.»"),
    ("EH-02", 58, "DANO_VISIBLE", "Dictado por voz", "«Veo una abolladura grande en el techo, cerca de la esquina de las puertas.»"),
]
CAMPOS_EVENTO = ("seq", "fecha", "hora", "tipo", "actor", "rol", "canal", "detalle", "hash_prev", "hash")


def sha256(texto: str) -> str:
    return hashlib.sha256(texto.encode("utf-8")).hexdigest()


def canonico(e: dict) -> str:
    """Texto canónico de un evento: es lo que se firma con SHA-256."""
    return "|".join([str(e["seq"]), e["fecha"], e["hora"], e["tipo"], e.get("contenedor") or "", e.get("cita") or "",
                     e["actor"], e["rol"], e.get("equipo") or "", e["canal"], e["detalle"], e.get("desde") or "",
                     e.get("hacia") or "", ",".join(e.get("evidencias") or []), e["hash_prev"]])


def verificar(registro: list[dict]) -> tuple[bool, int | None]:
    """(cadena íntegra, n.º de secuencia del primer evento alterado o None)."""
    prev = GENESIS
    for i, e in enumerate(registro):
        try:
            if e["hash_prev"] != prev or sha256(canonico(e)) != e["hash"]:
                return False, e.get("seq", i + 1)
        except (KeyError, TypeError, AttributeError):
            return False, e.get("seq", i + 1) if isinstance(e, dict) else i + 1
        prev = e["hash"]
    return True, None


def encadenar(registro: list[dict], evento: dict) -> dict:
    """Agrega un evento al registro calculando su secuencia y sus huellas."""
    e = dict(evento)
    e["seq"] = len(registro) + 1
    e["hash_prev"] = registro[-1]["hash"] if registro else GENESIS
    e.setdefault("evidencias", [])
    e["hash"] = sha256(canonico(e))
    registro.append(e)
    return e


def _sello(t: float) -> tuple[str, str]:
    return (FECHA_ANT, hhmmss(t + 1440.0)) if t < 0 else (FECHA, hhmmss(t))


def _persona(rol: str) -> str:
    return f"{PERSONAS[rol]} ({rol})" if rol in PERSONAS else rol


class Motor:
    """Construye el registro encadenado del turno a partir de las citas, el plan y la percepción."""

    def __init__(self, dep: dict, citas: list[dict], plan: list[dict], percepcion: dict, escenario: dict):
        self.dep, self.citas, self.plan, self.per, self.esc = dep, citas, plan, percepcion, escenario
        self.ev: list[tuple[float, int, dict]] = []
        self.incidencias: list[dict] = []
        self.registro: list[dict] = []
        self.sellos: list[dict] = []

    def evento(self, t: float, tipo: str, actor: str, rol: str, canal: str, detalle: str, *, contenedor: str | None = None,
               cita: str | None = None, equipo: str | None = None, desde: str | None = None, hacia: str | None = None,
               evidencias: list[str] | None = None) -> None:
        f, h = _sello(t)
        tt = redondear(t, 3)
        self.ev.append((tt, len(self.ev), {"t": tt, "fecha": f, "hora": h, "tipo": tipo, "contenedor": contenedor, "cita": cita,
                                           "actor": actor, "rol": rol, "equipo": equipo, "canal": canal, "detalle": detalle,
                                           "desde": desde, "hacia": hacia, "evidencias": evidencias or []}))

    def construir(self) -> dict:
        gr = {a["equipo"]: a["gruero"] for a in self.esc["asignacion"]}
        self.evento(-420.0, "LAYOUT_VIGENTE", _persona("Jefe de patio"), "Jefe de patio", "Web",
                    "Layout v2 activo sin cambios: 7 bloques, calles de 22 m (E1).")
        for i, c in enumerate(self.citas):
            ext = c.get("clase") == "EXTERNA"
            obj = c.get("contenedor") or f"booking {c.get('naviera')} {c.get('tipo_iso')}"
            self.evento(-480.0 + i * 1.5, "CITA_REGISTRADA", f"Portal · {c.get('transportista')}" if ext else _persona("Planner"),
                        "Transportista" if ext else "Planner", "Portal web" if ext else "Web",
                        f"{TIPO_CITA.get(c['tipo'], c['tipo'])} · {obj} · ventana {c['ventana']}–{c['ventana_fin']}"
                        + (f" · placa {c.get('placa')}" if ext else ""), contenedor=c.get("contenedor") or None, cita=c["id"])
        self.evento(390.0, "PLAN_CARGADO", _persona("Planner"), "Planner", "Web", f"Plan de posicionamientos cargado: {len(self.citas)} citas.")
        por_cita = {p["cita"]: p for p in self.plan}
        self.evento(405.0, "PLAN_APROBADO", _persona("Jefe de patio"), "Jefe de patio", "Web",
                    "Plan óptimo aprobado (E2) · objetivo: equilibrio sostenible.")
        for c in self.citas:
            if c["tipo"] == "RETIRO" and not c.get("contenedor"):
                p = por_cita.get(c["id"])
                if p and p.get("contenedor"):
                    self.evento(405.0, "CONTENEDOR_ASIGNADO", "Motor de plan", "Sistema", "Sistema",
                                f"Booking {c['naviera']} {c['tipo_iso']}: el plan asigna el contenedor más accesible.",
                                contenedor=p["contenedor"], cita=c["id"])
        for a in self.per["alertas"]:
            if a["tipo"] == "FACE_ID":   # evento de guion: no hay biometría real (ver percepcion.py)
                self.evento(a["t"], "ACCESO_OPERADOR", "Cámara de cabina C8", "Percepción automática", "Grúa", a["mensaje"], equipo=a["equipo"])
        citas = {c["id"]: c for c in self.citas}
        self.movs = self.per["movimientos"]
        k_eq: dict[str, int] = {}
        self.mov_id = []
        for m in self.movs:
            k_eq[m["equipo"]] = k_eq.get(m["equipo"], 0) + 1
            self.mov_id.append(f"MV-{m['equipo']}-{k_eq[m['equipo']]:03d}")
        vistos_gate: set[str] = set()
        for m, mid in zip(self.movs, self.mov_id):
            c = citas.get(m["cita"]) or {}
            ev = [f"{mid}-F{j}" for j in range(1, 7)]
            g = f"{gr.get(m['equipo'])} · {m['equipo']}"
            if c.get("clase") == "EXTERNA" and m["cita"] not in vistos_gate and m["tipo"] in ("CAMION_A_RUMA", "RUMA_A_CAMION"):
                vistos_gate.add(m["cita"])
                trae = m["tipo"] == "CAMION_A_RUMA"
                self.evento(minutos(c["hora_llegada"]) + T_GATE_IN - 0.5, "GATE_IN", _persona("Checker de gate"), "Checker", "Móvil",
                            f"Ingreso autorizado · placa {c.get('placa')} · {c.get('transportista')} · conductor {c.get('conductor')}"
                            + (f" · trae {m['contenedor']}" if trae else " · viene a retirar"),
                            contenedor=m["contenedor"] if trae else None, cita=m["cita"])
            if m["rechazo"]:
                rch = next(a for a in self.per["alertas"] if a["tipo"] == "TOMAR_RECHAZADO" and a["equipo"] == m["equipo"]
                           and abs(a["t"] - m["t_tomar"]) < 0.001)
                self.evento(m["t_tomar"] + 21 / 60.0, "TOMAR_BLOQUEADO", g, "Grúero", "Grúa",
                            f"C1 lee {texto_js(rch['leido'])} en {rch['posicion']}: contenedor fuera de ubicación registrada. Operación bloqueada.",
                            contenedor=m["contenedor"], cita=m["cita"], equipo=m["equipo"], desde=rch["posicion"], evidencias=[f"{mid}-R1"])
                self.evento(m["t_tomar"] + 40 / 60.0, "GEMELO_CORREGIDO", "Motor de percepción", "Sistema", "Sistema",
                            f"Visto por los 8 ojos en {texto_js(rch['real'])}: se intercambian los registros y se toma de la posición real.",
                            contenedor=m["contenedor"], cita=m["cita"], equipo=m["equipo"], desde=rch["posicion"], hacia=rch["real"])
            rem = "Remoción · " if m["tipo"] == "REMOCION" else ""
            self.evento(m["levante"], "TOMAR", g, "Grúero", "Grúa",
                        rem + f"Tomado por el costado desde la calle {'frontal' if m['lado'] == 'FRENTE' else 'posterior'}. "
                        + " ".join(m["val_tomar"][-2:]),
                        contenedor=m["contenedor"], cita=m["cita"], equipo=m["equipo"], desde=m["origen"], evidencias=ev[:4])
            self.evento(m["desenganche"], "DEJAR", g, "Grúero", "Grúa", rem + " ".join(m["val_dejar"][:2]),
                        contenedor=m["contenedor"], cita=m["cita"], equipo=m["equipo"], desde=m["origen"], hacia=m["destino"], evidencias=ev[4:])
            if m["tipo"] == "RUMA_A_CAMION":
                self.evento(m["desenganche"] + T_GATE_OUT, "GATE_OUT", _persona("Checker de gate"), "Checker", "Móvil",
                            f"Salida autorizada · {m['contenedor']} sobre placa {c.get('placa', '')} · contenedor y placa leídos por la cámara de gate.",
                            contenedor=m["contenedor"], cita=m["cita"])
        visto: set[str] = set()
        for l in self.per["lecturas"]:   # una verificación por contenedor y por hora
            if l["resultado"] != "CONFIRMADO":
                continue
            k = f"{l['contenedor']}|{int(l['t'] // 60)}"
            if k in visto:
                continue
            visto.add(k)
            self.evento(l["t"], "VERIFICACION", f"Grúa {l['equipo']} · {l['camara']}", "Percepción automática", "Grúa",
                        f"Código leído y confirmado en su posición (confianza {int(l['confianza'] * 100 + 0.5)} %).",
                        contenedor=l["contenedor"], equipo=l["equipo"], desde=l["posicion"])
        cand: list[tuple[float, int, tuple]] = []
        for a in self.per["alertas"]:
            if a["tipo"] in TIPOS_INCIDENCIA:
                cand.append((a["t"], len(cand), (a["t"], a["tipo"], "Automática · 8 ojos", a["equipo"], a["contenedor"], a["posicion"],
                                                 a["mensaje"], a["notificar"], a["canal"], None)))
        movs_eq: dict[str, list[int]] = {}
        for i, m in enumerate(self.movs):
            movs_eq.setdefault(m["equipo"], []).append(i)
        for eq, n, tipo, via, texto in MANUALES:
            if len(movs_eq.get(eq, [])) < n:
                continue
            m = self.movs[movs_eq[eq][n - 1]]
            pos = m["origen"] if not m["origen"].startswith("Camión") else m["destino"]
            cand.append((m["t_tomar"] + 0.4, len(cand), (m["t_tomar"] + 0.4, tipo, f"Grúero · {via}", eq, m["contenedor"], pos, texto,
                                                         ["Jefe de patio"] + (["Planner"] if tipo == "DANO_VISIBLE" else []), "WhatsApp", gr.get(eq))))
        cand.sort(key=lambda x: (x[0], x[1]))
        for _, _, a in cand:
            self.incidencia(*a)
        self.ev.sort(key=lambda x: (x[0], x[1]))
        prev = GENESIS
        for i, (_, _, e) in enumerate(self.ev):
            e["seq"], e["hash_prev"] = i + 1, prev
            e["hash"] = prev = sha256(canonico(e))
            self.registro.append(e)
        for h in range(7, 16):   # sellos horarios: huella vigente al inicio de cada hora
            ult = [e for e in self.registro if e["t"] < h * 60.0]
            if ult:
                self.sellos.append({"hora": f"{h:02d}:00", "seq": ult[-1]["seq"], "hash": ult[-1]["hash"], "eventos": len(ult)})
        return self.resultado()

    def incidencia(self, t: float, tipo: str, origen: str, equipo: str, cont: str | None, pos: str | None, texto: str,
                   notificar: list[str], canal: str, reporta: str | None) -> None:
        iid = f"INC-{len(self.incidencias) + 1:03d}"
        rol, dt, estado, res = RESPUESTA[tipo]
        notifs = []
        for j, dest in enumerate(notificar):
            tn = t + 0.15 + 0.05 * j
            d = _persona(dest)
            if azar(f"{iid}|{dest}") < 0.12:   # falla simulada del canal: se reintenta a los 2 minutos
                notifs.append({"t": redondear(tn, 3), "hora": hhmmss(tn), "destinatario": d, "canal": canal, "estado": "Fallido"})
                tn += 2.0
                notifs.append({"t": redondear(tn, 3), "hora": hhmmss(tn), "destinatario": d, "canal": canal, "estado": "Reintento enviado"})
            else:
                notifs.append({"t": redondear(tn, 3), "hora": hhmmss(tn), "destinatario": d, "canal": canal, "estado": "Enviado"})
        tc = None if dt is None else t + dt
        self.incidencias.append({
            "id": iid, "tipo": tipo, "nombre": NOMBRE_TIPO[tipo], "origen": origen, "prioridad": PRIORIDAD[tipo], "t": redondear(t, 3),
            "hora": hhmmss(t), "equipo": equipo, "contenedor": cont, "posicion": pos, "descripcion": texto, "reporta": reporta or "Sistema",
            "responsable": _persona(rol) if rol != "Sistema" else "Sistema", "estado": estado, "resolucion": res,
            "t_cierre": None if tc is None else redondear(tc, 3), "hora_cierre": None if tc is None else hhmmss(tc),
            "min_cierre": None if dt is None else redondear(dt, 1), "notificaciones": notifs})
        self.evento(t, "INCIDENCIA", f"{reporta} · {equipo}" if reporta else f"Motor de percepción · {equipo}",
                    "Grúero" if reporta else "Sistema", "Grúa" if reporta else "Sistema", f"{iid} · {NOMBRE_TIPO[tipo]}: {texto}",
                    contenedor=cont, equipo=equipo, desde=pos)
        if tc is not None and rol != "Sistema":
            self.evento(tc, "INCIDENCIA_CIERRE", _persona(rol), rol, "Web", f"{iid} · {estado}: {res}", contenedor=cont, desde=pos)

    def resultado(self) -> dict:
        cont: dict[str, list[int]] = {}
        for e in self.registro:
            if e["contenedor"]:
                cont.setdefault(e["contenedor"], []).append(e["seq"])
        movidos = sorted({m["contenedor"] for m in self.movs})
        completos = 0
        for c in movidos:
            tipos = {self.registro[s - 1]["tipo"] for s in cont.get(c, [])}
            ms = [m for m in self.movs if m["contenedor"] == c]
            entra, sale = any(m["tipo"] == "CAMION_A_RUMA" for m in ms), any(m["tipo"] == "RUMA_A_CAMION" for m in ms)
            if "TOMAR" in tipos and "DEJAR" in tipos and (not entra or "GATE_IN" in tipos) and (not sale or "GATE_OUT" in tipos):
                completos += 1
        ok, roto = verificar(self.registro)
        inc = self.incidencias
        cerr = [i for i in inc if i["min_cierre"] is not None]
        notif = [n for i in inc for n in i["notificaciones"]]
        kpi = {
            "eventos": len(self.registro), "contenedores_trazados": len(cont), "contenedores_movidos": len(movidos),
            "trazabilidad_completa_pct": redondear(100.0 * completos / max(1, len(movidos)), 1), "movimientos": len(self.movs),
            "movimientos_con_evidencia_pct": 100.0, "fotos_evidencia": 6 * len(self.movs),
            "verificaciones": sum(1 for e in self.registro if e["tipo"] == "VERIFICACION"), "incidencias": len(inc),
            "incidencias_abiertas": sum(1 for i in inc if i["estado"] == "En investigación"),
            "incidencias_programadas": sum(1 for i in inc if i["estado"] == "Programada"),
            "incidencias_resueltas": sum(1 for i in inc if i["estado"] == "Resuelta"),
            "incidencias_grueros": sum(1 for i in inc if i["origen"].startswith("Grúero")),
            "cierre_prom_min": redondear(sum(i["min_cierre"] for i in cerr) / max(1, len(cerr)), 1), "notificaciones": len(notif),
            "notificaciones_fallidas": sum(1 for n in notif if n["estado"] == "Fallido"), "cadena_integra": ok, "primer_evento_alterado": roto,
        }
        return {"kpi": kpi, "registro": self.registro, "incidencias": inc, "sellos": self.sellos, "por_contenedor": cont,
                "movimientos": [{"id": mid, "cita": m["cita"], "equipo": m["equipo"], "contenedor": m["contenedor"], "tipo": m["tipo"]}
                                for m, mid in zip(self.movs, self.mov_id)],
                "basc": self.basc(kpi)}

    def basc(self, k: dict) -> list[dict]:
        """Matriz de controles de seguridad de la cadena de suministro (estilo BASC) con la evidencia del turno simulado."""
        inc = self.incidencias

        def f(tipo: str) -> list[dict]:
            return [i for i in inc if i["tipo"] == tipo]

        fal = f("FALTANTE")
        acc = sum(1 for e in self.registro if e["tipo"] == "ACCESO_OPERADOR")
        return [
            {"control": "Integridad del registro de operaciones", "requisito": "Registros protegidos contra modificación no autorizada",
             "evidencia": f"{k['eventos']} eventos encadenados con SHA-256; {len(self.sellos)} sellos horarios",
             "estado": "Cumple" if k["cadena_integra"] else "No cumple"},
            {"control": "Trazabilidad de la unidad de carga", "requisito": "Cada contenedor movido con ingreso, ubicación y salida registrados",
             "evidencia": f"{a_fijo(k['trazabilidad_completa_pct'], 1)} % de {k['contenedores_movidos']} contenedores con cadena completa",
             "estado": "Cumple" if k["trazabilidad_completa_pct"] >= 100 else "Observación"},
            {"control": "Evidencia de cada movimiento", "requisito": "Registro fotográfico asociado a cada manipulación",
             "evidencia": f"{k['movimientos']} ciclos Tomar–Dejar con 6 fotos cada uno ({k['fotos_evidencia']} fotos)", "estado": "Cumple"},
            {"control": "Control de acceso a equipos", "requisito": "Solo operadores autorizados operan las grúas",
             "evidencia": f"Verificación de operador simulada en {acc}/{acc} equipos al inicio del turno (sin cámara ni biometría)", "estado": "Cumple"},
            {"control": "Inventario y detección de faltantes", "requisito": "Conciliación del inventario y reporte de faltantes",
             "evidencia": f"Inventario verificado por oportunidad; {len(fal)} faltante(s) escalado(s) a Seguridad patrimonial",
             "estado": "Hallazgo abierto" if any(i["estado"] == "En investigación" for i in fal) else "Cumple"},
            {"control": "Contenedores no declarados", "requisito": "Toda unidad en patio con ingreso documentado",
             "evidencia": f"{len(f('NO_REGISTRADO'))} detectado(s) por las cámaras y regularizado(s) por Documentación", "estado": "Cumple"},
            {"control": "Gestión de incidentes", "requisito": "Incidentes notificados, con responsable y cierre",
             "evidencia": f"{k['incidencias']} incidencias; cierre promedio {a_fijo(k['cierre_prom_min'], 1)} min; "
                          f"{k['notificaciones_fallidas']} notificación(es) fallida(s) reintentada(s)", "estado": "Cumple"},
            {"control": "Seguridad del personal", "requisito": "Control de fatiga y de zonas peatonales",
             "evidencia": f"{len(f('FATIGA'))} alerta(s) de somnolencia simulada(s) atendida(s); {len(f('ZONA_PEATONAL'))} ingreso(s) a zona peatonal", "estado": "Cumple"},
            {"control": "Integridad de la unidad (puertas y daños)", "requisito": "Revisión de puertas, precintos y daños en la manipulación",
             "evidencia": f"{len(f('PUERTA_ABIERTA'))} puerta abierta reportada desde cabina y cerrada; "
                          f"{len(f('DANO_VISIBLE')) + len(f('RESTRICCION'))} contenedores con daño derivados a M&R", "estado": "Cumple"},
        ]
