# Reporte consolidado TRL 3: Optimizador de Patio

Proyecto **PROCIENCIA E041-2027-02 (UNDC)** · versión del sistema **0.2.0** · fecha 2026-12-03 · cierre de evidencias 2026-12-06.

> Todos los datos son **DATOS_SINTETICOS**. Todas las cifras son una *estimación en simulación con datos sintéticos*; no provienen de operación real. Las métricas originales con fecha, versión y condiciones están en `evidencias/metricas.csv`.

## Resumen ejecutivo

El prototipo demuestra en laboratorio (TRL 3), con dos modelos independientes, que planificar con información del gemelo digital reduce las remociones:

- **Sistema integrado (nuevo en 0.2.0).** Sobre un depósito de demostración con 762 contenedores y 130 citas en un turno, el plan optimizado necesita **50,2 % menos remociones** que la política tradicional y deja el TTT promedio en 35,7 min frente a 80,8 min.
- **Laboratorio del gemelo (0.1.0).** Un optimizador de ubicación que usa la fecha de salida estimada reduce las remociones entre 86 % y 88 % frente a la primera ubicación libre.

La versión 0.2.0 fusiona el prototipo funcional del sistema (15 módulos de interfaz, antes solo en el navegador) con el backend del laboratorio. Los cinco motores de cálculo existen ahora en Python y en JavaScript y dan resultados idénticos.

### Sistema integrado: un turno simulado

| Indicador | Tradicional | Optimizado | Mejora |
|---|---:|---:|---:|
| Remociones | 205 | 102 | **50,2 %** |
| Remociones de fondo | 161 | 74 | 54,0 % |
| Movimientos totales | 335 | 232 | 30,7 % |
| Metros recorridos | 34 318 | 21 770 | 36,6 % |
| Horas-máquina | 21,43 | 14,88 | 30,6 % |
| TTT promedio (min) | 80,8 | 35,7 | 55,8 % |
| Citas dentro de la meta TTT de 40 min | 33,1 % | 66,9 % | +33,8 puntos |
| Fin del turno | 17:44 | 15:03 | — |

| Verificación | Resultado |
|---|---|
| Paridad de los motores Python y JavaScript | 72 de 72 cifras idénticas, incluida la huella SHA-256 del último evento |
| Registro encadenado | 4 465 eventos, 9 sellos horarios, cadena íntegra; una alteración se detecta en el evento exacto |
| Percepción simulada | 11 637 lecturas; detecta las discrepancias sembradas entre el patio físico y el gemelo (54 alertas) |
| Indicadores | 14, con semáforo: 9 en verde, 4 en amarillo y 1 informativo |
| Tiempo de cálculo del turno en el servidor | 0,65 s (mediana de 5 corridas, CPU local) |

Es una sola corrida determinista sobre una semilla fija, no un promedio: el resultado depende del escenario sembrado. El detalle está en `reporte_turno.md`.

### Laboratorio del gemelo

| Indicador | Resultado | Umbral |
|---|---|---|
| Reducción de remociones vs. estrategia tradicional | **87,5 %** (n = 100) · **86,1 %** (n = 500) | — |
| Reducción del tiempo promedio de recuperación vs. tradicional | **44,4 %** (n = 100) · **44,7 %** (n = 500) | — |
| Reducción de remociones vs. línea base "nivelada" (más exigente) | 76,1 % (n = 100) · 75,4 % (n = 500) | — |
| Latencia de actualización del gemelo, ciclo Tomar–Dejar vía API (p95) | 3,1 ms | < 500 ms |
| Tiempo de decisión del optimizador (p95) | < 0,2 ms | < 5 s |
| Round-trip del código ISO 6346 (10 000 códigos) | 100 % | 100 % |
| Detección de error de un carácter por dígito de control | 96,31 % | (limitación del estándar) |
| Pruebas automatizadas (pytest + hypothesis), todo el repositorio | 125 aprobadas en menos de 15 s | < 60 s |

Las cifras de simulación son la media de 5 corridas (semillas 1-5), con un desvío de ±12 h entre la salida real y la estimada.

**Limitación principal:** el beneficio depende de la precisión de la fecha de salida estimada. Con un desvío de ±48 h, la ventaja frente a la línea base nivelada cae a −3,8 % (n = 100) y 15,7 % (n = 500). Ver `reporte_comparacion.md`.

