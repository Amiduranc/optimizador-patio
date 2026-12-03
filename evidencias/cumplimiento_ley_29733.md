# Cumplimiento de la Ley N.º 29733 (Protección de Datos Personales) - Prototipo TRL 3

Proyecto PROCIENCIA E041-2027-02 (UNDC) · Optimizador de Patio · versión 0.2.0 · 2026-12-03.

> Documento técnico de las medidas adoptadas en el prototipo. No es un dictamen legal; antes de operar con datos reales (TRL 4 en adelante) debe revisarlo el área legal de la universidad y del operador portuario.

## Resumen

- El prototipo **no trata datos personales reales**. Todas las personas, empresas, placas, RUC, correos y contenedores son ficticios y están rotulados como DATOS_SINTETICOS.
- **No se capta ni se procesa ninguna imagen de personas** y no existe ningún módulo de detección o reconocimiento de rostros ni de datos biométricos.
- La versión 0.2.0 incorpora el sistema integrado, que sí tiene campos para nombres, placas y correos. Con datos reales, tres criterios del requisito 9 **no se cumplirían tal como está construido** (9.3, 9.5 y 9.6). Están descritos en la sección 6 y quedan diferidos a TRL 4.

## 1. Alcance y datos tratados

### Laboratorio del gemelo (versión 0.1.0, sin cambios)

| Dato | ¿Es dato personal? | Tratamiento |
|---|---|---|
| Código ISO 6346, ubicación, fechas y tipo del contenedor | No | Datos operativos, en memoria y en el estado exportado. |
| ID de operador de grúa / Gate | Dato seudonimizado | Solo un **entero** (`operador_id`); no hay campos para nombres, DNI, teléfono ni correo. |
| Imagen subida para leer el código (OCR opcional) | Puede contener personas de forma incidental | Se procesa **en memoria** solo para buscar texto; **no se guarda**; no se aplica detección de rostros ni de personas. |
| Placas de vehículos | — | **No se capturan.** |

### Sistema integrado (nuevo en la versión 0.2.0)

| Dato | Valores en el prototipo | Dónde se guarda |
|---|---|---|
| Usuarios: nombre de usuario, inicial y apellido, rol, correo | Ficticios. Los correos usan el dominio reservado `.example`. | Navegador (`localStorage`). |
| Contraseña | Una sola, de demostración (`demo`), en texto plano. | Código de la interfaz y navegador. |
| Grúeros: inicial y apellido, código de certificación | Ficticios. | Semilla y navegador. |
| Citas: empresa de transporte, RUC, conductor (inicial y apellido), placa | Ficticios, generados por software. | Semilla y navegador. |
| Registro de accesos: usuario, rol, fecha y hora, resultado, IP | La IP es un valor inventado (`10.0.0.x`); el navegador no envía la IP real a este registro. | Navegador. |
| Registro encadenado de operaciones: actor, rol, detalle del evento | El actor y el detalle incluyen nombres y placas ficticios. | Navegador; el servidor lo recalcula en memoria. |
| Respaldo del estado de la interfaz | Copia de todo lo anterior. | Memoria del servidor; se pierde al reiniciar. |

La semilla (`backend/datos/semilla_sistema.json`) está en el repositorio y lleva `"origen_datos": "DATOS_SINTETICOS"`. Las placas y los RUC se generaron al azar; una coincidencia con una placa o un RUC real sería casual y no identifica a nadie en este contexto.

## 2. Imágenes de personas, rostros y datos biométricos

- **Fuera de alcance por decisión del proyecto:** el prototipo no incluye ningún módulo de detección o reconocimiento facial y **no procesa imágenes de personas**.
- La única entrada de imagen de todo el sistema es `POST /api/v1/iso/leer` (OCR opcional del laboratorio). La imagen se decodifica en memoria, se busca el código ISO y se descarta; no se escribe a disco. En el despliegue gratuito (Render) el OCR no está instalado y el endpoint responde "OCR no disponible".
- **Percepción «8 ojos»:** las ocho "cámaras" del sistema integrado son un modelo de software (`backend/app/percepcion.py`, `frontend/js/motores/percepcion.js`). Generan lecturas con probabilidades a partir de la semilla. No hay cámaras, video ni imágenes.
- **"Face ID" y fatiga:** el prototipo funcional de origen mostraba la verificación del operador en cabina ("Face ID") y una alerta de somnolencia. En la versión 0.2.0 son **eventos de guion**: un texto que el simulador emite al inicio del turno de cada equipo y a una hora fija. No se capta ninguna imagen, no se calcula ningún vector facial y no se guarda ningún dato biométrico. Para que no se lean como una función real, los textos se rotularon:
  - evento del registro: "Face ID simulado (sin cámara ni biometría): operador verificado en…";
  - terminal de cabina: etiqueta "Face ID simulado";
  - alerta de fatiga: "Cámara de cabina (evento simulado, sin imágenes)…";
  - matriz de controles: "Verificación de operador simulada… (sin cámara ni biometría)".
