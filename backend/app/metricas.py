"""Registro de métricas TRL 3 en evidencias/metricas.csv (Req. 10).

Columnas: fecha_iso8601, version, metrica, valor, condiciones, notas.
La ruta puede cambiarse con la variable de entorno METRICAS_CSV (usada por las pruebas).
"""
from __future__ import annotations

import csv
import os
import threading
from datetime import datetime
from pathlib import Path

from backend.app import VERSION

ENCABEZADOS = ["fecha_iso8601", "version", "metrica", "valor", "condiciones", "notas"]
RAIZ_PROYECTO = Path(__file__).resolve().parents[2]
RUTA_POR_DEFECTO = RAIZ_PROYECTO / "evidencias" / "metricas.csv"

_candado = threading.Lock()


def ruta_metricas() -> Path:
    """Devuelve la ruta activa del CSV de métricas."""
    return Path(os.environ.get("METRICAS_CSV", RUTA_POR_DEFECTO))


def ahora_iso() -> str:
    """Marca de tiempo ISO 8601 con zona horaria local."""
    return datetime.now().astimezone().isoformat(timespec="milliseconds")


def _asegurar_encabezados(ruta: Path) -> None:
    """Crea el CSV con encabezados o valida los existentes (Req. 10.5)."""
    if not ruta.exists() or ruta.stat().st_size == 0:
        ruta.parent.mkdir(parents=True, exist_ok=True)
        with ruta.open("w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow(ENCABEZADOS)
        return
    with ruta.open(newline="", encoding="utf-8") as f:
        primera = next(csv.reader(f), [])
    if primera != ENCABEZADOS:
        raise ValueError(
            f"Encabezados inválidos en {ruta}: {primera}. Esperados: {ENCABEZADOS}"
        )


def registrar_metrica(metrica: str, valor: float | int | str, condiciones: str = "",
                      notas: str = "") -> dict:
    """Agrega una fila al CSV de métricas y la devuelve como diccionario."""
    fila = {
        "fecha_iso8601": ahora_iso(),
        "version": VERSION,
        "metrica": metrica,
        "valor": valor,
        "condiciones": condiciones,
        "notas": notas,
    }
    ruta = ruta_metricas()
    with _candado:
        _asegurar_encabezados(ruta)
        with ruta.open("a", newline="", encoding="utf-8") as f:
            csv.DictWriter(f, fieldnames=ENCABEZADOS).writerow(fila)
    return fila


def consultar_metricas(metrica: str | None = None, version: str | None = None,
                       desde: str | None = None, hasta: str | None = None) -> list[dict]:
    """Filtra métricas por nombre, versión o rango de fechas ISO 8601 (Req. 10.6)."""
    ruta = ruta_metricas()
    if not ruta.exists():
        return []
    with ruta.open(newline="", encoding="utf-8") as f:
        filas = list(csv.DictReader(f))
    resultado = []
    for fila in filas:
        if metrica and fila["metrica"] != metrica:
            continue
        if version and fila["version"] != version:
            continue
        if desde and fila["fecha_iso8601"] < desde:
            continue
        if hasta and fila["fecha_iso8601"] > hasta:
            continue
        resultado.append(fila)
    return resultado
