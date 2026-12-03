# Optimizador de Patio · prototipo TRL 3

Gemelo digital de un patio de contenedores con optimizador de ubicación.
Proyecto **PROCIENCIA E041-2027-02 (UNDC)**.

> Todos los datos son **DATOS_SINTETICOS** y todas las cifras son una *estimación en simulación con datos sintéticos*.

## Qué incluye

| Componente | Archivo | Requisito |
|---|---|---|
| Código ISO 6346: parser, dígito de control, formateo | `backend/app/iso6346.py` | 1-2 |
| Lectura OCR opcional (si `easyocr` no está instalado responde "OCR no disponible") | `vision/lector.py` | 1 |
| Ciclo Tomar–Dejar con validaciones y latencia medida | `backend/app/eventos.py` | 3 |
| Gemelo digital en memoria y serialización JSON con checksum | `backend/app/patio.py` | 4-5 |
| Vista 2D y 3D (Three.js por CDN) con polling cada 2 s | `frontend/` | 4 |
| Optimizador de ubicación | `backend/app/optimizador.py` | 6 |
| Simulación optimizador vs. tradicional | `backend/app/simulador.py` | 7 |
| Gate: entrada y salida | `backend/app/gate.py` | 8 |
| Métricas en `evidencias/metricas.csv` | `backend/app/metricas.py` | 10 |
| API REST y frontend en `/` | `backend/app/api.py` | 11 |

Evidencias en `evidencias/`: `bitacora.md`, `metricas.csv`, `reporte_comparacion.md`, `resultados_simulacion.json` y `cumplimiento_ley_29733.md`.

## Ejecutar en local

Requiere Python 3.11.

```bash
# Windows (PowerShell)
py -3.11 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt

# Linux / macOS
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Iniciar el servidor:

```bash
uvicorn backend.app.api:app --reload
```

- Interfaz: <http://127.0.0.1:8000/>. Al arrancar se carga un patio demo con DATOS_SINTETICOS.
- Documentación de la API (OpenAPI): <http://127.0.0.1:8000/docs>
- Estado del servicio: <http://127.0.0.1:8000/health>

La vista 3D descarga Three.js desde jsDelivr y necesita internet. Sin conexión, la vista 2D y la API siguen funcionando.

### Pruebas

```bash
pytest
```

### Regenerar las evidencias

```bash
python -m scripts.generar_evidencias todo    # o: iso | ciclo | simulacion
```

Cada ejecución agrega filas a `evidencias/metricas.csv` y reescribe `reporte_comparacion.md` y `resultados_simulacion.json`.

### OCR (opcional, solo local)

```bash
pip install -r requirements-ocr.txt   # easyocr + OpenCV (descarga torch, ~2 GB)
```

Sin estas dependencias, `POST /api/v1/iso/leer` responde `"OCR no disponible"` y el resto de la aplicación funciona igual.

## Publicar en Render (gratis)

1. Suba el repositorio a GitHub (puede ser privado):
   ```bash
   git remote add origin https://github.com/<usuario>/<repositorio>.git
   git push -u origin main
   ```
2. En <https://dashboard.render.com>, elija **New → Blueprint** y conecte el repositorio. Render lee `render.yaml`:
   - plan `free`, Python 3.11
   - build: `pip install -r requirements.txt` (sin easyocr ni torch)
   - start: `uvicorn backend.app.api:app --host 0.0.0.0 --port $PORT`
   - health check: `/health`
3. Al terminar el despliegue, abra la URL `https://<servicio>.onrender.com/`.

Tenga en cuenta las limitaciones del plan gratuito:

- El servicio se suspende tras unos 15 minutos sin tráfico; la primera visita después tarda alrededor de un minuto en responder.
- El disco es efímero: el estado del patio y las métricas registradas en la nube se pierden al reiniciar. Al arrancar se vuelve a cargar el patio demo. Las evidencias oficiales son las de `evidencias/` en el repositorio.
- En la nube el OCR no está disponible.

## API principal

| Método | Ruta | Uso |
|---|---|---|
| GET | `/health` | Estado y versión |
| POST | `/api/v1/iso/parsear` | Validar y descomponer un código ISO 6346 |
| POST | `/api/v1/iso/formatear` | Objeto → cadena de 11 caracteres |
| POST | `/api/v1/iso/leer` | Leer el código desde una imagen (OCR opcional) |
| POST | `/api/v1/grua/tomar` · `/dejar` | Ciclo de grúa (solo ubicación + `operador_id`) |
| GET | `/api/v1/grua/eventos` | Últimos eventos y su latencia |
| GET | `/api/v1/gemelo/estado` | Estado completo (`?desde_secuencia=` para el polling) |
| GET | `/api/v1/gemelo/ubicaciones` | Filtrar por bloque, bahía, fila y nivel |
| GET | `/api/v1/gemelo/riesgo-remociones` | Contenedores con más de 2 encima |
| GET / POST | `/api/v1/gemelo/exportar` · `/importar` | JSON con checksum SHA-256 |
| POST | `/api/v1/optimizador/sugerir` | Ubicación óptima y score |
| POST | `/api/v1/optimizador/comparar` | Simulación optimizador vs. tradicional |
| POST | `/api/v1/gate/entrada` · `/salida` | Entrada con ubicación sugerida; salida con desviación |
| GET | `/api/v1/metricas` | Consultar `metricas.csv` con filtros |

## Limitaciones (TRL 3)

- Solo hay datos sintéticos. La lectura OCR no se validó con fotos reales.
- Cada contenedor ocupa un slot, también los de 40'.
- El estado vive en memoria; no hay base de datos ni autenticación.
- Los tiempos de recuperación usan parámetros supuestos, documentados en `evidencias/reporte_comparacion.md`.
- El beneficio del optimizador depende de la precisión de la fecha de salida estimada (ver el análisis de sensibilidad en el reporte).
