"""Datos sintéticos y simulación comparativa Optimizador vs. Tradicional (Req. 6-7).

Todos los contenedores generados aquí están marcados como DATOS_SINTETICOS y todas las
cifras son una *estimación en simulación con datos sintéticos*.

Modelo de simulación (supuestos explícitos):
  - Llegadas escalonadas cada ~30 min; estadía uniforme entre 1 y 14 días.
  - La estrategia solo conoce la salida *estimada*; la salida *real* se desvía con
    ruido normal de desviación `sigma_horas` (mismo ruido para ambas estrategias).
  - Al retirar un contenedor, los que están encima se reubican (remociones) con la
    misma estrategia, nunca en la misma pila.
  - Tiempo de recuperación = traslado + T_CICLO_MIN * (1 + remociones), con
    traslado = 0,05 min por bahía + 0,5 min por bloque desde el gate.
"""
from __future__ import annotations

import random
import statistics
import time
from datetime import datetime, timedelta

from backend.app import VERSION
from backend.app.iso6346 import completar_codigo
from backend.app.metricas import registrar_metrica
from backend.app.optimizador import ubicar_optimizado
from backend.app.patio import MARCA_SINTETICA, ConfigPatio, Contenedor, Patio

PROPIETARIOS_SINTETICOS = ["SNT", "DMO", "PRB", "TRL", "UND"]  # prefijos ficticios
TIPOS = ["20DC", "40DC", "40HC"]
INICIO_SIMULACION = datetime(2026, 12, 1, 8, 0).astimezone()
T_CICLO_MIN = 2.5
T_BAHIA_MIN = 0.05
T_BLOQUE_MIN = 0.5

# Patios dimensionados para ~80 % de ocupación máxima con la carga generada.
CONFIG_POR_TAMANIO = {
    100: ConfigPatio(bloques=["A"], bahias=6, filas=5, altura_maxima=4),
    500: ConfigPatio(bloques=["A", "B"], bahias=10, filas=5, altura_maxima=4),
}


def generar_contenedores(n: int, semilla: int = 2026, inicio: datetime = INICIO_SIMULACION,
                         estadia_dias: tuple[float, float] = (1, 14)) -> list[Contenedor]:
    """Genera n contenedores sintéticos con llegada escalonada y salida aleatoria."""
    rnd = random.Random(semilla)
    contenedores, usados = [], set()
    for i in range(n):
        while True:
            codigo = completar_codigo(rnd.choice(PROPIETARIOS_SINTETICOS), "U",
                                      f"{rnd.randrange(10**6):06d}")
            if codigo not in usados:
                usados.add(codigo)
                break
        entrada = inicio + timedelta(minutes=30 * i + rnd.uniform(0, 20))
        salida = entrada + timedelta(days=rnd.uniform(*estadia_dias))
        contenedores.append(Contenedor(
            codigo=codigo, fecha_entrada=entrada, fecha_salida_estimada=salida,
            peso_kg=round(rnd.uniform(2200, 30000), 0), tipo=rnd.choice(TIPOS),
            origen_datos=MARCA_SINTETICA))
    return contenedores


def primera_libre(patio: Patio, _contenedor: Contenedor | None = None, excluir_pila=None):
    """Estrategia tradicional: primera pila con espacio, en orden de bloque/bahía/fila,
    sin considerar la fecha de salida."""
    for clave in patio.iterar_pilas():
        if clave == excluir_pila:
            continue
        ub = patio.ubicacion_libre_de_pila(clave)
        if ub is not None:
            return ub
    return None


def pila_mas_baja(patio: Patio, _contenedor: Contenedor | None = None, excluir_pila=None):
    """Línea base adicional "nivelada": pila con menos contenedores (práctica común de
    repartir la carga), también sin considerar la fecha de salida."""
    mejor = None
    for clave in patio.iterar_pilas():
        if clave == excluir_pila:
            continue
        ub = patio.ubicacion_libre_de_pila(clave)
        if ub is not None and (mejor is None or ub.nivel < mejor.nivel):
            mejor = ub
            if ub.nivel == 1:
                break
    return mejor


ESTRATEGIAS = {"optimizador": ubicar_optimizado, "tradicional": primera_libre,
               "nivelada": pila_mas_baja}


