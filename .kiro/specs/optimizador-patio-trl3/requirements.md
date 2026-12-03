# Requirements Document

## Introduction

El Optimizador de Patio es un prototipo TRL 3 (Technology Readiness Level 3) que demuestra la viabilidad de un gemelo digital con inteligencia artificial para la optimización de operaciones en patios de contenedores. Este sistema forma parte del proyecto PROCIENCIA E041-2027-02 (UNDC) y debe proporcionar evidencia verificable de las capacidades del prototipo antes del 6 de diciembre de 2026.

El prototipo integra cuatro componentes principales:
1. Lectura automatizada de códigos ISO 6346 desde imágenes
2. Registro automático de operaciones de grúa (Tomar-Dejar)
3. Gemelo digital del patio en tiempo real con visualización web
4. Optimizador de ubicación con métricas comparativas

El sistema opera sobre la infraestructura existente en backend/app (FastAPI) y tests/.

### Ampliación de la versión 0.2.0 (2026-12-03)

La versión 0.2.0 fusiona este prototipo con el prototipo funcional "Optimizador de Patio · Sistema" (un archivo HTML que corría solo en el navegador). Los requisitos 1 a 12 no cambian y los atiende el **laboratorio del gemelo** (`/laboratorio/`). Los requisitos 13 a 20 describen el **sistema integrado** (`/`): interfaz por roles, citas, plan de movimientos, percepción simulada, trazabilidad e indicadores.

El sistema integrado sigue siendo TRL 3: usa solo DATOS_SINTETICOS, no tiene cámaras ni mediciones de campo, y su ingreso de usuarios es de demostración.

## Glossary

- **Sistema_Lectura_ISO**: Componente que captura y valida códigos ISO 6346 desde imágenes de contenedores
- **Sistema_Ciclo_Grua**: Componente que registra eventos de toma y depósito de contenedores
- **Gemelo_Digital**: Representación virtual en tiempo real del estado del patio de contenedores
- **Optimizador**: Componente de IA que calcula ubicaciones óptimas para contenedores
- **Patio**: Área física de almacenamiento de contenedores organizada en bloques, filas, bahías y niveles
- **Ubicacion**: Coordenada específica en el patio definida por bloque, fila, bahía y nivel
- **Codigo_ISO_6346**: Identificador alfanumérico de 11 caracteres con dígito de control para contenedores
- **Digito_Control**: Último carácter del código ISO 6346 calculado mediante algoritmo de verificación
- **Evento_Tomar**: Operación de grúa que levanta un contenedor de una ubicación
- **Evento_Dejar**: Operación de grúa que deposita un contenedor en una ubicación
- **Remocion**: Movimiento de contenedor necesario para acceder a otro contenedor apilado debajo
- **Operador_Grua**: Usuario que opera la grúa y registra movimientos de contenedores
- **Planner_Patio**: Usuario que planifica y organiza la disposición de contenedores
- **Jefe_Operaciones**: Usuario supervisor que monitorea métricas y desempeño global
- **Gate**: Usuario que registra entrada y salida de contenedores del patio
- **Estrategia_Tradicional**: Método convencional de asignación de ubicaciones sin optimización algorítmica
- **Metrica**: Medición cuantitativa del desempeño del sistema registrada con fecha, versión y condiciones
- **TRL_3**: Technology Readiness Level 3 - prueba de concepto analítica y experimental
- **Sistema_Integrado**: Interfaz por roles y motores de cálculo incorporados en la versión 0.2.0
- **Laboratorio**: Interfaz y API de la versión 0.1.0 (requisitos 1 a 12), disponible en /laboratorio/
- **Semilla**: Archivo backend/datos/semilla_sistema.json con el depósito de demostración, sus contenedores, citas y escenario; todo DATOS_SINTETICOS
- **Posicion_Dercas**: Identificador de una posición con el formato BLOQUE+FILA+COLUMNA.NIVEL, por ejemplo PA02C.2
- **Ruma**: Pila de contenedores identificada por bloque, fila y columna (PA02C)
- **Cita**: Reserva de una ventana horaria para que un camión ingrese o retire un contenedor
- **TTT**: Truck Turnaround Time, minutos entre la llegada del camión y su salida
- **Remocion_De_Fondo**: Remoción de un contenedor que está delante, en la misma calle, del que se quiere tomar
- **Motor_Plan**: Componente que genera el plan de movimientos del turno con una política tradicional y una optimizada
- **Percepcion_Simulada**: Modelo probabilístico que imita las lecturas de ocho cámaras de la grúa ("8 ojos"); no usa cámaras ni imágenes
- **Registro_Encadenado**: Lista de eventos en la que cada uno incluye el hash SHA-256 del anterior
- **Paridad**: Igualdad exacta de resultados entre los motores en Python y en JavaScript sobre la misma Semilla

