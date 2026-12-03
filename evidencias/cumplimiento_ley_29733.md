# Cumplimiento de la Ley N.º 29733 (Protección de Datos Personales) - Prototipo TRL 3

Proyecto PROCIENCIA E041-2027-02 (UNDC) · Optimizador de Patio · versión 0.1.0 · 2026-12-03.

> Documento técnico de las medidas adoptadas en el prototipo. No es un dictamen legal; antes de operar con datos reales (TRL 4 en adelante) debe revisarlo el área legal de la universidad y del operador portuario.

## 1. Alcance y datos tratados

| Dato | ¿Es dato personal? | Tratamiento en el prototipo |
|---|---|---|
| Código ISO 6346 del contenedor | No (identifica un equipo, no a una persona) | Se valida y se guarda en memoria y en el estado exportado. |
| Ubicación, fechas y tipo del contenedor | No | Datos operativos. |
| ID de operador de grúa / Gate | Dato seudonimizado | Solo un **entero** (`operador_id`); el sistema no tiene campos para nombres, DNI, teléfono ni correo. |
| Imagen subida para leer el código (OCR opcional) | Puede contener personas de forma incidental | Se procesa **en memoria** solo para buscar texto; **no se guarda**; no se aplica detección de rostros ni de personas. |
| Placas de vehículos | Dato personal indirecto | **No se capturan**: el prototipo no tiene campos ni lectura de placas. |
| Datos biométricos | Dato sensible | **No se capturan ni procesan.** |

## 2. Imágenes de personas y detección de rostros

- **Fuera de alcance por decisión del proyecto:** el prototipo no incluye ningún módulo de detección o reconocimiento facial y **no procesa imágenes de personas**.
- Todas las pruebas y evidencias se generaron sin imágenes: los contenedores son DATOS_SINTETICOS generados por software.
- La única entrada de imagen es `POST /api/v1/iso/leer` (OCR opcional). La imagen se decodifica en memoria, se busca el código ISO y se descarta; no se escribe a disco ni se registra en `metricas.csv` (solo el tiempo, el resultado y la confianza). En el despliegue gratuito (Render) el OCR no está instalado y el endpoint responde "OCR no disponible".
- Recomendación para TRL 4: capturar con encuadre limitado a la puerta del contenedor y, si se requiere filtrar personas, hacerlo sin almacenar ni identificar (p. ej. descartar el cuadro completo).

## 3. Datos sintéticos

- Todo contenedor generado lleva `origen_datos = "DATOS_SINTETICOS"`; el estado del gemelo (`/api/v1/gemelo/estado`, exportación JSON) y los resultados de simulación incluyen la misma marca.
- Los códigos usan prefijos de propietario ficticios (SNT, DMO, PRB, TRL, UND) para no coincidir con navieras reales.
- Cada fila de `evidencias/metricas.csv` indica `DATOS_SINTETICOS` en la columna `condiciones`.
- Las pruebas que usan datos sintéticos están marcadas con `@pytest.mark.synthetic_data`.

## 4. Registros (logs) y reportes

- Los eventos de grúa registran `operador_id` numérico, nunca nombres (`backend/app/eventos.py`).
- Las vistas web y los reportes muestran solo el ID numérico del operador.
- **Atención:** el servidor web (uvicorn) y la plataforma de hosting registran la **dirección IP** de cada visita en sus logs de acceso. Para TRL 4 se recomienda desactivar el log de acceso (`--no-access-log`) o definir un plazo de conservación, e informar a los usuarios.

## 5. Lista de verificación

| # | Medida (Req. 9) | Estado | Evidencia |
|---|---|---|---|
| 9.1 | Sin imágenes de rostros | Cumplido | No existe módulo de rostros; OCR opcional sin almacenamiento (`vision/lector.py`). |
| 9.2 | Sin datos biométricos | Cumplido | Ningún campo ni módulo biométrico. |
| 9.3 | Placas anonimizadas (últimos 3 caracteres) | No aplica en TRL 3 | El prototipo no capta placas. *Diferido a TRL 4* si se incorpora Gate con placas. |
| 9.4 | Datos sintéticos marcados | Cumplido | `origen_datos`, columna `condiciones` del CSV, marcador de pytest. |
| 9.5 | Logs solo con ID numérico | Cumplido (aplicación) | `operador_id: int > 0`; ver nota sobre IP en §4. |
| 9.6 | Reportes sin datos personales | Cumplido | `reporte_comparacion.md`, UI. |
| 9.7 | Documentación en `evidencias/` | Cumplido | Este documento. |

## 6. Pendiente para TRL 4

- Registro del banco de datos ante la Autoridad Nacional de Protección de Datos Personales si se tratan datos reales de operadores.
- Consentimiento informado e información a operadores sobre el uso de su ID.
- Política de retención de logs y de imágenes.
