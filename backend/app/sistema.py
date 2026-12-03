"""Sistema integrado: semilla de datos, turno del día calculado en el servidor y respaldo de estado.

Une los motores nuevos (plan → percepción → trazabilidad → KPI) en una sola corrida reproducible sobre la
semilla ``backend/datos/semilla_sistema.json`` (DATOS_SINTETICOS). La interfaz ejecuta los mismos motores en
JavaScript para la simulación en vivo; este módulo es la contraparte del servidor: sirve la semilla, recalcula
el turno de forma independiente y verifica cadenas de eventos generadas en el navegador.
"""
from __future__ import annotations

import json
import threading
import time
from functools import lru_cache
from pathlib import Path

from backend.app import VERSION, citas, kpis, motor_plan, percepcion, trazabilidad
from backend.app.metricas import ahora_iso
from backend.app.patio import MARCA_SINTETICA, calcular_checksum

RUTA_SEMILLA = Path(__file__).resolve().parents[1] / "datos" / "semilla_sistema.json"
LIMITE_RESPALDO_BYTES = 8 * 1024 * 1024
_candado = threading.Lock()
_turno_base: dict | None = None
_respaldo: dict | None = None


@lru_cache(maxsize=1)
def texto_semilla() -> str:
    return RUTA_SEMILLA.read_text(encoding="utf-8")


@lru_cache(maxsize=1)
def semilla() -> dict:
    """Datos iniciales del depósito de demostración. No modificar el objeto devuelto."""
    return json.loads(texto_semilla())


def semilla_js() -> str:
    """La semilla como script del navegador (la interfaz la carga con una etiqueta <script>)."""
    return f"window.SEMILLA_SISTEMA = {texto_semilla()};\n"


def contexto_citas() -> dict:
    s = semilla()
    return citas.contexto(s["citas"]["ventanas"], s["citas"]["cupo_por_ventana"], s["citas"]["citas"], s["gemelo"]["contenedores"])


def calcular_turno(parametros: dict | None = None) -> dict:
    """Corre el día completo en el servidor: plan (tradicional y optimizado), percepción, trazabilidad y KPI."""
    s = semilla()
    dep, gem, fis, cts, esc = s["deposito"], s["gemelo"]["contenedores"], s["fisico"]["contenedores"], s["citas"]["citas"], s["escenario"]
    par = {**s["parametros"], **(parametros or {})}
    ms: dict[str, float] = {}

    def medir(nombre: str, t0: float) -> None:
        ms[nombre] = round((time.perf_counter() - t0) * 1000, 1)

    t = time.perf_counter()
    tradicional, optimizado = motor_plan.comparar(dep, gem, cts, par)
    medir("plan", t)
    t = time.perf_counter()
    per = percepcion.Motor(dep, gem, fis, optimizado["plan"], cts, esc["asignacion"], esc["inicio_equipos"]).simular()
    medir("percepcion", t)
    t = time.perf_counter()
    tz = trazabilidad.Motor(dep, cts, optimizado["plan"], per, esc).construir()
    medir("trazabilidad", t)
    t = time.perf_counter()
    planes = {"tradicional": {"plan": tradicional["plan"], "kpi": tradicional["kpi"]},
              "optimizado": {"plan": optimizado["plan"], "kpi": optimizado["kpi"]}}
    ind = kpis.Indicadores(dep, gem, fis, cts, planes, per, tz).calcular()
    medir("kpis", t)
    ms["total"] = round(sum(ms.values()), 1)
    return {"parametros": par, "plan": planes, "percepcion": per, "trazabilidad": tz, "kpis": ind, "duracion_ms": ms}


def turno() -> dict:
    """Turno con los parámetros de la semilla; se calcula una vez y queda en memoria."""
    global _turno_base
    with _candado:
        if _turno_base is None:
            _turno_base = calcular_turno()
        return _turno_base


def mejoras(tradicional: dict, optimizado: dict) -> dict:
    """Mejora porcentual del plan optimizado frente al tradicional (estimación en simulación con datos sintéticos)."""
    m = {k: motor_plan.mejora_pct(tradicional[k], optimizado[k])
         for k in ("remociones", "remociones_fondo", "movimientos", "metros", "horas_maquina", "ttt_prom")}
    m["cumplimiento_ttt_puntos"] = round(optimizado["cumplimiento_ttt"] - tradicional["cumplimiento_ttt"], 1)
    return m


def resumen_turno(t: dict | None = None) -> dict:
    """Vista compacta del turno para el tablero del servidor y para las evidencias."""
    t = t or turno()
    tr, op = t["plan"]["tradicional"]["kpi"], t["plan"]["optimizado"]["kpi"]
    tz = t["trazabilidad"]
    return {
        "origen_datos": MARCA_SINTETICA, "nota": "Estimación en simulación con datos sintéticos.", "version": VERSION,
        "fecha_simulada": kpis.FECHA, "parametros": t["parametros"],
        "plan": {"tradicional": tr, "optimizado": op, "mejora_pct": mejoras(tr, op)},
        "percepcion": t["percepcion"]["kpi"],
        "trazabilidad": {**tz["kpi"], "ultimo_hash": tz["registro"][-1]["hash"] if tz["registro"] else None, "sellos": len(tz["sellos"])},
        "kpis": [{k: i[k] for k in ("clave", "nombre", "categoria", "unidad", "valor", "semaforo", "verde", "amarillo", "sentido")}
                 for i in t["kpis"]["indicadores"]],
        "duracion_ms": t["duracion_ms"],
    }


# ---------------- respaldo del estado de la interfaz (en memoria; se pierde al reiniciar el servidor) ----------------
def guardar_respaldo(estado: dict) -> dict:
    global _respaldo
    cuerpo = json.dumps(estado, ensure_ascii=False, separators=(",", ":"))
    if len(cuerpo.encode("utf-8")) > LIMITE_RESPALDO_BYTES:
        raise ValueError("El estado supera el tamaño máximo de respaldo (8 MB)")
    meta = {"timestamp": ahora_iso(), "version": VERSION, "origen_datos": MARCA_SINTETICA,
            "checksum": calcular_checksum(estado), "bytes": len(cuerpo.encode("utf-8"))}
    with _candado:
        _respaldo = {**meta, "estado": estado}
    return meta


def leer_respaldo() -> dict | None:
    with _candado:
        return _respaldo