## Evidencia por requisito

| Req. | Estado TRL 3 | Evidencia |
|---|---|---|
| 1 Lectura ISO desde imagen | Parcial: OCR opcional implementado, sin validar con fotos reales | `vision/lector.py`; `tests/test_lector.py`; responde "OCR no disponible" si no hay easyocr. Validación con imágenes reales: *diferido a TRL 4*. |
| 2 Parser y formateo ISO 6346 | Cumplido | `backend/app/iso6346.py`; propiedad round-trip con hypothesis (`tests/test_iso6346.py`); métricas `iso_*`. |
| 3 Ciclo Tomar–Dejar | Cumplido | `backend/app/eventos.py`; validaciones (vacía, ocupada, flotante, altura, carga encima); métricas `ciclo_*`. |
| 4 Gemelo digital en tiempo real | Cumplido | `backend/app/patio.py`, `/api/v1/gemelo/*`; vistas 2D y 3D con polling de 2 s y colores por riesgo (capturas abajo). |
| 5 Serialización | Cumplido | JSON con timestamp, versión y checksum SHA-256; propiedad round-trip (`tests/test_patio.py`). |
| 6 Optimizador | Cumplido | `backend/app/optimizador.py`; `/api/v1/optimizador/sugerir`; respeta altura y capacidad por bahía; "Patio lleno". |
| 7 Comparación con estrategia tradicional | Cumplido | `backend/app/simulador.py`; `reporte_comparacion.md`; `resultados_simulacion.json`; métricas `sim_*`. |
| 8 Gate | Cumplido | `backend/app/gate.py`; `/api/v1/gate/*`; métricas `gate_*`. |
| 9 Ley 29733 | Cumplido en el laboratorio. En el sistema integrado, 9.3 no está implementado y 9.5-9.6 son parciales; solo hay datos ficticios | `cumplimiento_ley_29733.md`, sección 6. |
| 10 Métricas | Cumplido | `metricas.csv` (`fecha_iso8601, version, metrica, valor, condiciones, notas`); `/api/v1/metricas`. |
| 11 API REST y OpenAPI | Cumplido | `backend/app/api.py` (34 rutas); `/docs`; `/health`. |
| 12 Pruebas | Cumplido, salvo cobertura | 125 pruebas, una o más por función crítica. Medir cobertura del 80 %: *diferido a TRL 4*. |
| 13 Sistema integrado e interfaz por roles | Cumplido | `frontend/` (15 módulos + "Servidor y laboratorio"); 8 roles verificados en navegador; capturas abajo. |
| 14 Nomenclatura y layout del depósito | Cumplido | `backend/app/dercas.py`; `tests/test_dercas.py`; `GET /api/v1/dercas/{codigo}`. |
| 15 Citas | Cumplido | `backend/app/citas.py`; `tests/test_citas.py`; `POST /api/v1/citas/validar`. |
| 16 Plan de movimientos | Cumplido | `backend/app/motor_plan.py`; `tests/test_motor_plan.py`; métricas `sis_plan_*`. |
| 17 Percepción simulada | Cumplido como simulación; sin cámaras | `backend/app/percepcion.py`; `tests/test_percepcion.py`; métricas `sis_percepcion_*`. Percepción con cámaras reales: *diferido a TRL 4*. |
| 18 Trazabilidad | Cumplido | `backend/app/trazabilidad.py`; propiedad de detección de alteraciones con hypothesis; métricas `sis_trazabilidad_*`. |
| 19 Indicadores | Cumplido; metas y tarifas supuestas | `backend/app/kpis.py`; `tests/test_kpis.py`; métricas `sis_kpi_*`. |
| 20 Paridad y servicio único | Cumplido | `scripts/paridad_js.mjs`; `tests/datos/paridad_js.json`; `backend/app/sistema.py`; métrica `sis_paridad_python_js_pct`. |

## Capturas (DATOS_SINTETICOS)

Las capturas se tomaron con Chromium headless (Playwright) sobre el servidor local.

### Sistema integrado

**Torre de control** (jefe de patio), con el turno avanzado hasta las 10:10.

![Torre de control](capturas/sistema_torre.png)

**Inventario y gemelo** del depósito de demostración.

![Inventario y gemelo](capturas/sistema_inventario.png)

**Plan de movimientos** (planner): comparación tradicional vs. optimizado.

