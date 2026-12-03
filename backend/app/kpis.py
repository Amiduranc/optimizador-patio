"""Reportes y KPI (E5, DERCAS P.20): los 14 indicadores del turno con semáforo, detalle e histórico.

Los valores del día se calculan con lo ocurrido en la simulación (plan, percepción, trazabilidad). El
histórico de 30 días y los meses anteriores NO son mediciones: son una serie sintética de referencia
(DATOS_SINTETICOS) que converge al valor del día, solo para mostrar tendencias en el tablero.

Complementa a ``metricas.py`` (bitácora CSV de evidencias del prototipo): aquí se calculan indicadores de
gestión del patio. Misma lógica que frontend/js/motores/kpis.js; tests/test_kpis.py verifica la paridad.
"""
from __future__ import annotations

from datetime import date, timedelta

from backend.app.dercas import capacidad
from backend.app.utiles import azar, redondear

FECHA = "2026-12-02"                         # día simulado (DATOS_SINTETICOS)
TARIFA_HORA = {"EH": 95.0, "RS": 140.0}      # S/ por hora-máquina (supuesto configurable)
MESES = ["2026-09", "2026-10", "2026-11", "2026-12"]
# Historial ficticio de cambios del layout (fecha, usuario, cambio)
CAMBIOS_LAYOUT = [
    ("2026-09-04", "J. Valdiviezo", "Edición de bloque PB: 6 → 5 rumas por calle"), ("2026-09-22", "J. Valdiviezo", "Zona de lavado reubicada"),
    ("2026-10-03", "M. Ruiz", "Creación de bloque PG (dañados – espera de reparación)"), ("2026-10-03", "J. Valdiviezo", "Activación del layout v1.3"),
    ("2026-10-15", "M. Ruiz", "Edición de bloque PE: tomas reefer 24 → 30"), ("2026-10-21", "J. Valdiviezo", "Zona de aforo ampliada"),
    ("2026-10-29", "M. Ruiz", "Altura máxima PD: 5 → 4 niveles (llenos)"),
    ("2026-11-05", "J. Valdiviezo", "Rediseño v2: calles a lo largo del contenedor"), ("2026-11-05", "M. Ruiz", "Creación de bloques PA, PB, PC (centrales, 8 de fondo)"),
    ("2026-11-05", "M. Ruiz", "Creación de bloques PE, PF (pared, 4 de fondo)"), ("2026-11-06", "J. Valdiviezo", "Eliminación de bloques del layout v1"),
    ("2026-11-06", "J. Valdiviezo", "Distribución y registro final del layout v2"), ("2026-11-07", "J. Valdiviezo", "Activación del layout v2"),
    ("2026-11-12", "M. Ruiz", "Edición de bloque PF: 8 → 9 rumas (20')"), ("2026-11-20", "M. Ruiz", "Zona PTI: 18 → 19.5 m de fondo"),
    ("2026-11-28", "J. Valdiviezo", "Calles: separación entre rumas 1.0 → 1.2 m"),
    ("2026-12-01", "M. Ruiz", "Edición de bloque PG: acceso solo por calle frontal"),
]
# (clave, nombre, categoría, unidad, fórmula, nota, frecuencia, sentido, umbral verde, umbral amarillo)
DEF = [
    ("precision", "Precisión de posicionamiento", "Calidad", "%", "(Correctas al primer intento / Total dejadas) × 100", "Reduce re-movimientos y errores operativos.", "Diaria", "max", 98.0, 95.0),
    ("exactitud", "Exactitud inventario físico vs sistema", "Calidad", "%", "(Contenedores correctos / Total verificados) × 100", "Garantiza confiabilidad del layout digital.", "Diaria / semanal", "max", 99.5, 98.5),
    ("ocupacion", "Nivel de ocupación del patio", "Gestión digital del layout", "%", "(Posiciones ocupadas / Total posiciones) × 100", "Control estratégico de capacidad.", "En línea / histórico diario", "min", 75.0, 88.0),
    ("reflejados", "% movimientos reflejados en tiempo real", "Gestión digital del layout", "%", "(Mov. reflejados correctamente / Mov. ejecutados) × 100", "Mide confiabilidad del layout digital.", "Diaria", "max", 99.0, 97.0),
    ("actualizacion", "Tiempo promedio de actualización del layout", "Gestión digital del layout", "s", "Hora de actualización – hora del movimiento", "Mide sincronización físico-digital (unidad: segundos).", "Diaria", "min", 10.0, 60.0),
    ("cambios_layout", "Trazabilidad de cambios en layout", "Gestión digital del layout", "cambios", "Cambios ejecutados en el layout", "Nivel de control estructural.", "Mensual", "info", 0.0, 0.0),
    ("costo_mov", "Costo por movimiento de equipo", "Estratégicos", "S/", "Costo operativo total / N.º movimientos", "Controla eficiencia financiera operativa (tarifa por hora-máquina configurable).", "Mensual", "min", 7.0, 9.0),
    ("permanencia", "Tiempo promedio de permanencia del contenedor", "Estratégicos", "días", "Fecha de salida – fecha de ingreso", "Mide rotación y uso eficiente del patio.", "Mensual", "min", 45.0, 60.0),
    ("throughput", "Movimientos por hora (throughput)", "Operativos", "mov/h", "Movimientos completos / hora", "Mide productividad global del patio.", "Diaria", "max", 28.0, 22.0),
    ("ciclo", "Tiempo promedio de ciclo completo", "Operativos", "min", "Hora dejar – hora tomar", "Evalúa eficiencia integral del traslado.", "Diaria", "min", 3.0, 4.0),
    ("utilizacion", "% utilización sobre demanda", "Operativos", "%", "Posiciones ocupadas / posiciones libres", "Estado de utilización del depot (100 % = tantas ocupadas como libres).", "En línea / histórico diario", "min", 150.0, 300.0),
    ("cumplimiento_plan", "Eficiencia de cumplimiento del plan de movimientos", "Optimización y gestión", "%", "(Mov. ejecutados según plan / planificados) × 100", "Mide disciplina frente a planificación.", "Diaria / semanal", "max", 98.0, 95.0),
    ("citas_modificadas", "% citas modificadas / citas registradas", "Optimización y gestión", "%", "(Citas movidas / citas registradas) × 100", "Evalúa calidad del motor de optimización.", "Mensual", "min", 15.0, 30.0),
    ("alertas", "Alertas generadas por incidencias", "Safety y security", "alertas", "Contador de alertas por incidencias (personas y operación)", "Cantidad de alertas generadas por incidencias operativas.", "Diaria / semanal", "min", 30.0, 60.0),
]
SEGURIDAD = {"FATIGA", "ZONA_PEATONAL", "FALLA_ACOPLE", "PUERTA_ABIERTA", "FALTANTE"}
RANGOS_PERMANENCIA = [("0–15 d", 0, 15), ("16–30 d", 16, 30), ("31–45 d", 31, 45), ("46–60 d", 46, 60), ("> 60 d", 61, 10 ** 6)]


