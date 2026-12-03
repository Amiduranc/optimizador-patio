"""API REST del Optimizador de Patio (FastAPI). Sirve también el frontend en "/"."""
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from backend.app import VERSION
from backend.app.metricas import ahora_iso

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


# El frontend se monta al final para no tapar las rutas de la API.
app.mount("/", StaticFiles(directory=DIR_FRONTEND, html=True), name="frontend")
