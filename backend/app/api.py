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

from backend.app import VERSION, citas, dercas, sistema, trazabilidad
from backend.app.iso6346 import (CodigoISO6346, ErrorISO6346, formatear,
                                 formatear_legible, parsear)
from backend.app.eventos import CicloGrua, EventoGrua
from backend.app.gate import ErrorDuplicado, ErrorNoEncontrado, Gate
from backend.app.metricas import ahora_iso, consultar_metricas, registrar_metrica
from backend.app.patio import Contenedor, ErrorPatio, Patio, Ubicacion
from backend.app.motor_plan import comparar as comparar_planes
from backend.app.optimizador import sugerir_ubicacion
from backend.app.percepcion import CAMARAS
from backend.app.simulador import comparar, crear_patio_demo
from vision import lector

RAIZ = Path(__file__).resolve().parents[2]
DIR_FRONTEND = RAIZ / "frontend"
RESULTADOS_SIMULACION = RAIZ / "evidencias" / "resultados_simulacion.json"

app = FastAPI(
    title="Optimizador de Patio - TRL 3",
    version=VERSION,
    description=("Prototipo PROCIENCIA E041-2027-02 (UNDC). Todos los datos son DATOS_SINTETICOS y todas las cifras "
                 "son una estimación en simulación con datos sintéticos. La interfaz está en / y el laboratorio del "
                 "gemelo (ciclo Tomar–Dejar, optimizador por fecha de salida, OCR) en /laboratorio/."),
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


# ---------------------------------------------------------------- Sistema integrado (semilla, turno, respaldo)

@app.get("/api/v1/sistema/semilla", tags=["sistema"])
def sistema_semilla() -> Response:
    """Datos iniciales del depósito de demostración: layout, gemelo, patio físico, citas, plan y recursos (DATOS_SINTETICOS)."""
    return Response(sistema.texto_semilla(), media_type="application/json")


@app.get("/api/v1/sistema/semilla.js", tags=["sistema"], include_in_schema=False)
def sistema_semilla_js() -> Response:
    """La misma semilla como script (`window.SEMILLA_SISTEMA`), para que la interfaz arranque sin esperas."""
    return Response(sistema.semilla_js(), media_type="text/javascript; charset=utf-8")


@app.get("/api/v1/sistema/turno", tags=["sistema"])
def sistema_turno() -> dict:
    """Resumen del turno calculado en el servidor: plan tradicional vs. optimizado, percepción, trazabilidad y 14 KPI."""
    return sistema.resumen_turno()


@app.post("/api/v1/sistema/respaldo", tags=["sistema"])
async def sistema_respaldo_guardar(request: Request) -> dict:
    """Guarda en memoria una copia del estado de la interfaz y devuelve su checksum SHA-256."""
    try:
        estado_ui = json.loads((await request.body()).decode("utf-8"))
        if not isinstance(estado_ui, dict):
            raise ValueError("El respaldo debe ser un objeto JSON")
        return sistema.guardar_respaldo(estado_ui)
    except ValueError as e:
        raise _error_400(e)


@app.get("/api/v1/sistema/respaldo", tags=["sistema"])
def sistema_respaldo_leer() -> dict:
    """Devuelve el último respaldo guardado (se pierde al reiniciar el servidor)."""
    r = sistema.leer_respaldo()
    if r is None:
        raise HTTPException(status_code=404, detail="No hay ningún respaldo guardado en este servidor")
    return r


# ---------------------------------------------------------------- Nomenclatura DERCAS

@app.get("/api/v1/dercas/{codigo}", tags=["dercas"])
def dercas_posicion(codigo: str) -> dict:
    """Interpreta una posición DERCAS (p. ej. PA02C.2) y da su equivalente en el gemelo de laboratorio."""
    try:
        p = dercas.parsear_posicion(codigo)
    except ErrorPatio as e:
        raise _error_400(e)
    b = next((x for x in sistema.semilla()["deposito"]["bloques"] if x["codigo"] == p.bloque), None)
    existe = bool(b) and p.fila <= b["filas"] and p.columna in b["columnas"] and p.nivel <= b["niveles_max"]
    r = {"codigo": p.codigo, "bloque": p.bloque, "fila": p.fila, "columna": p.columna, "nivel": p.nivel, "ruma": p.ruma,
         "ubicacion_laboratorio": dercas.a_ubicacion(p.codigo).model_dump(), "existe_en_deposito": existe}
    if existe:
        x, y, z = dercas.posicion_3d(b, p.fila, p.columna, p.nivel)
        r.update({"uso_bloque": b["uso"], "coordenadas_m": {"x": round(x, 2), "y": round(y, 2), "z": round(z, 2)}})
    return r


# ---------------------------------------------------------------- Citas

class SolicitudCita(BaseModel):
    cita: dict = Field(..., examples=[{"clase": "EXTERNA", "tipo": "INGRESO", "ventana": "09:00", "transportista": "Trans Demo SAC",
                                       "placa": "ABC-123", "contenedor": "CSQU3054383", "naviera": "NAN", "tipo_iso": "42G1"}])
    contexto: dict | None = Field(None, description="Opcional: ventanas, cupo_por_ventana, citas y gemelo. Por defecto, la semilla.")


@app.post("/api/v1/citas/validar", tags=["citas"])
def citas_validar(s: SolicitudCita) -> dict:
    """Valida una cita: datos obligatorios, ISO 6346, cupo de la ventana, duplicados y estado del contenedor en el gemelo."""
    ctx = sistema.contexto_citas()
    if s.contexto:
        ctx = {**ctx, **s.contexto}
    valida, errores = citas.validar(s.cita, ctx)
    return {"valida": valida, "errores": errores}


# ---------------------------------------------------------------- Plan de movimientos

class SolicitudPlan(BaseModel):
    parametros: dict | None = Field(None, description="Sobrescribe parámetros de la semilla: objetivo (servicio|costos|equilibrio), "
                                    "eficiencia (A|B|C), servicio (E|F), capacidad_depot_pct, meta_ttt_min",
                                    examples=[{"objetivo": "costos"}])
    incluir_plan: bool = Field(False, description="Incluir la secuencia completa de movimientos de cada cita")


@app.post("/api/v1/plan/comparar", tags=["plan"])
def plan_comparar(s: SolicitudPlan) -> dict:
    """Plan de movimientos tradicional vs. optimizado para las citas del día (DATOS_SINTETICOS)."""
    sem = sistema.semilla()
    par = {**sem["parametros"], **(s.parametros or {})}
    t0 = time.perf_counter()
    try:
        tr, op = comparar_planes(sem["deposito"], sem["gemelo"]["contenedores"], sem["citas"]["citas"], par)
    except (KeyError, TypeError, ValueError) as e:
        raise _error_400(e)
    r = {"origen_datos": "DATOS_SINTETICOS", "nota": "Estimación en simulación con datos sintéticos.", "parametros": par,
         "tradicional": tr["kpi"], "optimizado": op["kpi"], "mejora_pct": sistema.mejoras(tr["kpi"], op["kpi"]),
         "conflictos": citas.conflictos({c["id"]: c for c in sem["citas"]["citas"]}, op["plan"], par.get("meta_ttt_min") or 40),
         "tiempo_calculo_ms": round((time.perf_counter() - t0) * 1000, 1)}
    if s.incluir_plan:
        r["plan"] = {"tradicional": tr["plan"], "optimizado": op["plan"]}
    return r


# ---------------------------------------------------------------- Percepción (simulada)

@app.get("/api/v1/percepcion/turno", tags=["percepcion"])
def percepcion_turno(lecturas: int = Query(0, ge=0, le=2000, description="Cuántas lecturas devolver (las últimas)")) -> dict:
    """Resultado de la percepción «8 ojos» SIMULADA del turno: KPI, alertas y cámaras. No procesa imágenes."""
    per = sistema.turno()["percepcion"]
    return {"origen_datos": "DATOS_SINTETICOS", "nota": "Lecturas simuladas con un modelo probabilístico: no hay cámaras ni imágenes.",
            "kpi": per["kpi"], "camaras": CAMARAS, "alertas": per["alertas"], "lecturas": per["lecturas"][-lecturas:] if lecturas else []}


# ---------------------------------------------------------------- Trazabilidad

@app.get("/api/v1/trazabilidad/turno", tags=["trazabilidad"])
def trazabilidad_turno() -> dict:
    """KPI de trazabilidad, sellos horarios, matriz de controles BASC e incidencias del turno simulado."""
    tz = sistema.turno()["trazabilidad"]
    return {"origen_datos": "DATOS_SINTETICOS", "kpi": tz["kpi"], "sellos": tz["sellos"], "basc": tz["basc"], "incidencias": tz["incidencias"]}


@app.get("/api/v1/trazabilidad/contenedor/{codigo}", tags=["trazabilidad"])
def trazabilidad_contenedor(codigo: str) -> dict:
    """Historial encadenado de un contenedor en el turno simulado (quién lo tuvo, dónde estuvo, con qué evidencia)."""
    try:
        cid = formatear(parsear(codigo))
    except ErrorISO6346 as e:
        raise _error_400(e)
    tz = sistema.turno()["trazabilidad"]
    seqs = tz["por_contenedor"].get(cid)
    if not seqs:
        raise HTTPException(status_code=404, detail=f"El contenedor {cid} no tiene eventos en el turno simulado")
    return {"contenedor": cid, "eventos": [tz["registro"][s - 1] for s in seqs]}


class SolicitudCadena(BaseModel):
    registro: list[dict] = Field(..., description="Eventos en orden, cada uno con seq, fecha, hora, tipo, actor, rol, canal, "
                                 "detalle, evidencias, hash_prev y hash")


@app.post("/api/v1/trazabilidad/verificar", tags=["trazabilidad"])
def trazabilidad_verificar(s: SolicitudCadena) -> dict:
    """Verifica en el servidor (hashlib) la integridad de una cadena de eventos generada en el navegador."""
    t0 = time.perf_counter()
    integra, alterado = trazabilidad.verificar(s.registro)
    return {"integra": integra, "primer_evento_alterado": alterado, "eventos": len(s.registro),
            "ultimo_hash": s.registro[-1].get("hash") if s.registro else None,
            "tiempo_ms": round((time.perf_counter() - t0) * 1000, 1), "verificado_con": "Python hashlib (SHA-256)"}


# ---------------------------------------------------------------- KPI

@app.get("/api/v1/kpis/turno", tags=["kpis"])
def kpis_turno() -> dict:
    """Los 14 indicadores del turno simulado con semáforo, fórmula, detalle e histórico sintético."""
    return {"origen_datos": "DATOS_SINTETICOS", "nota": "Estimación en simulación con datos sintéticos; el histórico es una serie de referencia.",
            **sistema.turno()["kpis"]}


# ---------------------------------------------------------------- Métricas

@app.get("/api/v1/metricas", tags=["metricas"])
def metricas(metrica: str | None = None, version: str | None = None, desde: str | None = None,
             hasta: str | None = None, limite: int = Query(200, ge=1, le=5000)) -> list[dict]:
    """Consulta evidencias/metricas.csv filtrando por nombre, versión o fechas ISO 8601 (Req. 10.6)."""
    return consultar_metricas(metrica, version, desde, hasta)[-limite:]


# El frontend se monta al final para no tapar las rutas de la API.
app.mount("/", StaticFiles(directory=DIR_FRONTEND, html=True), name="frontend")
