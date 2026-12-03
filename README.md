# Optimizador de Patio · prototipo TRL 3

Sistema de gestión de un depósito de contenedores con gemelo digital, planificador de movimientos y registro encadenado de operaciones.
Proyecto **PROCIENCIA E041-2027-02 (UNDC)** · versión **0.2.0**.

> Todos los datos son **DATOS_SINTETICOS** y todas las cifras son una *estimación en simulación con datos sintéticos*. El depósito, las empresas, las personas, las placas y los contenedores son ficticios.

La versión 0.2.0 fusiona dos piezas que antes estaban separadas:

- el **prototipo funcional del sistema** (15 módulos de interfaz y 5 motores de cálculo que corrían solo en el navegador), y
- el **prototipo de laboratorio** de la versión 0.1.0 (API FastAPI, gemelo digital, optimizador de ubicación, Gate y métricas).

Ahora hay un solo servicio: la interfaz del sistema se abre en `/`, el laboratorio queda en `/laboratorio/`, y los cinco motores existen también en Python, con resultados idénticos a los del navegador.

## Qué incluye

### Interfaz del sistema (`/`)

Ingreso con usuarios de demostración (contraseña `demo`). Cada rol ve solo sus módulos.

| Grupo | Módulos |
|---|---|
| Operación | Torre de control · Inventario y gemelo 2D/3D · Equipos y grúeros · Gate · Terminal de cabina |
| Planificación | Citas · Plan de movimientos |
| Portal | Mis citas (portal del transportista) |
| Control | Incidencias · Trazabilidad · Reportes y KPI |
| Administración | Depósito y layout · Maestros · Usuarios y accesos · Auditoría |
| Laboratorio TRL 3 | Servidor y laboratorio: paridad Python ↔ JavaScript, verificación de la cadena en el servidor, respaldo del estado, laboratorio del gemelo y tabla de evidencias |

| Usuario | Rol | Pantalla inicial |
|---|---|---|
| `jvaldiviezo` | Jefe de patio | Torre de control |
| `mruiz` | Planner | Plan de movimientos |
| `rcastillo` | Gerente de operaciones | Reportes y KPI |
| `lramos` | Checker de gate | Gate |
| `gruero01` | Grúero | Terminal de cabina |
| `ezapata` | Supervisor SSOMA | Incidencias |
| `transp01` | Transportista | Portal |
| `admin` | Administrador | Usuarios y accesos |

La interfaz simula un turno (06:40 a 15:30) con un reloj que se avanza a mano o en automático. El estado se guarda en el `localStorage` del navegador; el botón de reinicio lo devuelve a la semilla.

### Motores de cálculo (Python y JavaScript)

| Motor | Python | JavaScript | Qué hace |
|---|---|---|---|
| Nomenclatura y geometría del depósito | `backend/app/dercas.py` | `frontend/js/motores/nomenclatura.js`, `geometria.js` | Posiciones `BLOQUE+FILA+COLUMNA.NIVEL` (p. ej. `PA02C.2`), calles, accesos, distancias |
| Citas | `backend/app/citas.py` | `motores/citas.js` | Valida citas (datos obligatorios, código ISO, cupo por ventana, duplicados, contenedor habilitado) y detecta conflictos con el plan |
| Plan de movimientos | `backend/app/motor_plan.py` | `motores/motor_plan.js` | Compara la política tradicional con la optimizada: remociones, metros, horas-máquina, TTT |
| Percepción simulada «8 ojos» | `backend/app/percepcion.py` | `motores/percepcion.js` | Genera lecturas y alertas con un modelo probabilístico. **No usa cámaras ni imágenes** |
| Trazabilidad | `backend/app/trazabilidad.py` | `motores/trazabilidad.js` | Registro de eventos encadenado con SHA-256, sellos horarios, incidencias y matriz de controles |
| Indicadores | `backend/app/kpis.py` | `motores/kpis.js` | 14 indicadores con semáforo |
| Turno completo | `backend/app/sistema.py` | `frontend/js/modulos/servidor.js` | Encadena plan → percepción → trazabilidad → indicadores |

