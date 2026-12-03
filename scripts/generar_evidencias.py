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


if __name__ == "__main__":
    que = sys.argv[1] if len(sys.argv) > 1 else "todo"
    if que in ("iso", "todo"):
        print("ISO 6346:", evidencia_iso())