## Requirements

### Requisito 1: Lectura y Validación de Código ISO 6346

**User Story:** Como Operador_Grua, quiero que el sistema lea automáticamente el código ISO 6346 desde la imagen del contenedor y valide su dígito de control, para eliminar errores de digitación manual y acelerar el registro.

#### Criterios de Aceptación

1. WHEN se proporciona una imagen de contenedor con código ISO 6346 visible, THE Sistema_Lectura_ISO SHALL extraer el código completo de 11 caracteres
2. WHEN se extrae un código ISO 6346, THE Sistema_Lectura_ISO SHALL calcular el dígito de control esperado según el algoritmo ISO 6346
3. IF el dígito de control extraído no coincide con el calculado, THEN THE Sistema_Lectura_ISO SHALL rechazar el código con mensaje de error descriptivo
4. WHEN el código ISO 6346 es válido, THE Sistema_Lectura_ISO SHALL retornar el código con confianza de lectura mayor o igual a 85%
5. THE Sistema_Lectura_ISO SHALL procesar una imagen y retornar resultado en menos de 3 segundos
6. WHEN la imagen no contiene un código ISO 6346 legible, THE Sistema_Lectura_ISO SHALL retornar un mensaje indicando código no detectado
7. THE Sistema_Lectura_ISO SHALL registrar cada intento de lectura en evidencias/metricas.csv con fecha, versión, resultado y condiciones de captura

### Requisito 2: Parser y Pretty Printer de Código ISO 6346

**User Story:** Como desarrollador, quiero parsear y formatear códigos ISO 6346 correctamente, para garantizar consistencia en todo el sistema.

#### Criterios de Aceptación

1. WHEN se proporciona una cadena de texto, THE Parser_ISO SHALL validar que contiene exactamente 11 caracteres alfanuméricos
2. THE Parser_ISO SHALL extraer el código de propietario (3 letras), categoría de equipo (1 letra), número de serie (6 dígitos) y dígito de control (1 carácter)
3. THE Pretty_Printer_ISO SHALL formatear un objeto Codigo_ISO validado de vuelta a cadena de 11 caracteres
4. FOR ALL códigos ISO 6346 válidos, parsear luego formatear luego parsear SHALL producir un objeto equivalente (propiedad round-trip)

### Requisito 3: Ciclo Tomar-Dejar Sin Digitación

**User Story:** Como Operador_Grua, quiero que el sistema registre automáticamente cuando tomo o dejo un contenedor y actualice su ubicación, para operar sin pausas para digitación manual.

#### Criterios de Aceptación

1. WHEN el Operador_Grua ejecuta un Evento_Tomar, THE Sistema_Ciclo_Grua SHALL registrar el código ISO 6346, ubicación origen, timestamp y operador
2. WHEN el Operador_Grua ejecuta un Evento_Dejar, THE Sistema_Ciclo_Grua SHALL registrar el código ISO 6346, ubicación destino, timestamp y operador
3. WHEN se registra un Evento_Dejar, THE Sistema_Ciclo_Grua SHALL actualizar la ubicación actual del contenedor en el Gemelo_Digital en menos de 500 milisegundos
4. WHEN se registra un Evento_Tomar, THE Sistema_Ciclo_Grua SHALL marcar la ubicación origen como vacía en el Gemelo_Digital en menos de 500 milisegundos
5. IF se intenta registrar un Evento_Tomar desde una ubicación vacía, THEN THE Sistema_Ciclo_Grua SHALL rechazar la operación con mensaje de error
6. IF se intenta registrar un Evento_Dejar en una ubicación ocupada, THEN THE Sistema_Ciclo_Grua SHALL rechazar la operación con mensaje de error
7. THE Sistema_Ciclo_Grua SHALL registrar cada evento en evidencias/metricas.csv con fecha, tipo de evento, duración y operador

