"""Gate: entrada y salida de contenedores del patio (Req. 8).

Entrada: valida el código ISO 6346, rechaza duplicados, pide ubicación al optimizador
y deposita el contenedor allí. Salida: el contenedor debe estar en el patio (en el tope
de su pila o en una grúa); calcula la estadía y la desviación respecto a la salida
estimada. Solo se guarda el ID numérico del operador de Gate (Ley 29733).
"""
from __future__ import annotations

from datetime import datetime

from backend.app.iso6346 import formatear, parsear
from backend.app.metricas import registrar_metrica
from backend.app.optimizador import sugerir_ubicacion
from backend.app.patio import Contenedor, ErrorPatio, Patio

SEGUNDOS_DIA = 86400


class ErrorDuplicado(ErrorPatio):
    """El contenedor ya está en el patio."""


class ErrorNoEncontrado(ErrorPatio):
    """El contenedor no está en el patio."""


def desviacion_dias(real: datetime, estimada: datetime) -> float:
    """Días entre la salida real y la estimada (positivo = salió tarde)."""
    return (real - estimada).total_seconds() / SEGUNDOS_DIA


class Gate:
    def __init__(self, patio: Patio, registrar_csv: bool = True):
        self.patio = patio
        self.registrar_csv = registrar_csv

    def registrar_entrada(self, contenedor: Contenedor, operador_gate_id: int) -> dict:
        with self.patio.candado:
            if contenedor.codigo in self.patio.contenedores:
                raise ErrorDuplicado(f"El contenedor {contenedor.codigo} ya está en el patio")
            sugerencia = sugerir_ubicacion(self.patio, contenedor.fecha_salida_estimada)
            self.patio.registrar(contenedor)
            self.patio.colocar(contenedor.codigo, sugerencia.ubicacion)
        if self.registrar_csv:
            registrar_metrica("gate_entrada", 1,
                              f"{contenedor.origen_datos}; operador_gate_id={operador_gate_id}; "
                              f"ubicacion={sugerencia.ubicacion.clave}",
                              f"codigo={contenedor.codigo}; score={sugerencia.score_optimizacion}")
        return {"exitoso": True, "codigo": contenedor.codigo,
                "ubicacion_sugerida": sugerencia.ubicacion,
                "score_optimizacion": sugerencia.score_optimizacion,
                "razonamiento": sugerencia.razonamiento}

    def registrar_salida(self, codigo: str, operador_gate_id: int,
                         fecha_salida_real: datetime | None = None) -> dict:
        codigo = formatear(parsear(codigo))
        real = fecha_salida_real or datetime.now().astimezone()
        with self.patio.candado:
            if codigo not in self.patio.contenedores:
                raise ErrorNoEncontrado(f"El contenedor {codigo} no está en el patio")
            c = self.patio.contenedores[codigo]
            if real.tzinfo is None:
                real = real.astimezone()
            if real <= c.fecha_entrada:
                raise ErrorPatio("La fecha de salida real debe ser posterior a la de entrada")
            if codigo in self.patio.posiciones:
                encima = self.patio.contar_encima(codigo)
                if encima:
                    raise ErrorPatio(f"El contenedor {codigo} tiene {encima} contenedor(es) "
                                     "encima: primero deben reubicarse con la grúa")
                self.patio.levantar(self.patio.posiciones[codigo])
            else:
                self.patio.en_grua.pop(codigo, None)
            self.patio.dar_de_baja(codigo)
        desviacion = round(desviacion_dias(real, c.fecha_salida_estimada), 3)
        estadia = round((real - c.fecha_entrada).total_seconds() / SEGUNDOS_DIA, 3)
        if self.registrar_csv:
            registrar_metrica("gate_salida_desviacion_dias", desviacion,
                              f"{c.origen_datos}; operador_gate_id={operador_gate_id}",
                              f"codigo={codigo}; estadia_dias={estadia}")
        return {"exitoso": True, "codigo": codigo, "fecha_salida_real": real.isoformat(),
                "estadia_dias": estadia, "desviacion_dias": desviacion}
