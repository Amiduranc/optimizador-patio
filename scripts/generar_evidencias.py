"""Genera las evidencias TRL 3 y las registra en evidencias/metricas.csv.

Uso:  python -m scripts.generar_evidencias [iso|ciclo|simulacion|todo]
Todos los datos son DATOS_SINTETICOS.
"""
from __future__ import annotations

import random
import statistics
import sys
import time

from backend.app.iso6346 import completar_codigo, es_valido, formatear, parsear
from backend.app.metricas import registrar_metrica

LETRAS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
SEMILLA = 2026


def evidencia_iso(n: int = 10000) -> dict:
    """Round-trip, tiempo de validación y detección de errores de un carácter."""
    rnd = random.Random(SEMILLA)
    codigos = [completar_codigo("".join(rnd.choices(LETRAS, k=3)), rnd.choice("UJZ"),
                                f"{rnd.randrange(10**6):06d}") for _ in range(n)]
    tiempos, round_trip_ok = [], 0
    for c in codigos:
        t0 = time.perf_counter()
        obj = parsear(c)
        tiempos.append((time.perf_counter() - t0) * 1e6)
        round_trip_ok += parsear(formatear(obj)) == obj
    # Error de digitación simulado: se sustituye un carácter por otro del mismo tipo.
    detectados = 0
    for c in codigos:
        pos = rnd.randrange(11)
        alfabeto = LETRAS if pos < 3 else ("UJZ" if pos == 3 else "0123456789")
        nuevo = rnd.choice([x for x in alfabeto if x != c[pos]])
        detectados += not es_valido(c[:pos] + nuevo + c[pos + 1:])
    cond = f"DATOS_SINTETICOS; n={n}; semilla={SEMILLA}; CPU local"
    res = {
        "iso_round_trip_pct": round(100 * round_trip_ok / n, 2),
        "iso_validacion_us_mediana": round(statistics.median(tiempos), 2),
        "iso_deteccion_error_1_caracter_pct": round(100 * detectados / n, 2),
    }
    for k, v in res.items():
        registrar_metrica(k, v, cond, "estimación en simulación con datos sintéticos")
    return res


def _percentil(valores: list[float], p: float) -> float:
    orden = sorted(valores)
    return orden[min(len(orden) - 1, int(round(p / 100 * (len(orden) - 1))))]


def evidencia_ciclo(n: int = 1000) -> dict:
    """Latencia de actualización del gemelo en ciclos Tomar–Dejar (núcleo y vía API HTTP)."""
    from fastapi.testclient import TestClient

    from backend.app import api
    from backend.app.eventos import CicloGrua
    from backend.app.simulador import crear_patio_demo, primera_libre

    rnd = random.Random(SEMILLA)
    patio = crear_patio_demo(n=200, semilla=SEMILLA)
    ciclo = CicloGrua(patio, registrar_csv=False)
    latencias = []
    for _ in range(n):
        topes = [patio.posiciones[p[-1]] for p in patio.pilas.values() if p]
        ev1 = ciclo.tomar(rnd.choice(topes), operador_id=1)
        destino = rnd.choice([u for u in (patio.ubicacion_libre_de_pila(k)
                                          for k in patio.iterar_pilas()) if u])
        ev2 = ciclo.dejar(destino, operador_id=1)
        latencias += [ev1.duracion_ms, ev2.duracion_ms]

    # Extremo a extremo vía HTTP en proceso (sin red), sin escribir cada evento al CSV.
    api.estado.reiniciar(crear_patio_demo(n=200, semilla=SEMILLA))
    api.estado.ciclo.registrar_csv = False
    cliente = TestClient(api.app)
    lat_http = []
    for _ in range(n // 5):
        p = api.estado.patio
        origen = rnd.choice([p.posiciones[x[-1]] for x in p.pilas.values() if x])
        t0 = time.perf_counter()
        assert cliente.post("/api/v1/grua/tomar", json={"ubicacion": origen.model_dump(),
                                                         "operador_id": 2}).status_code == 200
        lat_http.append((time.perf_counter() - t0) * 1000)
        destino = primera_libre(p)
        t0 = time.perf_counter()
        assert cliente.post("/api/v1/grua/dejar", json={"ubicacion": destino.model_dump(),
                                                         "operador_id": 2}).status_code == 200
        lat_http.append((time.perf_counter() - t0) * 1000)
    api.estado.reiniciar()

    cond = f"DATOS_SINTETICOS; {2 * n} eventos nucleo y {len(lat_http)} via API; patio demo 200 cont.; CPU local"
    res = {
        "ciclo_latencia_nucleo_ms_p50": round(_percentil(latencias, 50), 3),
        "ciclo_latencia_nucleo_ms_p95": round(_percentil(latencias, 95), 3),
        "ciclo_latencia_nucleo_ms_max": round(max(latencias), 3),
        "ciclo_latencia_api_ms_p50": round(_percentil(lat_http, 50), 3),
        "ciclo_latencia_api_ms_p95": round(_percentil(lat_http, 95), 3),
        "ciclo_latencia_api_ms_max": round(max(lat_http), 3),
    }
    for k, v in res.items():
        registrar_metrica(k, v, cond, "umbral Req. 3.3-3.4: < 500 ms; estimación en simulación con datos sintéticos")
    return res


if __name__ == "__main__":
    que = sys.argv[1] if len(sys.argv) > 1 else "todo"
    if que in ("iso", "todo"):
        print("ISO 6346:", evidencia_iso())
    if que in ("ciclo", "todo"):
        print("Ciclo Tomar-Dejar:", evidencia_ciclo())