### Requisito 4: Gemelo Digital en Tiempo Real

**User Story:** Como Planner_Patio, quiero visualizar el estado actual del patio en tiempo real con vista 2D y 3D por bloque, fila, bahía y nivel, para tomar decisiones informadas sobre movimientos de contenedores.

#### Criterios de Aceptación

1. THE Gemelo_Digital SHALL mantener el estado actual de todas las ubicaciones en el Patio con código ISO 6346 o estado vacío
2. WHEN se consulta el estado del Gemelo_Digital, THE Gemelo_Digital SHALL retornar datos actualizados con antigüedad máxima de 1 segundo
3. THE Gemelo_Digital SHALL proveer API REST para consultar estado por bloque, fila, bahía y nivel
4. THE Gemelo_Digital SHALL proveer vista web 2D que muestre todos los contenedores en su ubicación actual
5. THE Gemelo_Digital SHALL proveer vista web 3D interactiva que permita navegación por bloque, fila, bahía y nivel
6. WHEN un contenedor cambia de ubicación, THE Gemelo_Digital SHALL actualizar las vistas 2D y 3D en menos de 2 segundos
7. THE Gemelo_Digital SHALL indicar visualmente contenedores con más de 2 unidades apiladas encima (riesgo de remociones)
8. THE Gemelo_Digital SHALL registrar cada cambio de estado en evidencias/metricas.csv con timestamp y ubicación afectada

### Requisito 5: Serialización del Estado del Gemelo Digital

**User Story:** Como desarrollador, quiero serializar y deserializar el estado completo del Gemelo_Digital, para persistencia, respaldo y transferencia de datos.

#### Criterios de Aceptación

1. THE Serializador_Gemelo SHALL convertir el estado completo del Gemelo_Digital a formato JSON válido
2. THE Deserializador_Gemelo SHALL reconstruir el estado del Gemelo_Digital desde JSON válido
3. FOR ALL estados válidos del Gemelo_Digital, deserializar luego serializar luego deserializar SHALL producir un estado equivalente (propiedad round-trip)
4. THE Serializador_Gemelo SHALL incluir timestamp de serialización, versión del sistema y checksum de validación

### Requisito 6: Optimizador de Ubicación

**User Story:** Como Planner_Patio, quiero que el sistema sugiera la ubicación óptima para un contenedor entrante, para minimizar remociones futuras y tiempos de operación.

#### Criterios de Aceptación

1. WHEN se solicita ubicación óptima para un contenedor con fecha de salida conocida, THE Optimizador SHALL calcular la ubicación que minimiza remociones esperadas
2. THE Optimizador SHALL considerar fecha de salida del contenedor, ocupación actual del Patio y accesibilidad de ubicaciones
3. WHEN el Optimizador calcula una ubicación, THE Optimizador SHALL retornar la ubicación sugerida con score de optimización en menos de 5 segundos
4. THE Optimizador SHALL proveer API REST que reciba características del contenedor y retorne ubicación óptima
5. WHEN no existe ubicación disponible, THE Optimizador SHALL retornar mensaje indicando Patio lleno
6. THE Optimizador SHALL calcular ubicaciones respetando restricciones físicas de altura máxima por nivel y capacidad por bahía

### Requisito 7: Comparación con Estrategia Tradicional

**User Story:** Como Jefe_Operaciones, quiero comparar el desempeño del Optimizador contra la Estrategia_Tradicional en remociones y tiempos, para cuantificar el beneficio del sistema con evidencia verificable para el proyecto PROCIENCIA.

#### Criterios de Aceptación