Los dos juegos de motores dan el mismo resultado sobre la semilla (`backend/datos/semilla_sistema.json`): mismas listas de movimientos, mismas 11 637 lecturas y la misma huella SHA-256 en el último de los 4 465 eventos. Lo comprueban las pruebas `test_paridad_con_javascript` y, en vivo, el módulo "Servidor y laboratorio".

### Laboratorio del gemelo (`/laboratorio/`)

Es la interfaz de la versión 0.1.0, sin cambios funcionales:

| Componente | Archivo | Requisito |
|---|---|---|
| Código ISO 6346: parser, dígito de control, formateo | `backend/app/iso6346.py` | 1-2 |
| Lectura OCR opcional (sin `easyocr` responde "OCR no disponible") | `vision/lector.py` | 1 |
| Ciclo Tomar–Dejar con validaciones y latencia medida | `backend/app/eventos.py` | 3 |
| Gemelo digital en memoria y serialización JSON con checksum | `backend/app/patio.py` | 4-5 |
| Vista 2D y 3D con polling cada 2 s | `frontend/laboratorio/` | 4 |
| Optimizador de ubicación | `backend/app/optimizador.py` | 6 |
| Simulación optimizador vs. tradicional | `backend/app/simulador.py` | 7 |
| Gate: entrada y salida | `backend/app/gate.py` | 8 |
| Métricas en `evidencias/metricas.csv` | `backend/app/metricas.py` | 10 |

El sistema y el laboratorio usan modelos de patio distintos. El laboratorio ubica por bloque–bahía–fila–nivel y decide con la fecha de salida estimada; el sistema usa el layout del depósito de demostración y planifica con las citas del día. `GET /api/v1/dercas/{codigo}` traduce una posición de un modelo al otro.

## Estructura

```
backend/app/        API y motores en Python (api.py, sistema.py y un módulo por motor)
backend/datos/      semilla_sistema.json (DATOS_SINTETICOS)
frontend/           interfaz del sistema: index.html, css/, js/motores, js/sistema, js/modulos
frontend/laboratorio/  interfaz del laboratorio del gemelo
frontend/js/vendor/ Three.js r147 y OrbitControls (copias locales)
scripts/            generar_evidencias.py · paridad_js.mjs
tests/              pytest + hypothesis; tests/datos/paridad_js.json es la referencia JavaScript
evidencias/         bitácora, métricas, reportes, capturas y cumplimiento de la Ley 29733
vision/             lector OCR opcional
```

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

- Sistema: <http://127.0.0.1:8000/> (usuario `jvaldiviezo`, contraseña `demo`)
- Laboratorio del gemelo: <http://127.0.0.1:8000/laboratorio/>
- Documentación de la API (OpenAPI): <http://127.0.0.1:8000/docs>
- Estado del servicio: <http://127.0.0.1:8000/health>

La interfaz no descarga nada de internet: Three.js y las fuentes están en el repositorio.

### Pruebas

```bash
pytest            # 125 pruebas
```

### Regenerar la referencia de paridad

Solo hace falta si se cambia un motor JavaScript o la semilla. Requiere Node 18 o superior.

```bash
node scripts/paridad_js.mjs     # reescribe tests/datos/paridad_js.json
pytest                          # el motor Python debe seguir coincidiendo
```

Un cambio en un motor debe hacerse en los dos lenguajes; si no, las pruebas de paridad fallan.

### Regenerar las evidencias

```bash
python -m scripts.generar_evidencias todo    # o: iso | ciclo | simulacion | sistema
```

Cada ejecución agrega filas a `evidencias/metricas.csv` y reescribe `reporte_comparacion.md`, `resultados_simulacion.json`, `reporte_turno.md` y `resultados_turno.json`.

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

`render.yaml` tiene `autoDeploy: true`: cada `git push` a la rama principal vuelve a publicar el servicio.

Tenga en cuenta las limitaciones del plan gratuito:

- El servicio se suspende tras unos 15 minutos sin tráfico; la primera visita después tarda alrededor de un minuto en responder.
- El disco es efímero: el estado del laboratorio, el respaldo del sistema y las métricas registradas en la nube se pierden al reiniciar. Las evidencias oficiales son las de `evidencias/` en el repositorio.
- En la nube el OCR no está disponible.
- La URL es pública y la API no pide credenciales. No cargue datos reales.

## API principal

