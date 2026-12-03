"""Estado del patio de contenedores: núcleo del gemelo digital (Req. 3-5).

Un patio tiene bloques; cada bloque tiene bahías (a lo largo) y filas (a lo ancho);
cada par (bahía, fila) es una pila con niveles 1..altura_maxima.
"""
from __future__ import annotations

import hashlib
import json
import threading
from datetime import datetime
from typing import Iterator

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from backend.app import VERSION
from backend.app.iso6346 import ErrorISO6346, formatear, parsear

MARCA_SINTETICA = "DATOS_SINTETICOS"


class ErrorPatio(ValueError):
    """Operación inválida sobre el patio (ubicación ocupada, vacía, fuera de rango...)."""


class Ubicacion(BaseModel):
    """Coordenada de un slot: bloque, bahía, fila y nivel (1 = piso)."""

    model_config = ConfigDict(frozen=True)

    bloque: str = Field(..., pattern=r"^[A-Z0-9]{1,3}$", examples=["A"])
    bahia: int = Field(..., ge=1, examples=[1])
    fila: int = Field(..., ge=1, examples=[1])
    nivel: int = Field(..., ge=1, examples=[1])

    @property
    def clave(self) -> str:
        return f"{self.bloque}-{self.bahia}-{self.fila}-{self.nivel}"

    @property
    def pila(self) -> tuple[str, int, int]:
        return (self.bloque, self.bahia, self.fila)

    @classmethod
    def desde_clave(cls, clave: str) -> "Ubicacion":
        partes = clave.split("-")
        if len(partes) != 4:
            raise ErrorPatio(f"Clave de ubicación inválida: {clave}")
        return cls(bloque=partes[0], bahia=int(partes[1]), fila=int(partes[2]), nivel=int(partes[3]))


class Contenedor(BaseModel):
    """Contenedor registrado en el patio."""

    codigo: str = Field(..., examples=["CSQU3054383"])
    fecha_entrada: datetime
    fecha_salida_estimada: datetime
    peso_kg: float | None = Field(None, gt=0)
    tipo: str = Field("20DC", examples=["20DC", "40HC"])
    origen_datos: str = MARCA_SINTETICA

    @field_validator("codigo")
    @classmethod
    def _codigo_valido(cls, v: str) -> str:
        try:
            return formatear(parsear(v))
        except ErrorISO6346 as e:
            raise ValueError(str(e)) from None

    @model_validator(mode="after")
    def _fechas(self) -> "Contenedor":
        if self.fecha_salida_estimada <= self.fecha_entrada:
            raise ValueError("La fecha de salida estimada debe ser posterior a la de entrada")
        return self


class ConfigPatio(BaseModel):
    """Dimensiones y restricciones físicas del patio."""

    bloques: list[str] = Field(default_factory=lambda: ["A", "B"])
    bahias: int = Field(10, ge=1, le=60)
    filas: int = Field(6, ge=1, le=12)
    altura_maxima: int = Field(4, ge=1, le=8)
    capacidad_bahia: int | None = Field(
        None, ge=1, description="Máximo de contenedores por bahía (None = filas*altura)")

    @property
    def capacidad_total(self) -> int:
        por_bahia = min(self.filas * self.altura_maxima, self.capacidad_bahia or 10**9)
        return len(self.bloques) * self.bahias * por_bahia

    def descripcion(self) -> str:
        nb = len(self.bloques)
        return (f"{nb} bloque{'s' if nb > 1 else ''} x {self.bahias} bahías x {self.filas} filas x "
                f"{self.altura_maxima} niveles")


def nivel_riesgo(encima: int) -> str:
    """Riesgo de remoción según contenedores apilados encima (Req. 4.7: >2 = alto)."""
    if encima == 0:
        return "bajo"
    return "medio" if encima <= 2 else "alto"


