# Implementation Plan: Optimizador de Patio TRL 3

## Overview

Este plan de implementación convierte el diseño del Optimizador de Patio TRL 3 en tareas discretas de desarrollo. El sistema demuestra la viabilidad de un gemelo digital con IA para optimización de operaciones en patios de contenedores, con evidencia verificable antes del 6 de diciembre de 2026.

**Lenguaje de Implementación**: Python
**Framework Web**: FastAPI
**Testing**: pytest + Hypothesis (property-based testing)

## Estado al 2026-12-03 (plan reducido a 3 días)

Este plan estaba previsto para 12 semanas. Por el plazo real (cierre de evidencias: 2026-12-06) se ejecutó un **plan reducido**:

- Se reutilizaron los nombres de módulo previstos: `api.py`, `iso6346.py`, `eventos.py`, `patio.py`, `optimizador.py`, `simulador.py`, más `gate.py` y `metricas.py`.
- No se creó la estructura `models/`, `routes/` y `services/`.
- `[x]` = realizado (con el archivo real donde quedó). Lo no realizado está marcado como **diferido a TRL 4**.
- Detalle por día en `evidencias/bitacora.md`; resumen en `evidencias/reporte_trl3.md`.

## Estado al 2026-12-03, versión 0.2.0 (reingeniería)

Se fusionó el prototipo funcional "Optimizador de Patio · Sistema" con este prototipo. Las tareas 1 a 49 no cambian y corresponden al laboratorio del gemelo, que ahora se abre en `/laboratorio/`. Las tareas 50 a 67 de la **Fase 8** cubren los requisitos 13 a 20.

- Realizadas: 15 tareas de la Fase 8.
- Diferidas a TRL 4: 3 tareas de la Fase 8 (65, 66 y 67).
- pytest: 125 pruebas aprobadas.

## Tasks

### Fase 1: Fundamentos (Semanas 1-2)

- [x] 1. Configurar estructura del proyecto y dependencias — hecho con la estructura existente (`backend/app/*.py`, `tests/`, `evidencias/`); `pytest.ini` en lugar de pyproject; easyocr en `requirements-ocr.txt`
  - Crear estructura de directorios: `backend/app/`, `backend/app/models/`, `backend/app/routes/`, `backend/app/services/`, `tests/properties/`, `tests/unit/`, `tests/integration/`, `evidencias/`
  - Crear `requirements.txt` con dependencias: fastapi, uvicorn, pydantic, pytest, hypothesis, opencv-python, easyocr
  - Crear `pyproject.toml` con configuración de pytest, coverage, black y ruff
  - Crear archivo `evidencias/metricas.csv` con encabezados: `fecha,version_sistema,metrica_nombre,metrica_valor,condiciones,notas`
  - _Requirements: 10, 11, 12_

- [x] 2. Implementar algoritmo de cálculo de dígito de control ISO 6346 — `backend/app/iso6346.py`
  - [x] 2.1 Implementar función `calcular_digito_control_iso6346()` según algoritmo MOD-11 — `calcular_digito_control()`
    - Crear archivo `backend/app/services/iso_validator.py`
    - Implementar tabla de conversión de letras según ISO 6346 (A=10, B=12, ..., Z=38)
    - Implementar cálculo: suma de (valor × 2^posición) para 10 caracteres
    - Retornar (suma % 11), con 10 → 0
    - _Requirements: 1.2, 1.3_
  
  - [x]* 2.2 Escribir property test para validación de dígito de control — `tests/test_iso6346.py` (hypothesis)
    - **Property 1: Validación de Dígito de Control ISO 6346**
    - **Valida: Requirements 1.2, 1.3**
    - Crear `tests/properties/test_iso_validator.py`
    - Usar Hypothesis para generar códigos base válidos (3 letras + 1 letra + 6 dígitos)
    - Verificar que el dígito calculado esté entre 0-9
    - Verificar que códigos con dígito incorrecto sean rechazados
    - _Requirements: 1.2, 1.3, 12.1_

- [x] 3. Implementar modelos Pydantic para código ISO 6346 — `backend/app/iso6346.py`
  - [x] 3.1 Crear modelo `CodigoISO6346` con validación — `CodigoISO6346`, `parsear()`, `formatear()`
    - Crear archivo `backend/app/models/iso.py`
    - Definir campos: `codigo_propietario` (3 letras), `categoria_equipo` (1 letra), `numero_serie` (6 dígitos), `digito_control` (1 carácter)
    - Implementar validador `validar_digito_control()` usando `@field_validator`
    - Implementar método `to_string()` para formatear a 11 caracteres
    - Implementar método de clase `from_string()` para parsear desde cadena
    - _Requirements: 2.1, 2.2, 2.3_
  
  - [x]* 3.2 Escribir property test para round-trip de parser ISO — `test_round_trip_parsear_formatear`
    - **Property 2: Round-Trip ISO 6346 Parser y Pretty Printer**
    - **Valida: Requirement 2.4**
    - Crear estrategia Hypothesis `codigo_iso_valido()` que genere códigos válidos
    - Verificar que `parse → format → parse` produce objeto equivalente
    - Verificar que todos los campos coinciden después del round-trip
    - _Requirements: 2.4, 12.1_
  
  - [x]* 3.3 Escribir property test para validación de longitud ISO — prueba unitaria de longitud (no property test)
    - **Property 3: Validación de Longitud ISO 6346**
    - **Valida: Requirement 2.1**
    - Generar cadenas de longitudes variadas con Hypothesis
    - Verificar que solo cadenas de exactamente 11 caracteres sean aceptadas
    - Verificar que cadenas más cortas o más largas sean rechazadas
    - _Requirements: 2.1, 12.1_

- [x] 4. Implementar modelo `ResultadoLecturaISO` — resultado como diccionario en `vision/lector.py` (confianza 0-1)
  - Agregar a `backend/app/models/iso.py`
  - Definir campos: `exitoso` (bool), `codigo` (Optional[CodigoISO6346]), `confianza` (float 0-100), `mensaje_error` (Optional[str]), `tiempo_procesamiento_ms` (float)
  - _Requirements: 1.4, 1.5_

- [x] 5. Configurar endpoints base de FastAPI — `backend/app/api.py`
  - [x] 5.1 Crear aplicación FastAPI principal — `backend/app/api.py` (sin routers separados)
    - Crear archivo `backend/app/main.py`
    - Inicializar app FastAPI con metadata para OpenAPI
    - Configurar CORS si es necesario
    - Incluir routers para diferentes módulos
    - _Requirements: 11.1, 11.2_
  
  - [x] 5.2 Implementar endpoint `/health`
    - Crear archivo `backend/app/routes/health.py`
    - Retornar JSON con `status`, `version` (formato semántico: 0.1.0) y `timestamp` (ISO 8601)
    - _Requirements: 11.7_
  
  - [x]* 5.3 Escribir unit tests para configuración de FastAPI — `tests/test_api.py`
    - Crear `tests/unit/test_main.py`
    - Verificar que la aplicación inicie correctamente
    - Verificar que `/docs` esté accesible
    - Verificar que `/health` retorne 200
    - _Requirements: 11.2, 12_

