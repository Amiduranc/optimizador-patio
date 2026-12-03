# Reporte del turno simulado — sistema integrado

> **DATOS_SINTETICOS.** Todas las cifras son una *estimación en simulación con datos sintéticos*: un depósito ficticio, un día de citas inventado y lecturas de percepción generadas por un modelo probabilístico. No hay mediciones de campo, cámaras ni imágenes.

- Versión 0.2.0 · fecha simulada 2026-12-02 · generado con `python -m scripts.generar_evidencias sistema`.
- Escenario: Depósito Demo Paita (DEP-DEMO-PAITA), 7 bloques, 762 contenedores en el gemelo, 130 citas, objetivo del planificador «equilibrio», meta TTT 40 min.
- Cadena de cálculo: plan de movimientos → percepción simulada «8 ojos» → registro encadenado → indicadores.

## 1. Plan de movimientos: tradicional vs. optimizado

| Indicador | Tradicional | Optimizado | Mejora |
|---|---:|---:|---:|
| Remociones (movimientos improductivos) | 205 | 102 | 50.2 % |
| Remociones de fondo | 161 | 74 | 54 % |
| Movimientos totales | 335 | 232 | 30.7 % |
| Metros recorridos | 34 318 | 21 770 | 36.6 % |
| Horas-máquina | 21.43 | 14.88 | 30.6 % |
| TTT promedio (min) | 80.8 | 35.7 | 55.8 % |
| Citas dentro de la meta TTT (%) | 33.1 | 66.9 | +33.8 puntos |
| Fin del turno | 17:44 | 15:03 | — |

Remociones del plan optimizado según el objetivo elegido: «servicio» 123 (TTT 43.8 min); «costos» 104 (TTT 38 min); «equilibrio» 102 (TTT 35.7 min).

## 2. Percepción simulada «8 ojos»

- 11 637 lecturas de código aceptadas de 16 224 intentos (71.7 %).
- Contenedores verificados: 619 de 703 (88.1 %); rumas verificadas: 185 de 192 (96.4 %).
- 232 movimientos ejecutados (130 productivos, 102 improductivos); ciclo promedio 1.34 min.
- 54 alertas: RESTRICCION 38, DISCREPANCIA_UBICACION 4, FACE_ID 3, NO_REGISTRADO 2, ZONA 2, FALTANTE 1, TOMAR_RECHAZADO 1, MAL_ALINEADO 1, FATIGA 1, DESTINO_OCUPADO 1.
- Las alertas FACE_ID y FATIGA son eventos de guion del escenario: el prototipo no captura ni procesa imágenes, rostros ni datos biométricos (ver `cumplimiento_ley_29733.md`).

## 3. Trazabilidad

- 4 465 eventos encadenados con SHA-256 y 9 sellos horarios; cadena íntegra; último hash `096a4772266c54dfddffa0e57ca296c3e2f207bbc3baf58264725e89f5f5efe2`.
- Trazabilidad completa (ingreso, ubicación y salida registrados): 100 % de los 189 contenedores movidos. El modelo adjunta identificadores de evidencia a todos los movimientos (100 % por construcción); son referencias simuladas, no fotografías.
- 52 incidencias: Programada 43, Resuelta 8, En investigación 1; cierre promedio 27.9 min.
- Matriz de controles (referencia BASC): 8 «Cumple», 1 «Hallazgo abierto».

## 4. Indicadores (14)

| Indicador | Valor | Unidad | Semáforo |
|---|---:|---|---|
| Precisión de posicionamiento | 99.3 | % | verde |
| Exactitud inventario físico vs sistema | 98.88 | % | amarillo |
| Nivel de ocupación del patio | 58.3 | % | verde |
| % movimientos reflejados en tiempo real | 99.6 | % | verde |
| Tiempo promedio de actualización del layout | 3.4 | s | verde |
| Trazabilidad de cambios en layout | 1 | cambios | info |
| Costo por movimiento de equipo | 6.31 | S/ | verde |
| Tiempo promedio de permanencia del contenedor | 55.9 | días | amarillo |
| Movimientos por hora (throughput) | 28.9 | mov/h | verde |
| Tiempo promedio de ciclo completo | 2.67 | min | verde |
| % utilización sobre demanda | 139.8 | % | verde |
| Eficiencia de cumplimiento del plan de movimientos | 99.1 | % | verde |
| % citas modificadas / citas registradas | 26.9 | % | amarillo |
| Alertas generadas por incidencias | 52 | alertas | amarillo |

Las metas de los semáforos y las tarifas del costo por movimiento son valores supuestos de demostración, configurables en el módulo Maestros. La serie histórica de 30 días que muestra la interfaz es sintética.

## 5. Paridad y tiempos de cálculo

- Paridad Python ↔ JavaScript: **72 de 72 cifras idénticas** (100 %), incluida la huella SHA-256 del último evento. La referencia JavaScript se regenera con `node scripts/paridad_js.mjs` y la comprueban las pruebas `test_paridad_con_javascript`.
- Tiempo de cálculo en el servidor (mediana de 5 corridas, CPU local): plan 162.6 ms, percepción 448.9 ms, trazabilidad 33 ms, indicadores 3.9 ms; total 652.6 ms.
- El detalle está en `evidencias/resultados_turno.json` y las métricas en `evidencias/metricas.csv` (prefijo `sis_`).