def poblar_patio(patio: Patio, contenedores: list[Contenedor], ubicar) -> int:
    """Registra y coloca contenedores con `ubicar(patio, contenedor)`; se detiene si se llena."""
    colocados = 0
    for c in contenedores:
        ub = ubicar(patio, c)
        if ub is None:
            break
        patio.registrar(c)
        patio.colocar(c.codigo, ub)
        colocados += 1
    return colocados


def crear_patio_demo(n: int = 150, semilla: int = 7, config: ConfigPatio | None = None,
                     ubicar=None) -> Patio:
    """Patio de demostración (DATOS_SINTETICOS) que la API carga al arrancar.

    Se ubica con el optimizador y luego se apilan unos pocos con la estrategia
    tradicional para que la vista muestre también pilas con riesgo de remoción.
    """
    patio = Patio(config or ConfigPatio())
    contenedores = generar_contenedores(n, semilla=semilla)
    if ubicar is not None:
        poblar_patio(patio, contenedores, ubicar)
        return patio
    corte = int(n * 0.8)
    poblar_patio(patio, contenedores[:corte], ubicar_optimizado)
    poblar_patio(patio, contenedores[corte:], primera_libre)
    return patio


def _tiempo_recuperacion(ub, config: ConfigPatio, remociones: int) -> float:
    traslado = T_BAHIA_MIN * ub.bahia + T_BLOQUE_MIN * config.bloques.index(ub.bloque)
    return traslado + T_CICLO_MIN * (1 + remociones)


def simular(estrategia: str, contenedores: list[Contenedor], config: ConfigPatio,
            sigma_horas: float = 12.0, semilla: int = 2026) -> dict:
    """Simula llegadas y salidas con una estrategia y cuenta remociones y tiempos."""
    ubicar = ESTRATEGIAS[estrategia]
    rnd = random.Random(semilla + 1)  # mismo ruido de salida para ambas estrategias
    salida_real = {}
    for c in contenedores:
        real = c.fecha_salida_estimada + timedelta(hours=rnd.gauss(0, sigma_horas))
        salida_real[c.codigo] = max(real, c.fecha_entrada + timedelta(hours=1))
    eventos = sorted([(c.fecha_entrada, 1, c) for c in contenedores]
                     + [(salida_real[c.codigo], 0, c) for c in contenedores],
                     key=lambda e: (e[0], e[1], e[2].codigo))  # salidas antes que llegadas

    patio = Patio(config)
    remociones_total, tiempos, rechazados, decisiones_ms, max_ocupacion = 0, [], 0, [], 0
    for _, tipo, c in eventos:
        if tipo == 1:  # llegada
            t0 = time.perf_counter()
            ub = ubicar(patio, c)
            decisiones_ms.append((time.perf_counter() - t0) * 1000)
            if ub is None:
                rechazados += 1
                continue
            patio.registrar(c)
            patio.colocar(c.codigo, ub)
            max_ocupacion = max(max_ocupacion, patio.total_en_patio)
            continue
        if c.codigo not in patio.posiciones:  # fue rechazado al llegar
            continue
        ub = patio.posiciones[c.codigo]
        remociones = 0
        while patio.contar_encima(c.codigo):  # reubica lo que está encima
            tope = patio.pila(ub.pila)[-1]
            patio.levantar(patio.posiciones[tope])
            destino = ubicar(patio, patio.contenedores[tope], excluir_pila=ub.pila)
            if destino is None:
                raise RuntimeError("Sin espacio para reubicar: patio sobredimensionado")
            patio.colocar(tope, destino)
            remociones += 1
        patio.levantar(ub)
        patio.dar_de_baja(c.codigo)
        remociones_total += remociones
        tiempos.append(_tiempo_recuperacion(ub, config, remociones))

    return {
        "estrategia": estrategia,
        "remociones": remociones_total,
        "tiempo_promedio_min": round(statistics.mean(tiempos), 3) if tiempos else 0.0,
        "recuperados": len(tiempos),
        "rechazados": rechazados,
        "ocupacion_maxima_pct": round(100 * max_ocupacion / config.capacidad_total, 1),
        "decision_ms_p95": round(sorted(decisiones_ms)[int(0.95 * (len(decisiones_ms) - 1))], 3),
    }


