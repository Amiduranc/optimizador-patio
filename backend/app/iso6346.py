"""Código ISO 6346: parser, dígito de control y formateo (Req. 1-2).

Estructura de 11 caracteres:
    propietario (3 letras) + categoría (U, J o Z) + serie (6 dígitos) + dígito de control.
"""
from __future__ import annotations

import re

from pydantic import BaseModel, ConfigDict, Field, model_validator

# Valores de letras según ISO 6346 (se omiten los múltiplos de 11: 11, 22, 33).
VALORES_LETRA = {
    "A": 10, "B": 12, "C": 13, "D": 14, "E": 15, "F": 16, "G": 17, "H": 18,
    "I": 19, "J": 20, "K": 21, "L": 23, "M": 24, "N": 25, "O": 26, "P": 27,
    "Q": 28, "R": 29, "S": 30, "T": 31, "U": 32, "V": 34, "W": 35, "X": 36,
    "Y": 37, "Z": 38,
}
CATEGORIAS_VALIDAS = "UJZ"  # U: carga, J: equipo desmontable, Z: tráiler/chasis
PATRON_ISO = re.compile(r"^[A-Z]{3}[UJZ][0-9]{6}[0-9]$")


class ErrorISO6346(ValueError):
    """Código ISO 6346 inválido, con mensaje descriptivo."""


def calcular_digito_control(base: str) -> int:
    """Calcula el dígito de control a partir de los 10 primeros caracteres.

    Suma de valor(carácter) * 2^posición, módulo 11; un resto de 10 se toma como 0.
    """
    base = base.upper()
    if len(base) != 10:
        raise ErrorISO6346(f"La base debe tener 10 caracteres, se recibieron {len(base)}")
    suma = 0
    for posicion, caracter in enumerate(base):
        if caracter.isdigit():
            valor = int(caracter)
        elif caracter in VALORES_LETRA:
            valor = VALORES_LETRA[caracter]
        else:
            raise ErrorISO6346(f"Carácter inválido '{caracter}' en la posición {posicion + 1}")
        suma += valor * (2 ** posicion)
    return suma % 11 % 10


class CodigoISO6346(BaseModel):
    """Código ISO 6346 validado (inmutable)."""

    model_config = ConfigDict(frozen=True)

    codigo_propietario: str = Field(..., pattern=r"^[A-Z]{3}$", examples=["CSQ"])
    categoria_equipo: str = Field(..., pattern=r"^[UJZ]$", examples=["U"])
    numero_serie: str = Field(..., pattern=r"^[0-9]{6}$", examples=["305438"])
    digito_control: str = Field(..., pattern=r"^[0-9]$", examples=["3"])

    @model_validator(mode="after")
    def _validar_digito(self) -> "CodigoISO6346":
        base = self.codigo_propietario + self.categoria_equipo + self.numero_serie
        esperado = calcular_digito_control(base)
        if int(self.digito_control) != esperado:
            raise ErrorISO6346(
                f"Dígito de control inválido para {base}: se esperaba {esperado}, "
                f"se recibió {self.digito_control}"
            )
        return self


def normalizar(texto: str) -> str:
    """Pasa a mayúsculas y elimina espacios, guiones y puntos."""
    return re.sub(r"[\s\-\.]", "", texto or "").upper()


def parsear(texto: str) -> CodigoISO6346:
    """Parser: cadena -> CodigoISO6346. Lanza ErrorISO6346 con mensaje descriptivo."""
    codigo = normalizar(texto)
    if len(codigo) != 11:
        raise ErrorISO6346(f"El código debe tener 11 caracteres, se recibieron {len(codigo)}")
    if not codigo.isalnum():
        raise ErrorISO6346("El código solo puede contener letras y dígitos")
    if not codigo[:3].isalpha():
        raise ErrorISO6346("El código de propietario (posiciones 1-3) debe ser de 3 letras")
    if codigo[3] not in CATEGORIAS_VALIDAS:
        raise ErrorISO6346(
            f"Categoría de equipo '{codigo[3]}' inválida; debe ser U, J o Z"
        )
    if not codigo[4:10].isdigit():
        raise ErrorISO6346("El número de serie (posiciones 5-10) debe tener 6 dígitos")
    if not codigo[10].isdigit():
        raise ErrorISO6346("El dígito de control (posición 11) debe ser numérico")
    try:
        return CodigoISO6346(
            codigo_propietario=codigo[0:3],
            categoria_equipo=codigo[3],
            numero_serie=codigo[4:10],
            digito_control=codigo[10],
        )
    except ValueError as e:  # pydantic envuelve el ErrorISO6346
        errores = getattr(e, "errors", None)
        mensaje = errores()[0]["msg"] if callable(errores) else str(e)
        raise ErrorISO6346(mensaje.removeprefix("Value error, ")) from None


def formatear(codigo: CodigoISO6346) -> str:
    """Pretty printer: CodigoISO6346 -> cadena compacta de 11 caracteres."""
    return (codigo.codigo_propietario + codigo.categoria_equipo
            + codigo.numero_serie + codigo.digito_control)


def formatear_legible(codigo: CodigoISO6346) -> str:
    """Formato tal como se pinta en el contenedor: 'CSQU 305438 3'."""
    return (f"{codigo.codigo_propietario}{codigo.categoria_equipo} "
            f"{codigo.numero_serie} {codigo.digito_control}")


def es_valido(texto: str) -> bool:
    """True si el texto es un código ISO 6346 válido."""
    try:
        parsear(texto)
        return True
    except ErrorISO6346:
        return False


def completar_codigo(propietario: str, categoria: str, serie: str) -> str:
    """Construye un código válido calculando su dígito de control (datos sintéticos)."""
    base = f"{propietario}{categoria}{serie}".upper()
    return base + str(calcular_digito_control(base))
