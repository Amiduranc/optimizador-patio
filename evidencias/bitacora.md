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

## 2026-12-03 - Reingeniería: fusión con el prototipo funcional del sistema (versión 0.2.0)

**Encargo de la responsable:** hacer una reingeniería a partir del archivo `Optimizador_Patio_Sistema.html`, fusionarlo con el prototipo existente, agregar las funcionalidades nuevas y actualizar toda la documentación.

**Material de partida.** `Optimizador_Patio_Sistema.html` (1,58 MB; SHA-256 `bb9a4e89c81973d506d601abe9aca030898dc9f1863bc721d9ba7654dc7e2866`): prototipo funcional de un solo archivo, del equipo 05TEAM, con 15 módulos de interfaz, 8 roles, cinco motores de cálculo en JavaScript y una semilla de datos ficticios. Funcionaba solo en el navegador, sin servidor. Se leyeron completos los motores y la capa del sistema; de la capa de interfaz se leyó el índice de funciones y las partes que se modificaron. No se revisaron línea por línea Three.js, OrbitControls, el logotipo ni las fuentes incrustadas.

**Decisiones de diseño.**

- Un solo servicio. El sistema se abre en `/`; la interfaz de la versión 0.1.0 pasa a `/laboratorio/` sin cambios funcionales. No se renombró ni se eliminó ningún módulo de `backend/app/`.
- Los cinco motores se portaron a Python y se exige **paridad exacta** con los de JavaScript, para que el servidor pueda recalcular y verificar lo que hace el navegador. Un cambio en un motor debe hacerse en los dos lenguajes.
- La semilla sale del HTML y la sirve el backend (`backend/datos/semilla_sistema.json`), rotulada `DATOS_SINTETICOS`.
- Los dos modelos de patio conviven (laboratorio: bloque–bahía–fila–nivel; sistema: layout del depósito de demostración). Se añadió un puente de nomenclatura. Unificarlos queda para TRL 4.
- Sin dependencias nuevas en `requirements.txt` y sin cambios en `render.yaml`.

### Bloque 7: motores en Python y paridad (commit `07fca29`)

- Módulos nuevos: `utiles.py` (azar determinista FNV-1a, redondeo y formato equivalentes a los de JavaScript), `dercas.py`, `citas.py`, `motor_plan.py`, `percepcion.py`, `trazabilidad.py` y `kpis.py`.
- `scripts/paridad_js.mjs` ejecuta los motores JavaScript con Node sobre la semilla y escribe `tests/datos/paridad_js.json`. Las pruebas de pytest comparan contra ese archivo, así que en la nube no hace falta Node.
- Resultado: plan tradicional y optimizado idénticos movimiento a movimiento; 11 637 lecturas con la misma huella; registro de 4 465 eventos con el mismo hash final; 14 indicadores iguales.
- Dificultades de la paridad y cómo se resolvieron: redondeo (`Math.round` y `toFixed` frente a `round` de Python), orden de sumas en coma flotante, ordenamientos estables con las mismas claves y el texto de los valores nulos en los mensajes.
- Los motores JavaScript se extrajeron del archivo único a `frontend/js/motores/` (9 archivos).

### Bloque 8: interfaz unificada, API y módulo "Servidor y laboratorio" (commit `b7dd5b1`)

**Interfaz.**

- El resto del archivo único se dividió en `frontend/css/` (2 hojas), `frontend/js/sistema/` (5 archivos), `frontend/js/modulos/` (4) y `frontend/js/escena3d.js`. El código de cada parte es el del prototipo de origen, salvo los cambios listados abajo.
- La interfaz del laboratorio se movió a `frontend/laboratorio/` con `git mv`.
- Three.js r147 y OrbitControls quedan como copias locales en `frontend/js/vendor/`. El laboratorio usaba Three.js 0.170 desde una CDN; ahora usa la copia local, con las luces ajustadas, y la interfaz ya no descarga nada de internet.
- Cambios hechos al contenido del prototipo de origen, por criterio propio y pendientes de visto bueno de la responsable:
  - El pie de la pantalla de ingreso decía "Prototipo funcional TRL 3→5 · datos ficticios · 05TEAM". Ahora dice "Prototipo funcional TRL 3 · DATOS_SINTETICOS (datos ficticios) · PROCIENCIA E041-2027-02 · UNDC · 05TEAM", porque la evidencia que se cierra es de TRL 3.
  - Los textos de "Face ID" y de la alerta de fatiga se rotularon como simulados (evento del registro, etiqueta de la cabina, alerta y matriz de controles). El prototipo no tiene cámara ni procesa imágenes o datos biométricos; la detección de rostros está fuera de alcance.
  - Los correos de los usuarios de demostración pasaron de dominios `.pe` a `.example`, que es un dominio reservado, para que no coincidan con direcciones reales.