![Plan de movimientos](capturas/sistema_plan.png)

**Citas** del día.

![Citas](capturas/sistema_citas.png)

**Gate** (checker).

![Gate](capturas/sistema_gate.png)

**Terminal de cabina** (grúero). La etiqueta "Face ID simulado" indica que no hay cámara ni datos biométricos.

![Terminal de cabina](capturas/sistema_cabina.png)

**Trazabilidad:** la cadena de eventos generada en el navegador, verificada también en el servidor.

![Trazabilidad](capturas/sistema_trazabilidad.png)

**Reportes y KPI** (gerente).

![Reportes y KPI](capturas/sistema_reportes.png)

**Servidor y laboratorio:** tabla de paridad Python ↔ JavaScript.

![Servidor y laboratorio](capturas/sistema_servidor.png)

**Laboratorio del gemelo**, incrustado en el sistema.

![Laboratorio](capturas/sistema_laboratorio.png)

### Laboratorio del gemelo

Capturas de la versión 0.1.0. La interfaz es la misma; ahora se abre en `/laboratorio/`.

**Vista 2D.** Cada pila muestra sus niveles coloreados por riesgo de remoción: verde 0 encima, ámbar 1-2, rojo > 2.

![Vista 2D](capturas/vista_2d.png)

**Vista 3D** (Three.js), con la pila seleccionada en azul.

![Vista 3D](capturas/vista_3d.png)

**Comparación optimizador vs. tradicional**, con sensibilidad al desvío de la fecha de salida.

![Comparación](capturas/comparacion.png)

**Gate:** entrada con ubicación sugerida y rechazo de duplicados.

![Gate](capturas/gate.png)

## Cómo reproducir

```bash
pip install -r requirements.txt
pytest                                        # 125 pruebas
python -m scripts.generar_evidencias todo     # regenera métricas y reportes
uvicorn backend.app.api:app                   # sistema en http://127.0.0.1:8000/ (usuario jvaldiviezo, contraseña demo)
node scripts/paridad_js.mjs                   # opcional: regenera la referencia JavaScript (requiere Node)
```

Las simulaciones son deterministas: dos ejecuciones con las mismas semillas producen valores idénticos. `metricas.csv` conserva todas las corridas. Las métricas `sis_*` aparecen dos veces el 2026-12-03 porque la evidencia se regeneró después de rotular como simulados los textos de "Face ID" y fatiga; las cifras son las mismas y solo cambió la huella de la cadena (ver `bitacora.md`).

## Limitaciones del sistema integrado

- La mejora del 50,2 % corresponde a un único escenario sembrado. No se midió su variación con otros días de citas ni con otros niveles de ocupación.
- La percepción es un modelo probabilístico. Sus tasas de lectura son parámetros supuestos, no mediciones.
- "Face ID" y la alerta de fatiga son eventos de guion rotulados como simulados.
- Los indicadores usan metas, tarifas y tiempos de ciclo supuestos. La serie histórica de 30 días es sintética.
- Algunas cifras del registro son constantes del modelo: por ejemplo, todos los movimientos llevan identificadores de evidencia (100 % por construcción).
- El ingreso es de demostración y la API no pide credenciales.

## Diferido a TRL 4

- Unificar los dos modelos de patio (laboratorio y sistema integrado) en uno solo, con persistencia en el servidor.
- Autenticación en el servidor y control de acceso por rol en la API.
- Enmascarar placas y seudonimizar actores en el registro permanente (criterios 9.3, 9.5 y 9.6).
- Percepción con cámaras reales y decisión, con asesoría legal, sobre la verificación del operador.
- Repetir la comparación del plan con varios escenarios de citas y medir la dispersión.

- Validar el OCR con un banco de fotos reales rotuladas (precisión ≥ 85 %, < 3 s) y el preprocesamiento CLAHE/Otsu/ROI.
- Medir cobertura de pruebas (meta 80 %) y escribir property tests adicionales (invariante estructural del gemelo, restricciones del optimizador).
- Probar con datos operativos reales: fechas de salida reales y tiempos de ciclo de grúa medidos en campo, en lugar de los parámetros supuestos.
- Persistencia en base de datos, autenticación y actualización por WebSockets.
- Representar los contenedores de 40' en dos slots.
- Anonimizar placas si el Gate incorpora la lectura de placas.
- Escribir el manual de usuario y la documentación técnica extensa.
