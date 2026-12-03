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

## 2026-12-03 - Bloque 2: ciclo Tomar–Dejar (Req. 3)

- `backend/app/patio.py`: núcleo del gemelo digital (bloque → bahía → fila → nivel), validaciones físicas (ubicación fuera de rango, ocupada, flotante, altura máxima, capacidad por bahía) y conteo de contenedores encima.
- `backend/app/eventos.py`: `CicloGrua.tomar` / `dejar`. El operador solo indica la ubicación; el código se infiere del gemelo (o se verifica si llega por OCR). Rechaza tomar de ubicación vacía o con carga encima, y dejar en ubicación ocupada, flotante o sobre la altura máxima. Mide la latencia de actualización y registra cada evento en `metricas.csv` con el **ID numérico** del operador (sin nombres; Ley 29733).
- `backend/app/simulador.py`: generador de contenedores DATOS_SINTETICOS (prefijos ficticios SNT, DMO, PRB, TRL, UND) y patio demo que la API carga al arrancar.
- Endpoints: `POST /api/v1/grua/tomar`, `POST /api/v1/grua/dejar`, `GET /api/v1/grua/eventos`.
- pytest: 29 aprobadas.
- Evidencia (`scripts/generar_evidencias.py ciclo`): 2 000 eventos en el núcleo, p95 = 0,009 ms; 400 eventos vía API HTTP en proceso, p50 = 2,4 ms, p95 = 3,1 ms, máx. = 21,5 ms. Umbral del Req. 3.3-3.4: < 500 ms. *Estimación en simulación con datos sintéticos, CPU local, sin latencia de red.*

## 2026-12-03 - Bloque 3: gemelo digital, serialización y vistas (Req. 4-5)

- API: `GET /api/v1/gemelo/estado` (con `?desde_secuencia=` para que el polling no reenvíe el estado si no cambió), `GET /api/v1/gemelo/ubicaciones` (filtros por bloque, bahía, fila, nivel), `GET /api/v1/gemelo/ubicacion/{bloque}/{bahia}/{fila}/{nivel}`, `GET /api/v1/gemelo/riesgo-remociones` (> 2 encima), `GET /api/v1/gemelo/exportar`, `POST /api/v1/gemelo/importar`, `POST /api/v1/demo/reiniciar`.
- Serialización JSON con `timestamp_serializacion`, `version_sistema`, marca `DATOS_SINTETICOS` y checksum SHA-256 sobre JSON canónico; la importación rechaza estados alterados. Propiedad round-trip probada con hypothesis (60 estados aleatorios).
- Frontend servido en `/`: vista 2D (planta por bloque; cada pila muestra sus niveles coloreados por riesgo: verde 0 encima, ámbar 1-2, rojo > 2), vista 3D con Three.js 0.170 por CDN (órbita, clic para seleccionar pila), filtros por bloque, bahía, fila y nivel que aplican a ambas vistas, panel Tomar–Dejar, validador ISO y lectura de imagen. Polling cada 2 s; las pilas que cambian destellan.
- Verificación en navegador (Chromium headless con Playwright): carga, Tomar desde la UI y reflejo del cambio en el siguiente sondeo, rechazo de código ISO inválido y render 3D. Sin errores de JavaScript.
- pytest: 35 aprobadas.

## 2026-12-03 - Bloque 4: optimizador y comparación (Req. 6-7)

