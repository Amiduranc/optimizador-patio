# Bitácora de desarrollo - Optimizador de Patio TRL 3

Proyecto PROCIENCIA E041-2027-02 (UNDC). Cierre de evidencias: 2026-12-06.
Todos los datos usados son **DATOS_SINTETICOS**; las cifras son *estimación en simulación con datos sintéticos*.

## 2026-12-03 - Bloque 0: estructura base

- Diagnóstico inicial: en `c:\contenedores` solo existían las especificaciones (`.kiro/specs/optimizador-patio-trl3/`) y la carpeta vacía `prototipo/`. Los módulos citados en el encargo (`api.py`, `iso6346.py`, `eventos.py`, `patio.py`, `optimizador.py`, `simulador.py`), las carpetas `frontend/`, `vision/`, `tests/`, `evidencias/` y el archivo `evidencias/metricas.csv` **no existían**. Con autorización de la responsable se crean desde cero conservando esos nombres de módulo. No hubo registros previos de métricas que migrar.
- Plan reducido a 3 días (tasks.md estaba planificado a 12 semanas).
- Se inicializa el repositorio git, entorno Python 3.11, FastAPI, pytest e hypothesis.
- `backend/app/metricas.py`: registro en `evidencias/metricas.csv` con columnas `fecha_iso8601, version, metrica, valor, condiciones, notas`, validación de encabezados y consulta por filtros.
- `backend/app/api.py`: `/health` y frontend servido en `/`.
- pytest: 4 pruebas aprobadas.

## 2026-12-03 - Bloque 1: ISO 6346 (Req. 1-2)

- `backend/app/iso6346.py`: cálculo del dígito de control (módulo 11, resto 10 → 0), modelo `CodigoISO6346` (Pydantic, inmutable), `parsear` con mensajes de error descriptivos, `formatear` / `formatear_legible`, `completar_codigo` para datos sintéticos.
- `vision/lector.py`: OCR **opcional**. Si `easyocr`/OpenCV no están instalados responde `"OCR no disponible"` sin romper la API. Si están, busca el código en los fragmentos leídos (también cuando viene partido en varias cajas), valida el dígito de control y exige confianza ≥ 0,85. No guarda la imagen.
- Endpoints: `POST /api/v1/iso/parsear`, `POST /api/v1/iso/formatear`, `GET /api/v1/iso/ocr-estado`, `POST /api/v1/iso/leer`.
- Pruebas: dígitos de control conocidos, rechazos descriptivos, round-trip con hypothesis y lector sin OCR. pytest: 21 aprobadas.
- Evidencia (`scripts/generar_evidencias.py iso`, 10 000 códigos sintéticos): round-trip 100 %; validación mediana 3,6 µs; detección de error de un carácter 96,31 %. Esta última no llega a 100 % por una limitación del propio estándar ISO 6346 (pares de letras cuyos valores difieren en 11, p. ej. A/K, y el resto 10 que se asigna a 0). *Estimación en simulación con datos sintéticos.*
- Pendiente para TRL 4: medir la lectura OCR con fotos reales de contenedores (no se dispone de un banco de imágenes rotulado; no se usan imágenes con personas).