1. THE Sistema SHALL ejecutar simulación paralela con Optimizador y Estrategia_Tradicional sobre el mismo conjunto de contenedores
2. WHEN finaliza una simulación, THE Sistema SHALL calcular número total de remociones para cada estrategia
3. WHEN finaliza una simulación, THE Sistema SHALL calcular tiempo promedio de recuperación de contenedor para cada estrategia
4. THE Sistema SHALL registrar resultados comparativos en evidencias/metricas.csv con fecha, versión, tamaño de muestra y condiciones de simulación
5. THE Sistema SHALL generar reporte comparativo con gráficos de remociones y tiempos por estrategia
6. THE Sistema SHALL calcular porcentaje de mejora del Optimizador respecto a Estrategia_Tradicional en remociones
7. THE Sistema SHALL calcular porcentaje de mejora del Optimizador respecto a Estrategia_Tradicional en tiempo promedio

### Requisito 8: Gestión de Entrada y Salida por Gate

**User Story:** Como Gate, quiero registrar la entrada de contenedores al patio con sus características y la salida cuando abandonan el patio, para mantener inventario actualizado y generar datos para el Optimizador.

#### Criterios de Aceptación

1. WHEN un contenedor ingresa al Patio, THE Sistema SHALL registrar código ISO 6346, fecha entrada, fecha salida estimada y características físicas
2. WHEN un contenedor sale del Patio, THE Sistema SHALL registrar código ISO 6346, fecha salida real y tiempo total de estadía
3. THE Sistema SHALL validar que el código ISO 6346 sea válido antes de registrar entrada
4. IF se intenta registrar entrada de un contenedor ya presente en el Patio, THEN THE Sistema SHALL rechazar la operación con mensaje de error
5. IF se intenta registrar salida de un contenedor no presente en el Patio, THEN THE Sistema SHALL rechazar la operación con mensaje de error
6. THE Sistema SHALL calcular desviación entre fecha salida estimada y fecha salida real
7. THE Sistema SHALL registrar cada entrada y salida en evidencias/metricas.csv con timestamp, código ISO y operador Gate

### Requisito 9: Protección de Datos y Privacidad

**User Story:** Como Jefe_Operaciones, quiero que el sistema cumpla con la Ley 29733 de Protección de Datos Personales del Perú, para operar legalmente y proteger la privacidad de los usuarios.

#### Criterios de Aceptación

1. THE Sistema SHALL operar sin capturar, almacenar ni procesar imágenes de rostros humanos
2. THE Sistema SHALL operar sin capturar, almacenar ni procesar datos biométricos
3. WHEN se utilizan placas de vehículos en el sistema, THE Sistema SHALL anonimizar los últimos 3 caracteres antes de almacenamiento permanente
4. THE Sistema SHALL marcar explícitamente todos los datos sintéticos o de prueba como "DATOS_SINTETICOS" en archivos y bases de datos
5. THE Sistema SHALL registrar en logs únicamente identificadores de operador (ID numérico), nunca nombres completos ni datos personales
6. WHEN se generan reportes o visualizaciones, THE Sistema SHALL omitir datos personales de operadores
7. THE Sistema SHALL proveer documentación de cumplimiento de Ley 29733 en el directorio evidencias/

### Requisito 10: Sistema de Métricas y Evidencias TRL 3

**User Story:** Como investigador del proyecto PROCIENCIA, quiero que todas las métricas de desempeño se registren con metadatos completos en evidencias/metricas.csv, para demostrar cumplimiento de TRL 3 con evidencia verificable antes del 6/12/2026.

#### Criterios de Aceptación

1. THE Sistema SHALL registrar cada métrica en evidencias/metricas.csv con columnas: fecha, hora, version_sistema, metrica_nombre, metrica_valor, condiciones, notas
2. THE Sistema SHALL incluir versión del software en cada registro de métrica usando formato semántico (ejemplo: 0.1.0)
3. WHEN se registra una métrica de comparación, THE Sistema SHALL incluir condiciones experimentales: tamaño muestra, configuración patio, tipo contenedores
4. THE Sistema SHALL generar timestamp en formato ISO 8601 con zona horaria para cada registro
5. THE Sistema SHALL validar que evidencias/metricas.csv contenga encabezados correctos antes de registrar primera métrica
6. THE Sistema SHALL proveer función de consulta que filtre métricas por nombre, rango de fechas o versión
7. THE Sistema SHALL generar reporte consolidado de métricas TRL 3 en formato Markdown con gráficos para entrega a PROCIENCIA

