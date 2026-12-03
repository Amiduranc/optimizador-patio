"""API REST del Optimizador de Patio (FastAPI). Sirve también el frontend en "/"."""
from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.app import VERSION
from backend.app.iso6346 import (CodigoISO6346, ErrorISO6346, formatear,
                                 formatear_legible, parsear)
from backend.app.eventos import CicloGrua, EventoGrua
from backend.app.gate import ErrorDuplicado, ErrorNoEncontrado, Gate
from backend.app.metricas import ahora_iso, consultar_metricas, registrar_metrica
from backend.app.patio import Contenedor, ErrorPatio, Patio, Ubicacion
from backend.app.optimizador import sugerir_ubicacion
from backend.app.simulador import comparar, crear_patio_demo
from vision import lector

RAIZ = Path(__file__).resolve().parents[2]
DIR_FRONTEND = RAIZ / "frontend"
RESULTADOS_SIMULACION = RAIZ / "evidencias" / "resultados_simulacion.json"

app = FastAPI(
    title="Optimizador de Patio - TRL 3",
    version=VERSION,
    description="Prototipo PROCIENCIA E041-2027-02 (UNDC). Todos los datos son DATOS_SINTETICOS.",
)


class EstadoApp:
    """Gemelo digital en memoria compartido por todas las rutas."""

    def __init__(self) -> None:
        self.reiniciar()

    def reiniciar(self, patio: Patio | None = None) -> None:
        self.patio = patio or crear_patio_demo()
        self.ciclo = CicloGrua(self.patio)
        self.gate = Gate(self.patio)


estado = EstadoApp()  # datos demo (DATOS_SINTETICOS) al arrancar


def _error_400(e: Exception) -> HTTPException:
    return HTTPException(status_code=400, detail=str(e))


@app.get("/health", tags=["sistema"])
def health() -> dict:
    """Estado del sistema y versión (Req. 11.7)."""
    return {"status": "ok", "version": VERSION, "timestamp": ahora_iso()}


# ---------------------------------------------------------------- ISO 6346

class SolicitudCodigo(BaseModel):
    codigo: str = Field(..., examples=["CSQU3054383"])


@app.post("/api/v1/iso/parsear", response_model=CodigoISO6346, tags=["iso6346"])
def iso_parsear(solicitud: SolicitudCodigo) -> CodigoISO6346:
    """Parsea y valida un código ISO 6346 (incluido el dígito de control)."""
    try:
        return parsear(solicitud.codigo)
    except ErrorISO6346 as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/v1/iso/formatear", tags=["iso6346"])
def iso_formatear(codigo: CodigoISO6346) -> dict:
    """Formatea un código ISO 6346 validado a 11 caracteres."""
    return {"codigo": formatear(codigo), "legible": formatear_legible(codigo)}


@app.get("/api/v1/iso/ocr-estado", tags=["iso6346"])
def iso_ocr_estado() -> dict:
    """Indica si el OCR (easyocr) está instalado en este servidor."""
    disponible = lector.ocr_disponible()
    return {"disponible": disponible,
            "mensaje": "OCR disponible" if disponible else lector.MENSAJE_NO_DISPONIBLE}


@app.post("/api/v1/iso/leer", tags=["iso6346"])
async def iso_leer(imagen: UploadFile = File(...)) -> dict:
    """Lee el código ISO 6346 desde una imagen de contenedor (OCR opcional)."""
    return lector.leer_codigo_desde_imagen(await imagen.read())


# ---------------------------------------------------------------- Ciclo grúa

class SolicitudGrua(BaseModel):
    ubicacion: Ubicacion
    operador_id: int = Field(..., gt=0, description="ID numérico (sin datos personales)",
                             examples=[7])
    codigo: str | None = Field(None, description="Opcional: código leído por OCR para verificar",
                               examples=[None])


@app.post("/api/v1/grua/tomar", response_model=EventoGrua, tags=["grua"])
def grua_tomar(s: SolicitudGrua) -> EventoGrua:
    """Evento TOMAR: levanta el contenedor del tope de la ubicación (Req. 3)."""
    try:
        return estado.ciclo.tomar(s.ubicacion, s.operador_id, s.codigo)
    except (ErrorPatio, ErrorISO6346) as e:
        raise _error_400(e)


@app.post("/api/v1/grua/dejar", response_model=EventoGrua, tags=["grua"])
def grua_dejar(s: SolicitudGrua) -> EventoGrua:
    """Evento DEJAR: deposita en la ubicación el contenedor que sostiene la grúa (Req. 3)."""
    try:
        return estado.ciclo.dejar(s.ubicacion, s.operador_id, s.codigo)
    except (ErrorPatio, ErrorISO6346) as e:
        raise _error_400(e)


@app.get("/api/v1/grua/eventos", response_model=list[EventoGrua], tags=["grua"])
def grua_eventos(n: int = 20) -> list[EventoGrua]:
    """Últimos eventos de grúa (más reciente primero)."""
    return estado.ciclo.ultimos(n)