def mejora_pct(tradicional: float, optimizado: float) -> float:
    """(tradicional - optimizado) / tradicional * 100."""
    return round(100 * (tradicional - optimizado) / tradicional, 1) if tradicional else 0.0


def comparar(tamanio_muestra: int, semillas: list[int] | None = None, sigma_horas: float = 12.0,
             config: ConfigPatio | None = None, registrar: bool = True) -> dict:
    """Corre ambas estrategias sobre los mismos contenedores, para varias semillas."""
    semillas = semillas or [1, 2, 3, 4, 5]
    config = config or CONFIG_POR_TAMANIO.get(tamanio_muestra) or ConfigPatio(
        bloques=["A", "B"], bahias=max(2, tamanio_muestra // 50), filas=5, altura_maxima=4)
    corridas = []
    for s in semillas:
        conts = generar_contenedores(tamanio_muestra, semilla=s)
        opt = simular("optimizador", conts, config, sigma_horas, s)
        tra = simular("tradicional", conts, config, sigma_horas, s)
        niv = simular("nivelada", conts, config, sigma_horas, s)
        corridas.append({"semilla": s, "optimizador": opt, "tradicional": tra, "nivelada": niv})

    def media(est, k):
        return round(statistics.mean(c[est][k] for c in corridas), 2)

    def desv(est, k):
        return round(statistics.stdev(c[est][k] for c in corridas), 2) if len(corridas) > 1 else 0.0

    resumen = {
        "origen_datos": MARCA_SINTETICA,
        "version_sistema": VERSION,
        "tamanio_muestra": tamanio_muestra,
        "semillas": semillas,
        "sigma_horas": sigma_horas,
        "configuracion_patio": config.descripcion(),
        "capacidad": config.capacidad_total,
        "remociones_optimizador": media("optimizador", "remociones"),
        "remociones_optimizador_desv": desv("optimizador", "remociones"),
        "remociones_tradicional": media("tradicional", "remociones"),
        "remociones_tradicional_desv": desv("tradicional", "remociones"),
        "tiempo_promedio_optimizador_min": media("optimizador", "tiempo_promedio_min"),
        "tiempo_promedio_tradicional_min": media("tradicional", "tiempo_promedio_min"),
        "remociones_nivelada": media("nivelada", "remociones"),
        "tiempo_promedio_nivelada_min": media("nivelada", "tiempo_promedio_min"),
        "ocupacion_maxima_pct": media("tradicional", "ocupacion_maxima_pct"),
        "rechazados_optimizador": media("optimizador", "rechazados"),
        "rechazados_tradicional": media("tradicional", "rechazados"),
        "decision_optimizador_ms_p95": max(c["optimizador"]["decision_ms_p95"] for c in corridas),
        "corridas": corridas,
    }
    resumen["mejora_remociones_pct"] = mejora_pct(resumen["remociones_tradicional"],
                                                  resumen["remociones_optimizador"])
    resumen["mejora_tiempo_pct"] = mejora_pct(resumen["tiempo_promedio_tradicional_min"],
                                              resumen["tiempo_promedio_optimizador_min"])
    resumen["mejora_remociones_vs_nivelada_pct"] = mejora_pct(resumen["remociones_nivelada"],
                                                              resumen["remociones_optimizador"])
    resumen["mejora_tiempo_vs_nivelada_pct"] = mejora_pct(resumen["tiempo_promedio_nivelada_min"],
                                                          resumen["tiempo_promedio_optimizador_min"])
    if registrar:
        cond = (f"DATOS_SINTETICOS; n={tamanio_muestra}; semillas={len(semillas)}; "
                f"sigma_salida={sigma_horas}h; patio={config.descripcion()}; "
                f"ocupacion_max={resumen['ocupacion_maxima_pct']}%; tipos=20DC/40DC/40HC")
        nota = "estimación en simulación con datos sintéticos"
        for k in ("remociones_optimizador", "remociones_tradicional", "mejora_remociones_pct",
                  "tiempo_promedio_optimizador_min", "tiempo_promedio_tradicional_min",
                  "mejora_tiempo_pct", "remociones_nivelada", "mejora_remociones_vs_nivelada_pct",
                  "mejora_tiempo_vs_nivelada_pct", "decision_optimizador_ms_p95"):
            registrar_metrica(f"sim_{k}", resumen[k], cond, nota)
    return resumen