### Requisito 11: API REST con Documentación OpenAPI

**User Story:** Como desarrollador externo, quiero acceder a una API REST documentada con OpenAPI para integrar servicios con el Optimizador de Patio.

#### Criterios de Aceptación

1. THE Sistema SHALL proveer API REST implementada en FastAPI con rutas para lectura ISO, ciclo grúa, gemelo digital y optimizador
2. THE Sistema SHALL generar documentación OpenAPI automática accesible en /docs
3. THE Sistema SHALL implementar validación de entrada usando modelos Pydantic para todos los endpoints
4. WHEN un endpoint recibe datos inválidos, THE Sistema SHALL retornar código HTTP 422 con detalle del error de validación
5. THE Sistema SHALL implementar manejo de errores consistente con códigos HTTP apropiados (400, 404, 500)
6. THE Sistema SHALL incluir ejemplos de solicitud y respuesta en la documentación OpenAPI
7. THE Sistema SHALL proveer endpoint /health que retorne estado del sistema y versión

### Requisito 12: Suite de Pruebas con Pytest

**User Story:** Como desarrollador, quiero que cada función crítica tenga pruebas pytest automatizadas, para garantizar calidad y facilitar desarrollo continuo.

#### Criterios de Aceptación

1. THE Sistema SHALL incluir pruebas pytest para validación de dígito de control ISO 6346
2. THE Sistema SHALL incluir pruebas pytest para ciclo Tomar-Dejar con actualización de ubicaciones
3. THE Sistema SHALL incluir pruebas pytest para serialización y deserialización del Gemelo_Digital (round-trip)
4. THE Sistema SHALL incluir pruebas pytest para cálculo de ubicación óptima por el Optimizador
5. THE Sistema SHALL incluir pruebas pytest para comparación de estrategias con datos sintéticos
6. THE Sistema SHALL alcanzar cobertura de código mínima de 80% en módulos críticos (lectura ISO, ciclo grúa, optimizador)
7. THE Sistema SHALL ejecutar todas las pruebas en menos de 60 segundos
8. THE Sistema SHALL marcar claramente pruebas que utilizan datos sintéticos con decorator @pytest.mark.synthetic_data

---

### Requisito 13: Sistema Integrado con Interfaz por Roles

**User Story:** Como Jefe_Operaciones, quiero una sola aplicación web en la que cada persona vea los módulos de su rol, para operar el depósito sin cambiar de herramienta.

#### Criterios de Aceptación

1. THE Sistema_Integrado SHALL servirse en la ruta "/" del mismo servicio FastAPI, y el Laboratorio en "/laboratorio/"
2. THE Sistema_Integrado SHALL ofrecer los módulos: torre de control, inventario y gemelo, equipos y grúeros, gate, terminal de cabina, citas, plan de movimientos, portal del transportista, incidencias, trazabilidad, reportes y KPI, depósito y layout, maestros, usuarios y accesos, auditoría, y servidor y laboratorio
3. WHEN un usuario ingresa, THE Sistema_Integrado SHALL mostrar únicamente los módulos permitidos para su rol, con nivel ver, editar o aprobar
4. THE Sistema_Integrado SHALL incluir ocho roles: administrador, gerente, jefe de patio, planner, checker de gate, grúero, supervisor SSOMA y transportista
5. THE Sistema_Integrado SHALL simular un turno con un reloj que el usuario puede avanzar, pausar o acelerar
6. THE Sistema_Integrado SHALL funcionar sin descargar recursos de servidores externos
7. THE Sistema_Integrado SHALL mostrar la marca "DATOS_SINTETICOS" en la pantalla de ingreso y en el menú
8. WHERE el prototipo es TRL 3, THE Sistema_Integrado SHALL usar un ingreso de demostración comprobado en el navegador; la autenticación en el servidor queda diferida a TRL 4

### Requisito 14: Nomenclatura y Layout del Depósito

**User Story:** Como Planner_Patio, quiero identificar cada posición con la nomenclatura del depósito, para que el plan y el patio hablen el mismo idioma.