# ---------------------------------------------------------------- Gemelo digital

@app.get("/api/v1/gemelo/estado", tags=["gemelo"])
def gemelo_estado(desde_secuencia: int | None = Query(
        None, description="Si no hubo cambios desde esta secuencia, responde sin_cambios")) -> dict:
    """Estado completo del patio (Req. 4.1-4.2). Las vistas lo consultan cada 2 s."""
    p = estado.patio
    if desde_secuencia is not None and desde_secuencia == p.secuencia:
        return {"sin_cambios": True, "secuencia": p.secuencia, "ultimo_cambio": p.ultimo_cambio.isoformat()}
    return estado.patio.estado()


@app.get("/api/v1/gemelo/ubicaciones", tags=["gemelo"])
def gemelo_ubicaciones(bloque: str | None = None, bahia: int | None = None,
                       fila: int | None = None, nivel: int | None = None) -> list[dict]:
    """Contenedores filtrados por bloque, bahía, fila y/o nivel (Req. 4.3)."""
    filtros = {"bloque": bloque, "bahia": bahia, "fila": fila, "nivel": nivel}
    return [s for s in estado.patio.estado()["contenedores"]
            if all(v is None or s[k] == v for k, v in filtros.items())]


@app.get("/api/v1/gemelo/ubicacion/{bloque}/{bahia}/{fila}/{nivel}", tags=["gemelo"])
def gemelo_ubicacion(bloque: str, bahia: int, fila: int, nivel: int) -> dict:
    """Estado de un slot: código o vacío."""
    try:
        ub = Ubicacion(bloque=bloque, bahia=bahia, fila=fila, nivel=nivel)
        estado.patio.validar_ubicacion(ub)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    codigo = estado.patio.contenedor_en(ub)
    return {"ubicacion": ub.model_dump(), "clave": ub.clave, "ocupado": codigo is not None,
            "codigo": codigo}


@app.get("/api/v1/gemelo/riesgo-remociones", tags=["gemelo"])
def gemelo_riesgo() -> list[dict]:
    """Contenedores con más de 2 unidades apiladas encima (Req. 4.7)."""
    return [s for s in estado.patio.estado()["contenedores"] if s["encima"] > 2]


@app.get("/api/v1/gemelo/exportar", tags=["gemelo"])
def gemelo_exportar() -> Response:
    """Serializa el estado completo a JSON con timestamp, versión y checksum (Req. 5)."""
    return Response(estado.patio.serializar(), media_type="application/json",
                    headers={"Content-Disposition": "attachment; filename=estado_gemelo.json"})


@app.post("/api/v1/gemelo/importar", tags=["gemelo"])
async def gemelo_importar(request: Request) -> dict:
    """Reconstruye el gemelo desde el JSON exportado (verifica el checksum)."""
    texto = (await request.body()).decode("utf-8")
    try:
        patio = Patio.deserializar(texto)
    except (ErrorPatio, ValueError, KeyError) as e:
        raise _error_400(e)
    estado.reiniciar(patio)
    registrar_metrica("gemelo_importado_contenedores", patio.total_en_patio,
                      "DATOS_SINTETICOS", "estado restaurado desde JSON con checksum válido")
    return {"exitoso": True, "contenedores": patio.total_en_patio, "secuencia": patio.secuencia}


@app.post("/api/v1/demo/reiniciar", tags=["sistema"])
def demo_reiniciar() -> dict:
    """Vuelve a cargar el patio de demostración (DATOS_SINTETICOS)."""
    estado.reiniciar()
    return {"exitoso": True, "contenedores": estado.patio.total_en_patio}


# ---------------------------------------------------------------- Optimizador

class SolicitudSugerencia(BaseModel):
    codigo: str | None = Field(None, description="Contenedor ya registrado (en grúa o en patio)",
                               examples=["CSQU3054383"])
    fecha_salida_estimada: datetime | None = Field(
        None, description="Para un contenedor nuevo: su fecha de salida estimada")


class RespuestaSugerencia(BaseModel):
    ubicacion: Ubicacion
    score_optimizacion: float = Field(..., ge=0, le=100)
    razonamiento: str
    bloqueos: int
    alternativas: list[Ubicacion]
    tiempo_calculo_ms: float