| Método | Ruta | Uso |
|---|---|---|
| GET | `/health` | Estado y versión |
| GET | `/api/v1/sistema/semilla` · `/semilla.js` | Semilla del depósito de demostración (JSON, o script para la interfaz) |
| GET | `/api/v1/sistema/turno` | Resumen del turno calculado en el servidor |
| POST / GET | `/api/v1/sistema/respaldo` | Guardar y recuperar el estado de la interfaz, con checksum (en memoria) |
| GET | `/api/v1/dercas/{codigo}` | Descomponer una posición y traducirla al modelo del laboratorio |
| POST | `/api/v1/citas/validar` | Validar una cita |
| POST | `/api/v1/plan/comparar` | Plan tradicional vs. optimizado, con parámetros opcionales |
| GET | `/api/v1/percepcion/turno` | Resultado de la percepción simulada |
| GET | `/api/v1/trazabilidad/turno` · `/contenedor/{codigo}` | Indicadores, incidencias y controles; historia de un contenedor |
| POST | `/api/v1/trazabilidad/verificar` | Verificar una cadena de eventos generada en el navegador |
| GET | `/api/v1/kpis/turno` | Los 14 indicadores |
| POST | `/api/v1/iso/parsear` · `/formatear` · `/leer` | Código ISO 6346; `leer` usa el OCR opcional |
| POST | `/api/v1/grua/tomar` · `/dejar` | Ciclo de grúa del laboratorio (ubicación + `operador_id`) |
| GET | `/api/v1/gemelo/estado` · `/ubicaciones` · `/riesgo-remociones` | Gemelo del laboratorio |
| GET / POST | `/api/v1/gemelo/exportar` · `/importar` | JSON con checksum SHA-256 |
| POST | `/api/v1/optimizador/sugerir` · `/comparar` | Ubicación sugerida; simulación optimizador vs. tradicional |
| POST | `/api/v1/gate/entrada` · `/salida` | Gate del laboratorio |
| GET | `/api/v1/metricas` | Consultar `metricas.csv` con filtros |

## Evidencias

En `evidencias/`:

| Archivo | Contenido |
|---|---|
| `reporte_trl3.md` | Reporte consolidado, con evidencia por requisito |
| `reporte_turno.md` · `resultados_turno.json` | Turno simulado del sistema integrado |
| `reporte_comparacion.md` · `resultados_simulacion.json` | Optimizador de ubicación vs. estrategia tradicional (laboratorio) |
| `metricas.csv` | Todas las métricas, con fecha, versión y condiciones |
| `cumplimiento_ley_29733.md` | Tratamiento de datos personales |
| `bitacora.md` | Bitácora fechada |
| `capturas/` | Capturas de la interfaz |

## Limitaciones (TRL 3)

- Solo hay datos sintéticos. No hay mediciones de campo.
- La percepción es un modelo probabilístico. No hay cámaras, y la lectura OCR no se validó con fotos reales.
- Las verificaciones "Face ID" y las alertas de fatiga son eventos de guion rotulados como simulados. El prototipo no capta ni procesa imágenes de personas ni datos biométricos.
- El ingreso al sistema es de demostración: las contraseñas y los permisos se comprueban en el navegador, y la API no pide credenciales.
- El estado del sistema vive en el navegador y el del laboratorio en la memoria del servidor. No hay base de datos.
- La semilla contiene nombres, placas y RUC ficticios en texto completo. La anonimización de placas del requisito 9.3 no está implementada en el sistema integrado (ver `evidencias/cumplimiento_ley_29733.md`).
- Las metas de los semáforos, las tarifas y los tiempos de ciclo son valores supuestos. La serie histórica de 30 días de los indicadores es sintética.
- En el laboratorio, cada contenedor ocupa un slot, también los de 40'; el beneficio del optimizador de ubicación depende de la precisión de la fecha de salida estimada (ver `reporte_comparacion.md`).

## Componentes de terceros

- Three.js r147 y OrbitControls (licencia MIT), en `frontend/js/vendor/`.
- Fuentes Montserrat y Saira Condensed (SIL Open Font License), incrustadas en `frontend/css/fuentes.css`.
- Los módulos de interfaz y los motores JavaScript provienen del prototipo funcional "Optimizador de Patio · Sistema" (05TEAM), reorganizado en archivos.
