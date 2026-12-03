# Reporte consolidado TRL 3: Optimizador de Patio

Proyecto **PROCIENCIA E041-2027-02 (UNDC)** · versión del sistema **0.1.0** · fecha 2026-12-03 · cierre de evidencias 2026-12-06.

> Todos los datos son **DATOS_SINTETICOS**. Todas las cifras son una *estimación en simulación con datos sintéticos*; no provienen de operación real. Las métricas originales con fecha, versión y condiciones están en `evidencias/metricas.csv`.

## Resumen ejecutivo

El prototipo demuestra en laboratorio (TRL 3) que un gemelo digital del patio, unido a un optimizador de ubicación que usa la fecha de salida estimada, puede reducir las remociones y el tiempo de recuperación de contenedores.

| Indicador | Resultado | Umbral |
|---|---|---|
| Reducción de remociones vs. estrategia tradicional | **87,5 %** (n = 100) · **86,1 %** (n = 500) | — |
| Reducción del tiempo promedio de recuperación vs. tradicional | **44,4 %** (n = 100) · **44,7 %** (n = 500) | — |
| Reducción de remociones vs. línea base "nivelada" (más exigente) | 76,1 % (n = 100) · 75,4 % (n = 500) | — |
| Latencia de actualización del gemelo, ciclo Tomar–Dejar vía API (p95) | 3,1 ms | < 500 ms |
| Tiempo de decisión del optimizador (p95) | < 0,2 ms | < 5 s |
| Round-trip del código ISO 6346 (10 000 códigos) | 100 % | 100 % |
| Detección de error de un carácter por dígito de control | 96,31 % | (limitación del estándar) |
| Pruebas automatizadas (pytest + hypothesis) | 50 aprobadas en < 2 s | < 60 s |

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
| 9 Ley 29733 | Cumplido para TRL 3 (placas: no aplica) | `cumplimiento_ley_29733.md`. |
| 10 Métricas | Cumplido | `metricas.csv` (`fecha_iso8601, version, metrica, valor, condiciones, notas`); `/api/v1/metricas`. |
| 11 API REST y OpenAPI | Cumplido | `backend/app/api.py`; `/docs`; `/health`. |
| 12 Pruebas | Cumplido, salvo cobertura | 50 pruebas, una o más por función crítica. Medir cobertura del 80 %: *diferido a TRL 4*. |

## Capturas (DATOS_SINTETICOS)

Las capturas se tomaron con Chromium headless (Playwright) sobre el servidor local.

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
pytest                                        # 50 pruebas
python -m scripts.generar_evidencias todo     # regenera métricas y reportes
uvicorn backend.app.api:app                   # interfaz en http://127.0.0.1:8000/
```

La simulación es determinista: dos ejecuciones con las mismas semillas produjeron valores idénticos, y ambas están registradas en `metricas.csv`.

## Diferido a TRL 4

- Validar el OCR con un banco de fotos reales rotuladas (precisión ≥ 85 %, < 3 s) y el preprocesamiento CLAHE/Otsu/ROI.
- Medir cobertura de pruebas (meta 80 %) y escribir property tests adicionales (invariante estructural del gemelo, restricciones del optimizador).
- Probar con datos operativos reales: fechas de salida reales y tiempos de ciclo de grúa medidos en campo, en lugar de los parámetros supuestos.
- Persistencia en base de datos, autenticación y actualización por WebSockets.
- Representar los contenedores de 40' en dos slots.
- Anonimizar placas si el Gate incorpora la lectura de placas.
- Escribir el manual de usuario y la documentación técnica extensa.
