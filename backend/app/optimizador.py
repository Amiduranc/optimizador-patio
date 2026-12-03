"""Optimizador de ubicación (Req. 6): heurística voraz basada en fecha de salida.

Idea: un contenedor X solo provoca remociones futuras si se apila sobre otro que
sale antes que X. Para cada pila con espacio se calcula un costo:

  - bloqueos:  contenedores de la pila que salen antes que X (cada uno obligará a
               mover X). Peso alto: es lo que se quiere evitar.
  - holgura:   si no bloquea, días entre la salida de X y la salida más temprana
               de la pila. Se prefiere la holgura pequeña para reservar las pilas
               de salida tardía a contenedores de salida tardía.
  - pila vacía: costo fijo moderado (no bloquea, pero consume una pila libre).
  - altura:    penalización leve por nivel (accesibilidad).

score = 100 / (1 + costo), en [0, 100]. Respeta altura máxima y capacidad por bahía.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from backend.app.patio import ErrorPatio, Patio, Ubicacion

PESO_BLOQUEO = 10.0
COSTO_PILA_VACIA = 1.0
HOLGURA_REFERENCIA_DIAS = 7.0
HOLGURA_MAXIMA = 1.5
PESO_ALTURA = 0.05


@dataclass
class Sugerencia:
    ubicacion: Ubicacion
    score_optimizacion: float
    razonamiento: str
    bloqueos: int
    alternativas: list[Ubicacion] = field(default_factory=list)


def costo_pila(patio: Patio, codigos_pila: list[str], salida: datetime,
               nivel: int) -> tuple[float, int, str]:
    """Costo de dejar un contenedor con `salida` sobre la pila dada."""
    if not codigos_pila:
        return COSTO_PILA_VACIA + PESO_ALTURA * (nivel - 1), 0, "pila vacía"
    salidas = [patio.contenedores[c].fecha_salida_estimada for c in codigos_pila]
    bloqueos = sum(1 for s in salidas if s < salida)
    if bloqueos:
        return (PESO_BLOQUEO * bloqueos + PESO_ALTURA * (nivel - 1), bloqueos,
                f"bloquearía {bloqueos} contenedor(es) que salen antes")
    holgura = (min(salidas) - salida).total_seconds() / 86400
    costo = min(holgura / HOLGURA_REFERENCIA_DIAS, HOLGURA_MAXIMA) + PESO_ALTURA * (nivel - 1)
    return costo, 0, f"no bloquea; la pila sale {holgura:.1f} días después"


def sugerir_ubicacion(patio: Patio, salida: datetime,
                      excluir_pila: tuple[str, int, int] | None = None,
                      n_alternativas: int = 3) -> Sugerencia:
    """Mejor ubicación para un contenedor con fecha de salida estimada `salida`.

    Lanza ErrorPatio("Patio lleno ...") si no hay ninguna ubicación disponible.
    """
    candidatos = []
    with patio.candado:
        for clave in patio.iterar_pilas():
            if clave == excluir_pila:
                continue
            ub = patio.ubicacion_libre_de_pila(clave)
            if ub is None:
                continue
            costo, bloqueos, motivo = costo_pila(patio, patio.pila(clave), salida, ub.nivel)
            candidatos.append((costo, clave, ub, bloqueos, motivo))
    if not candidatos:
        raise ErrorPatio("Patio lleno: no existe ninguna ubicación disponible")
    candidatos.sort(key=lambda x: (x[0], x[1]))
    costo, _, ub, bloqueos, motivo = candidatos[0]
    return Sugerencia(
        ubicacion=ub, score_optimizacion=round(100 / (1 + costo), 1),
        razonamiento=f"{ub.clave}: {motivo}.", bloqueos=bloqueos,
        alternativas=[c[2] for c in candidatos[1:1 + n_alternativas]])


def ubicar_optimizado(patio: Patio, contenedor, excluir_pila=None) -> Ubicacion | None:
    """Adaptador para el simulador: devuelve solo la ubicación (None si está lleno)."""
    try:
        return sugerir_ubicacion(patio, contenedor.fecha_salida_estimada, excluir_pila,
                                 n_alternativas=0).ubicacion
    except ErrorPatio:
        return None