- [x] 6. Implementar endpoints de parser ISO
  - [x] 6.1 Crear router para operaciones ISO — 400 para dígito inválido, 422 para cuerpo inválido
    - Crear archivo `backend/app/routes/iso.py`
    - Implementar `POST /api/v1/iso/parsear` que recibe `{"codigo": "ABCD1234567"}` y retorna `CodigoISO6346`
    - Implementar `POST /api/v1/iso/formatear` que recibe `CodigoISO6346` y retorna `{"codigo": "ABCD1234567"}`
    - Manejar errores de validación con HTTP 422
    - _Requirements: 2, 11.1, 11.3, 11.4_
  
  - [x]* 6.2 Escribir unit tests para endpoints de parser
    - Crear `tests/unit/test_iso_endpoints.py`
    - Probar parseo de códigos válidos
    - Probar rechazo de códigos con dígito de control inválido
    - Probar formateo correcto
    - Verificar respuestas HTTP apropiadas
    - _Requirements: 2, 11.4, 12_

- [x] 7. Checkpoint - Verificar fundamentos — sin medir cobertura (**diferido a TRL 4**)
  - Ejecutar `pytest tests/` y verificar que todos los tests pasen
  - Verificar cobertura de código ≥80% en módulos implementados
  - Iniciar servidor con `uvicorn backend.app.main:app --reload` y verificar `/docs`
  - Probar endpoints manualmente en `/docs`
  - Preguntar al usuario si tiene dudas antes de continuar

---

### Fase 2: Lectura ISO con OCR (Semanas 3-4)

- [ ] 8. Implementar preprocesamiento de imágenes — **diferido a TRL 4**
  - [ ] 8.1 Crear módulo de preprocesamiento con OpenCV — **diferido a TRL 4**; solo escala de grises en `vision/lector.py`
    - Crear archivo `backend/app/services/image_preprocessing.py`
    - Implementar función `preprocesar_imagen()` que recibe imagen y retorna imagen procesada
    - Aplicar conversión a escala de grises
    - Aplicar mejora de contraste (CLAHE)
    - Aplicar binarización (Otsu thresholding)
    - Implementar detección de ROI (región de interés) donde aparece el código
    - _Requirements: 1.1, 1.5_
  
  - [ ]* 8.2 Escribir unit tests para preprocesamiento — **diferido a TRL 4**
    - Crear `tests/unit/test_image_preprocessing.py`
    - Probar con imágenes sintéticas de diferentes calidades
    - Verificar que la salida tenga formato correcto
    - Marcar datos de prueba con `@pytest.mark.synthetic_data`
    - _Requirements: 1, 12.8_

- [x] 9. Implementar servicio de OCR — `vision/lector.py`, OCR opcional
  - [x] 9.1 Integrar EasyOCR para extracción de texto — easyocr opcional; umbral 0,85
    - Crear archivo `backend/app/services/ocr_service.py`
    - Implementar función `extraer_texto_ocr()` que recibe imagen y retorna lista de textos detectados
    - Inicializar EasyOCR con idioma inglés (códigos ISO son alfanuméricos)
    - Configurar umbral de confianza ≥85%
    - Implementar búsqueda de patrón alfanumérico de 11 caracteres
    - _Requirements: 1.1, 1.4_
  
  - [x] 9.2 Implementar servicio completo de lectura ISO — `leer_codigo_desde_imagen()`; responde "OCR no disponible" sin easyocr
    - Crear archivo `backend/app/services/iso_reader.py`
    - Implementar función `leer_codigo_iso_desde_imagen()` que integra preprocesamiento + OCR + validación
    - Medir tiempo de procesamiento
    - Retornar `ResultadoLecturaISO` con resultado exitoso o mensaje de error
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_
  
  - [ ]* 9.3 Escribir integration tests para OCR — **diferido a TRL 4** (sin banco de imágenes rotuladas); se prueba la búsqueda del código en textos OCR
    - Crear `tests/integration/test_ocr_service.py`
    - Crear conjunto de imágenes sintéticas con códigos ISO generados
    - Probar lectura exitosa de códigos válidos
    - Probar rechazo de códigos con dígito de control inválido
    - Probar manejo de imágenes sin código legible
    - Verificar tiempo de procesamiento <3 segundos
    - Marcar con `@pytest.mark.synthetic_data`
    - _Requirements: 1.5, 1.6, 12_

- [x] 10. Implementar endpoint de lectura ISO
  - [x] 10.1 Crear endpoint `POST /api/v1/iso/leer`
    - Agregar a `backend/app/routes/iso.py`
    - Recibir imagen como multipart/form-data (`UploadFile`)
    - Validar formato de imagen (JPEG, PNG)
    - Llamar a `leer_codigo_iso_desde_imagen()`
    - Retornar `ResultadoLecturaISO`
    - Registrar intento en `evidencias/metricas.csv` con fecha, versión, resultado y condiciones
    - _Requirements: 1, 11.1_
  
  - [x]* 10.2 Escribir integration tests para endpoint de lectura — prueba sin OCR; con imagen real **diferido a TRL 4**
    - Agregar a `tests/integration/test_iso_endpoints.py`
    - Probar upload de imagen válida
    - Verificar respuesta JSON correcta
    - Verificar registro en metricas.csv
    - _Requirements: 1.7, 10.1, 12_

- [x] 11. Implementar servicio de registro de métricas — `backend/app/metricas.py`; columnas `fecha_iso8601, version, metrica, valor, condiciones, notas`
  - Crear archivo `backend/app/services/metrics_service.py`
  - Implementar función `registrar_metrica()` que recibe `RegistroMetrica` y lo agrega a CSV
  - Validar que el archivo CSV tenga encabezados correctos antes de escribir
  - Usar formato ISO 8601 con zona horaria para timestamps
  - Implementar función `consultar_metricas()` que filtra por nombre, rango de fechas o versión
  - _Requirements: 10.1, 10.4, 10.5, 10.6_

- [ ] 12. Checkpoint - Verificar lectura ISO — **diferido a TRL 4** (imágenes reales y precisión ≥85 %)
  - Ejecutar todos los tests y verificar cobertura
  - Probar endpoint `/api/v1/iso/leer` con imágenes reales de contenedores
  - Verificar que `evidencias/metricas.csv` se actualice correctamente
  - Verificar precisión ≥85% en imágenes de buena calidad
  - Preguntar al usuario si tiene dudas antes de continuar

---

### Fase 3: Gemelo Digital y Ciclo Grúa (Semanas 5-6)