- Implementar de verdad la verificación facial o la detección de somnolencia implicaría tratar datos biométricos, que la Ley 29733 considera datos sensibles. Requeriría consentimiento expreso y por escrito, evaluación de proporcionalidad y revisión legal. No forma parte de TRL 3.
- Recomendación para TRL 4: capturar con encuadre limitado a la puerta del contenedor y, si se requiere filtrar personas, hacerlo sin almacenar ni identificar (p. ej. descartar el cuadro completo).

## 3. Datos sintéticos

- La semilla del sistema, el estado del gemelo del laboratorio, las respuestas de los endpoints nuevos (`/api/v1/sistema/*`, `/plan/*`, `/percepcion/*`, `/trazabilidad/*`, `/kpis/*`) y los resultados de simulación incluyen la marca `DATOS_SINTETICOS`.
- La pantalla de ingreso y el menú de la interfaz muestran "DATOS_SINTETICOS".
- Los códigos de contenedor usan prefijos de propietario ficticios; en el laboratorio: SNT, DMO, PRB, TRL, UND.
- Cada fila de `evidencias/metricas.csv` indica `DATOS_SINTETICOS` en la columna `condiciones`.
- Las pruebas que usan datos sintéticos están marcadas con `@pytest.mark.synthetic_data`.

## 4. Registros (logs) y reportes

- Laboratorio: los eventos de grúa y de Gate registran `operador_id` numérico, nunca nombres (`backend/app/eventos.py`, `backend/app/gate.py`).
- `evidencias/metricas.csv` no contiene nombres, placas ni correos: solo nombres de métricas, valores y condiciones.
- Sistema integrado: el registro encadenado, la auditoría y las exportaciones a Excel sí muestran el nombre ficticio del actor y la placa ficticia. Ver la sección 6.
- El campo del registro encadenado está acotado y probado (`tests/test_trazabilidad.py::test_campos_del_registro`): no hay campos para documentos de identidad ni para datos biométricos.
- **Atención:** el servidor web (uvicorn) y la plataforma de hosting registran la **dirección IP** de cada visita en sus logs de acceso. Para TRL 4 se recomienda desactivar el log de acceso (`--no-access-log`) o definir un plazo de conservación, e informar a los usuarios.

## 5. Acceso al sistema

- El ingreso es **de demostración**. Usuarios, contraseña y permisos se comprueban en el navegador; cualquiera puede leerlos en el código de la interfaz.
- La API no pide credenciales. En el despliegue público, cualquier persona con la URL puede consultar la semilla y escribir el respaldo.
- Por eso el prototipo **no debe cargarse con datos reales**. La autenticación en el servidor, el cifrado de contraseñas y el control de acceso a la API quedan para TRL 4.

## 6. Lista de verificación (Req. 9)

| # | Criterio | Laboratorio | Sistema integrado | Evidencia y observaciones |
|---|---|---|---|---|
| 9.1 | Sin imágenes de rostros | Cumplido | Cumplido | No existe módulo de rostros. La percepción y "Face ID" son simulados, sin imágenes. |
| 9.2 | Sin datos biométricos | Cumplido | Cumplido | Ningún campo ni cálculo biométrico. |
| 9.3 | Placas anonimizadas (últimos 3 caracteres) antes del almacenamiento permanente | No aplica (no capta placas) | **No implementado** | Las placas son ficticias, pero se guardan y se muestran completas en la semilla, el navegador y el registro encadenado. El checker del Gate necesita la placa completa para compararla con la cita. *Diferido a TRL 4*: guardar la placa enmascarada o con hash en el registro permanente y mostrarla completa solo durante la atención. |
| 9.4 | Datos sintéticos marcados | Cumplido | Cumplido | Ver sección 3. |
| 9.5 | Logs solo con ID numérico de operador | Cumplido | **Parcial** | `metricas.csv` y los eventos del laboratorio usan solo el ID. El registro encadenado y la auditoría del sistema usan el nombre ficticio del actor ("Grúero 01 · A. Carrasco"). *Diferido a TRL 4*: registrar solo el identificador (`G-01`) y resolver el nombre al mostrar, según el rol. |
| 9.6 | Reportes sin datos personales de operadores | Cumplido | **Parcial** | Los reportes de `evidencias/` no tienen datos de operadores. Las pantallas y las exportaciones del sistema sí muestran nombres ficticios. |
| 9.7 | Documentación en `evidencias/` | Cumplido | Cumplido | Este documento. |

## 7. Pendiente para TRL 4

- Decidir, con asesoría legal, si se implementa la verificación del operador y con qué medio. Una tarjeta o un PIN evitan tratar datos biométricos.
- Enmascarar placas y seudonimizar actores en el registro permanente (criterios 9.3, 9.5 y 9.6).
- Autenticación en el servidor y control de acceso por rol en la API.
- Registro del banco de datos ante la Autoridad Nacional de Protección de Datos Personales si se tratan datos reales de operadores, conductores o transportistas.
- Consentimiento informado e información a operadores y conductores sobre el uso de sus datos.
- Política de retención de logs, de respaldos y de imágenes.
