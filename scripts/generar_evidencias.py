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


def _barra(valor: float, maximo: float, ancho: int = 30) -> str:
    return "█" * max(1, round(ancho * valor / maximo)) if maximo else ""


def evidencia_simulacion() -> dict:
    """Comparación con 100 y 500 contenedores (5 semillas, σ = 12 h) + sensibilidad a σ."""
    import json
    from pathlib import Path

    from backend.app import VERSION
    from backend.app.metricas import ahora_iso
    from backend.app.simulador import (CONFIG_POR_TAMANIO, T_BAHIA_MIN, T_BLOQUE_MIN,
                                       T_CICLO_MIN, comparar)

    semillas = [1, 2, 3, 4, 5]
    principales = {n: comparar(n, semillas, 12.0) for n in (100, 500)}
    sensibilidad = []
    for n in (100, 500):
        for sigma in (0.0, 24.0, 48.0):
            r = comparar(n, semillas, sigma, registrar=False)
            sensibilidad.append({k: r[k] for k in (
                "tamanio_muestra", "sigma_horas", "remociones_optimizador", "remociones_tradicional",
                "remociones_nivelada", "mejora_remociones_pct", "mejora_remociones_vs_nivelada_pct",
                "mejora_tiempo_pct", "mejora_tiempo_vs_nivelada_pct")})
            registrar_metrica("sim_sensibilidad_mejora_remociones_pct", r["mejora_remociones_pct"],
                              f"DATOS_SINTETICOS; n={n}; semillas=5; sigma_salida={sigma}h; "
                              f"patio={CONFIG_POR_TAMANIO[n].descripcion()}",
                              "vs. tradicional; estimación en simulación con datos sintéticos")
    sensibilidad += [{k: principales[n][k] for k in sensibilidad[0]} for n in (100, 500)]
    sensibilidad.sort(key=lambda x: (x["tamanio_muestra"], x["sigma_horas"]))

    raiz = Path(__file__).resolve().parents[1] / "evidencias"
    salida = {"generado": ahora_iso(), "version_sistema": VERSION, "origen_datos": "DATOS_SINTETICOS",
              "nota": "estimación en simulación con datos sintéticos",
              "principales": [principales[100], principales[500]], "sensibilidad": sensibilidad}
    (raiz / "resultados_simulacion.json").write_text(
        json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")

    # ------------------------------------------------------------ reporte Markdown
    L = []
    L.append("# Reporte comparativo: Optimizador vs. estrategia tradicional\n")
    L.append(f"> **DATOS_SINTETICOS.** Todas las cifras son una *estimación en simulación con datos "
             f"sintéticos*; no provienen de operación real. Generado: {salida['generado']} · "
             f"versión {VERSION} · `python -m scripts.generar_evidencias simulacion`.\n")
    L.append("## Resumen\n")
    L.append("| Muestra | Patio (capacidad) | Ocup. máx. | Remociones optimizador | Remociones tradicional "
             "| **Mejora remociones** | Tiempo prom. opt. (min) | Tiempo prom. trad. (min) | **Mejora tiempo** |")
    L.append("|---|---|---|---|---|---|---|---|---|")
    for n in (100, 500):
        r = principales[n]
        L.append(f"| {n} | {r['configuracion_patio']} ({r['capacidad']}) | {r['ocupacion_maxima_pct']} % "
                 f"| {r['remociones_optimizador']} ± {r['remociones_optimizador_desv']} "
                 f"| {r['remociones_tradicional']} ± {r['remociones_tradicional_desv']} "
                 f"| **{r['mejora_remociones_pct']} %** | {r['tiempo_promedio_optimizador_min']} "
                 f"| {r['tiempo_promedio_tradicional_min']} | **{r['mejora_tiempo_pct']} %** |")
    L.append("\nValores: media ± desviación estándar de 5 corridas (semillas 1-5); desvío de la salida "
             "real respecto a la estimada σ = 12 h. Mejora = (tradicional − optimizador) / tradicional × 100.\n")

    L.append("## Gráficos\n")
    for titulo, clave, unidad in (("Remociones totales", "remociones", ""),
                                  ("Tiempo promedio de recuperación", "tiempo_promedio", " (min)")):
        for n in (100, 500):
            r = principales[n]
            if clave == "remociones":
                vals = [r["remociones_optimizador"], r["remociones_nivelada"], r["remociones_tradicional"]]
            else:
                vals = [r["tiempo_promedio_optimizador_min"], r["tiempo_promedio_nivelada_min"],
                        r["tiempo_promedio_tradicional_min"]]
            L.append(f"### {titulo}{unidad} · {n} contenedores\n")
            L.append("```mermaid")
            L.append(f"xychart-beta\n  title \"{titulo} - n={n} (DATOS_SINTETICOS)\"")
            L.append('  x-axis ["Optimizador", "Nivelada", "Tradicional"]')
            L.append(f'  y-axis "{titulo}{unidad}" 0 --> {round(max(vals) * 1.15, 1)}')
            L.append(f"  bar [{', '.join(str(v) for v in vals)}]")
            L.append("```\n")
            L.append("```text")
            for nombre, v in zip(("Optimizador", "Nivelada", "Tradicional"), vals):
                L.append(f"{nombre:<12} {_barra(v, max(vals))} {v}")
            L.append("```\n")

    L.append("## Línea base adicional (nivelada)\n")
    L.append("La estrategia tradicional definida en el diseño (primera ubicación libre, de izquierda a "
             "derecha y de abajo hacia arriba) es una línea base débil: llena cada pila hasta el tope. "
             "Para no sobreestimar el beneficio se agrega una segunda línea base más exigente, "
             "**nivelada** (siempre la pila más baja, también sin usar la fecha de salida).\n")
    L.append("| Muestra | Remociones nivelada | Mejora remociones vs. nivelada | Mejora tiempo vs. nivelada |")
    L.append("|---|---|---|---|")
    for n in (100, 500):
        r = principales[n]
        L.append(f"| {n} | {r['remociones_nivelada']} | {r['mejora_remociones_vs_nivelada_pct']} % "
                 f"| {r['mejora_tiempo_vs_nivelada_pct']} % |")

    L.append("\n## Sensibilidad a la calidad de la fecha de salida estimada\n")
    L.append("El optimizador solo conoce la salida *estimada*. Cuanto mayor es el desvío σ de la "
             "salida real, menor es su ventaja:\n")
    L.append("| Muestra | σ (h) | Rem. opt. | Rem. trad. | Rem. niv. | Mejora vs. trad. | Mejora vs. niv. "
             "| Mejora tiempo vs. trad. |")
    L.append("|---|---|---|---|---|---|---|---|")
    for x in sensibilidad:
        L.append(f"| {x['tamanio_muestra']} | {x['sigma_horas']:g} | {x['remociones_optimizador']} "
                 f"| {x['remociones_tradicional']} | {x['remociones_nivelada']} "
                 f"| {x['mejora_remociones_pct']} % | {x['mejora_remociones_vs_nivelada_pct']} % "
                 f"| {x['mejora_tiempo_pct']} % |")
    L.append("\n**Lectura:** con estimaciones precisas (σ ≤ 12 h) el optimizador reduce las remociones "
             "con claridad frente a ambas líneas base; con σ = 48 h la ventaja frente a la estrategia "
             "nivelada se reduce mucho o desaparece. El beneficio en operación real dependerá de la "
             "calidad de las fechas de salida que entregue el Gate o el sistema del puerto; validarlo es "
             "tarea de TRL 4.\n")

    L.append("## Condiciones y supuestos del modelo\n")
    L.append(f"- Generador: `backend/app/simulador.py`, versión {VERSION}. Contenedores con prefijos "
             "ficticios (SNT, DMO, PRB, TRL, UND), dígito de control ISO 6346 válido, tipos 20DC/40DC/40HC "
             "(un slot por contenedor; simplificación).")
    L.append("- Llegadas cada ~30 min; estadía uniforme de 1 a 14 días; salida real = estimada + N(0, σ), "
             "con el mismo ruido para todas las estrategias.")
    L.append("- Al retirar un contenedor, los que están encima se reubican (cada uno cuenta como una "
             "remoción) con la misma estrategia y nunca en la misma pila.")
    L.append(f"- Tiempo de recuperación = traslado + {T_CICLO_MIN} min × (1 + remociones); traslado = "
             f"{T_BAHIA_MIN} min por bahía + {T_BLOQUE_MIN} min por bloque desde el gate. Son parámetros "
             "supuestos, no medidos en campo.")
    L.append(f"- Tiempo de decisión del optimizador (p95): {principales[100]['decision_optimizador_ms_p95']} ms "
             f"(n=100) y {principales[500]['decision_optimizador_ms_p95']} ms (n=500); requisito: < 5 s.")
    L.append("- Las corridas individuales están en `evidencias/resultados_simulacion.json` y las métricas "
             "en `evidencias/metricas.csv` (prefijo `sim_`).")
    (raiz / "reporte_comparacion.md").write_text("\n".join(L) + "\n", encoding="utf-8")
    return {n: {k: principales[n][k] for k in ("mejora_remociones_pct", "mejora_tiempo_pct",
                                                "mejora_remociones_vs_nivelada_pct")} for n in (100, 500)}


if __name__ == "__main__":
    que = sys.argv[1] if len(sys.argv) > 1 else "todo"
    if que in ("iso", "todo"):
        print("ISO 6346:", evidencia_iso())
    if que in ("ciclo", "todo"):
        print("Ciclo Tomar-Dejar:", evidencia_ciclo())
    if que in ("simulacion", "todo"):
        print("Simulación:", evidencia_simulacion())