def dias_entre(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def fecha_mas(f: str, n: int) -> str:
    return (date.fromisoformat(f) + timedelta(days=n)).isoformat()


def semaforo(sentido: str, verde: float, amarillo: float, v: float | None) -> str:
    """'verde' | 'amarillo' | 'rojo' según el sentido del indicador ('max' = más es mejor; 'min' = menos es mejor)."""
    if sentido == "info" or v is None:
        return "info"
    if sentido == "max":
        return "verde" if v >= verde else "amarillo" if v >= amarillo else "rojo"
    return "verde" if v <= verde else "amarillo" if v <= amarillo else "rojo"


class Indicadores:
    def __init__(self, dep: dict, gemelo: list[dict], fisico0: list[dict], citas: list[dict], planes: dict, percepcion: dict,
                 trazabilidad: dict, metas: dict | None = None, tarifas: dict | None = None):
        self.dep, self.gem, self.fis0, self.citas = dep, gemelo, fisico0, citas
        self.pr, self.per, self.tz = planes, percepcion, trazabilidad
        self.defs = [list(d) for d in DEF]
        for d in self.defs:
            if metas and metas.get(d[0]):
                d[8], d[9] = metas[d[0]][0], metas[d[0]][1]
        self.tarifa = {**TARIFA_HORA, **(tarifas or {})}

    def capacidad(self) -> int:
        return capacidad(self.dep)

    def ocupadas_en(self, t: float) -> int:
        """Posiciones ocupadas en el patio físico en el minuto t."""
        n = len(self.fis0)
        for m in self.per["movimientos"]:
            if m["tipo"] == "CAMION_A_RUMA" and m["desenganche"] <= t:
                n += 1
            if m["tipo"] == "RUMA_A_CAMION" and m["levante"] <= t:
                n -= 1
        return n

    def costo(self, politica: str) -> tuple[float, int]:
        """(costo de horas-máquina en S/, movimientos) del plan de una política."""
        horas: dict[str, float] = {}
        for p in self.pr[politica]["plan"]:
            if p["estado"] != "PLANIFICADA":
                continue
            tipo = "RS" if p["equipo"].startswith("RS") else "EH"
            horas[tipo] = horas.get(tipo, 0.0) + (p["fin"] - p["inicio"]) / 60.0
        total = 0.0
        for k in ("EH", "RS"):
            total += horas.get(k, 0.0) * self.tarifa[k]
        return total, self.pr[politica]["kpi"]["movimientos"]

    def del_dia(self) -> tuple[dict, dict]:
        movs, lect, inc, al = self.per["movimientos"], self.per["lecturas"], self.tz["incidencias"], self.per["alertas"]
        cap, ocup_fin = self.capacidad(), self.ocupadas_en(15 * 60.0)
        dejadas = [m for m in movs if not m["destino"].startswith("Camión")]
        ocupado = sum(1 for a in al if a["tipo"] == "DESTINO_OCUPADO")
        rech = sum(1 for m in movs if m.get("rechazo"))
        verif: set[str] = set()
        malos: set[str] = set()
        for l in lect:
            verif.add(l["contenedor"])
            if l["resultado"] != "CONFIRMADO":
                malos.add(l["contenedor"])
        for a in al:
            if a["tipo"] == "FALTANTE":
                verif.add(a["contenedor"])
                malos.add(a["contenedor"])
        # latencia sintética de actualización del gemelo (1.5–5.5 s), determinista por movimiento
        lat = [1.5 + 4.0 * azar(f"lat|{m['equipo']}|{float(m['t_tomar'])}") for m in movs]
        ret = [m for m in movs if m["tipo"] == "RUMA_A_CAMION"]
        fi = {c["contenedor"]: c["fecha_ingreso"] for c in self.gem}
        perm = [dias_entre(fi[m["contenedor"]], FECHA) for m in ret if m["contenedor"] in fi]
        t0, t1 = 7 * 60.0, max(m["desenganche"] for m in movs)
        plan_opt = self.pr["optimizado"]["plan"]
        planif = sum(len(p["movs"]) for p in plan_opt if p["estado"] == "PLANIFICADA")
        modif = sum(1 for p in plan_opt if p.get("fuera_ventana"))
        costo_t, movs_c = self.costo("optimizado")
        mes_cambios = sum(1 for c in CAMBIOS_LAYOUT if c[0][:7] == FECHA[:7])
        eqs = sorted({m["equipo"] for m in movs})
        ciclos = [m["desenganche"] - m["t_tomar"] for m in movs]
        v = {
            "precision": redondear(100.0 * (len(dejadas) - ocupado) / max(1, len(dejadas)), 1),
            "exactitud": redondear(100.0 * (len(verif) - len(malos)) / max(1, len(verif)), 2),
            "ocupacion": redondear(100.0 * ocup_fin / cap, 1),
            "reflejados": redondear(100.0 * (len(movs) - rech) / max(1, len(movs)), 1),
            "actualizacion": redondear(_suma(lat) / max(1, len(lat)), 1),
            "cambios_layout": mes_cambios,
            "costo_mov": redondear(costo_t / max(1, movs_c), 2),
            "permanencia": redondear(_suma(perm) / max(1, len(perm)), 1),
            "throughput": redondear(len(movs) / ((t1 - t0) / 60.0), 1),
            "ciclo": redondear(_suma(ciclos) / max(1, len(movs)), 2),
            "utilizacion": redondear(100.0 * ocup_fin / max(1, cap - ocup_fin), 1),
            "cumplimiento_plan": redondear(100.0 * (planif - rech - ocupado) / max(1.0, planif), 1),
            "citas_modificadas": redondear(100.0 * modif / max(1, len(self.citas)), 1),
            "alertas": len(inc),
        }
        ct, mt = self.costo("tradicional")
        horas = range(7, 16)
        det = {
            "precision": {"dejadas": len(dejadas), "corregidas_al_dejar": ocupado},
            "exactitud": {"verificados": len(verif), "con_diferencia": len(malos)},
            "ocupacion": {"ocupadas": ocup_fin, "capacidad": cap,
                          "por_hora": [{"hora": f"{h:02d}:00", "ocupadas": self.ocupadas_en(h * 60.0),
                                        "pct": redondear(100.0 * self.ocupadas_en(h * 60.0) / cap, 1)} for h in horas],
                          "por_bloque": self.por_bloque()},
            "reflejados": {"ejecutados": len(movs), "con_correccion": rech},
            "actualizacion": {"min_s": redondear(min(lat), 1), "max_s": redondear(max(lat), 1), "referencia_manual_min": 12.0},
            "cambios_layout": {"por_mes": [{"mes": m, "cambios": sum(1 for c in CAMBIOS_LAYOUT if c[0][:7] == m)} for m in MESES],
                               "detalle": [list(c) for c in CAMBIOS_LAYOUT]},
            "costo_mov": {"costo_total": redondear(costo_t, 2), "movimientos": movs_c,
                          "por_cita": redondear(costo_t / max(1, len(self.citas)), 2),
                          "por_cita_tradicional": redondear(ct / max(1, len(self.citas)), 2),
                          "tradicional": redondear(ct / max(1, mt), 2), "costo_tradicional": redondear(ct, 2), "mov_tradicional": mt,
                          "tarifa_eh": self.tarifa["EH"], "tarifa_rs": self.tarifa["RS"]},
            "permanencia": {"retiros": len(perm), "max": max(perm) if perm else 0, "min": min(perm) if perm else 0,
                            "rangos": [{"rango": r, "n": sum(1 for x in perm if a <= x <= b)} for r, a, b in RANGOS_PERMANENCIA]},
            "throughput": {"por_hora": [{"hora": f"{h:02d}:00", "mov": sum(1 for m in movs if h * 60.0 <= m["desenganche"] < (h + 1) * 60.0)} for h in horas],
                           "por_equipo": [{"equipo": e, "mov": sum(1 for m in movs if m["equipo"] == e)} for e in eqs]},
            "ciclo": {"por_equipo": [{"equipo": e, "min": redondear(_suma([m["desenganche"] - m["t_tomar"] for m in movs if m["equipo"] == e])
                                                                    / max(1, sum(1 for m in movs if m["equipo"] == e)), 2)} for e in eqs]},
            "utilizacion": {"ocupadas": ocup_fin, "libres": cap - ocup_fin},
            "cumplimiento_plan": {"planificados": int(planif), "desviaciones": rech + ocupado},
            "citas_modificadas": {"registradas": len(self.citas), "movidas": modif,
                                  "movidas_tradicional": sum(1 for p in self.pr["tradicional"]["plan"] if p.get("fuera_ventana")),
                                  "urgentes_priorizadas": sum(1 for c in self.citas if c.get("prioridad") == "Urgente")},
            "alertas": {"por_tipo": self.alertas_por_tipo(), "personas": sum(1 for i in inc if i["tipo"] in SEGURIDAD),
                        "avisos": sum(len(i["notificaciones"]) for i in inc)},
        }
        return v, det

    def por_bloque(self) -> list[dict]:
        n: dict[str, int] = {}
        for c in self.fis0:
            n[c["ruma"][:2]] = n.get(c["ruma"][:2], 0) + 1
        corte = 15 * 60.0
        for m in self.per["movimientos"]:
            if not m["origen"].startswith("Camión") and m["levante"] <= corte:
                n[m["origen"][:2]] = n.get(m["origen"][:2], 0) - 1
            if not m["destino"].startswith("Camión") and m["desenganche"] <= corte:
                n[m["destino"][:2]] = n.get(m["destino"][:2], 0) + 1
        out = []
        for b in self.dep["bloques"]:
            cap, o = b["filas"] * len(b["columnas"]) * b["niveles_max"], n.get(b["codigo"], 0)
            out.append({"bloque": b["codigo"], "uso": b.get("uso"), "ocupadas": o, "capacidad": cap, "pct": redondear(100.0 * o / cap, 1)})
        return out

    def alertas_por_tipo(self) -> list[dict]:
        c: dict[str, int] = {}
        for i in self.tz["incidencias"]:
            c[i["nombre"]] = c.get(i["nombre"], 0) + 1
        return [{"tipo": k, "n": c[k]} for k in sorted(c, key=lambda k: (-c[k], k))]

    def historia(self, hoy: dict) -> tuple[dict, dict]:
        """Serie sintética de 30 días que converge al valor de hoy (referencia visual, no medición)."""
        inicio = {"precision": 93.0, "exactitud": 96.0, "ocupacion": hoy["ocupacion"], "reflejados": 94.0, "actualizacion": 40.0,
                  "costo_mov": 9.6, "permanencia": hoy["permanencia"] + 6.0, "throughput": 19.0, "ciclo": 3.9,
                  "utilizacion": hoy["utilizacion"], "cumplimiento_plan": 91.0, "citas_modificadas": 52.0, "alertas": hoy["alertas"] + 14.0}
        ruido = {"precision": .8, "exactitud": .25, "ocupacion": 2.5, "reflejados": .5, "actualizacion": 1.2, "costo_mov": .25,
                 "permanencia": 1.5, "throughput": 1.2, "ciclo": .12, "utilizacion": 12.0, "cumplimiento_plan": .8,
                 "citas_modificadas": 3.0, "alertas": 3.0}
        dec = {"precision": 1, "exactitud": 2, "ocupacion": 1, "reflejados": 1, "actualizacion": 1, "costo_mov": 2, "permanencia": 1,
               "throughput": 1, "ciclo": 2, "utilizacion": 1, "cumplimiento_plan": 1, "citas_modificadas": 1, "alertas": 0}
        tope = {"precision": 100.0, "exactitud": 100.0, "reflejados": 100.0, "cumplimiento_plan": 100.0}
        serie = {}
        for k in inicio:
            pts = []
            for i in range(30):
                f = fecha_mas(FECHA, i - 29)
                if i == 29:
                    v = hoy[k]
                else:
                    u = 1.0 / (1.0 + i / 5.0)
                    v = hoy[k] + (inicio[k] - hoy[k]) * u + ruido[k] * (2.0 * azar(f"{k}|{f}") - 1.0)
                    v = redondear(min(v, tope.get(k, 1e9)), dec[k])
                    if k == "alertas":
                        v = max(0.0, v)
                pts.append({"fecha": f, "v": v})
            serie[k] = pts
        base = {"costo_mov": [10.4, 10.1, 8.7], "permanencia": [hoy["permanencia"] + 9.0, hoy["permanencia"] + 7.5, hoy["permanencia"] + 3.0],
                "citas_modificadas": [61.0, 58.0, 41.0]}
        mensual = {}
        for k in ("costo_mov", "permanencia", "citas_modificadas", "cambios_layout"):
            mensual[k] = [{"mes": m, "v": sum(1 for c in CAMBIOS_LAYOUT if c[0][:7] == m) if k == "cambios_layout"
                           else redondear(base[k][j], 2 if k == "costo_mov" else 1) if j < 3 else hoy[k]} for j, m in enumerate(MESES)]
        return serie, mensual

    def calcular(self) -> dict:
        v, det = self.del_dia()
        serie, mensual = self.historia(v)
        return {"fecha": FECHA,
                "indicadores": [{"clave": d[0], "nombre": d[1], "categoria": d[2], "unidad": d[3], "formula": d[4], "nota": d[5],
                                 "frecuencia": d[6], "sentido": d[7], "verde": d[8], "amarillo": d[9], "valor": v[d[0]],
                                 "semaforo": semaforo(d[7], d[8], d[9], v[d[0]]), "detalle": det[d[0]],
                                 "serie": serie.get(d[0], []), "mensual": mensual.get(d[0], [])} for d in self.defs],
                "auditoria": self.auditoria()}

    def auditoria(self) -> list[dict]:
        """Bitácora (de guion) de la generación de reportes del día simulado."""
        reg = (len(self.per["movimientos"]) + len(self.per["lecturas"]) + len(self.tz["registro"]) + len(self.citas) + len(self.gem))
        return [
            {"hora": "06:00:00", "usuario": "R. Castillo (Gerente)", "accion": "Conexión a Generación y análisis de reportes", "resultado": "Conexión exitosa a la fuente de datos", "registros": None},
            {"hora": "06:00:12", "usuario": "R. Castillo (Gerente)", "accion": "Configuración de refresco: cada 15 min + corte 15:00", "resultado": "Refresco automático configurado correctamente", "registros": None},
            {"hora": "15:00:00", "usuario": "Sistema", "accion": "Corte del patio: listado de contenedores y ubicaciones", "resultado": "Corte almacenado (.xlsx)", "registros": self.ocupadas_en(900.0)},
            {"hora": "15:00:05", "usuario": "Sistema", "accion": "Refresco programado del dashboard", "resultado": "Dashboard actualizado correctamente", "registros": reg},
            {"hora": "15:12:40", "usuario": "J. Valdiviezo (Jefe de patio)", "accion": "Consulta del dashboard · filtro bloque PB", "resultado": "Dashboard actualizado correctamente", "registros": reg},
        ]


def _suma(valores) -> float:
    """Suma secuencial en coma flotante (mismo orden de acumulación que el motor del navegador)."""
    t = 0.0
    for x in valores:
        t += x
    return t