- [x] 13. Implementar modelos de datos para patio y contenedores — `backend/app/patio.py`
  - [x] 13.1 Crear modelos Pydantic para ubicación y contenedor — clave de ubicación `bloque-bahia-fila-nivel`
    - Crear archivo `backend/app/models/patio.py`
    - Implementar modelo `Ubicacion` con campos: `bloque`, `fila`, `bahia`, `nivel`
    - Implementar métodos `to_string()` (formato "B1-F2-B3-N4") y `from_string()`
    - Implementar modelo `Contenedor` con campos: `codigo_iso`, `fecha_entrada`, `fecha_salida_estimada`, `fecha_salida_real`, `ubicacion_actual`, `peso_kg`, `tipo`
    - Implementar validador para `fecha_salida_estimada` > `fecha_entrada`
    - _Requirements: 4, 8_
  
  - [x]* 13.2 Escribir unit tests para modelos de patio — cubierto en `tests/test_patio.py`, `tests/test_eventos.py`
    - Crear `tests/unit/test_patio_models.py`
    - Probar validación de ubicaciones
    - Probar validación de fechas en contenedores
    - Probar métodos de serialización de ubicación
    - _Requirements: 4, 8, 12_

- [x] 14. Implementar modelos para eventos de grúa — `backend/app/eventos.py`
  - Agregar a `backend/app/models/patio.py`
  - Implementar enum `TipoEvento` con valores TOMAR, DEJAR
  - Implementar modelo `EventoGrua` con campos: `tipo`, `codigo_iso`, `ubicacion`, `timestamp`, `operador_id`, `duracion_ms`
  - _Requirements: 3.1, 3.2_

- [x] 15. Implementar estado del gemelo digital — clase `Patio` con pilas en lugar de dict de slots
  - [x] 15.1 Crear modelos para estado del gemelo
    - Implementar modelo `EstadoSlot` con `ubicacion` y `contenedor` (Optional)
    - Implementar propiedad `ocupado` que retorna True si hay contenedor
    - Implementar modelo `EstadoGemeloDigital` con campos: `timestamp`, `version_sistema`, `slots` (Dict[str, EstadoSlot]), `checksum`
    - Implementar método `obtener_slot(ubicacion)` para consulta O(1)
    - Implementar método `actualizar_slot(ubicacion, contenedor)` para actualización O(1)
    - Implementar método `contar_contenedores_encima(ubicacion)` para identificar riesgo de remociones
    - _Requirements: 4.1, 4.7_
  
  - [ ]* 15.2 Escribir property test para invariante estructural del gemelo — **diferido a TRL 4** (invariante garantizado por diseño: pilas sin huecos)
    - **Property 7: Invariante Estructural del Gemelo Digital**
    - **Valida: Requirement 4.1**
    - Crear `tests/properties/test_gemelo_digital.py`
    - Crear estrategia Hypothesis `estado_gemelo_valido()` que genere estados consistentes
    - Verificar que toda ubicación tenga contenedor O esté vacía (nunca ambos, nunca ninguno)
    - _Requirements: 4.1, 12.1_
  
  - [x]* 15.3 Escribir property test para conteo de contenedores apilados — prueba unitaria `test_estado_marca_riesgo_alto_con_mas_de_2_encima`
    - **Property 8: Conteo de Contenedores Apilados**
    - **Valida: Requirement 4.7**
    - Verificar que `contar_contenedores_encima()` retorna número correcto de niveles superiores ocupados
    - Usar estados del gemelo generados aleatoriamente
    - _Requirements: 4.7, 12.1_

- [x] 16. Implementar servicio de gemelo digital
  - [x] 16.1 Crear servicio con estado en memoria — `Patio` + `EstadoApp` en `api.py`
    - Crear archivo `backend/app/services/gemelo_service.py`
    - Implementar clase `GemeloDigitalService` con estado en memoria (diccionario)
    - Implementar método `inicializar_patio(config)` para crear estructura inicial
    - Implementar método `obtener_estado_completo()` que retorna `EstadoGemeloDigital`
    - Implementar método `consultar_ubicacion(ubicacion)` que retorna `EstadoSlot`
    - Implementar método `actualizar_ubicacion(ubicacion, contenedor)` con latencia <500ms
    - Implementar singleton global para acceso desde endpoints
    - _Requirements: 4.1, 4.2, 4.3_
  
  - [x] 16.2 Implementar serialización y deserialización — checksum SHA-256
    - Implementar método `serializar_a_json()` que convierte estado completo a JSON
    - Implementar método `deserializar_desde_json()` que reconstruye estado desde JSON
    - Incluir timestamp, versión del sistema y checksum en serialización
    - _Requirements: 5.1, 5.4_
  
  - [x]* 16.3 Escribir property test para round-trip de serialización — `test_round_trip_serializacion`
    - **Property 9: Round-Trip de Serialización del Gemelo Digital**
    - **Valida: Requirement 5.3**
    - Verificar que `serialize → deserialize → serialize` produce estado equivalente
    - _Requirements: 5.3, 12.3_
  
  - [x]* 16.4 Escribir property test para metadatos de serialización
    - **Property 10: Metadatos de Serialización**
    - **Valida: Requirement 5.4**
    - Verificar que el JSON incluye timestamp, version_sistema y checksum
    - _Requirements: 5.4, 12.3_
  
  - [x]* 16.5 Escribir property test para validación de JSON
    - **Property 11: Validación de JSON de Serialización**
    - **Valida: Requirement 5**
    - Verificar que el JSON producido es válido y parseable
    - _Requirements: 5, 12.3_

- [x] 17. Implementar servicio de ciclo de grúa — `backend/app/eventos.py` (`CicloGrua`)
  - [x] 17.1 Crear servicio para operaciones de grúa — excepción única `ErrorPatio` con mensaje descriptivo
    - Crear archivo `backend/app/services/grua_service.py`
    - Implementar función `registrar_tomar(evento)` que valida ubicación ocupada y actualiza gemelo
    - Implementar función `registrar_dejar(evento)` que valida ubicación vacía y actualiza gemelo
    - Validar que ubicaciones existan en configuración del patio
    - Lanzar excepciones personalizadas: `ErrorUbicacionVacia`, `ErrorUbicacionOcupada`, `ErrorUbicacionInvalida`
    - Registrar cada evento en `evidencias/metricas.csv`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
  
  - [x]* 17.2 Escribir property test para registro completo de eventos — prueba unitaria
    - **Property 4: Registro Completo de Eventos de Grúa**
    - **Valida: Requirements 3.1, 3.2**
    - Verificar que todo evento registra: código ISO, ubicación, timestamp, operador_id
    - _Requirements: 3.1, 3.2, 12.2_
  
  - [x]* 17.3 Escribir property test para sincronización de estado — prueba unitaria
    - **Property 5: Sincronización de Estado en Ciclo Grúa**
    - **Valida: Requirements 3.3, 3.4**
    - Verificar que TOMAR marca ubicación como vacía
    - Verificar que DEJAR asigna contenedor a ubicación
    - _Requirements: 3.3, 3.4, 12.2_
  
  - [x]* 17.4 Escribir property test para invariante de estado — prueba unitaria
    - **Property 6: Invariante de Estado de Ubicaciones**
    - **Valida: Requirements 3.5, 3.6**
    - Verificar que TOMAR desde ubicación vacía es rechazado
    - Verificar que DEJAR en ubicación ocupada es rechazado
    - _Requirements: 3.5, 3.6, 12.2_

