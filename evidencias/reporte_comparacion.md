# Reporte comparativo: Optimizador vs. estrategia tradicional

> **DATOS_SINTETICOS.** Todas las cifras son una *estimación en simulación con datos sintéticos*; no provienen de operación real. Generado: 2026-12-03T09:19:42.025-05:00 · versión 0.1.0 · `python -m scripts.generar_evidencias simulacion`.

## Resumen

| Muestra | Patio (capacidad) | Ocup. máx. | Remociones optimizador | Remociones tradicional | **Mejora remociones** | Tiempo prom. opt. (min) | Tiempo prom. trad. (min) | **Mejora tiempo** |
|---|---|---|---|---|---|---|---|---|
| 100 | 1 bloque x 6 bahías x 5 filas x 4 niveles (120) | 81.16 % | 14 ± 1.58 | 111.6 ± 11.87 | **87.5 %** | 3.01 | 5.41 | **44.4 %** |
| 500 | 2 bloques x 10 bahías x 5 filas x 4 niveles (400) | 85.4 % | 93 ± 15.18 | 670.6 ± 17.01 | **86.1 %** | 3.41 | 6.17 | **44.7 %** |

Valores: media ± desviación estándar de 5 corridas (semillas 1-5); desvío de la salida real respecto a la estimada σ = 12 h. Mejora = (tradicional − optimizador) / tradicional × 100.

## Gráficos

### Remociones totales · 100 contenedores

```mermaid
xychart-beta
  title "Remociones totales - n=100 (DATOS_SINTETICOS)"
  x-axis ["Optimizador", "Nivelada", "Tradicional"]
  y-axis "Remociones totales" 0 --> 128.3
  bar [14, 58.6, 111.6]
```

```text
Optimizador  ████ 14
Nivelada     ████████████████ 58.6
Tradicional  ██████████████████████████████ 111.6
```

### Remociones totales · 500 contenedores

```mermaid
xychart-beta
  title "Remociones totales - n=500 (DATOS_SINTETICOS)"
  x-axis ["Optimizador", "Nivelada", "Tradicional"]
  y-axis "Remociones totales" 0 --> 771.2
  bar [93, 378, 670.6]
```

```text
Optimizador  ████ 93
Nivelada     █████████████████ 378
Tradicional  ██████████████████████████████ 670.6
```

### Tiempo promedio de recuperación (min) · 100 contenedores

```mermaid
xychart-beta
  title "Tiempo promedio de recuperación - n=100 (DATOS_SINTETICOS)"
  x-axis ["Optimizador", "Nivelada", "Tradicional"]
  y-axis "Tiempo promedio de recuperación (min)" 0 --> 6.2
  bar [3.01, 4.13, 5.41]
```

```text
Optimizador  █████████████████ 3.01
Nivelada     ███████████████████████ 4.13
Tradicional  ██████████████████████████████ 5.41
```

### Tiempo promedio de recuperación (min) · 500 contenedores

```mermaid
xychart-beta
  title "Tiempo promedio de recuperación - n=500 (DATOS_SINTETICOS)"
  x-axis ["Optimizador", "Nivelada", "Tradicional"]
  y-axis "Tiempo promedio de recuperación (min)" 0 --> 7.1
  bar [3.41, 4.87, 6.17]
```

```text
Optimizador  █████████████████ 3.41
Nivelada     ████████████████████████ 4.87
Tradicional  ██████████████████████████████ 6.17
```

## Línea base adicional (nivelada)

La estrategia tradicional definida en el diseño (primera ubicación libre, de izquierda a derecha y de abajo hacia arriba) es una línea base débil: llena cada pila hasta el tope. Para no sobreestimar el beneficio se agrega una segunda línea base más exigente, **nivelada** (siempre la pila más baja, también sin usar la fecha de salida).

| Muestra | Remociones nivelada | Mejora remociones vs. nivelada | Mejora tiempo vs. nivelada |
|---|---|---|---|
| 100 | 58.6 | 76.1 % | 27.1 % |
| 500 | 378 | 75.4 % | 30.0 % |

## Sensibilidad a la calidad de la fecha de salida estimada

El optimizador solo conoce la salida *estimada*. Cuanto mayor es el desvío σ de la salida real, menor es su ventaja:

| Muestra | σ (h) | Rem. opt. | Rem. trad. | Rem. niv. | Mejora vs. trad. | Mejora vs. niv. | Mejora tiempo vs. trad. |
|---|---|---|---|---|---|---|---|
| 100 | 0 | 0 | 118.2 | 64.4 | 100.0 % | 100.0 % | 52.2 % |
| 100 | 12 | 14 | 111.6 | 58.6 | 87.5 % | 76.1 % | 44.4 % |
| 100 | 24 | 28 | 110 | 61 | 74.5 % | 54.1 % | 37.3 % |
| 100 | 48 | 55 | 107.2 | 53 | 48.7 % | -3.8 % | 24.0 % |
| 500 | 0 | 1.4 | 670 | 378.2 | 99.8 % | 99.6 % | 51.9 % |
| 500 | 12 | 93 | 670.6 | 378 | 86.1 % | 75.4 % | 44.7 % |
| 500 | 24 | 189.4 | 633.2 | 380.4 | 70.1 % | 50.2 % | 35.1 % |
| 500 | 48 | 304.4 | 648 | 361 | 53.0 % | 15.7 % | 26.6 % |

**Lectura:** con estimaciones precisas (σ ≤ 12 h) el optimizador reduce las remociones con claridad frente a ambas líneas base; con σ = 48 h la ventaja frente a la estrategia nivelada se reduce mucho o desaparece. El beneficio en operación real dependerá de la calidad de las fechas de salida que entregue el Gate o el sistema del puerto; validarlo es tarea de TRL 4.

## Condiciones y supuestos del modelo

- Generador: `backend/app/simulador.py`, versión 0.1.0. Contenedores con prefijos ficticios (SNT, DMO, PRB, TRL, UND), dígito de control ISO 6346 válido, tipos 20DC/40DC/40HC (un slot por contenedor; simplificación).
- Llegadas cada ~30 min; estadía uniforme de 1 a 14 días; salida real = estimada + N(0, σ), con el mismo ruido para todas las estrategias.
- Al retirar un contenedor, los que están encima se reubican (cada uno cuenta como una remoción) con la misma estrategia y nunca en la misma pila.
- Tiempo de recuperación = traslado + 2.5 min × (1 + remociones); traslado = 0.05 min por bahía + 0.5 min por bloque desde el gate. Son parámetros supuestos, no medidos en campo.
- Tiempo de decisión del optimizador (p95): 0.056 ms (n=100) y 0.169 ms (n=500); requisito: < 5 s.
- Las corridas individuales están en `evidencias/resultados_simulacion.json` y las métricas en `evidencias/metricas.csv` (prefijo `sim_`).
