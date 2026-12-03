"""Ciclo de grúa Tomar–Dejar sin digitación (Req. 3).

El operador indica solo la ubicación (o la grúa la reporta); el código se infiere
del gemelo digital. Si además envía el código (p. ej. leído por OCR), se verifica.
Cada evento mide la latencia de actualización del gemelo y se registra en
evidencias/metricas.csv. Solo se guarda el ID numérico del operador (Ley 29733).
"""
from __future__ import annotations

import time
from collections import deque
from datetime import datetime
from enum import Enum

from pydantic import BaseModel, Field

from backend.app.iso6346 import formatear, parsear
from backend.app.metricas import registrar_metrica
from backend.app.patio import ErrorPatio, Patio, Ubicacion

LIMITE_HISTORIAL = 500


class TipoEvento(str, Enum):
    TOMAR = "TOMAR"
    DEJAR = "DEJAR"


class EventoGrua(BaseModel):
    """Evento registrado de la grúa."""

    tipo: TipoEvento
    codigo: str
    ubicacion: Ubicacion
    operador_id: int = Field(..., gt=0)
    timestamp: datetime
    duracion_ms: float = Field(..., description="Latencia de actualización del gemelo digital")


class CicloGrua:
    """Registra eventos Tomar/Dejar sobre un Patio."""

    def __init__(self, patio: Patio, registrar_csv: bool = True):
        self.patio = patio
        self.registrar_csv = registrar_csv
        self.historial: deque[EventoGrua] = deque(maxlen=LIMITE_HISTORIAL)

    def _codigo_opcional(self, codigo: str | None) -> str | None:
        return formatear(parsear(codigo)) if codigo else None

    def _cerrar_evento(self, tipo: TipoEvento, codigo: str, ub: Ubicacion, operador_id: int,
                       inicio: float) -> EventoGrua:
        evento = EventoGrua(tipo=tipo, codigo=codigo, ubicacion=ub, operador_id=operador_id,
                            timestamp=datetime.now().astimezone(),
                            duracion_ms=round((time.perf_counter() - inicio) * 1000, 3))
        self.historial.append(evento)
        if self.registrar_csv:
            registrar_metrica(
                f"ciclo_{tipo.value.lower()}_ms", evento.duracion_ms,
                f"DATOS_SINTETICOS; ubicacion={ub.clave}; operador_id={operador_id}",
                f"codigo={codigo}; cambio de estado del gemelo digital")
        return evento

    def tomar(self, ubicacion: Ubicacion, operador_id: int, codigo: str | None = None) -> EventoGrua:
        """Levanta el contenedor del tope de `ubicacion` y lo deja en la grúa del operador."""
        inicio = time.perf_counter()
        codigo = self._codigo_opcional(codigo)
        with self.patio.candado:
            ocupado = [c for c, op in self.patio.en_grua.items() if op == operador_id]
            if ocupado:
                raise ErrorPatio(f"La grúa del operador {operador_id} ya sostiene {ocupado[0]}; "
                                 "primero debe dejarlo")
            self.patio.validar_ubicacion(ubicacion)
            presente = self.patio.contenedor_en(ubicacion)
            if presente is None:
                raise ErrorPatio(f"No se puede tomar: la ubicación {ubicacion.clave} está vacía")
            if codigo and codigo != presente:
                raise ErrorPatio(f"El código leído {codigo} no coincide con el registrado en "
                                 f"{ubicacion.clave} ({presente})")
            levantado = self.patio.levantar(ubicacion)
            self.patio.en_grua[levantado] = operador_id
        return self._cerrar_evento(TipoEvento.TOMAR, levantado, ubicacion, operador_id, inicio)

    def dejar(self, ubicacion: Ubicacion, operador_id: int, codigo: str | None = None) -> EventoGrua:
        """Deposita en `ubicacion` el contenedor que sostiene la grúa del operador."""
        inicio = time.perf_counter()
        codigo = self._codigo_opcional(codigo)
        with self.patio.candado:
            en_mano = [c for c, op in self.patio.en_grua.items() if op == operador_id]
            if not en_mano:
                raise ErrorPatio(f"La grúa del operador {operador_id} no sostiene ningún contenedor")
            if codigo and codigo != en_mano[0]:
                raise ErrorPatio(f"El código {codigo} no es el que sostiene la grúa ({en_mano[0]})")
            self.patio.colocar(en_mano[0], ubicacion)  # valida ocupada / flotante / altura
            del self.patio.en_grua[en_mano[0]]
        return self._cerrar_evento(TipoEvento.DEJAR, en_mano[0], ubicacion, operador_id, inicio)

    def ultimos(self, n: int = 20) -> list[EventoGrua]:
        return list(self.historial)[-n:][::-1]