- [x] 18. Implementar endpoints del gemelo digital
  - [x] 18.1 Crear router para gemelo digital — ocupación incluida en `/gemelo/estado`; ruta `/ubicacion/{bloque}/{bahia}/{fila}/{nivel}`
    - Crear archivo `backend/app/routes/gemelo.py`
    - Implementar `GET /api/v1/gemelo/estado` que retorna `EstadoGemeloDigital` completo
    - Implementar `GET /api/v1/gemelo/ubicacion/{bloque}/{fila}/{bahia}/{nivel}` que retorna `EstadoSlot`
    - Implementar `GET /api/v1/gemelo/ocupacion` que retorna estadísticas de ocupación
    - Implementar `GET /api/v1/gemelo/riesgo-remociones` que retorna lista de contenedores con >2 unidades encima
    - _Requirements: 4.2, 4.3, 4.7, 11.1_
  
  - [x]* 18.2 Escribir integration tests para endpoints del gemelo
    - Crear `tests/integration/test_gemelo_endpoints.py`
    - Probar consulta de estado completo
    - Probar consulta de ubicación específica
    - Probar cálculo de ocupación
    - Probar identificación de riesgo de remociones
    - _Requirements: 4, 11, 12_

- [x] 19. Implementar endpoints de ciclo de grúa
  - [x] 19.1 Crear router para operaciones de grúa
    - Crear archivo `backend/app/routes/grua.py`
    - Implementar `POST /api/v1/grua/tomar` que recibe `EventoGrua` y procesa evento TOMAR
    - Implementar `POST /api/v1/grua/dejar` que recibe `EventoGrua` y procesa evento DEJAR
    - Manejar excepciones y retornar códigos HTTP apropiados (400 para validaciones, 404 para ubicación no encontrada)
    - Medir latencia y registrar en métricas
    - _Requirements: 3, 11.1, 11.5_
  
  - [x]* 19.2 Escribir integration tests para endpoints de grúa
    - Crear `tests/integration/test_grua_endpoints.py`
    - Probar flujo completo TOMAR → DEJAR
    - Probar validaciones de estado
    - Verificar actualización del gemelo
    - Verificar latencia <500ms
    - Verificar registro en metricas.csv
    - _Requirements: 3, 11, 12_

- [x] 20. Checkpoint - Verificar gemelo digital y ciclo de grúa — latencia p95 vía API 3,1 ms; cobertura **diferido a TRL 4**
  - Ejecutar todos los tests y verificar cobertura ≥80%
  - Probar flujo completo: registrar TOMAR, verificar estado del gemelo, registrar DEJAR
  - Verificar que latencia de actualización sea <500ms
  - Verificar property tests (Propiedades 4-11)
  - Preguntar al usuario si tiene dudas antes de continuar

---

### Fase 4: Vistas Web (Semana 7)