#### Criterios de Aceptación

1. THE Sistema SHALL parsear y formatear una Posicion_Dercas con el formato BLOQUE+FILA+COLUMNA.NIVEL
2. FOR ALL Posicion_Dercas válidas, parsear y luego formatear SHALL producir la cadena original (propiedad round-trip)
3. IF la cadena no cumple el formato, THEN THE Sistema SHALL rechazarla con un mensaje descriptivo
4. THE Sistema SHALL calcular, a partir de la Semilla, las coordenadas en metros de cada Ruma, su calle de acceso y la distancia de recorrido entre dos puntos
5. THE Sistema SHALL traducir una Posicion_Dercas a la Ubicacion del Laboratorio (bloque, bahía, fila, nivel) y viceversa

### Requisito 15: Gestión de Citas

**User Story:** Como Planner_Patio, quiero validar las citas de los transportistas, para no aceptar ingresos o retiros que el depósito no pueda atender.

#### Criterios de Aceptación

1. WHEN se registra una Cita, THE Sistema SHALL verificar que tenga los datos obligatorios y que el número de contenedor cumpla ISO 6346
2. IF la ventana horaria no existe o ya alcanzó su cupo, THEN THE Sistema SHALL rechazar la Cita
3. IF ya existe una Cita activa para la misma placa y el mismo contenedor en la ventana, THEN THE Sistema SHALL rechazarla
4. WHEN la Cita es de retiro, THE Sistema SHALL verificar que el contenedor esté en el gemelo y habilitado para la operación
5. WHEN la Cita es de ingreso, THE Sistema SHALL verificar que el contenedor no figure ya dentro del patio
6. THE Sistema SHALL devolver la lista completa de errores de una Cita, no solo el primero
7. THE Sistema SHALL detectar las citas cuyo TTT planificado supera la meta configurada

### Requisito 16: Plan de Movimientos

**User Story:** Como Planner_Patio, quiero un plan de movimientos del turno que reduzca las remociones, para atender más camiones con las mismas grúas.

#### Criterios de Aceptación

1. THE Motor_Plan SHALL generar el plan del turno con una política tradicional y con una política optimizada sobre las mismas citas y el mismo inventario
2. THE Motor_Plan SHALL respetar la altura máxima de cada bloque y de cada equipo, y no dejar contenedores flotantes
3. THE Motor_Plan SHALL contar por separado las remociones y las Remocion_De_Fondo
4. THE Motor_Plan SHALL reportar por política: remociones, movimientos, metros recorridos, horas-máquina, TTT promedio, porcentaje de citas dentro de la meta de TTT y hora de fin del turno
5. THE Motor_Plan SHALL aceptar como parámetro el objetivo del planificador: servicio, costos o equilibrio
6. THE Motor_Plan SHALL ser determinista: la misma Semilla y los mismos parámetros producen el mismo plan
7. THE Sistema SHALL registrar la comparación en evidencias/metricas.csv con la nota "estimación en simulación con datos sintéticos"

### Requisito 17: Percepción Simulada

**User Story:** Como Jefe_Operaciones, quiero ver qué detectaría un sistema de cámaras en la grúa, para evaluar su utilidad antes de invertir en equipos.

#### Criterios de Aceptación

1. THE Percepcion_Simulada SHALL generar lecturas de código con un modelo probabilístico determinista, sin usar cámaras, imágenes ni video
2. WHEN el patio físico de la Semilla difiere del gemelo, THE Percepcion_Simulada SHALL emitir alertas de contenedor faltante, no registrado o en ubicación distinta
3. THE Percepcion_Simulada SHALL reportar lecturas, tasa de lectura, contenedores y rumas verificados, alertas y ciclo promedio
4. IF el patio físico es idéntico al gemelo, THEN THE Percepcion_Simulada SHALL no emitir alertas de inventario
5. THE Sistema SHALL rotular como simulados los eventos de verificación del operador ("Face ID") y de fatiga, y SHALL no captar ni procesar imágenes de personas ni datos biométricos
6. WHERE se requiera percepción con cámaras reales, la funcionalidad queda diferida a TRL 4