@app.post("/api/v1/optimizador/sugerir", response_model=RespuestaSugerencia, tags=["optimizador"])
def optimizador_sugerir(s: SolicitudSugerencia) -> RespuestaSugerencia:
    """Ubicación óptima para un contenedor según su fecha de salida (Req. 6)."""
    p = estado.patio
    if s.codigo:
        try:
            codigo = formatear(parsear(s.codigo))
        except ErrorISO6346 as e:
            raise _error_400(e)
        if codigo not in p.contenedores:
            raise HTTPException(status_code=404, detail=f"El contenedor {codigo} no está en el patio")
        salida = p.contenedores[codigo].fecha_salida_estimada
        excluir = p.posiciones[codigo].pila if codigo in p.posiciones else None
    elif s.fecha_salida_estimada:
        salida, excluir = s.fecha_salida_estimada, None
        if salida.tzinfo is None:
            salida = salida.astimezone()
    else:
        raise HTTPException(status_code=400, detail="Indique codigo o fecha_salida_estimada")
    t0 = time.perf_counter()
    try:
        sug = sugerir_ubicacion(p, salida, excluir_pila=excluir)
    except ErrorPatio as e:
        raise HTTPException(status_code=409, detail=str(e))
    return RespuestaSugerencia(**sug.__dict__, tiempo_calculo_ms=round((time.perf_counter() - t0) * 1000, 3))


class SolicitudComparacion(BaseModel):
    tamanio_muestra: int = Field(100, ge=20, le=1000, examples=[100])
    semillas: int = Field(3, ge=1, le=10, description="Número de repeticiones con semillas distintas")
    sigma_horas: float = Field(12.0, ge=0, le=96, description="Desvío de la salida real vs. estimada")


@app.post("/api/v1/optimizador/comparar", tags=["optimizador"])
def optimizador_comparar(s: SolicitudComparacion) -> dict:
    """Simulación Optimizador vs. Tradicional con DATOS_SINTETICOS (Req. 7)."""
    return comparar(s.tamanio_muestra, list(range(1, s.semillas + 1)), s.sigma_horas)


@app.get("/api/v1/optimizador/comparacion", tags=["optimizador"])
def optimizador_comparacion() -> dict:
    """Últimos resultados oficiales generados por scripts/generar_evidencias.py."""
    if not RESULTADOS_SIMULACION.exists():
        raise HTTPException(status_code=404, detail="Aún no se generaron resultados de simulación")
    return json.loads(RESULTADOS_SIMULACION.read_text(encoding="utf-8"))


# ---------------------------------------------------------------- Gate

class SolicitudEntrada(BaseModel):
    codigo: str = Field(..., examples=["CSQU3054383"])
    fecha_salida_estimada: datetime
    fecha_entrada: datetime | None = Field(None, description="Por defecto, ahora")
    peso_kg: float | None = Field(None, gt=0)
    tipo: str = Field("20DC", examples=["20DC", "40HC"])
    operador_gate_id: int = Field(..., gt=0, examples=[3])


class SolicitudSalida(BaseModel):
    codigo: str = Field(..., examples=["CSQU3054383"])
    fecha_salida_real: datetime | None = Field(None, description="Por defecto, ahora")
    operador_gate_id: int = Field(..., gt=0, examples=[3])


@app.post("/api/v1/gate/entrada", tags=["gate"])
def gate_entrada(s: SolicitudEntrada) -> dict:
    """Registra la entrada y ubica el contenedor donde sugiere el optimizador (Req. 8)."""
    entrada = s.fecha_entrada or datetime.now().astimezone()
    try:
        contenedor = Contenedor(codigo=s.codigo, fecha_entrada=entrada,
                                fecha_salida_estimada=s.fecha_salida_estimada,
                                peso_kg=s.peso_kg, tipo=s.tipo)
    except ValueError as e:
        errores = getattr(e, "errors", None)
        raise HTTPException(status_code=400, detail=errores()[0]["msg"].removeprefix("Value error, ")
                            if callable(errores) else str(e))
    try:
        return estado.gate.registrar_entrada(contenedor, s.operador_gate_id)
    except ErrorDuplicado as e:
        raise HTTPException(status_code=409, detail=str(e))
    except ErrorPatio as e:
        raise HTTPException(status_code=409, detail=str(e))


@app.post("/api/v1/gate/salida", tags=["gate"])
def gate_salida(s: SolicitudSalida) -> dict:
    """Registra la salida, la estadía y la desviación vs. la salida estimada (Req. 8)."""
    try:
        return estado.gate.registrar_salida(s.codigo, s.operador_gate_id, s.fecha_salida_real)
    except ErrorNoEncontrado as e:
        raise HTTPException(status_code=404, detail=str(e))
    except (ErrorPatio, ErrorISO6346) as e:
        raise _error_400(e)


# ---------------------------------------------------------------- Métricas

@app.get("/api/v1/metricas", tags=["metricas"])
def metricas(metrica: str | None = None, version: str | None = None, desde: str | None = None,
             hasta: str | None = None, limite: int = Query(200, ge=1, le=5000)) -> list[dict]:
    """Consulta evidencias/metricas.csv filtrando por nombre, versión o fechas ISO 8601 (Req. 10.6)."""
    return consultar_metricas(metrica, version, desde, hasta)[-limite:]


# El frontend se monta al final para no tapar las rutas de la API.
app.mount("/", StaticFiles(directory=DIR_FRONTEND, html=True), name="frontend")
