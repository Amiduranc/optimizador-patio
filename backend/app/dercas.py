"""Nomenclatura DERCAS y geometría del layout v2 del depósito.

Nomenclatura: BLOQUE + FILA + COLUMNA . NIVEL, por ejemplo ``PA02C.2``.
  - BLOQUE  : dos letras (PA, PB...).
  - FILA    : posición de la ruma a lo largo de la calle (equivale a la «bahía» del gemelo de laboratorio).
  - COLUMNA : profundidad desde la calle (A = la más cercana al lado FRENTE; equivale a la «fila» del laboratorio).
  - NIVEL   : 1 = piso.
Una «ruma» es la pila de un par (fila, columna): ``PA02C``.

Geometría: las calles van paralelas al largo del contenedor (eje X); el fondo es Z. La grúa toma el
contenedor por el COSTADO desde la calle, por eso existen remociones «de fondo» además de las de altura.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from backend.app.patio import ErrorPatio, Ubicacion

_PATRON = re.compile(r"^([A-Z]{2})(\d{2})([A-Z])\.(\d)$")
ALTO_M = {"22G1": 2.59, "42G1": 2.59, "45G1": 2.90, "45R1": 2.90}
MEDIA_CALLE = 11.0
LADOS_DEFECTO = ["FRENTE", "FONDO"]

Punto = tuple[float, float]


@dataclass(frozen=True)
class PosicionDercas:
    bloque: str
    fila: int
    columna: str
    nivel: int

    @property
    def ruma(self) -> str:
        return f"{self.bloque}{self.fila:02d}{self.columna}"

    @property
    def codigo(self) -> str:
        return f"{self.ruma}.{self.nivel}"


def parsear_posicion(codigo: str) -> PosicionDercas:
    """'PA02C.2' -> PosicionDercas. Lanza ErrorPatio si el formato no es válido."""
    m = _PATRON.match((codigo or "").strip().upper())
    if not m:
        raise ErrorPatio(f"Código de posición inválido: {codigo}")
    return PosicionDercas(m.group(1), int(m.group(2)), m.group(3), int(m.group(4)))


def formatear_posicion(bloque: str, fila: int, columna: str, nivel: int | None = None) -> str:
    return f"{bloque}{fila:02d}{columna}" + (f".{nivel}" if nivel else "")


def ruma_de(posicion: str) -> str:
    """'PA02C.2' -> 'PA02C'."""
    return posicion.split(".")[0]


def a_ubicacion(codigo: str) -> Ubicacion:
    """Puente con el gemelo de laboratorio: PA02C.2 -> Ubicacion(bloque=PA, bahía=2, fila=3, nivel=2)."""
    p = parsear_posicion(codigo)
    return Ubicacion(bloque=p.bloque, bahia=p.fila, fila=ord(p.columna) - ord("A") + 1, nivel=p.nivel)


def desde_ubicacion(ub: Ubicacion) -> str:
    """Puente inverso. Solo aplica a bloques de dos letras y hasta 26 columnas."""
    if not re.fullmatch(r"[A-Z]{2}", ub.bloque) or ub.fila > 26 or ub.bahia > 99 or ub.nivel > 9:
        raise ErrorPatio(f"La ubicación {ub.clave} no tiene equivalente en nomenclatura DERCAS")
    return formatear_posicion(ub.bloque, ub.bahia, chr(ord("A") + ub.fila - 1), ub.nivel)


def centro_ruma(b: dict, fila: int, columna: str) -> Punto:
    """Centro (x, z) en metros de la ruma (fila, columna) del bloque b."""
    c = b["columnas"].index(columna)
    return (b["x0"] + (fila - 1) * (b["largo_slot"] + b["sep_filas"]) + b["largo_slot"] / 2.0,
            b["z0"] + c * (b["ancho_slot"] + b["sep_columnas"]) + b["ancho_slot"] / 2.0)


def extension(b: dict) -> tuple[float, float, float, float]:
    """(x0, z0, ancho en x, fondo en z) del bloque."""
    pf, pc = b["largo_slot"] + b["sep_filas"], b["ancho_slot"] + b["sep_columnas"]
    return (b["x0"], b["z0"], b["filas"] * pf - b["sep_filas"], len(b["columnas"]) * pc - b["sep_columnas"])


def posicion_3d(b: dict, fila: int, columna: str, nivel: int, tipo_iso: str = "42G1") -> tuple[float, float, float]:
    x, z = centro_ruma(b, fila, columna)
    return (x, (nivel - 1) * 2.9 + ALTO_M.get(tipo_iso, 2.59) / 2, z)


def capacidad(dep: dict) -> int:
    """Total de posiciones (slots) del depósito."""
    return sum(b["filas"] * len(b["columnas"]) * b["niveles_max"] for b in dep["bloques"])


class Trazado:
    """Bloques, calles de acceso y calles transversales del depósito (base del plan y de la percepción)."""

    def __init__(self, dep: dict):
        self.dep = dep
        self.bloques: dict[str, dict] = {b["codigo"]: b for b in dep["bloques"]}
        self.zonas: list[dict] = dep.get("zonas", [])
        self.ext = {b["codigo"]: extension(b) for b in dep["bloques"]}
        # Eje (z) de la calle a cada lado del bloque: a media distancia del bloque vecino, o MEDIA_CALLE.
        self.calle: dict[str, dict[str, float]] = {}
        for c, (x0, z0, w, d) in self.ext.items():
            fr = bk = MEDIA_CALLE
            for c2, (x1, z1, w1, d1) in self.ext.items():
                if c2 == c or x1 > x0 + w or x1 + w1 < x0:
                    continue
                if z1 + d1 <= z0:
                    fr = min(fr, (z0 - (z1 + d1)) / 2.0)
                if z1 >= z0 + d:
                    bk = min(bk, (z1 - (z0 + d)) / 2.0)
            self.calle[c] = {"FRENTE": z0 - fr, "FONDO": z0 + d + bk}
        # Calles transversales (x): antes del primer bloque, entre grupos de bloques y después del último.
        ivs = sorted((x0, x0 + w) for x0, _, w, _ in self.ext.values())
        self.transversales = [ivs[0][0] - 7.0]
        fin = ivs[0][1]
        for a, b in ivs[1:]:
            if a > fin:
                self.transversales.append((fin + a) / 2.0)
            fin = max(fin, b)
        self.transversales.append(fin + 7.0)
        self._centros: dict[str, Punto] = {}

    def rumas(self) -> list[str]:
        """Todas las rumas del depósito en orden bloque, fila, columna."""
        return [formatear_posicion(b["codigo"], f, col) for b in self.dep["bloques"]
                for f in range(1, b["filas"] + 1) for col in b["columnas"]]

    def bloque_de(self, ruma: str) -> dict:
        return self.bloques[ruma[:2]]

    def centro(self, ruma: str) -> Punto:
        c = self._centros.get(ruma)
        if c is None:
            c = self._centros[ruma] = centro_ruma(self.bloque_de(ruma), int(ruma[2:4]), ruma[4])
        return c

    def lados(self, ruma: str) -> list[str]:
        return self.bloque_de(ruma).get("acceso") or LADOS_DEFECTO

    def acceso(self, ruma: str, lado: str | None = None) -> Punto:
        """Punto de la calle desde donde la grúa opera la ruma por el lado indicado."""
        lado = lado or self.lados(ruma)[0]
        return (self.centro(ruma)[0], self.calle[ruma[:2]][lado])

    def columnas(self, ruma: str) -> list[str]:
        """Las rumas de la misma fila, de la columna A hacia el fondo."""
        return [ruma[:4] + c for c in self.bloque_de(ruma)["columnas"]]

    def delante(self, ruma: str, lado: str) -> list[str]:
        """Rumas que quedan entre la calle del lado indicado y esta ruma (de la más cercana a la calle hacia adentro)."""
        cols = self.columnas(ruma)
        i = cols.index(ruma)
        return cols[:i] if lado == "FRENTE" else cols[i + 1:][::-1]

    def zona_en(self, x: float, z: float) -> dict | None:
        for zn in self.zonas:
            if zn["x"] <= x <= zn["x"] + zn["w"] and zn["z"] <= z <= zn["z"] + zn["d"]:
                return zn
        return None

    def ruta(self, a: Punto, b: Punto) -> list[Punto]:
        """Recorrido por calles entre dos puntos de acceso (usa la transversal que menos alarga el viaje en x)."""
        if abs(a[1] - b[1]) < 0.5:
            return [a, b]
        mejor, largo = None, None
        for xl in self.transversales:
            l = abs(a[0] - xl) + abs(b[0] - xl)
            if largo is None or l < largo:
                mejor, largo = xl, l
        return [a, (mejor, a[1]), (mejor, b[1]), b]

    def distancia(self, a: Punto, b: Punto) -> float:
        """Metros de recorrido por calles entre dos puntos de acceso."""
        if abs(a[1] - b[1]) < 0.5:
            return abs(a[0] - b[0])
        mejor = None
        for xl in self.transversales:
            l = abs(a[0] - xl) + abs(b[0] - xl) + abs(a[1] - b[1])
            if mejor is None or l < mejor:
                mejor = l
        return mejor
