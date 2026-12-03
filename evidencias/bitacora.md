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