### Requisito 18: Trazabilidad con Registro Encadenado

**User Story:** Como Jefe_Operaciones, quiero un registro de operaciones que no se pueda alterar sin que se note, para sustentar auditorías y reclamos.

#### Criterios de Aceptación

1. THE Sistema SHALL registrar cada evento del turno en un Registro_Encadenado con número de secuencia, hash del evento anterior y hash propio (SHA-256)
2. WHEN se modifica o se elimina un evento, THE Sistema SHALL detectar la alteración e indicar el primer evento afectado
3. THE Sistema SHALL verificar en el servidor una cadena de eventos generada en el navegador
4. THE Sistema SHALL emitir sellos horarios del registro
5. THE Sistema SHALL abrir una incidencia por cada alerta, con responsable, estado y tiempo de cierre
6. THE Sistema SHALL devolver la historia de eventos de un contenedor
7. THE Sistema SHALL presentar una matriz de controles con su evidencia y su estado

### Requisito 19: Indicadores

**User Story:** Como Jefe_Operaciones, quiero indicadores con semáforo, para saber de un vistazo cómo va la operación.

#### Criterios de Aceptación

1. THE Sistema SHALL calcular catorce indicadores a partir del inventario, las citas, el plan, la percepción y la trazabilidad
2. THE Sistema SHALL asignar a cada indicador un semáforo (verde, amarillo, rojo o informativo) según metas configurables
3. THE Sistema SHALL permitir cambiar las metas y las tarifas usadas en el cálculo
4. THE Sistema SHALL exportar los reportes a un archivo de hoja de cálculo
5. WHERE se muestre una serie histórica, THE Sistema SHALL indicar que es sintética

### Requisito 20: Paridad Python–JavaScript y Servicio Único

**User Story:** Como desarrollador, quiero que el servidor y el navegador calculen exactamente lo mismo, para poder verificar en el servidor lo que muestra la interfaz.

#### Criterios de Aceptación

1. THE Sistema SHALL implementar los motores de citas, plan, percepción, trazabilidad e indicadores en Python y en JavaScript
2. FOR la Semilla, los motores en Python SHALL producir los mismos resultados que los de JavaScript, incluido el hash del último evento del registro
3. THE Sistema SHALL incluir un script que regenere la referencia de JavaScript y pruebas de pytest que comparen contra ella sin requerir Node
4. THE Sistema SHALL servir la Semilla desde el backend, marcada como DATOS_SINTETICOS
5. THE Sistema SHALL calcular el turno completo en el servidor en menos de 5 segundos
6. THE Sistema SHALL guardar y devolver un respaldo del estado de la interfaz con checksum SHA-256
7. THE Sistema SHALL mostrar en la interfaz la comparación en vivo entre los resultados del servidor y los del navegador
8. THE Sistema SHALL conservar sin cambios funcionales los endpoints y los módulos de la versión 0.1.0

## Notas de Implementación

### Prioridades
Los requisitos están ordenados según prioridad del proyecto:
1. Lectura ISO 6346 (Requisitos 1-2)
2. Ciclo Tomar-Dejar (Requisito 3)
3. Gemelo Digital (Requisitos 4-5)
4. Optimizador y Comparación (Requisitos 6-7)

### Restricciones Técnicas
- Lenguaje: Python
- Framework Web: FastAPI (ya existente en backend/app)
- Pruebas: pytest (ya existente en tests/)
- Todo el código y comentarios deben estar en español
- Respetar estructura de directorios existente

### Datos y Privacidad
- Todos los datos de prueba deben estar claramente marcados como sintéticos
- Sin captura de rostros, placas sin anonimizar ni biometría (Ley 29733)
- En el Sistema_Integrado las placas y los nombres son ficticios, pero se guardan completos: los criterios 9.3, 9.5 y 9.6 quedan diferidos a TRL 4 en esa capa (ver evidencias/cumplimiento_ley_29733.md)
- Archivo evidencias/metricas.csv debe contener todas las métricas con metadatos completos

### Deadline del Proyecto
- Fecha límite para evidencia TRL 3: 6 de diciembre de 2026
- Todas las métricas deben estar registradas y verificables antes de esta fecha