**API y servidor.**

- `backend/app/sistema.py` (va en el commit del Bloque 7, porque las pruebas de los motores lo usan): semilla, turno completo (plan → percepción → trazabilidad → indicadores) y respaldo del estado de la interfaz con checksum, en memoria.
- 13 rutas nuevas en `api.py`: `/api/v1/sistema/{semilla, semilla.js, turno, respaldo}`, `/api/v1/dercas/{codigo}`, `/api/v1/citas/validar`, `/api/v1/plan/comparar`, `/api/v1/percepcion/turno`, `/api/v1/trazabilidad/{turno, contenedor/{codigo}, verificar}` y `/api/v1/kpis/turno`.
- Módulo nuevo de interfaz "Servidor y laboratorio": tabla de paridad Python ↔ JavaScript calculada en vivo, verificación en el servidor de la cadena generada en el navegador, respaldo y restauración del estado, laboratorio incrustado y tabla de `metricas.csv` con exportación a Excel. En Trazabilidad se añadió el botón "Verificar también en el servidor (Python)".
- Versión del sistema: 0.2.0.
- Verificación en navegador (Chromium headless con Playwright) con los 8 roles: todos los módulos cargan, el turno avanza, la cadena se verifica en el navegador y en el servidor, y no hay errores de JavaScript ni peticiones a servidores externos. El único error encontrado fue la descarga de Three.js por CDN en el laboratorio, ya corregido.
- pytest: 124 aprobadas (50 anteriores + 74 nuevas).

### Bloque 9: evidencias y documentación

- `scripts/generar_evidencias.py sistema`: registra 59 métricas con prefijo `sis_` y escribe `reporte_turno.md` y `resultados_turno.json`. Tiene su propia prueba (`tests/test_sistema.py::test_evidencia_del_sistema`).
- Evidencia (*estimación en simulación con datos sintéticos*; 762 contenedores, 130 citas, un turno):
  - Plan: remociones 205 → 102 (**−50,2 %**); remociones de fondo 161 → 74; metros 34 318 → 21 770; horas-máquina 21,43 → 14,88; TTT promedio 80,8 → 35,7 min; citas dentro de la meta de 40 min 33,1 % → 66,9 %.
  - Percepción simulada: 11 637 lecturas, 54 alertas, 232 movimientos.
  - Trazabilidad: 4 465 eventos, cadena íntegra, 52 incidencias (43 programadas, 8 resueltas, 1 en investigación).
  - Paridad Python ↔ JavaScript: 72 de 72 cifras. Tiempo de cálculo del turno en el servidor: 0,65 s (mediana de 5 corridas).
- **Nota sobre `metricas.csv`:** las métricas `sis_*` se registraron dos veces (59 filas cada vez). La primera corrida es anterior al rotulado de "Face ID" y fatiga como simulados. Ese cambio de texto altera el contenido de los eventos y, por lo tanto, la huella de la cadena: el último hash pasó de `a51bdc0cb9cdf338…` a `096a4772266c54df…`. Las demás cifras son idénticas. Se conservan las dos corridas; la vigente es la segunda.
- 11 capturas nuevas en `evidencias/capturas/` (`sistema_*.png`). Se tomaron con `METRICAS_CSV` apuntando a un archivo temporal.
- Documentación actualizada: `README.md`, `evidencias/reporte_trl3.md`, `evidencias/cumplimiento_ley_29733.md`, esta bitácora y las especificaciones (`requirements.md`, `design.md`, `tasks.md`).
- **Hallazgo sobre la Ley 29733:** el sistema integrado guarda y muestra placas completas y nombres de actores en el registro (todos ficticios). Los criterios 9.3, 9.5 y 9.6 quedan como no implementado o parcial en esa capa y se difieren a TRL 4. Detalle en `cumplimiento_ley_29733.md`, sección 6.
- pytest: 125 aprobadas. Los commits de los bloques 7 y 8 se comprobaron por separado en una copia limpia del repositorio: 113 y 125 pruebas aprobadas.
- Pendiente de la responsable: autorizar el `git push`. `render.yaml` tiene `autoDeploy: true`, así que el push vuelve a publicar el servicio en Render.