- `backend/app/optimizador.py`: heurística voraz. Costo por pila = 10 × (contenedores que salen antes y quedarían bloqueados) + holgura normalizada entre fechas de salida + 1,0 si la pila está vacía + 0,05 por nivel; score = 100 / (1 + costo). Respeta altura máxima y capacidad por bahía; responde "Patio lleno" si no hay lugar.
- `backend/app/simulador.py`: simulación de eventos (llegadas y salidas reales con desvío σ respecto a la estimada, igual para todas las estrategias), reubicación de los contenedores que están encima (remociones) y tiempo de recuperación con parámetros supuestos y documentados. Tres estrategias: optimizador, **tradicional** (primera ubicación libre, según el diseño) y **nivelada** (pila más baja), que se agregó como línea base más exigente para no sobreestimar el beneficio.
- Endpoints: `POST /api/v1/optimizador/sugerir`, `POST /api/v1/optimizador/comparar`, `GET /api/v1/optimizador/comparacion`. Pestaña "Optimizador vs. tradicional" en la UI y botón "Sugerir ubicación" en el panel de grúa.
- Evidencia (`scripts/generar_evidencias.py simulacion`, 5 semillas, σ = 12 h; *estimación en simulación con datos sintéticos*):
  - n = 100: remociones 14 vs. 111,6 (tradicional), **mejora 87,5 %**; tiempo promedio **mejora 44,4 %**; vs. nivelada 76,1 % menos remociones.
  - n = 500: remociones 93 vs. 670,6, **mejora 86,1 %**; tiempo promedio **mejora 44,7 %**; vs. nivelada 75,4 % menos remociones.
  - Sensibilidad: con σ = 48 h la ventaja frente a la nivelada cae a −3,8 % (n = 100) y 15,7 % (n = 500). El beneficio depende de la calidad de la fecha de salida estimada: hipótesis a validar en TRL 4.
  - Decisión del optimizador p95 < 0,2 ms (requisito < 5 s).
  - Reporte: `evidencias/reporte_comparacion.md`; datos por corrida: `evidencias/resultados_simulacion.json`.
- Reproducibilidad: la simulación se ejecutó dos veces (la segunda tras corregir la redacción "1 bloques" en la descripción del patio) y dio valores idénticos; ambas corridas quedan registradas en `metricas.csv`.
- Corrección de UI: los colores por nivel de la vista 2D no se veían por especificidad CSS; corregido y verificado con captura.
- pytest: 44 aprobadas.

## 2026-12-03 - Bloque 5: Gate y consulta de métricas (Req. 8, 10.6)

- Hubo tiempo, así que se implementó el Gate (opcional en el plan reducido).
- `backend/app/gate.py`: la entrada valida el código ISO 6346, rechaza duplicados (409) y ubica el contenedor donde sugiere el optimizador. La salida exige que el contenedor esté en el patio (404 si no) y sin carga encima, y calcula la estadía y la desviación respecto a la salida estimada. Registra en `metricas.csv` solo `operador_gate_id` numérico.
- Endpoints: `POST /api/v1/gate/entrada`, `POST /api/v1/gate/salida`, `GET /api/v1/metricas` (filtros por métrica, versión y fechas). Tarjeta Gate en la UI, verificada en navegador.
- pytest: 50 aprobadas (incluye propiedad de cálculo de desviación con hypothesis).

## 2026-12-03 - Bloque 6: publicación, Ley 29733, reporte consolidado y tasks.md

- `render.yaml` (plan free; build `pip install -r requirements.txt`; start `uvicorn backend.app.api:app --host 0.0.0.0 --port $PORT`; health check `/health`) y `.python-version` 3.11.10.
- Verificación de despliegue: clon limpio del repositorio en un entorno nuevo con solo `requirements.txt` (sin easyocr, torch ni OpenCV); 50 pruebas aprobadas; arranque con el comando de Render y `PORT=8799`; `/health`, `/`, `/docs` y `/api/v1/gemelo/estado` responden 200 con datos demo; `/api/v1/iso/leer` responde "OCR no disponible".
- `README.md`: ejecución local, pruebas, regeneración de evidencias, OCR opcional y pasos para publicar en Render.
- `evidencias/cumplimiento_ley_29733.md`: no se procesa ninguna imagen de personas; la detección de rostros queda fuera de alcance.
- `evidencias/reporte_trl3.md`: reporte consolidado con evidencia por requisito y capturas (`evidencias/capturas/`).
- `tasks.md`: 93 tareas marcadas como realizadas, con el archivo real; 13 marcadas "diferido a TRL 4" o fuera de alcance.
- Nota sobre `metricas.csv`: las 2 filas `ciclo_tomar_ms` provienen de la prueba de la UI en navegador del bloque 3 (eventos reales sobre el patio demo sintético). Después, las pruebas de UI se ejecutaron con `METRICAS_CSV` apuntando a un archivo temporal para no mezclar registros.
- pytest: 50 aprobadas.
