"""API REST del Optimizador de Patio (FastAPI). Sirve también el frontend en "/"."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.app import VERSION
from backend.app.iso6346 import (CodigoISO6346, ErrorISO6346, formatear,
                                 formatear_legible, parsear)
from backend.app.metricas import ahora_iso
from vision import lector

RAIZ = Path(__file__).resolve().parents[2]
DIR_FRONTEND = RAIZ / "frontend"

app = FastAPI(
    title="Optimizador de Patio - TRL 3",
    version=VERSION,
    description="Prototipo PROCIENCIA E041-2027-02 (UNDC). Todos los datos son DATOS_SINTETICOS.",
)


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


# El frontend se monta al final para no tapar las rutas de la API.
app.mount("/", StaticFiles(directory=DIR_FRONTEND, html=True), name="frontend")
