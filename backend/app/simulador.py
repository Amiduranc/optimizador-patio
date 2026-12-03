"""Datos sintéticos y simulación comparativa Optimizador vs. Tradicional (Req. 6-7).

Todos los contenedores generados aquí están marcados como DATOS_SINTETICOS.
"""
from __future__ import annotations

import random
from datetime import datetime, timedelta

from backend.app.iso6346 import completar_codigo
from backend.app.patio import MARCA_SINTETICA, ConfigPatio, Contenedor, Patio

PROPIETARIOS_SINTETICOS = ["SNT", "DMO", "PRB", "TRL", "UND"]  # prefijos ficticios
TIPOS = ["20DC", "40DC", "40HC"]
INICIO_SIMULACION = datetime(2026, 12, 1, 8, 0).astimezone()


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


def poblar_patio(patio: Patio, contenedores: list[Contenedor], ubicar) -> int:
    """Registra y coloca contenedores usando la función `ubicar(patio, contenedor)`.

    Devuelve cuántos se pudieron colocar (se detiene si el patio se llena).
    """
    colocados = 0
    for c in contenedores:
        ub = ubicar(patio, c)
        if ub is None:
            break
        patio.registrar(c)
        patio.colocar(c.codigo, ub)
        colocados += 1
    return colocados


def primera_libre(patio: Patio, _contenedor: Contenedor | None = None):
    """Estrategia tradicional: primera pila con espacio, en orden de bloque/bahía/fila."""
    for clave in patio.iterar_pilas():
        ub = patio.ubicacion_libre_de_pila(clave)
        if ub is not None:
            return ub
    return None


def crear_patio_demo(n: int = 120, semilla: int = 7, config: ConfigPatio | None = None,
                     ubicar=None) -> Patio:
    """Patio de demostración con datos sintéticos (se carga al arrancar la API)."""
    patio = Patio(config or ConfigPatio())
    poblar_patio(patio, generar_contenedores(n, semilla=semilla), ubicar or primera_libre)
    return patio