class Patio:
    """Gemelo digital en memoria. Seguro para hilos (las rutas de FastAPI corren en hilos)."""

    def __init__(self, config: ConfigPatio | None = None):
        self.config = config or ConfigPatio()
        self.contenedores: dict[str, Contenedor] = {}
        self.posiciones: dict[str, Ubicacion] = {}
        self.pilas: dict[tuple[str, int, int], list[str]] = {}
        self.en_grua: dict[str, int] = {}  # codigo -> operador_id que lo sostiene
        self.secuencia = 0  # aumenta con cada cambio de estado (para el polling)
        self.ultimo_cambio = datetime.now().astimezone()
        self.candado = threading.RLock()

    # ------------------------------------------------------------ consultas
    def iterar_pilas(self) -> Iterator[tuple[str, int, int]]:
        for b in self.config.bloques:
            for bahia in range(1, self.config.bahias + 1):
                for fila in range(1, self.config.filas + 1):
                    yield (b, bahia, fila)

    def pila(self, clave_pila: tuple[str, int, int]) -> list[str]:
        return self.pilas.get(clave_pila, [])

    def ocupacion_bahia(self, bloque: str, bahia: int) -> int:
        return sum(len(self.pila((bloque, bahia, f))) for f in range(1, self.config.filas + 1))

    def contenedor_en(self, ub: Ubicacion) -> str | None:
        pila = self.pila(ub.pila)
        return pila[ub.nivel - 1] if ub.nivel <= len(pila) else None

    def contar_encima(self, codigo: str) -> int:
        ub = self.posiciones[codigo]
        return len(self.pila(ub.pila)) - ub.nivel

    def remociones_esperadas(self, codigo: str) -> int:
        """Contenedores encima que salen después que este (habrá que moverlos)."""
        ub = self.posiciones[codigo]
        salida = self.contenedores[codigo].fecha_salida_estimada
        return sum(1 for c in self.pila(ub.pila)[ub.nivel:]
                   if self.contenedores[c].fecha_salida_estimada > salida)

    @property
    def total_en_patio(self) -> int:
        return len(self.posiciones)

    # ------------------------------------------------------------ validaciones
    def validar_ubicacion(self, ub: Ubicacion) -> None:
        c = self.config
        if ub.bloque not in c.bloques:
            raise ErrorPatio(f"El bloque {ub.bloque} no existe (bloques: {', '.join(c.bloques)})")
        if ub.bahia > c.bahias or ub.fila > c.filas:
            raise ErrorPatio(f"Ubicación {ub.clave} fuera del patio ({c.descripcion()})")
        if ub.nivel > c.altura_maxima:
            raise ErrorPatio(f"Nivel {ub.nivel} supera la altura máxima de {c.altura_maxima}")

    def validar_dejar(self, ub: Ubicacion) -> None:
        """Comprueba que se pueda depositar un contenedor en `ub`."""
        self.validar_ubicacion(ub)
        altura = len(self.pila(ub.pila))
        if ub.nivel <= altura:
            raise ErrorPatio(f"La ubicación {ub.clave} está ocupada por "
                             f"{self.contenedor_en(ub)}")
        if ub.nivel != altura + 1:
            raise ErrorPatio(f"No se puede dejar en el nivel {ub.nivel}: la pila tiene "
                             f"{altura} contenedor(es); el siguiente nivel libre es {altura + 1}")
        cap = self.config.capacidad_bahia
        if cap and self.ocupacion_bahia(ub.bloque, ub.bahia) >= cap:
            raise ErrorPatio(f"La bahía {ub.bloque}-{ub.bahia} alcanzó su capacidad de {cap}")

    def ubicacion_libre_de_pila(self, clave_pila: tuple[str, int, int]) -> Ubicacion | None:
        """Siguiente ubicación libre de una pila, o None si no se puede apilar."""
        altura = len(self.pila(clave_pila))
        if altura >= self.config.altura_maxima:
            return None
        cap = self.config.capacidad_bahia
        if cap and self.ocupacion_bahia(clave_pila[0], clave_pila[1]) >= cap:
            return None
        b, bahia, fila = clave_pila
        return Ubicacion(bloque=b, bahia=bahia, fila=fila, nivel=altura + 1)

    # ------------------------------------------------------------ cambios de estado
    def _marcar_cambio(self) -> None:
        self.secuencia += 1
        self.ultimo_cambio = datetime.now().astimezone()

    def registrar(self, contenedor: Contenedor) -> None:
        """Da de alta un contenedor (aún sin ubicación)."""
        if contenedor.codigo in self.contenedores:
            raise ErrorPatio(f"El contenedor {contenedor.codigo} ya está registrado en el patio")
        self.contenedores[contenedor.codigo] = contenedor

    def colocar(self, codigo: str, ub: Ubicacion) -> None:
        """Deposita un contenedor registrado y sin ubicación en `ub`."""
        with self.candado:
            if codigo not in self.contenedores:
                raise ErrorPatio(f"El contenedor {codigo} no está registrado en el patio")
            if codigo in self.posiciones:
                raise ErrorPatio(f"El contenedor {codigo} ya está en {self.posiciones[codigo].clave}")
            self.validar_dejar(ub)
            self.pilas.setdefault(ub.pila, []).append(codigo)
            self.posiciones[codigo] = ub
            self._marcar_cambio()

    def levantar(self, ub: Ubicacion) -> str:
        """Retira el contenedor del tope de la pila en `ub` y lo devuelve."""
        with self.candado:
            self.validar_ubicacion(ub)
            codigo = self.contenedor_en(ub)
            if codigo is None:
                raise ErrorPatio(f"La ubicación {ub.clave} está vacía")
            encima = self.contar_encima(codigo)
            if encima:
                raise ErrorPatio(f"No se puede tomar {codigo}: tiene {encima} contenedor(es) encima")
            self.pilas[ub.pila].pop()
            del self.posiciones[codigo]
            self._marcar_cambio()
            return codigo

    def dar_de_baja(self, codigo: str) -> Contenedor:
        """Elimina un contenedor que ya no está en ninguna pila ni en grúa."""
        with self.candado:
            if codigo in self.posiciones or codigo in self.en_grua:
                raise ErrorPatio(f"El contenedor {codigo} sigue en el patio o en la grúa")
            c = self.contenedores.pop(codigo)
            self._marcar_cambio()
            return c

    # ------------------------------------------------------------ estado y serialización
    def estado(self) -> dict:
        """Estado completo para la API y las vistas 2D/3D."""
        with self.candado:
            slots = []
            for codigo, ub in self.posiciones.items():
                c = self.contenedores[codigo]
                encima = self.contar_encima(codigo)
                slots.append({
                    **ub.model_dump(), "clave": ub.clave, "codigo": codigo, "tipo": c.tipo,
                    "fecha_salida_estimada": c.fecha_salida_estimada.isoformat(),
                    "encima": encima, "riesgo": nivel_riesgo(encima),
                    "remociones_esperadas": self.remociones_esperadas(codigo),
                })
            slots.sort(key=lambda s: (s["bloque"], s["bahia"], s["fila"], s["nivel"]))
            return {
                "origen_datos": MARCA_SINTETICA,
                "version_sistema": VERSION,
                "secuencia": self.secuencia,
                "ultimo_cambio": self.ultimo_cambio.isoformat(),
                "config": self.config.model_dump(),
                "ocupacion": {"ocupados": self.total_en_patio,
                              "capacidad": self.config.capacidad_total,
                              "porcentaje": round(100 * self.total_en_patio
                                                  / self.config.capacidad_total, 1)},
                "en_grua": [{"codigo": c, "operador_id": o} for c, o in self.en_grua.items()],
                "contenedores": slots,
            }

    def _contenido_serializable(self) -> dict:
        return {
            "config": self.config.model_dump(),
            "contenedores": [c.model_dump(mode="json") for c in
                             sorted(self.contenedores.values(), key=lambda c: c.codigo)],
            "pilas": {"|".join(map(str, k)): v for k, v in sorted(self.pilas.items()) if v},
            "en_grua": dict(sorted(self.en_grua.items())),
        }

    def serializar(self) -> str:
        """Estado completo a JSON con timestamp, versión y checksum SHA-256 (Req. 5)."""
        with self.candado:
            datos = {
                "origen_datos": MARCA_SINTETICA,
                "version_sistema": VERSION,
                "timestamp_serializacion": datetime.now().astimezone().isoformat(),
                **self._contenido_serializable(),
            }
        datos["checksum"] = calcular_checksum(datos)
        return json.dumps(datos, ensure_ascii=False, indent=1)

    @classmethod
    def deserializar(cls, texto: str) -> "Patio":
        """Reconstruye el patio desde JSON; verifica el checksum y la coherencia."""
        try:
            datos = json.loads(texto)
        except json.JSONDecodeError as e:
            raise ErrorPatio(f"JSON inválido: {e}") from None
        checksum = datos.pop("checksum", None)
        if checksum != calcular_checksum(datos):
            raise ErrorPatio("Checksum inválido: el estado fue alterado o está incompleto")
        patio = cls(ConfigPatio(**datos["config"]))
        for c in datos["contenedores"]:
            patio.registrar(Contenedor(**c))
        for clave, codigos in datos["pilas"].items():
            b, bahia, fila = clave.split("|")
            for nivel, codigo in enumerate(codigos, start=1):
                patio.colocar(codigo, Ubicacion(bloque=b, bahia=int(bahia), fila=int(fila),
                                                nivel=nivel))
        for codigo, operador in datos["en_grua"].items():
            if codigo not in patio.contenedores:
                raise ErrorPatio(f"Contenedor en grúa {codigo} no registrado")
            patio.en_grua[codigo] = int(operador)
        return patio

    def equivale_a(self, otro: "Patio") -> bool:
        return self._contenido_serializable() == otro._contenido_serializable()


def calcular_checksum(datos: dict) -> str:
    """SHA-256 del JSON canónico (claves ordenadas, sin espacios)."""
    canonico = json.dumps(datos, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonico.encode("utf-8")).hexdigest()
