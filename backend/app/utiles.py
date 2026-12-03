"""Utilidades deterministas compartidas por los motores del sistema (plan, percepción, trazabilidad, KPI).

Los motores existen en dos implementaciones: Python (este backend) y JavaScript (frontend/js/motores),
y deben producir exactamente el mismo resultado. Por eso el azar es una función pura de una clave de
texto (FNV-1a + mezcla de 32 bits) y el redondeo es siempre «mitad hacia arriba».
"""
from __future__ import annotations

import math
from decimal import ROUND_HALF_UP, Decimal

_M32 = 0xFFFFFFFF


def fnv1a(texto: str) -> int:
    """Hash FNV-1a de 32 bits sobre las unidades UTF-16 del texto (como charCodeAt en el navegador)."""
    h = 0x811C9DC5
    datos = texto.encode("utf-16-le")
    for i in range(0, len(datos), 2):
        h ^= datos[i] | (datos[i + 1] << 8)
        h = (h * 16777619) & _M32
    return h


def azar(clave: str) -> float:
    """Número pseudoaleatorio en [0, 1) que depende solo de la clave (reproducible en Python y JS)."""
    a = (fnv1a(clave) + 0x6D2B79F5) & _M32
    t = ((a ^ (a >> 15)) * (1 | a)) & _M32
    t = (((t + (((t ^ (t >> 7)) * (61 | t)) & _M32)) & _M32) ^ t) & _M32
    return ((t ^ (t >> 14)) & _M32) / 4294967296


def redondear(x: float, n: int = 0) -> float:
    """Redondeo «mitad hacia arriba» a n decimales (no el redondeo bancario de round())."""
    k = 10 ** n
    return math.floor(x * k + 0.5) / k


def a_fijo(x: float, n: int = 0) -> str:
    """Texto con n decimales, igual que Number.toFixed del navegador."""
    return str(Decimal(x).quantize(Decimal(1).scaleb(-n), rounding=ROUND_HALF_UP))


def minutos(hhmm: str) -> int:
    """'07:30' -> 450 (minutos desde la medianoche)."""
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def hhmm(t: float) -> str:
    """Minutos desde la medianoche -> 'HH:MM' (redondeado al minuto)."""
    t = int(redondear(t))
    return f"{t // 60:02d}:{t % 60:02d}"


def hhmmss(t: float) -> str:
    """Minutos desde la medianoche -> 'HH:MM:SS' (redondeado al segundo)."""
    s = math.floor(t * 60 + 0.5)
    return f"{s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}"


def texto_js(valor) -> str:
    """Texto de un valor opcional dentro de un mensaje ('None' si falta, como en el motor original)."""
    return "None" if valor is None else str(valor)