- [x] 21. Crear vista web 2D del patio — `frontend/` servido en `/`
  - [x] 21.1 Implementar renderizado 2D con Canvas — grilla DOM (no Canvas); colores verde/ámbar/rojo por nivel
    - Crear archivo `backend/app/static/vista2d.html`
    - Implementar interfaz HTML con Canvas para visualización superior (bird's eye view)
    - Implementar JavaScript para polling de `/api/v1/gemelo/estado` cada 2 segundos
    - Implementar renderizado de bloques, filas, bahías como grid 2D
    - Implementar código de colores: Verde (vacío), Amarillo (sin riesgo), Naranja (1-2 encima), Rojo (>2 encima)
    - Implementar tooltips con información de contenedor al hover
    - _Requirements: 4.4, 4.6, 4.7_
  
  - [x] 21.2 Crear endpoint para servir archivos estáticos — montado en `/`
    - Configurar FastAPI para servir archivos estáticos desde `backend/app/static/`
    - Agregar montaje en `backend/app/main.py`
    - _Requirements: 4.4, 11_

- [x] 22. Crear vista web 3D del patio — `frontend/vista3d.js`
  - [x] 22.1 Implementar renderizado 3D con Three.js — Three.js 0.170 por CDN; sin instancing
    - Crear archivo `backend/app/static/vista3d.html`
    - Importar biblioteca Three.js desde CDN
    - Implementar escena 3D con iluminación, cámara orbital y controles
    - Implementar representación de contenedores como cajas 3D
    - Implementar navegación por bloques con zoom y rotación
    - Implementar sincronización con gemelo digital cada 2 segundos
    - Usar instancing de geometrías para optimizar renderizado
    - _Requirements: 4.5, 4.6_
  
  - [x]* 22.2 Escribir tests manuales para vistas web — verificado con Playwright; capturas en `evidencias/capturas/` (sin checklist escrito)
    - Crear documento `tests/manual/test_vistas_web.md` con checklist de pruebas
    - Verificar renderizado correcto en diferentes navegadores
    - Verificar actualización en tiempo real
    - Verificar interactividad (hover, zoom, rotación)
    - _Requirements: 4.4, 4.5, 4.6_

- [x] 23. Checkpoint - Verificar vistas web
  - Abrir `http://localhost:8000/static/vista2d.html` y verificar renderizado
  - Abrir `http://localhost:8000/static/vista3d.html` y verificar navegación 3D
  - Registrar eventos de grúa y verificar actualización de vistas <2 segundos
  - Verificar código de colores según riesgo de remociones
  - Preguntar al usuario si tiene dudas antes de continuar

---

### Fase 5: Optimizador y Comparador (Semanas 8-9)

- [x] 24. Implementar modelos para optimizador — `Sugerencia` / `RespuestaSugerencia`; comparación como diccionario
  - Agregar a `backend/app/models/patio.py`
  - Implementar modelo `SolicitudUbicacion` con `contenedor` y `prioridad` (NORMAL/URGENTE)
  - Implementar modelo `RespuestaUbicacion` con `ubicacion`, `score_optimizacion`, `razonamiento`, `alternativas`
  - Implementar enum `EstrategiaOptimizacion` con valores OPTIMIZADOR, TRADICIONAL
  - Implementar modelo `ResultadoComparacion` con métricas de ambas estrategias y mejoras porcentuales
  - _Requirements: 6, 7_

- [x] 25. Implementar heurística de optimización — `backend/app/optimizador.py`
  - [x] 25.1 Crear servicio optimizador — heurística por bloqueos + holgura de salida + altura (documentada en el módulo)
    - Crear archivo `backend/app/services/optimizador_service.py`
    - Implementar función `calcular_score_ubicacion(ubicacion, contenedor, estado_gemelo)` que evalúa una ubicación
    - Implementar factor de fecha de salida: penalizar si hay contenedores debajo con salida anterior
    - Implementar factor de ocupación: preferir bahías 30-70% ocupadas
    - Implementar factor de accesibilidad: bonificar niveles superiores para salidas tempranas
    - Configurar pesos: w1=0.5, w2=0.3, w3=0.2 (ajustables)
    - Implementar función `calcular_ubicacion_optima(solicitud)` que itera ubicaciones y elige la de mayor score
    - Validar restricciones físicas: altura_maxima, capacidad_bahia
    - _Requirements: 6.1, 6.2, 6.3, 6.6_
  
  - [x]* 25.2 Escribir property test para restricciones físicas — prueba unitaria de altura y capacidad (no property test)
    - **Property 12: Restricciones Físicas del Optimizador**
    - **Valida: Requirement 6.6**
    - Crear `tests/properties/test_optimizador.py`
    - Verificar que toda ubicación sugerida respeta altura_maxima y capacidad_bahia
    - _Requirements: 6.6, 12.4_
  
  - [x]* 25.3 Escribir unit tests para heurística de optimización — `tests/test_optimizador.py`
    - Crear `tests/unit/test_optimizador_service.py`
    - Probar cálculo de score con casos conocidos
    - Probar selección de ubicación óptima
    - Probar manejo de patio lleno
    - _Requirements: 6, 12.4_

- [x] 26. Implementar estrategia tradicional (baseline) — `primera_libre()` en `backend/app/simulador.py`; se agregó línea base `nivelada`
  - Agregar a `backend/app/services/optimizador_service.py`
  - Implementar función `calcular_ubicacion_tradicional(solicitud)` que asigna primera ubicación disponible
  - Buscar de izquierda a derecha, abajo hacia arriba
  - Sin considerar fecha de salida
  - _Requirements: 7_

- [x] 27. Implementar comparador de estrategias — `backend/app/simulador.py`
  - [x] 27.1 Crear servicio de comparación
    - Crear archivo `backend/app/services/comparador_service.py`
    - Implementar función `generar_contenedores_sinteticos(n)` que crea conjunto de prueba marcado con "DATOS_SINTETICOS"
    - Implementar función `simular_estrategia(contenedores, estrategia)` que procesa entrada y salida
    - Implementar conteo de remociones: número de contenedores que deben moverse para acceder a target
    - Implementar cálculo de tiempo promedio de recuperación
    - Implementar función `comparar_estrategias(tamanio_muestra, config_patio)` que ejecuta simulación paralela
    - _Requirements: 7.1, 7.2, 7.3_
  
  - [x] 27.2 Implementar cálculo de mejora porcentual — `mejora_pct()`
    - Implementar función `calcular_mejora_porcentual(tradicional, optimizador)` usando fórmula: `((tradicional - optimizador) / tradicional) * 100`
    - Manejar división por cero
    - _Requirements: 7.6, 7.7_
  
  - [x]* 27.3 Escribir property test para fórmula de mejora — prueba unitaria (no property test)
    - **Property 13: Fórmula de Mejora Porcentual**
    - **Valida: Requirements 7.6, 7.7**
    - Generar pares de valores aleatorios con Hypothesis
    - Verificar que la fórmula se aplique correctamente
    - Verificar manejo de casos edge (valores iguales, cero)
    - _Requirements: 7.6, 7.7, 12.5_
  
  - [x]* 27.4 Escribir integration tests para comparación — `tests/test_simulador.py`
    - Crear `tests/integration/test_comparador_service.py`
    - Ejecutar simulación con 100 contenedores sintéticos
    - Verificar que ambas estrategias produzcan resultados
    - Verificar que métricas sean calculadas
    - Verificar registro en metricas.csv
    - Marcar con `@pytest.mark.synthetic_data`
    - _Requirements: 7, 10, 12.5_

- [x] 28. Implementar endpoints del optimizador
  - [x] 28.1 Crear router para optimizador — rutas `/optimizador/sugerir`, `/optimizador/comparar`, `/optimizador/comparacion`
    - Crear archivo `backend/app/routes/optimizador.py`
    - Implementar `POST /api/v1/optimizador/calcular-ubicacion` que recibe `SolicitudUbicacion` y retorna `RespuestaUbicacion`
    - Implementar `POST /api/v1/optimizador/comparar-estrategias` que ejecuta simulación y retorna `ResultadoComparacion`
    - Configurar timeout de 5 segundos para cálculo de ubicación
    - Registrar resultados de comparación en `evidencias/metricas.csv` con metadatos completos
    - _Requirements: 6.4, 7.4, 11.1_
  
  - [x]* 28.2 Escribir integration tests para endpoints del optimizador
    - Crear `tests/integration/test_optimizador_endpoints.py`
    - Probar cálculo de ubicación óptima
    - Probar comparación de estrategias
    - Verificar tiempo de respuesta <5 segundos
    - Verificar formato de respuesta
    - _Requirements: 6, 7, 11, 12_

- [x] 29. Implementar generador de reportes comparativos — `scripts/generar_evidencias.py` → `evidencias/reporte_comparacion.md` (Mermaid + barras de texto)
  - Crear archivo `backend/app/services/report_service.py`
  - Implementar función `generar_reporte_comparacion(resultado)` que crea reporte Markdown con:
    - Resumen ejecutivo con mejora porcentual
    - Tablas de métricas (remociones, tiempos)
    - Gráficos en formato ASCII o referencia a imágenes
    - Metadatos: fecha, versión, tamaño muestra, configuración
  - Guardar reporte en `evidencias/reporte_comparacion_{timestamp}.md`
  - _Requirements: 7.5, 10.7_

- [x] 30. Checkpoint - Verificar optimizador y comparación
  - Ejecutar simulación de comparación con 100+ contenedores
  - Verificar que el optimizador sugiera ubicaciones válidas
  - Verificar que la comparación muestre mejora cuantificable
  - Revisar reporte generado en `evidencias/`
  - Verificar property test (Propiedad 12-13)
  - Preguntar al usuario si tiene dudas antes de continuar

---

### Fase 6: Sistema Gate y Métricas (Semana 10)

- [x] 31. Implementar modelos para sistema Gate — `SolicitudEntrada` / `SolicitudSalida` en `api.py`
  - Agregar a `backend/app/models/patio.py`
  - Implementar modelo `RegistroEntrada` con `contenedor`, `operador_gate_id`, `timestamp`
  - Implementar modelo `RegistroSalida` con `codigo_iso`, `fecha_salida_real`, `operador_gate_id`, `desviacion_dias`
  - _Requirements: 8_

- [x] 32. Implementar servicio Gate — `backend/app/gate.py`
  - [x] 32.1 Crear servicio para entrada y salida
    - Crear archivo `backend/app/services/gate_service.py`
    - Implementar función `registrar_entrada(entrada)` que valida código ISO, verifica que no esté duplicado, solicita ubicación al optimizador, actualiza gemelo
    - Implementar función `registrar_salida(salida)` que verifica existencia del contenedor, calcula desviación temporal, libera ubicación
    - Implementar cálculo de desviación: `(fecha_salida_real - fecha_salida_estimada).total_days()`
    - Lanzar excepciones: `ErrorContenedorDuplicado`, `ErrorContenedorNoEncontrado`, `ErrorFechaInvalida`
    - Registrar cada operación en `evidencias/metricas.csv`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_
  
  - [x]* 32.2 Escribir property test para validación de código ISO — prueba unitaria
    - **Property 14: Validación de Código ISO en Entrada**
    - **Valida: Requirement 8.3**
    - Crear `tests/properties/test_gate_service.py`
    - Verificar que códigos con dígito de control inválido sean rechazados
    - _Requirements: 8.3, 12_
  
  - [x]* 32.3 Escribir property test para prevención de duplicados — prueba unitaria
    - **Property 15: Prevención de Entradas Duplicadas**
    - **Valida: Requirement 8.4**
    - Verificar que intentar registrar entrada de contenedor ya presente sea rechazado
    - _Requirements: 8.4, 12_
  
  - [x]* 32.4 Escribir property test para validación de salida — prueba unitaria
    - **Property 16: Validación de Existencia para Salida**
    - **Valida: Requirement 8.5**
    - Verificar que intentar registrar salida de contenedor no presente sea rechazado
    - _Requirements: 8.5, 12_
  
  - [x]* 32.5 Escribir property test para cálculo de desviación — hypothesis
    - **Property 17: Cálculo de Desviación Temporal**
    - **Valida: Requirement 8.6**
    - Generar pares de fechas aleatorias con Hypothesis
    - Verificar que la desviación se calcule correctamente: `(real - estimada).total_days()`
    - _Requirements: 8.6, 12_

- [x] 33. Implementar endpoints del sistema Gate
  - [x] 33.1 Crear router para operaciones Gate — 409 duplicado, 404 no encontrado
    - Crear archivo `backend/app/routes/gate.py`
    - Implementar `POST /api/v1/gate/entrada` que recibe `RegistroEntrada` y retorna ubicación sugerida
    - Implementar `POST /api/v1/gate/salida` que recibe `RegistroSalida` y retorna desviación temporal
    - Manejar errores con códigos HTTP apropiados (409 para duplicado, 404 para no encontrado)
    - _Requirements: 8, 11.1, 11.5_
  
  - [x]* 33.2 Escribir integration tests para endpoints Gate
    - Crear `tests/integration/test_gate_endpoints.py`
    - Probar flujo completo: entrada → operaciones → salida
    - Verificar integración con optimizador para ubicación inicial
    - Verificar actualización del gemelo digital
    - Verificar cálculo de desviación
    - Verificar registro en metricas.csv
    - _Requirements: 8, 11, 12_

- [ ] 34. Implementar modelo de registro de métrica — **diferido a TRL 4** (se usa diccionario en `metricas.py`)
  - Agregar a `backend/app/models/metrics.py` (crear archivo nuevo)
  - Implementar modelo `RegistroMetrica` con campos: `fecha`, `version_sistema`, `metrica_nombre`, `metrica_valor`, `condiciones`, `notas`
  - Implementar método `to_csv_row()` para formatear como línea CSV
  - Usar formato ISO 8601 con zona horaria para timestamps
  - _Requirements: 10.1, 10.2, 10.4_

- [x] 35. Mejorar servicio de métricas
  - Actualizar `backend/app/services/metrics_service.py`
  - Asegurar que todos los registros incluyan versión semántica (ej: 0.1.0)
  - Asegurar que registros de comparación incluyan condiciones experimentales completas
  - Implementar validación de encabezados CSV antes de primera escritura
  - _Requirements: 10.2, 10.3, 10.5_

- [x] 36. Implementar endpoint de consulta de métricas — `GET /api/v1/metricas`
  - Crear archivo `backend/app/routes/metrics.py`
  - Implementar `GET /api/v1/metrics/query` con parámetros opcionales: `metrica_nombre`, `fecha_inicio`, `fecha_fin`, `version`
  - Retornar lista de métricas filtradas
  - _Requirements: 10.6_

- [x] 37. Checkpoint - Verificar sistema Gate y métricas — cobertura **diferido a TRL 4**
  - Probar flujo completo: entrada de contenedor → asignación de ubicación → operaciones → salida → cálculo de desviación
  - Verificar que `evidencias/metricas.csv` tenga formato correcto y datos completos
  - Verificar property tests (Propiedades 14-17)
  - Ejecutar todos los tests y verificar cobertura ≥80%
  - Preguntar al usuario si tiene dudas antes de continuar

---

### Fase 7: Validación y Documentación (Semanas 11-12)

- [ ] 38. Implementar validación de privacidad (Ley 29733) — ver `evidencias/cumplimiento_ley_29733.md`
  - [ ] 38.1 Crear módulo de anonimización — detección de rostros **fuera de alcance**: no se procesan imágenes de personas; anonimización de placas **diferido a TRL 4** (no se capturan placas)
    - Crear archivo `backend/app/services/privacy_service.py`
    - Implementar función `anonimizar_placa(placa)` que reemplaza últimos 3 caracteres con "XXX"
    - Implementar validación que rechace operaciones con imágenes de rostros (detectar con OpenCV Haar Cascades)
    - Implementar validación que rechace datos biométricos
    - _Requirements: 9.1, 9.2, 9.3_
  
  - [ ]* 38.2 Escribir unit tests para anonimización — **diferido a TRL 4**
    - Crear `tests/unit/test_privacy_service.py`
    - Probar anonimización de placas
    - Probar detección de rostros (debe rechazar)
    - _Requirements: 9, 12_

- [x] 39. Implementar marcado de datos sintéticos — `origen_datos`, columna `condiciones`, `@pytest.mark.synthetic_data`
  - Revisar todos los módulos y asegurar que datos de prueba estén marcados con "DATOS_SINTETICOS"
  - Actualizar funciones de generación de datos sintéticos para incluir campo `_marcador: "DATOS_SINTETICOS"`
  - Actualizar `evidencias/metricas.csv` para incluir nota "DATOS_SINTETICOS" en registros de testing
  - _Requirements: 9.4, 12.8_

- [x] 40. Implementar validación de logs sin datos personales — solo `operador_id` numérico; filtro de logging y log de IP **diferido a TRL 4**
  - Revisar configuración de logging en `backend/app/main.py`
  - Asegurar que logs solo usen `operador_id` numérico, nunca nombres
  - Implementar filtro de logging que redacte automáticamente patrones de datos sensibles
  - _Requirements: 9.5, 9.6_

- [x] 41. Crear documentación de cumplimiento Ley 29733 — `evidencias/cumplimiento_ley_29733.md`
  - Crear archivo `evidencias/cumplimiento_ley_29733.md`
  - Documentar todas las medidas implementadas
  - Incluir checklist de verificación
  - Incluir ejemplos de datos anonimizados
  - _Requirements: 9.7_

- [x] 42. Ejecutar simulación a escala completa — n = 100 y n = 500, 5 semillas + sensibilidad
  - Ejecutar comparación con 500 contenedores sintéticos
  - Registrar todas las métricas en `evidencias/metricas.csv`
  - Generar reporte completo con gráficos
  - Verificar mejora porcentual significativa del optimizador
  - Documentar condiciones experimentales completas
  - _Requirements: 7, 10_

- [x] 43. Generar reporte consolidado TRL 3 — `evidencias/reporte_trl3.md`
  - Crear archivo `evidencias/reporte_trl3.md`
  - Incluir resumen ejecutivo del prototipo
  - Incluir todas las métricas clave con gráficos
  - Incluir evidencia de cumplimiento de cada requisito
  - Incluir referencias a código fuente relevante
  - Incluir capturas de pantalla de vistas 2D/3D
  - Incluir tabla resumen de comparación optimizador vs tradicional
  - Formato adecuado para entrega a PROCIENCIA
  - _Requirements: 10.7_

- [ ] 44. Crear documentación de usuario — **diferido a TRL 4** (fuera de alcance; README cubre ejecución local y publicación)
  - Crear archivo `docs/manual_usuario.md`
  - Documentar instalación y configuración
  - Documentar uso de cada endpoint con ejemplos curl
  - Documentar acceso a vistas web
  - Documentar interpretación de métricas
  - Incluir troubleshooting común
  - _Requirements: 11_

- [ ] 45. Crear documentación técnica — **diferido a TRL 4**
  - Crear archivo `docs/arquitectura.md` basado en design.md
  - Crear archivo `docs/api.md` con referencia completa de endpoints (complementa OpenAPI)
  - Documentar estrategia de testing (property tests + unit tests)
  - Documentar formato de evidencias/metricas.csv
  - _Requirements: 11, 12_

- [ ] 46. Verificar cobertura de tests completa — **diferido a TRL 4** (cobertura 80 % fuera de alcance)
  - Ejecutar `pytest --cov=backend/app --cov-report=html`
  - Verificar que cobertura sea ≥80% en módulos críticos:
    - `iso_validator.py` ≥90%
    - `grua_service.py` ≥85%
    - `gemelo_service.py` ≥80%
    - `optimizador_service.py` ≥75%
    - `gate_service.py` ≥85%
  - Identificar áreas sin cobertura y agregar tests si es necesario
  - _Requirements: 12.6_

- [x] 47. Verificar tiempo de ejecución de tests — 50 pruebas en < 2 s
  - Ejecutar `pytest --durations=10`
  - Verificar que el tiempo total sea <60 segundos
  - Optimizar tests lentos si es necesario
  - _Requirements: 12.7_

- [x] 48. Preparar entrega final — `README.md`; `scripts/generar_evidencias.py` en lugar de `run_full_simulation.py`
  - Crear archivo `README.md` en raíz del proyecto con:
    - Descripción del proyecto y objetivos TRL 3
    - Instrucciones de instalación
    - Instrucciones de ejecución
    - Acceso a documentación
    - Acceso a evidencias
    - Créditos y referencias
  - Crear script `scripts/run_full_simulation.py` que ejecute simulación completa y genere todos los reportes
  - Verificar que todos los archivos en `evidencias/` estén completos y bien formateados
  - _Requirements: 10, 11_

- [x] 49. Checkpoint final - Validación completa del sistema — salvo cobertura; ver `evidencias/bitacora.md`
  - Ejecutar `pytest` y verificar que todos los tests pasen (1700+ casos de property tests + unit tests)
  - Verificar cobertura ≥80%
  - Ejecutar `scripts/run_full_simulation.py` y revisar reportes generados
  - Verificar que `evidencias/metricas.csv` contenga todas las métricas requeridas
  - Verificar que `evidencias/reporte_trl3.md` esté completo
  - Iniciar servidor y verificar todas las vistas web funcionan correctamente
  - Revisar documentación de usuario y técnica
  - Confirmar cumplimiento de Ley 29733
  - **Verificar que todas las evidencias están listas para entrega a PROCIENCIA antes del 6/12/2026**

---

### Fase 8: Reingeniería y sistema integrado (versión 0.2.0)

- [x] 50. Dividir el prototipo funcional de un solo archivo en módulos — `frontend/css/`, `frontend/js/motores/`, `frontend/js/sistema/`, `frontend/js/modulos/`, `frontend/js/escena3d.js`
  - _Requisitos: 13.1, 13.2_

- [x] 51. Mover la interfaz de la versión 0.1.0 a `frontend/laboratorio/` y enlazarla con el sistema
  - Three.js r147 y OrbitControls como copias locales en `frontend/js/vendor/`; sin CDN
  - _Requisitos: 13.1, 13.6, 20.8_

- [x] 52. Extraer la semilla al backend — `backend/datos/semilla_sistema.json`, con `origen_datos = "DATOS_SINTETICOS"`
  - _Requisitos: 20.4, 9.4_

- [x] 53. Implementar utilidades deterministas — `backend/app/utiles.py` (azar FNV-1a, redondeo y formato como en JavaScript)
  - Pruebas: `tests/test_utiles.py`
  - _Requisitos: 20.2_

- [x] 54. Implementar nomenclatura, geometría del layout y puente con el laboratorio — `backend/app/dercas.py`
  - Propiedades round-trip con hypothesis: `tests/test_dercas.py`
  - _Requisitos: 14.1-14.5_

- [x] 55. Implementar la validación de citas y los conflictos con el plan — `backend/app/citas.py`
  - Pruebas: `tests/test_citas.py`
  - _Requisitos: 15.1-15.7_

- [x] 56. Implementar el motor del plan de movimientos — `backend/app/motor_plan.py`
  - Políticas tradicional y optimizada; objetivos servicio, costos y equilibrio
  - Pruebas: `tests/test_motor_plan.py`
  - _Requisitos: 16.1-16.6_

- [x] 57. Implementar la percepción simulada — `backend/app/percepcion.py`
  - Sin cámaras ni imágenes; "Face ID" y fatiga rotulados como simulados
  - Pruebas: `tests/test_percepcion.py`
  - _Requisitos: 17.1-17.5, 9.1, 9.2_

- [x] 58. Implementar el registro encadenado, las incidencias y la matriz de controles — `backend/app/trazabilidad.py`
  - Propiedad de detección de alteraciones con hypothesis: `tests/test_trazabilidad.py`
  - _Requisitos: 18.1-18.7_

- [x] 59. Implementar los 14 indicadores con semáforo — `backend/app/kpis.py`
  - Pruebas: `tests/test_kpis.py`
  - _Requisitos: 19.1-19.3_

- [x] 60. Implementar la referencia de paridad — `scripts/paridad_js.mjs` → `tests/datos/paridad_js.json`; apoyo en `tests/paridad.py`
  - `test_paridad_con_javascript` en citas, plan, percepción, trazabilidad e indicadores
  - _Requisitos: 20.1-20.3_

- [x] 61. Implementar el turno en el servidor y el respaldo — `backend/app/sistema.py`
  - _Requisitos: 20.5, 20.6_

- [x] 62. Implementar los endpoints del sistema integrado — 13 rutas nuevas en `backend/app/api.py`
  - Pruebas: `tests/test_sistema.py`
  - _Requisitos: 14.5, 15.1, 16.5, 18.3, 18.6, 20.4-20.6_

- [x] 63. Implementar el módulo de interfaz "Servidor y laboratorio" — `frontend/js/modulos/servidor.js`
  - Paridad en vivo, verificación de la cadena en el servidor, respaldo, laboratorio incrustado y tabla de evidencias
  - Verificado en navegador con los 8 roles, sin errores de JavaScript ni peticiones externas
  - _Requisitos: 13.2, 13.3, 20.7_

- [x] 64. Generar las evidencias del sistema integrado y actualizar la documentación
  - `python -m scripts.generar_evidencias sistema`: 59 métricas `sis_*`, `evidencias/reporte_turno.md`, `evidencias/resultados_turno.json`
  - 11 capturas `evidencias/capturas/sistema_*.png`
  - README, reporte TRL 3, cumplimiento de la Ley 29733, bitácora, requirements, design y tasks
  - _Requisitos: 16.7, 10.1-10.4, 9.7_

- [ ] 65. Autenticación en el servidor y control de acceso por rol en la API — **diferido a TRL 4**
  - En TRL 3 el ingreso es de demostración y se comprueba en el navegador
  - _Requisitos: 13.8_

- [ ] 66. Enmascarar placas y seudonimizar actores en el registro permanente del sistema integrado — **diferido a TRL 4**
  - Hoy las placas y los nombres son ficticios, pero se guardan completos
  - _Requisitos: 9.3, 9.5, 9.6_

- [ ] 67. Unificar los modelos de patio del laboratorio y del sistema integrado, con persistencia en el servidor — **diferido a TRL 4**
  - Incluye percepción con cámaras reales y evaluación del plan con varios escenarios de citas
  - _Requisitos: 17.6, 20.8_

---

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "4", "5.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "5.2", "11"] },
    { "id": 3, "tasks": ["3.2", "3.3", "5.3", "6.1"] },
    { "id": 4, "tasks": ["6.2", "8.1"] },
    { "id": 5, "tasks": ["8.2", "9.1"] },
    { "id": 6, "tasks": ["9.2", "9.3"] },
    { "id": 7, "tasks": ["10.1"] },
    { "id": 8, "tasks": ["10.2", "13.1"] },
    { "id": 9, "tasks": ["13.2", "14", "15.1"] },
    { "id": 10, "tasks": ["15.2", "15.3", "16.1"] },
    { "id": 11, "tasks": ["16.2"] },
    { "id": 12, "tasks": ["16.3", "16.4", "16.5", "17.1"] },
    { "id": 13, "tasks": ["17.2", "17.3", "17.4", "18.1"] },
    { "id": 14, "tasks": ["18.2", "19.1"] },
    { "id": 15, "tasks": ["19.2", "21.1"] },
    { "id": 16, "tasks": ["21.2", "22.1"] },
    { "id": 17, "tasks": ["22.2", "24"] },
    { "id": 18, "tasks": ["25.1"] },
    { "id": 19, "tasks": ["25.2", "25.3", "26", "27.1"] },
    { "id": 20, "tasks": ["27.2"] },
    { "id": 21, "tasks": ["27.3", "27.4", "28.1"] },
    { "id": 22, "tasks": ["28.2", "29", "31"] },
    { "id": 23, "tasks": ["32.1"] },
    { "id": 24, "tasks": ["32.2", "32.3", "32.4", "32.5", "33.1"] },
    { "id": 25, "tasks": ["33.2", "34", "35"] },
    { "id": 26, "tasks": ["36", "38.1"] },
    { "id": 27, "tasks": ["38.2", "39", "40"] },
    { "id": 28, "tasks": ["41", "42"] },
    { "id": 29, "tasks": ["43", "44", "45"] },
    { "id": 30, "tasks": ["46", "47"] },
    { "id": 31, "tasks": ["48"] }
  ]
}
```

## Notes

### Acerca de las Tareas Opcionales

- Las tareas marcadas con `*` son opcionales y se enfocan principalmente en testing adicional
- Las property-based tests son altamente recomendadas para garantizar corrección formal
- Los unit tests NO marcados con `*` son obligatorios
- Todas las tareas de implementación (sin `*`) deben completarse

### Acerca de los Property Tests

- Cada property test valida una propiedad universal del sistema
- Se ejecutan con 100 iteraciones por defecto (configurable en `pyproject.toml`)
- Usar Hypothesis para generación automática de datos de prueba
- Marcar claramente qué propiedad y requisito se está validando

### Acerca de los Datos Sintéticos

- Todos los datos de prueba DEBEN marcarse con "DATOS_SINTETICOS"
- Usar decorator `@pytest.mark.synthetic_data` en tests
- Incluir campo `_marcador: "DATOS_SINTETICOS"` en objetos de prueba
- Registrar en métricas con nota "DATOS_SINTETICOS"

### Acerca de las Métricas TRL 3

- Cada operación significativa debe registrarse en `evidencias/metricas.csv`
- Incluir siempre: fecha (ISO 8601), versión (semántica), condiciones experimentales
- Las métricas son la evidencia principal para demostrar TRL 3
- Mantener consistencia en formato para facilitar análisis posterior

### Acerca de la Privacidad (Ley 29733)

- NUNCA capturar, almacenar ni procesar imágenes de rostros
- NUNCA almacenar datos biométricos
- Anonimizar placas de vehículos (últimos 3 caracteres → XXX)
- En el sistema integrado (versión 0.2.0) las placas y los nombres son ficticios y se guardan completos; el enmascarado queda en la tarea 66, **diferido a TRL 4**
- "Face ID" y fatiga son eventos de guion rotulados como simulados: no hay cámara, imágenes ni biometría
- Usar solo `operador_id` numérico en logs, nunca nombres completos
- Marcar datos sintéticos claramente

### Acerca de los Checkpoints

- Los checkpoints son puntos de verificación entre fases
- Permiten identificar problemas tempranamente antes de continuar
- Son oportunidades para preguntar al usuario sobre el progreso
- NO son tareas implementables, son momentos de validación

### Ejecución de Tareas

- Las tareas dentro de la misma wave del dependency graph pueden ejecutarse en paralelo
- Las tareas en wave N solo pueden ejecutarse después de completar todas las tasks de waves 0..N-1
- Seguir el orden de las fases para mantener coherencia del desarrollo
- Priorizar completar property tests para validación continua

### Verificación Final

- El sistema debe pasar TODOS los tests (property + unit + integration)
- La cobertura debe ser ≥80% en módulos críticos
- El tiempo de ejecución de tests debe ser <60 segundos
- Todas las evidencias deben estar en `evidencias/` con formato correcto
- El reporte TRL 3 debe estar completo y listo para entrega
- Si se cambia un motor, cambiarlo en Python y en JavaScript, ejecutar `node scripts/paridad_js.mjs` y luego `pytest`
