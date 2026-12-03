# Documento de Diseño: Optimizador de Patio TRL 3

## Overview

El Optimizador de Patio TRL 3 es un prototipo de gemelo digital con inteligencia artificial para operaciones en patios de contenedores. El sistema demuestra la viabilidad técnica de automatizar la lectura de códigos ISO 6346, registrar operaciones de grúa sin digitación manual, mantener un gemelo digital en tiempo real, y optimizar ubicaciones de contenedores para minimizar remociones futuras.

> **Versión 0.2.0 (2026-12-03).** Este documento describe el diseño original del laboratorio del gemelo (requisitos 1 a 12). El diseño del sistema integrado que se fusionó en la versión 0.2.0 (requisitos 13 a 20) está en la sección [Reingeniería 0.2.0: sistema integrado](#reingeniería-020-sistema-integrado), al final. Donde las dos partes difieran, vale esa sección: por ejemplo, la interfaz del laboratorio se sirve ahora en `/laboratorio/` y Three.js se carga de una copia local, no de una CDN.

### Objetivos del Diseño

1. **Automatización de Captura**: Eliminar errores de digitación mediante lectura automática de códigos ISO 6346
2. **Tiempo Real**: Mantener gemelo digital sincronizado con latencia sub-segundo
3. **Optimización Verificable**: Demostrar mejora cuantificable vs estrategia tradicional
4. **Evidencia TRL 3**: Registrar todas las métricas con metadatos completos para validación científica
5. **Privacidad por Diseño**: Cumplir Ley 29733 sin capturar datos personales

### Decisiones Arquitectónicas Clave

- **FastAPI + Pydantic**: Framework web moderno con validación automática y documentación OpenAPI
- **Arquitectura en Capas**: Separación clara entre presentación, lógica de negocio y datos
- **Estado en Memoria + Persistencia**: Gemelo digital en memoria para baja latencia, respaldo en disco para durabilidad
- **Heurística de Optimización**: Algoritmo greedy basado en fecha de salida y ocupación de bahías (suficiente para TRL 3)
- **Testing Dual**: Property-based testing para propiedades universales + unit tests para casos específicos

## Architecture

### Diagrama de Capas

```mermaid
graph TB
    subgraph "Capa de Presentación"
        API[API REST FastAPI]
        DOCS[Documentación OpenAPI /docs]
        WEB2D[Vista Web 2D]
        WEB3D[Vista Web 3D]
    end
    
    subgraph "Capa de Lógica de Negocio"
        LECTOR[Sistema Lectura ISO]
        CICLO[Sistema Ciclo Grúa]
        GEMELO[Gemelo Digital]
        OPTIM[Optimizador]
        COMP[Comparador Estrategias]
        GATE[Sistema Gate]
    end
    
    subgraph "Capa de Datos"
        ESTADO[Estado en Memoria]
        METRICAS[evidencias/metricas.csv]
        RESPALDO[Serialización JSON]
    end
    
    API --> LECTOR
    API --> CICLO
    API --> GEMELO
    API --> OPTIM
    API --> GATE
    
    LECTOR --> METRICAS
    CICLO --> GEMELO
    CICLO --> METRICAS
    GEMELO --> ESTADO
    GEMELO --> RESPALDO
    GEMELO --> WEB2D
    GEMELO --> WEB3D
    OPTIM --> GEMELO
    COMP --> OPTIM
    COMP --> METRICAS
    GATE --> GEMELO
    GATE --> METRICAS
```

### Componentes Principales

#### 1. Sistema de Lectura ISO 6346

**Responsabilidad**: Extraer y validar códigos ISO 6346 desde imágenes de contenedores.

**Tecnologías**:
- **OCR**: [EasyOCR](https://github.com/JaidedAI/EasyOCR) o [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) para extracción de texto
- **Validación**: Algoritmo MOD-11 para verificación de dígito de control
- **Preprocesamiento**: OpenCV para mejora de contraste y filtrado de ruido

**Flujo de Procesamiento**:
1. Recepción de imagen (formato JPEG/PNG)
2. Preprocesamiento: conversión a escala de grises, mejora de contraste, binarización
3. Detección de región de interés (ROI) donde aparece el código
4. Aplicación de OCR sobre ROI
5. Extracción de patrón alfanumérico de 11 caracteres
6. Validación de formato: 3 letras + 1 letra + 6 dígitos + 1 carácter
7. Cálculo de dígito de control esperado
8. Comparación con dígito extraído
9. Retorno de resultado con confianza de lectura

**Umbral de Confianza**: ≥85% para aceptación automática

#### 2. Sistema de Ciclo Grúa

**Responsabilidad**: Registrar eventos de toma y depósito de contenedores sin digitación manual.

**Eventos Soportados**:
- **Evento_Tomar**: Levanta contenedor de ubicación origen
- **Evento_Dejar**: Deposita contenedor en ubicación destino

**Validaciones**:
- No permitir tomar desde ubicación vacía
- No permitir dejar en ubicación ocupada
- Validar que ubicación existe en configuración del patio
- Validar que código ISO 6346 sea válido

**Integración**: Actualiza gemelo digital en tiempo real (<500ms)

#### 3. Gemelo Digital

**Responsabilidad**: Mantener representación virtual precisa del estado del patio en tiempo real.

**Estructura de Datos**:
- **Patio**: Colección de bloques
- **Bloque**: Identificador único, colección de filas
- **Fila**: Colección de bahías
- **Bahía**: Colección de niveles (stack vertical)
- **Nivel**: Contenedor o vacío
- **Contenedor**: Código ISO 6346, fecha entrada, fecha salida estimada

**Capacidades**:
- Consulta de estado en O(1) por ubicación (bloque, fila, bahía, nivel)
- Actualización de estado en O(1)
- Serialización completa a JSON
- Deserialización desde JSON
- Cálculo de ocupación por bloque/fila/bahía
- Identificación de contenedores con riesgo de remociones (>2 unidades encima)

**Sincronización**: Latencia máxima de actualización 1 segundo para vistas web

#### 4. Optimizador de Ubicación

**Responsabilidad**: Sugerir ubicación óptima para contenedor entrante, minimizando remociones futuras.

**Algoritmo Heurístico (TRL 3)**:

El optimizador utiliza una heurística greedy basada en tres criterios:

1. **Fecha de Salida**: Contenedores con salida temprana deben quedar accesibles (niveles bajos o superiores)
2. **Ocupación de Bahía**: Preferir bahías parcialmente ocupadas para minimizar fragmentación
3. **Accesibilidad**: Evitar apilar contenedor sobre otros con fecha de salida anterior

**Función de Score**:
```
score(ubicacion) = w1 * factor_fecha_salida + 
                   w2 * factor_ocupacion + 
                   w3 * factor_accesibilidad

donde:
- factor_fecha_salida: Penalización si hay contenedores debajo con salida anterior
- factor_ocupacion: Preferencia por bahías 30-70% ocupadas
- factor_accesibilidad: Bonificación para niveles superiores si salida es temprana
- w1, w2, w3: Pesos configurables (valores iniciales: 0.5, 0.3, 0.2)
```

**Estrategia Tradicional (Baseline)**:
- Asignación secuencial por llegada
- Primera ubicación disponible de izquierda a derecha, abajo hacia arriba
- Sin consideración de fecha de salida

**Restricciones Físicas**:
- Altura máxima por nivel: configurable (típicamente 4-6 contenedores)
- Capacidad por bahía: configurable según dimensiones físicas

**Tiempo de Respuesta**: <5 segundos para cálculo de ubicación óptima

#### 5. Comparador de Estrategias

**Responsabilidad**: Ejecutar simulación paralela de Optimizador vs Estrategia Tradicional sobre mismo conjunto de datos.

**Métricas Calculadas**:
1. **Número Total de Remociones**: Contador de movimientos necesarios para acceder a contenedor target
2. **Tiempo Promedio de Recuperación**: Duración promedio desde solicitud hasta extracción completa
3. **Porcentaje de Mejora**: `(tradicional - optimizado) / tradicional * 100`

**Proceso de Simulación**:
1. Generar conjunto sintético de contenedores con fechas de entrada y salida
2. Crear dos instancias independientes del gemelo digital
3. Procesar secuencia de entrada aplicando cada estrategia
4. Simular secuencia de salida según fechas estimadas
5. Contar remociones necesarias en cada escenario
6. Calcular tiempos promedio
7. Registrar resultados en evidencias/metricas.csv

**Requisitos de Evidencia**:
- Mínimo 100 contenedores por simulación para significancia estadística
- Registrar: fecha, versión, tamaño muestra, configuración patio, mejora porcentual

#### 6. Sistema Gate

**Responsabilidad**: Registrar entrada y salida de contenedores del patio.

**Operaciones**:
- **Entrada**: Código ISO 6346, fecha entrada, fecha salida estimada, características físicas
- **Salida**: Código ISO 6346, fecha salida real, cálculo de desviación temporal

**Validaciones**:
- Código ISO 6346 válido (dígito de control)
- No duplicar entrada de contenedor ya presente
- No permitir salida de contenedor no presente
- Fecha salida estimada debe ser posterior a fecha entrada

**Integración**: Alimenta datos al optimizador para cálculo de ubicación inicial

## Data Models

### Modelos Pydantic

```python
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Dict
from datetime import datetime
from enum import Enum

# ========== Código ISO 6346 ==========

class CodigoISO6346(BaseModel):
    """
    Representación validada de un código ISO 6346.
    Formato: AAAU1234567 (3 letras propietario + 1 letra categoría + 6 dígitos + 1 dígito control)
    """
    codigo_propietario: str = Field(..., min_length=3, max_length=3, pattern="^[A-Z]{3}$")
    categoria_equipo: str = Field(..., min_length=1, max_length=1, pattern="^[A-Z]$")
    numero_serie: str = Field(..., min_length=6, max_length=6, pattern="^[0-9]{6}$")
    digito_control: str = Field(..., min_length=1, max_length=1)
    
    @field_validator('digito_control')
    @classmethod
    def validar_digito_control(cls, v: str, info) -> str:
        """Valida que el dígito de control sea correcto según algoritmo MOD-11"""
        if not hasattr(info, 'data'):
            return v
        
        # Calcular dígito esperado
        codigo_completo = (
            info.data.get('codigo_propietario', '') + 
            info.data.get('categoria_equipo', '') + 
            info.data.get('numero_serie', '')
        )
        digito_esperado = calcular_digito_control_iso6346(codigo_completo)
        
        if str(v) != str(digito_esperado):
            raise ValueError(
                f"Dígito de control inválido: esperado {digito_esperado}, recibido {v}"
            )
        return v
    
    def to_string(self) -> str:
        """Convierte a cadena de 11 caracteres"""
        return f"{self.codigo_propietario}{self.categoria_equipo}{self.numero_serie}{self.digito_control}"
    
    @classmethod
    def from_string(cls, codigo: str) -> 'CodigoISO6346':
        """Parser: construye desde cadena de 11 caracteres"""
        if len(codigo) != 11:
            raise ValueError(f"Código ISO 6346 debe tener 11 caracteres, recibido {len(codigo)}")
        
        return cls(
            codigo_propietario=codigo[0:3],
            categoria_equipo=codigo[3:4],
            numero_serie=codigo[4:10],
            digito_control=codigo[10:11]
        )


class ResultadoLecturaISO(BaseModel):
    """Resultado de lectura OCR de código ISO 6346"""
    exitoso: bool
    codigo: Optional[CodigoISO6346] = None
    confianza: float = Field(..., ge=0.0, le=100.0)
    mensaje_error: Optional[str] = None
    tiempo_procesamiento_ms: float


# ========== Ubicación en Patio ==========

class Ubicacion(BaseModel):
    """Coordenada específica en el patio"""
    bloque: str = Field(..., pattern="^[A-Z0-9]+$")
    fila: int = Field(..., ge=1)
    bahia: int = Field(..., ge=1)
    nivel: int = Field(..., ge=1)
    
    def to_string(self) -> str:
        """Formato legible: B1-F2-B3-N4"""
        return f"B{self.bloque}-F{self.fila}-B{self.bahia}-N{self.nivel}"
    
    @classmethod
    def from_string(cls, ubicacion_str: str) -> 'Ubicacion':
        """Parser desde formato B1-F2-B3-N4"""
        partes = ubicacion_str.split('-')
        if len(partes) != 4:
            raise ValueError(f"Formato de ubicación inválido: {ubicacion_str}")
        
        return cls(
            bloque=partes[0].replace('B', ''),
            fila=int(partes[1].replace('F', '')),
            bahia=int(partes[2].replace('B', '')),
            nivel=int(partes[3].replace('N', ''))
        )


# ========== Contenedor ==========

class Contenedor(BaseModel):
    """Representación de un contenedor con sus características"""
    codigo_iso: CodigoISO6346
    fecha_entrada: datetime
    fecha_salida_estimada: datetime
    fecha_salida_real: Optional[datetime] = None
    ubicacion_actual: Optional[Ubicacion] = None
    peso_kg: Optional[float] = Field(None, gt=0)
    tipo: Optional[str] = None  # "20DC", "40HC", etc.
    
    @field_validator('fecha_salida_estimada')
    @classmethod
    def validar_fecha_salida(cls, v: datetime, info) -> datetime:
        """Fecha salida debe ser posterior a fecha entrada"""
        fecha_entrada = info.data.get('fecha_entrada')
        if fecha_entrada and v <= fecha_entrada:
            raise ValueError("Fecha salida estimada debe ser posterior a fecha entrada")
        return v


# ========== Eventos de Grúa ==========

class TipoEvento(str, Enum):
    TOMAR = "TOMAR"
    DEJAR = "DEJAR"


class EventoGrua(BaseModel):
    """Evento de operación de grúa"""
    tipo: TipoEvento
    codigo_iso: CodigoISO6346
    ubicacion: Ubicacion
    timestamp: datetime = Field(default_factory=datetime.now)
    operador_id: int = Field(..., gt=0)
    duracion_ms: Optional[float] = None


# ========== Estado del Gemelo Digital ==========

class EstadoSlot(BaseModel):
    """Estado de una posición específica en el patio"""
    ubicacion: Ubicacion
    contenedor: Optional[Contenedor] = None
    
    @property
    def ocupado(self) -> bool:
        return self.contenedor is not None


class EstadoGemeloDigital(BaseModel):
    """Estado completo del gemelo digital"""
    timestamp: datetime = Field(default_factory=datetime.now)
    version_sistema: str
    slots: Dict[str, EstadoSlot]  # key: ubicacion.to_string()
    checksum: Optional[str] = None
    
    def obtener_slot(self, ubicacion: Ubicacion) -> Optional[EstadoSlot]:
        """Consulta estado de una ubicación específica"""
        return self.slots.get(ubicacion.to_string())
    
    def actualizar_slot(self, ubicacion: Ubicacion, contenedor: Optional[Contenedor]) -> None:
        """Actualiza estado de una ubicación"""
        slot = self.slots.get(ubicacion.to_string())
        if slot:
            slot.contenedor = contenedor
            slot.ubicacion = ubicacion
    
    def contar_contenedores_encima(self, ubicacion: Ubicacion) -> int:
        """Cuenta cuántos contenedores están apilados encima de esta ubicación"""
        contador = 0
        nivel_actual = ubicacion.nivel + 1
        while True:
            ubicacion_superior = Ubicacion(
                bloque=ubicacion.bloque,
                fila=ubicacion.fila,
                bahia=ubicacion.bahia,
                nivel=nivel_actual
            )
            slot = self.obtener_slot(ubicacion_superior)
            if slot is None or not slot.ocupado:
                break
            contador += 1
            nivel_actual += 1
        return contador


# ========== Optimizador ==========

class SolicitudUbicacion(BaseModel):
    """Solicitud de cálculo de ubicación óptima"""
    contenedor: Contenedor
    prioridad: Optional[str] = "NORMAL"  # "NORMAL" | "URGENTE"


class RespuestaUbicacion(BaseModel):
    """Respuesta con ubicación sugerida"""
    ubicacion: Ubicacion
    score_optimizacion: float = Field(..., ge=0.0, le=100.0)
    razonamiento: str  # Explicación de por qué se eligió esta ubicación
    alternativas: List[Ubicacion] = []


class EstrategiaOptimizacion(str, Enum):
    OPTIMIZADOR = "OPTIMIZADOR"
    TRADICIONAL = "TRADICIONAL"


# ========== Comparación de Estrategias ==========

class ResultadoComparacion(BaseModel):
    """Resultado de comparación entre estrategias"""
    fecha_simulacion: datetime = Field(default_factory=datetime.now)
    version_sistema: str
    tamanio_muestra: int
    configuracion_patio: str
    
    # Métricas Optimizador
    remociones_optimizador: int
    tiempo_promedio_optimizador_ms: float
    
    # Métricas Tradicional
    remociones_tradicional: int
    tiempo_promedio_tradicional_ms: float
    
    # Mejoras
    mejora_remociones_porcentaje: float
    mejora_tiempo_porcentaje: float


# ========== Sistema Gate ==========

class RegistroEntrada(BaseModel):
    """Registro de entrada de contenedor al patio"""
    contenedor: Contenedor
    operador_gate_id: int = Field(..., gt=0)
    timestamp: datetime = Field(default_factory=datetime.now)


class RegistroSalida(BaseModel):
    """Registro de salida de contenedor del patio"""
    codigo_iso: CodigoISO6346
    fecha_salida_real: datetime = Field(default_factory=datetime.now)
    operador_gate_id: int = Field(..., gt=0)
    desviacion_dias: Optional[float] = None


# ========== Métricas TRL 3 ==========

class RegistroMetrica(BaseModel):
    """Registro individual de métrica para evidencias/metricas.csv"""
    fecha: datetime = Field(default_factory=datetime.now)
    version_sistema: str
    metrica_nombre: str
    metrica_valor: float
    condiciones: str
    notas: str = ""
    
    def to_csv_row(self) -> str:
        """Convierte a línea CSV"""
        return (
            f"{self.fecha.isoformat()},"
            f"{self.version_sistema},"
            f"{self.metrica_nombre},"
            f"{self.metrica_valor},"
            f'"{self.condiciones}",'
            f'"{self.notas}"'
        )
```

### Algoritmo de Cálculo de Dígito de Control ISO 6346

```python
def calcular_digito_control_iso6346(codigo_base: str) -> int:
    """
    Calcula el dígito de control según algoritmo MOD-11 de ISO 6346.
    
    Args:
        codigo_base: Primeros 10 caracteres (3 letras + 1 letra + 6 dígitos)
    
    Returns:
        Dígito de control (0-9)
    
    Algoritmo:
        1. Asignar valor numérico a cada carácter:
           - Dígitos 0-9: valor 0-9
           - Letras A-Z: valores según tabla (A=10, B=12, C=13, ..., Z=38)
        2. Multiplicar cada valor por 2^posición (posición 0-9)
        3. Sumar todos los productos
        4. Calcular módulo 11 de la suma
        5. Si resultado es 10, dígito de control es 0
    """
    # Tabla de conversión para letras (omite 11, 22, 33 según ISO 6346)
    VALORES_LETRA = {
        'A': 10, 'B': 12, 'C': 13, 'D': 14, 'E': 15, 'F': 16, 'G': 17,
        'H': 18, 'I': 19, 'J': 20, 'K': 21, 'L': 23, 'M': 24, 'N': 25,
        'O': 26, 'P': 27, 'Q': 28, 'R': 29, 'S': 30, 'T': 31, 'U': 32,
        'V': 34, 'W': 35, 'X': 36, 'Y': 37, 'Z': 38
    }
    
    if len(codigo_base) != 10:
        raise ValueError(f"Código base debe tener 10 caracteres, recibido {len(codigo_base)}")
    
    suma = 0
    for posicion, caracter in enumerate(codigo_base):
        if caracter.isdigit():
            valor = int(caracter)
        elif caracter.isalpha():
            valor = VALORES_LETRA[caracter.upper()]
        else:
            raise ValueError(f"Carácter inválido: {caracter}")
        
        suma += valor * (2 ** posicion)
    
    digito = suma % 11
    return 0 if digito == 10 else digito
```

## Components and Interfaces

### API REST Endpoints

Todos los endpoints están implementados en FastAPI con validación automática vía Pydantic y documentación OpenAPI en `/docs`.

#### Lectura ISO 6346

```python
# POST /api/v1/iso/leer
# Request: imagen (multipart/form-data)
# Response: ResultadoLecturaISO

@app.post("/api/v1/iso/leer", response_model=ResultadoLecturaISO)
async def leer_codigo_iso(imagen: UploadFile = File(...)) -> ResultadoLecturaISO:
    """
    Extrae y valida código ISO 6346 desde imagen de contenedor.
    
    - Procesa imagen con OCR
    - Valida dígito de control
    - Retorna código con confianza ≥85% o error
    - Registra intento en evidencias/metricas.csv
    """
    pass
```

#### Parser y Pretty Printer

```python
# POST /api/v1/iso/parsear
# Request: { "codigo": "ABCD1234567" }
# Response: CodigoISO6346

@app.post("/api/v1/iso/parsear", response_model=CodigoISO6346)
async def parsear_codigo_iso(codigo: str) -> CodigoISO6346:
    """Parsea cadena de 11 caracteres a objeto CodigoISO6346 validado"""
    pass


# POST /api/v1/iso/formatear
# Request: CodigoISO6346
# Response: { "codigo": "ABCD1234567" }

@app.post("/api/v1/iso/formatear")
async def formatear_codigo_iso(codigo: CodigoISO6346) -> Dict[str, str]:
    """Formatea objeto CodigoISO6346 a cadena de 11 caracteres"""
    pass
```

#### Ciclo Grúa

```python
# POST /api/v1/grua/tomar
# Request: EventoGrua (tipo=TOMAR)
# Response: { "exitoso": bool, "mensaje": str }

@app.post("/api/v1/grua/tomar")
async def registrar_tomar(evento: EventoGrua) -> Dict[str, Any]:
    """
    Registra evento de toma de contenedor.
    
    - Valida que ubicación origen esté ocupada
    - Actualiza gemelo digital (marca ubicación vacía)
    - Registra evento en evidencias/metricas.csv
    - Latencia objetivo: <500ms
    """
    pass


# POST /api/v1/grua/dejar
# Request: EventoGrua (tipo=DEJAR)
# Response: { "exitoso": bool, "mensaje": str }

@app.post("/api/v1/grua/dejar")
async def registrar_dejar(evento: EventoGrua) -> Dict[str, Any]:
    """
    Registra evento de depósito de contenedor.
    
    - Valida que ubicación destino esté vacía
    - Actualiza gemelo digital (asigna contenedor a ubicación)
    - Registra evento en evidencias/metricas.csv
    - Latencia objetivo: <500ms
    """
    pass
```

#### Gemelo Digital

```python
# GET /api/v1/gemelo/estado
# Response: EstadoGemeloDigital

@app.get("/api/v1/gemelo/estado", response_model=EstadoGemeloDigital)
async def obtener_estado_gemelo() -> EstadoGemeloDigital:
    """
    Retorna estado completo del gemelo digital.
    
    - Incluye todos los slots con sus contenedores
    - Timestamp de última actualización
    - Checksum para validación de integridad
    """
    pass


# GET /api/v1/gemelo/ubicacion/{bloque}/{fila}/{bahia}/{nivel}
# Response: EstadoSlot

@app.get("/api/v1/gemelo/ubicacion/{bloque}/{fila}/{bahia}/{nivel}")
async def consultar_ubicacion(
    bloque: str,
    fila: int,
    bahia: int,
    nivel: int
) -> EstadoSlot:
    """Consulta estado de una ubicación específica"""
    pass


# GET /api/v1/gemelo/ocupacion
# Response: { "total_slots": int, "ocupados": int, "porcentaje": float }

@app.get("/api/v1/gemelo/ocupacion")
async def calcular_ocupacion() -> Dict[str, Any]:
    """Calcula estadísticas de ocupación del patio"""
    pass


# GET /api/v1/gemelo/riesgo-remociones
# Response: List[Contenedor]  (contenedores con >2 unidades encima)

@app.get("/api/v1/gemelo/riesgo-remociones")
async def identificar_riesgo_remociones() -> List[Contenedor]:
    """Identifica contenedores con alto riesgo de requerir remociones"""
    pass
```

#### Optimizador

```python
# POST /api/v1/optimizador/calcular-ubicacion
# Request: SolicitudUbicacion
# Response: RespuestaUbicacion

@app.post("/api/v1/optimizador/calcular-ubicacion", response_model=RespuestaUbicacion)
async def calcular_ubicacion_optima(solicitud: SolicitudUbicacion) -> RespuestaUbicacion:
    """
    Calcula ubicación óptima para contenedor entrante.
    
    - Aplica heurística greedy basada en fecha salida y ocupación
    - Retorna ubicación sugerida con score de optimización
    - Incluye razonamiento explicativo
    - Tiempo máximo: 5 segundos
    """
    pass


# POST /api/v1/optimizador/comparar-estrategias
# Request: { "tamanio_muestra": int, "configuracion_patio": str }
# Response: ResultadoComparacion

@app.post("/api/v1/optimizador/comparar-estrategias", response_model=ResultadoComparacion)
async def comparar_estrategias(
    tamanio_muestra: int = 100,
    configuracion_patio: str = "DEFAULT"
) -> ResultadoComparacion:
    """
    Ejecuta simulación comparativa entre Optimizador y Estrategia Tradicional.
    
    - Genera datos sintéticos de contenedores
    - Simula entrada y salida con ambas estrategias
    - Calcula métricas de remociones y tiempos
    - Registra resultados en evidencias/metricas.csv
    """
    pass
```

#### Sistema Gate

```python
# POST /api/v1/gate/entrada
# Request: RegistroEntrada
# Response: { "exitoso": bool, "ubicacion_sugerida": Ubicacion }

@app.post("/api/v1/gate/entrada")
async def registrar_entrada(entrada: RegistroEntrada) -> Dict[str, Any]:
    """
    Registra entrada de contenedor al patio.
    
    - Valida código ISO 6346
    - Verifica que contenedor no esté ya presente
    - Solicita ubicación óptima al optimizador
    - Registra entrada en evidencias/metricas.csv
    """
    pass


# POST /api/v1/gate/salida
# Request: RegistroSalida
# Response: { "exitoso": bool, "desviacion_dias": float }

@app.post("/api/v1/gate/salida")
async def registrar_salida(salida: RegistroSalida) -> Dict[str, Any]:
    """
    Registra salida de contenedor del patio.
    
    - Verifica que contenedor esté presente
    - Calcula desviación temporal respecto a estimación
    - Libera ubicación en gemelo digital
    - Registra salida en evidencias/metricas.csv
    """
    pass
```

#### Health Check

```python
# GET /health
# Response: { "status": str, "version": str, "timestamp": str }

@app.get("/health")
async def health_check() -> Dict[str, Any]:
    """
    Endpoint de salud del sistema.
    
    - Retorna estado operacional
    - Versión del sistema
    - Timestamp actual
    """
    pass
```

### Vistas Web

#### Vista 2D

**Tecnología**: HTML5 Canvas o SVG con JavaScript

**Características**:
- Representación bidimensional del patio completo
- Vista superior (bird's eye view)
- Código de colores por ocupación:
  - Verde: Vacío
  - Amarillo: Contenedor sin riesgo de remociones
  - Naranja: Contenedor con 1-2 unidades encima
  - Rojo: Contenedor con >2 unidades encima
- Tooltips con información de contenedor al hover
- Actualización cada 2 segundos vía polling a `/api/v1/gemelo/estado`

#### Vista 3D

**Tecnología**: Three.js o Babylon.js

**Características**:
- Representación tridimensional interactiva
- Navegación por bloques con cámara orbital
- Zoom y rotación
- Visualización de altura de stacks
- Selección de contenedor individual para detalles
- Sincronización con gemelo digital cada 2 segundos

**Optimización**: Instancing de geometrías para renderizado eficiente de cientos de contenedores

## Interaction Diagrams

### Flujo de Entrada de Contenedor

```mermaid
sequenceDiagram
    participant G as Gate
    participant API as API FastAPI
    participant ISO as Sistema ISO
    participant OPT as Optimizador
    participant GEM as Gemelo Digital
    participant MET as Métricas CSV

    G->>API: POST /gate/entrada (imagen + datos)
    API->>ISO: Leer código ISO desde imagen
    ISO->>ISO: OCR + validación dígito control
    ISO-->>API: ResultadoLecturaISO (código validado)
    
    alt Código inválido
        API-->>G: Error 422 (código no válido)
    else Código válido
        API->>GEM: Verificar si contenedor ya existe
        
        alt Contenedor ya existe
            API-->>G: Error 409 (contenedor duplicado)
        else Contenedor nuevo
            API->>OPT: Calcular ubicación óptima
            OPT->>GEM: Consultar estado actual
            GEM-->>OPT: EstadoGemeloDigital
            OPT->>OPT: Aplicar heurística greedy
            OPT-->>API: RespuestaUbicacion
            
            API->>GEM: Actualizar estado (asignar contenedor)
            GEM-->>API: Éxito
            
            API->>MET: Registrar entrada
            MET-->>API: Éxito
            
            API-->>G: Éxito + ubicación sugerida
        end
    end
```

### Flujo de Ciclo Tomar-Dejar

```mermaid
sequenceDiagram
    participant OP as Operador Grúa
    participant API as API FastAPI
    participant GEM as Gemelo Digital
    participant MET as Métricas CSV
    participant WEB as Vistas Web

    OP->>API: POST /grua/tomar (ubicación + código ISO)
    API->>GEM: Verificar ubicación ocupada
    
    alt Ubicación vacía
        API-->>OP: Error 400 (ubicación vacía)
    else Ubicación ocupada
        API->>GEM: Marcar ubicación como vacía
        GEM-->>API: Estado actualizado
        API->>MET: Registrar evento TOMAR
        API-->>OP: Éxito (200 OK)
        
        Note over GEM,WEB: Latencia <500ms
        GEM->>WEB: Actualización estado (polling 2s)
        WEB->>WEB: Re-renderizar vista
    end
    
    OP->>API: POST /grua/dejar (ubicación + código ISO)
    API->>GEM: Verificar ubicación vacía
    
    alt Ubicación ocupada
        API-->>OP: Error 400 (ubicación ocupada)
    else Ubicación vacía
        API->>GEM: Asignar contenedor a ubicación
        GEM-->>API: Estado actualizado
        API->>MET: Registrar evento DEJAR
        API-->>OP: Éxito (200 OK)
        
        GEM->>WEB: Actualización estado (polling 2s)
        WEB->>WEB: Re-renderizar vista
    end
```

### Flujo de Comparación de Estrategias

```mermaid
sequenceDiagram
    participant INV as Investigador
    participant API as API FastAPI
    participant COMP as Comparador
    participant GEM_OPT as Gemelo Optimizador
    participant GEM_TRAD as Gemelo Tradicional
    participant MET as Métricas CSV

    INV->>API: POST /optimizador/comparar-estrategias
    API->>COMP: Iniciar simulación
    
    COMP->>COMP: Generar datos sintéticos (N contenedores)
    
    par Simulación paralela
        COMP->>GEM_OPT: Procesar entrada con optimizador
        GEM_OPT-->>COMP: Estado final + remociones
    and
        COMP->>GEM_TRAD: Procesar entrada con estrategia tradicional
        GEM_TRAD-->>COMP: Estado final + remociones
    end
    
    COMP->>COMP: Simular secuencia de salida
    COMP->>COMP: Calcular remociones totales
    COMP->>COMP: Calcular tiempos promedio
    COMP->>COMP: Calcular porcentajes de mejora
    
    COMP->>MET: Registrar ResultadoComparacion
    MET-->>COMP: Éxito
    
    COMP-->>API: ResultadoComparacion
    API-->>INV: JSON con métricas comparativas
```

## Technology Stack

### Backend

| Componente | Tecnología | Versión | Justificación |
|------------|-----------|---------|---------------|
| Framework Web | FastAPI | ≥0.100.0 | Alto rendimiento, validación automática, OpenAPI |
| Validación | Pydantic | ≥2.0 | Type safety, serialización automática |
| OCR | EasyOCR o PaddleOCR | Latest | Precisión en lectura de códigos alfanuméricos |
| Procesamiento Imagen | OpenCV | ≥4.8 | Preprocesamiento y mejora de contraste |
| Testing | pytest | ≥7.0 | Property-based testing + unit tests |
| Property Testing | Hypothesis | ≥6.0 | Generación automática de casos de prueba |
| Servidor HTTP | Uvicorn | ≥0.20 | ASGI server de alto rendimiento |

### Frontend

| Componente | Tecnología | Justificación |
|------------|-----------|---------------|
| Vista 2D | HTML5 Canvas + Vanilla JS | Simplicidad, sin dependencias pesadas |
| Vista 3D | Three.js | Estándar de facto para 3D en web |
| Comunicación | Fetch API | Nativo del navegador, polling cada 2s |

### Persistencia

| Componente | Tecnología | Justificación |
|------------|-----------|---------------|
| Estado en Memoria | Diccionario Python | Acceso O(1), suficiente para TRL 3 |
| Métricas | CSV (evidencias/metricas.csv) | Formato simple, legible, fácil de auditar |
| Respaldo Estado | JSON | Serialización nativa de Pydantic |

### Consideraciones para Escala Futura (Post-TRL 3)

Para un sistema productivo (TRL 7-9), considerar:
- **Base de Datos**: PostgreSQL o MongoDB para persistencia transaccional
- **WebSockets**: Para push de actualizaciones en tiempo real (eliminar polling)
- **Cola de Mensajes**: Redis o RabbitMQ para desacoplar procesamiento de OCR
- **Caché**: Redis para consultas frecuentes de estado
- **Autenticación**: OAuth2 + JWT para seguridad de endpoints

## Database Schema

Para TRL 3, el sistema opera principalmente en memoria. Sin embargo, se define un esquema relacional para referencia futura:

```sql
-- Tabla: contenedores
CREATE TABLE contenedores (
    id SERIAL PRIMARY KEY,
    codigo_propietario VARCHAR(3) NOT NULL,
    categoria_equipo CHAR(1) NOT NULL,
    numero_serie VARCHAR(6) NOT NULL,
    digito_control CHAR(1) NOT NULL,
    fecha_entrada TIMESTAMP NOT NULL,
    fecha_salida_estimada TIMESTAMP NOT NULL,
    fecha_salida_real TIMESTAMP,
    peso_kg DECIMAL(10,2),
    tipo VARCHAR(10),
    created_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(codigo_propietario, categoria_equipo, numero_serie, digito_control)
);

-- Tabla: ubicaciones
CREATE TABLE ubicaciones (
    id SERIAL PRIMARY KEY,
    bloque VARCHAR(10) NOT NULL,
    fila INTEGER NOT NULL,
    bahia INTEGER NOT NULL,
    nivel INTEGER NOT NULL,
    contenedor_id INTEGER REFERENCES contenedores(id) ON DELETE SET NULL,
    updated_at TIMESTAMP DEFAULT NOW(),
    UNIQUE(bloque, fila, bahia, nivel)
);

-- Tabla: eventos_grua
CREATE TABLE eventos_grua (
    id SERIAL PRIMARY KEY,
    tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('TOMAR', 'DEJAR')),
    contenedor_id INTEGER NOT NULL REFERENCES contenedores(id),
    ubicacion_id INTEGER NOT NULL REFERENCES ubicaciones(id),
    operador_id INTEGER NOT NULL,
    duracion_ms DECIMAL(10,2),
    timestamp TIMESTAMP DEFAULT NOW()
);

-- Tabla: registros_gate
CREATE TABLE registros_gate (
    id SERIAL PRIMARY KEY,
    tipo VARCHAR(10) NOT NULL CHECK (tipo IN ('ENTRADA', 'SALIDA')),
    contenedor_id INTEGER NOT NULL REFERENCES contenedores(id),
    operador_gate_id INTEGER NOT NULL,
    timestamp TIMESTAMP DEFAULT NOW(),
    desviacion_dias DECIMAL(5,2)
);

-- Índices para consultas frecuentes
CREATE INDEX idx_contenedores_codigo ON contenedores(codigo_propietario, categoria_equipo, numero_serie);
CREATE INDEX idx_ubicaciones_bloque_fila ON ubicaciones(bloque, fila);
CREATE INDEX idx_eventos_timestamp ON eventos_grua(timestamp);
```

**Nota**: Este esquema NO se implementa en TRL 3. El sistema usa estado en memoria con serialización JSON para respaldo.


## Correctness Properties

*Una propiedad es una característica o comportamiento que debe mantenerse verdadero en todas las ejecuciones válidas de un sistema—esencialmente, una declaración formal sobre lo que el sistema debe hacer. Las propiedades sirven como puente entre las especificaciones legibles por humanos y las garantías de corrección verificables por máquina.*

### Reflexión sobre Aplicabilidad de PBT

El Optimizador de Patio TRL 3 incluye varios componentes apropiados para property-based testing:

**Apropiados para PBT:**
- **Parser y Validación ISO 6346**: Funciones puras con entrada/salida clara (cadenas ↔ objetos)
- **Serialización de Estado**: Transformaciones reversibles (objetos ↔ JSON)
- **Lógica de Ciclo Grúa**: Reglas de validación que deben cumplirse para cualquier entrada
- **Cálculos Matemáticos**: Fórmulas de porcentajes, desviaciones temporales

**NO apropiados para PBT:**
- **OCR de Imágenes**: Integración con servicio externo (EasyOCR/PaddleOCR), comportamiento depende de calidad de imagen real
- **Vistas Web 2D/3D**: Renderizado de UI, mejor probado con snapshot tests
- **Algoritmo de Optimización**: Heurística donde "óptimo" es relativo, mejor probado con ejemplos específicos
- **Métricas de Rendimiento**: Latencia y throughput, mejor probados con benchmarks

**Property Reflection: Eliminación de Redundancias**

Revisando el prework, identifico las siguientes redundancias:

**Consolidaciones realizadas:**

1. **Propiedades 3.1 y 3.2** (registro de campos en eventos TOMAR/DEJAR): Ambas verifican que los campos requeridos están presentes. Consolidar en una propiedad general que cubra ambos tipos de eventos.

2. **Propiedades 3.3 y 3.4** (actualización de gemelo en <500ms): La parte funcional (actualización correcta) es testable como propiedad. El requisito de latencia (<500ms) es métrica de rendimiento que se prueba separadamente. Consolidar las partes funcionales en una propiedad de sincronización.

3. **Propiedades 3.5 y 3.6** (rechazo de operaciones inválidas): Ambas prueban validaciones de estado. Consolidar en propiedad de invariante de estado.

4. **Propiedades 7.6 y 7.7** (cálculo de porcentajes de mejora): Ambas aplican la misma fórmula a diferentes métricas. Consolidar en una propiedad de fórmula de mejora porcentual.

5. **Propiedades 2.1, 2.2, 2.3 implícitas en 2.4**: El round-trip completo subsume las verificaciones individuales de parsing y formatting. Mantener solo la propiedad round-trip principal.

### Property 1: Validación de Dígito de Control ISO 6346

*Para cualquier* código base válido de 10 caracteres (3 letras propietario + 1 letra categoría + 6 dígitos), el dígito de control calculado según el algoritmo MOD-11 debe ser un valor entre 0 y 9, y un código con dígito de control incorrecto debe ser rechazado.

**Validates: Requirements 1.2, 1.3**

### Property 2: Round-Trip ISO 6346 Parser y Pretty Printer

*Para cualquier* código ISO 6346 válido, aplicar parse → format → parse debe producir un objeto equivalente al original.

**Validates: Requirement 2**

### Property 3: Validación de Longitud ISO 6346

*Para cualquier* cadena de texto, el parser debe aceptar únicamente cadenas de exactamente 11 caracteres alfanuméricos.

**Validates: Requirement 2**

### Property 4: Registro Completo de Eventos de Grúa

*Para cualquier* evento de grúa (TOMAR o DEJAR), el sistema debe registrar todos los campos requeridos: código ISO 6346, ubicación, timestamp y operador_id.

**Validates: Requirements 3.1, 3.2**

### Property 5: Sincronización de Estado en Ciclo Grúa

*Para cualquier* evento TOMAR desde ubicación ocupada, el gemelo digital debe reflejar la ubicación como vacía después del evento. *Para cualquier* evento DEJAR en ubicación vacía, el gemelo digital debe reflejar el contenedor en la ubicación después del evento.

**Validates: Requirements 3.3, 3.4**

### Property 6: Invariante de Estado de Ubicaciones

*Para cualquier* operación de grúa, el sistema debe rechazar:
- TOMAR desde ubicación vacía
- DEJAR en ubicación ocupada

Estas validaciones preservan el invariante de que las operaciones solo se ejecutan sobre estados válidos.

**Validates: Requirements 3.5, 3.6**

### Property 7: Invariante Estructural del Gemelo Digital

*Para cualquier* estado válido del gemelo digital, toda ubicación debe tener exactamente uno de los siguientes estados: contenedor presente O vacío (nunca ambos, nunca ninguno).

**Validates: Requirement 4**

### Property 8: Conteo de Contenedores Apilados

*Para cualquier* ubicación en el gemelo digital, el número de contenedores apilados encima debe ser igual al número de niveles superiores consecutivos ocupados en la misma bahía.

**Validates: Requirement 4**

### Property 9: Round-Trip de Serialización del Gemelo Digital

*Para cualquier* estado válido del gemelo digital, aplicar serialize → deserialize → serialize debe producir un estado equivalente al original.

**Validates: Requirement 5**

### Property 10: Metadatos de Serialización

*Para cualquier* estado del gemelo digital serializado a JSON, el resultado debe incluir los campos: timestamp, version_sistema y checksum.

**Validates: Requirement 5**

### Property 11: Validación de JSON de Serialización

*Para cualquier* estado válido del gemelo digital, la serialización debe producir JSON bien formado que puede parsearse sin errores.

**Validates: Requirement 5**

### Property 12: Restricciones Físicas del Optimizador

*Para cualquier* solicitud de ubicación, la respuesta del optimizador debe respetar las restricciones físicas configuradas: altura_maxima por nivel y capacidad por bahía.

**Validates: Requirement 6**

### Property 13: Fórmula de Mejora Porcentual

*Para cualquier* par de valores (métrica_tradicional, métrica_optimizador) donde métrica_tradicional > 0, el porcentaje de mejora debe calcularse como:
```
mejora_porcentaje = ((tradicional - optimizador) / tradicional) * 100
```

**Validates: Requirements 7.6, 7.7**

### Property 14: Validación de Código ISO en Entrada

*Para cualquier* intento de registro de entrada en Gate, el sistema debe rechazar códigos ISO 6346 con dígito de control inválido.

**Validates: Requirement 8**

### Property 15: Prevención de Entradas Duplicadas

*Para cualquier* contenedor ya presente en el patio, un intento de registrar nueva entrada con el mismo código ISO 6346 debe ser rechazado.

**Validates: Requirement 8**

### Property 16: Validación de Existencia para Salida

*Para cualquier* código ISO 6346 no presente en el patio, un intento de registrar salida debe ser rechazado.

**Validates: Requirement 8**

### Property 17: Cálculo de Desviación Temporal

*Para cualquier* par de fechas (fecha_salida_estimada, fecha_salida_real), la desviación en días debe calcularse como:
```
desviacion_dias = (fecha_salida_real - fecha_salida_estimada).total_days()
```

**Validates: Requirement 8**

### Notas de Implementación de Propiedades

**Librería de Property-Based Testing**: [Hypothesis](https://hypothesis.readthedocs.io/) para Python

**Configuración de Tests**:
- Mínimo 100 iteraciones por propiedad (configurar `@given` con `max_examples=100`)
- Tag cada test con comentario: `# Feature: optimizador-patio-trl3, Property X: [descripción]`
- Estrategias personalizadas para generar:
  - Códigos ISO 6346 válidos
  - Ubicaciones válidas según configuración de patio
  - Estados de gemelo digital consistentes
  - Timestamps y fechas realistas

**Separación de Tests**:
- Property tests en `tests/properties/`
- Unit tests para casos específicos en `tests/unit/`
- Integration tests en `tests/integration/`
- Performance tests en `tests/performance/`

## Error Handling

### Estrategia General

El sistema implementa manejo de errores consistente en tres niveles:

1. **Validación de Entrada (Pydantic)**: Errores de formato detectados automáticamente → HTTP 422
2. **Validación de Negocio**: Reglas de dominio violadas → HTTP 400 con mensaje descriptivo
3. **Errores Internos**: Excepciones no controladas → HTTP 500 con ID de error para trazabilidad

### Códigos HTTP por Tipo de Error

| Código | Escenario | Ejemplo |
|--------|-----------|---------|
| 400 | Bad Request - Regla de negocio violada | Intentar TOMAR desde ubicación vacía |
| 404 | Not Found - Recurso no existe | Consultar ubicación no configurada |
| 409 | Conflict - Estado inconsistente | Registrar entrada de contenedor ya presente |
| 422 | Unprocessable Entity - Validación de formato | Código ISO 6346 con formato inválido |
| 500 | Internal Server Error | Fallo inesperado en OCR, corrupción de estado |
| 503 | Service Unavailable | Sistema OCR no disponible temporalmente |

### Formato de Respuesta de Error

```json
{
  "error": {
    "codigo": "UBICACION_VACIA",
    "mensaje": "No se puede ejecutar TOMAR: la ubicación B1-F2-B3-N4 está vacía",
    "timestamp": "2026-12-01T14:30:00-05:00",
    "request_id": "req_abc123xyz",
    "detalles": {
      "ubicacion": "B1-F2-B3-N4",
      "operacion": "TOMAR"
    }
  }
}
```

### Categorías de Errores del Dominio

#### Errores de Validación ISO 6346

```python
class ErrorValidacionISO(Exception):
    """Base para errores de código ISO 6346"""
    pass

class ErrorDigitoControl(ErrorValidacionISO):
    """Dígito de control no coincide con calculado"""
    pass

class ErrorFormatoISO(ErrorValidacionISO):
    """Formato no cumple estructura de 11 caracteres"""
    pass

class ErrorLecturaOCR(Exception):
    """OCR no pudo extraer código legible de imagen"""
    pass
```

#### Errores de Operaciones de Grúa

```python
class ErrorOperacionGrua(Exception):
    """Base para errores de ciclo grúa"""
    pass

class ErrorUbicacionVacia(ErrorOperacionGrua):
    """Intento de TOMAR desde ubicación vacía"""
    pass

class ErrorUbicacionOcupada(ErrorOperacionGrua):
    """Intento de DEJAR en ubicación ocupada"""
    pass

class ErrorUbicacionInvalida(ErrorOperacionGrua):
    """Ubicación no existe en configuración del patio"""
    pass
```

#### Errores de Gate

```python
class ErrorGate(Exception):
    """Base para errores de entrada/salida"""
    pass

class ErrorContenedorDuplicado(ErrorGate):
    """Intento de registrar entrada de contenedor ya presente"""
    pass

class ErrorContenedorNoEncontrado(ErrorGate):
    """Intento de registrar salida de contenedor no presente"""
    pass

class ErrorFechaInvalida(ErrorGate):
    """Fecha salida estimada anterior a fecha entrada"""
    pass
```

#### Errores de Optimizador

```python
class ErrorOptimizador(Exception):
    """Base para errores de cálculo de ubicación"""
    pass

class ErrorPatioLleno(ErrorOptimizador):
    """No hay ubicaciones disponibles"""
    pass

class ErrorRestriccionesVioladas(ErrorOptimizador):
    """Ubicación calculada viola restricciones físicas"""
    pass
```

### Logging de Errores

Todos los errores se registran con contexto completo:

```python
import logging
from datetime import datetime

logger = logging.getLogger("optimizador_patio")

def log_error(error: Exception, contexto: dict):
    """
    Registra error con contexto para debugging.
    
    Args:
        error: Excepción capturada
        contexto: Diccionario con información relevante
    """
    logger.error(
        f"[{datetime.now().isoformat()}] {error.__class__.__name__}: {str(error)}",
        extra={
            "contexto": contexto,
            "tipo_error": error.__class__.__name__,
            "timestamp": datetime.now().isoformat()
        },
        exc_info=True
    )
```

### Privacidad en Logs

**Cumplimiento Ley 29733**: Los logs NO deben contener:
- Nombres completos de operadores (usar `operador_id` numérico)
- Datos biométricos
- Imágenes de rostros
- Placas de vehículos sin anonimizar

**Ejemplo de log seguro**:
```python
# ✅ CORRECTO
logger.info(f"Evento TOMAR registrado por operador_id={operador_id}")

# ❌ INCORRECTO
logger.info(f"Evento TOMAR registrado por {nombre_operador} {apellido_operador}")
```

## Testing Strategy

### Enfoque Dual: Property Tests + Unit Tests

El sistema emplea testing complementario:

1. **Property-Based Tests**: Verifican propiedades universales con datos generados aleatoriamente (100+ iteraciones)
2. **Unit Tests**: Verifican casos específicos, edge cases y ejemplos concretos
3. **Integration Tests**: Verifican integración con OCR, sincronización UI, flujos completos
4. **Performance Tests**: Verifican latencia y throughput

### Configuración de Property-Based Testing

```python
# tests/properties/conftest.py

from hypothesis import given, settings, strategies as st
from typing import Tuple

# Estrategias personalizadas para el dominio

@st.composite
def codigo_iso_valido(draw) -> str:
    """Genera código ISO 6346 válido aleatorio"""
    letras_propietario = draw(st.text(
        alphabet=st.characters(whitelist_categories=('Lu',)),
        min_size=3,
        max_size=3
    ))
    letra_categoria = draw(st.sampled_from(['U', 'J', 'Z', 'R']))
    numero_serie = draw(st.integers(min_value=0, max_value=999999)).zfill(6)
    
    codigo_base = letras_propietario + letra_categoria + numero_serie
    digito_control = calcular_digito_control_iso6346(codigo_base)
    
    return codigo_base + str(digito_control)


@st.composite
def ubicacion_valida(draw, config_patio: dict) -> Tuple[str, int, int, int]:
    """Genera ubicación válida según configuración de patio"""
    bloque = draw(st.sampled_from(config_patio['bloques']))
    fila = draw(st.integers(min_value=1, max_value=config_patio['filas_max']))
    bahia = draw(st.integers(min_value=1, max_value=config_patio['bahias_max']))
    nivel = draw(st.integers(min_value=1, max_value=config_patio['niveles_max']))
    
    return (bloque, fila, bahia, nivel)


@st.composite
def estado_gemelo_valido(draw, num_contenedores: int = 10) -> dict:
    """Genera estado consistente de gemelo digital"""
    # Implementación completa en tests/properties/strategies.py
    pass


# Configuración global de Hypothesis
settings.register_profile("ci", max_examples=100, deadline=5000)
settings.register_profile("dev", max_examples=20, deadline=1000)
settings.load_profile("dev")  # Usar "ci" en CI/CD
```

### Ejemplo de Property Test

```python
# tests/properties/test_iso_parser.py

from hypothesis import given
import pytest
from backend.app.models import CodigoISO6346
from tests.properties.conftest import codigo_iso_valido

# Feature: optimizador-patio-trl3, Property 2: Round-Trip ISO 6346 Parser
@given(codigo_str=codigo_iso_valido())
def test_round_trip_iso_parser(codigo_str: str):
    """
    Property: Para cualquier código ISO válido, parse -> format -> parse
    debe producir objeto equivalente.
    """
    # Parse inicial
    objeto1 = CodigoISO6346.from_string(codigo_str)
    
    # Format a string
    codigo_formateado = objeto1.to_string()
    
    # Parse nuevamente
    objeto2 = CodigoISO6346.from_string(codigo_formateado)
    
    # Verificar equivalencia
    assert objeto1 == objeto2
    assert objeto1.codigo_propietario == objeto2.codigo_propietario
    assert objeto1.categoria_equipo == objeto2.categoria_equipo
    assert objeto1.numero_serie == objeto2.numero_serie
    assert objeto1.digito_control == objeto2.digito_control
```

### Cobertura de Testing por Componente

| Componente | Property Tests | Unit Tests | Integration Tests | Coverage Target |
|------------|----------------|------------|-------------------|-----------------|
| Parser ISO 6346 | ✅ Round-trip, validación | ✅ Casos edge | ❌ | ≥90% |
| Sistema Lectura ISO | ❌ (OCR externo) | ✅ Preprocesamiento | ✅ OCR end-to-end | ≥70% |
| Ciclo Grúa | ✅ Invariantes estado | ✅ Validaciones | ✅ Actualización gemelo | ≥85% |
| Gemelo Digital | ✅ Serialización, conteos | ✅ Consultas específicas | ✅ Sincronización UI | ≥80% |
| Optimizador | ❌ (heurística) | ✅ Casos conocidos | ✅ Restricciones físicas | ≥75% |
| Comparador | ✅ Fórmulas matemáticas | ✅ Simulaciones pequeñas | ❌ | ≥80% |
| Sistema Gate | ✅ Validaciones, cálculos | ✅ Flujos entrada/salida | ✅ Integración con gemelo | ≥85% |

### Datos Sintéticos para Testing

**Marcado Obligatorio**: Todo dato de prueba debe marcarse explícitamente:

```python
# tests/fixtures/datos_sinteticos.py

MARKER_SINTETICO = "DATOS_SINTETICOS"

@pytest.fixture
def contenedores_sinteticos():
    """
    Genera conjunto de contenedores sintéticos para testing.
    
    IMPORTANTE: Estos son DATOS_SINTETICOS para testing únicamente.
    """
    return [
        {
            "codigo_iso": "TESU1234560",  # DATOS_SINTETICOS
            "fecha_entrada": "2026-01-01T08:00:00-05:00",
            "fecha_salida_estimada": "2026-01-15T18:00:00-05:00",
            "tipo": "20DC",
            "_marcador": MARKER_SINTETICO
        },
        # ... más contenedores sintéticos
    ]
```

### Ejecución de Tests

```bash
# Ejecutar todos los tests
pytest

# Solo property tests
pytest tests/properties/ -v

# Solo unit tests
pytest tests/unit/ -v

# Con reporte de cobertura
pytest --cov=backend/app --cov-report=html

# Performance tests (excluidos por default)
pytest tests/performance/ -v --benchmark-only
```

### Métricas de Calidad

**Objetivos TRL 3**:
- Cobertura de código: ≥80% en módulos críticos
- Tiempo total de ejecución de tests: <60 segundos
- Tasa de éxito en CI/CD: 100%
- Property tests ejecutados: 17 propiedades × 100 iteraciones = 1700 casos generados

## Implementation and Priorities

### Fases de Desarrollo

#### Fase 1: Fundamentos (Semanas 1-2)
- Parser y validador de código ISO 6346
- Modelos Pydantic base
- API FastAPI skeleton con documentación OpenAPI
- Property tests para parsing y validación

**Entregables**:
- `/api/v1/iso/parsear` operacional
- `/api/v1/iso/formatear` operacional
- Property tests pasando (Propiedades 1-3)

#### Fase 2: Lectura ISO con OCR (Semanas 3-4)
- Integración con EasyOCR o PaddleOCR
- Preprocesamiento de imágenes con OpenCV
- Endpoint de lectura desde imagen
- Integration tests con imágenes sintéticas

**Entregables**:
- `/api/v1/iso/leer` operacional
- Precisión ≥85% en imágenes de buena calidad
- Tiempo de respuesta <3s

#### Fase 3: Gemelo Digital y Ciclo Grúa (Semanas 5-6)
- Estructura de datos del gemelo (estado en memoria)
- Endpoints de consulta y actualización
- Sistema de ciclo grúa (TOMAR/DEJAR)
- Serialización/deserialización a JSON
- Property tests para invariantes de estado

**Entregables**:
- `/api/v1/gemelo/*` endpoints operacionales
- `/api/v1/grua/tomar` y `/api/v1/grua/dejar` operacionales
- Property tests pasando (Propiedades 4-11)
- Latencia de actualización <500ms

#### Fase 4: Vistas Web (Semana 7)
- Vista 2D con Canvas/SVG
- Vista 3D con Three.js
- Polling cada 2s para sincronización
- Indicadores visuales de riesgo de remociones

**Entregables**:
- `/static/vista2d.html` funcional
- `/static/vista3d.html` funcional
- Sincronización con gemelo <2s

#### Fase 5: Optimizador y Comparador (Semanas 8-9)
- Heurística de optimización greedy
- Estrategia tradicional (baseline)
- Simulador de comparación
- Generador de reportes comparativos
- Property tests para restricciones

**Entregables**:
- `/api/v1/optimizador/calcular-ubicacion` operacional
- `/api/v1/optimizador/comparar-estrategias` operacional
- Demostración de mejora cuantificable
- Property tests pasando (Propiedades 12-13)

#### Fase 6: Sistema Gate y Métricas (Semana 10)
- Endpoints de entrada y salida
- Integración con optimizador para ubicación inicial
- Sistema de registro en evidencias/metricas.csv
- Validación completa de flujos
- Property tests para validaciones Gate

**Entregables**:
- `/api/v1/gate/*` endpoints operacionales
- evidencias/metricas.csv con formato validado
- Property tests pasando (Propiedades 14-17)

#### Fase 7: Validación y Documentación (Semanas 11-12)
- Ejecución de simulaciones a escala (100+ contenedores)
- Generación de reportes TRL 3 con gráficos
- Documentación de cumplimiento Ley 29733
- Verificación de todas las métricas requeridas
- Preparación de evidencias para PROCIENCIA

**Entregables**:
- Reporte consolidado TRL 3 en Markdown
- Evidencias completas en evidencias/
- Documentación de usuario
- Coverage ≥80% en módulos críticos

### Riesgos y Mitigaciones

| Riesgo | Probabilidad | Impacto | Mitigación |
|--------|-------------|---------|------------|
| Precisión de OCR <85% | Media | Alto | Evaluar múltiples librerías (EasyOCR, PaddleOCR, Tesseract), optimizar preprocesamiento |
| Latencia de actualización >500ms | Baja | Medio | Estado en memoria, optimizar serialización, considerar async |
| Optimizador no muestra mejora | Baja | Alto | Ajustar pesos de heurística, aumentar tamaño de muestra, documentar condiciones donde sí mejora |
| Requisitos de hardware para OCR | Media | Bajo | Documentar requisitos mínimos, considerar GPU opcional |
| Deadline 6/12/2026 | Baja | Crítico | Desarrollo incremental, priorización estricta, revisiones semanales |

### Dependencias Externas

```python
# requirements.txt (versiones específicas para TRL 3)

# Framework Web
fastapi==0.104.1
uvicorn[standard]==0.24.0
pydantic==2.5.0

# OCR y Procesamiento de Imagen
easyocr==1.7.0  # O paddleocr==2.7.0 (evaluar rendimiento)
opencv-python==4.8.1.78
pillow==10.1.0

# Testing
pytest==7.4.3
pytest-cov==4.1.0
hypothesis==6.92.1

# Utilidades
python-multipart==0.0.6  # Para upload de imágenes
python-dateutil==2.8.2

# Desarrollo
black==23.11.0  # Formateo de código
ruff==0.1.6  # Linting rápido
```

### Configuración del Proyecto

```yaml
# pyproject.toml

[tool.pytest.ini_options]
testpaths = ["tests"]
python_files = ["test_*.py"]
python_functions = ["test_*"]
markers = [
    "property: property-based tests con Hypothesis",
    "unit: unit tests tradicionales",
    "integration: integration tests con servicios externos",
    "performance: performance benchmarks",
    "synthetic_data: tests que usan datos sintéticos marcados"
]
filterwarnings = [
    "ignore::DeprecationWarning"
]

[tool.coverage.run]
source = ["backend/app"]
omit = [
    "*/tests/*",
    "*/venv/*",
    "*/__pycache__/*"
]

[tool.coverage.report]
exclude_lines = [
    "pragma: no cover",
    "def __repr__",
    "raise NotImplementedError",
    "if __name__ == .__main__.:",
    "if TYPE_CHECKING:",
]

[tool.black]
line-length = 100
target-version = ['py310']

[tool.ruff]
line-length = 100
select = ["E", "F", "W", "I", "N"]
```

## Reingeniería 0.2.0: sistema integrado

### Punto de partida

Antes de la versión 0.2.0 había dos prototipos sin relación entre sí:

| | Laboratorio del gemelo (0.1.0) | Prototipo funcional del sistema |
|---|---|---|
| Forma | Servicio FastAPI con interfaz propia | Un archivo HTML de 1,58 MB, sin servidor |
| Alcance | ISO 6346, ciclo Tomar–Dejar, gemelo, optimizador de ubicación, Gate, métricas | 15 módulos por rol, citas, plan de movimientos, percepción simulada, trazabilidad, 14 indicadores |
| Modelo de patio | Bloque–bahía–fila–nivel | Layout del depósito de demostración, posiciones `PA02C.2` |
| Cálculo | Python | JavaScript, en el navegador |
| Evidencia | `metricas.csv`, pruebas con pytest | Ninguna verificable fuera del navegador |

### Decisiones

1. **Un solo servicio.** FastAPI sirve el sistema en `/` y el laboratorio en `/laboratorio/`. No hay segundo proceso ni paso de compilación de la interfaz.
2. **Extender, no reemplazar.** Los módulos de `backend/app/` de la versión 0.1.0 no se renombran ni se eliminan. Los motores nuevos son módulos hermanos en la misma carpeta; no se crea una estructura paralela.
3. **Motores en dos lenguajes con paridad exacta.** La interfaz necesita los motores en JavaScript para simular el turno sin esperar al servidor. La evidencia TRL 3 necesita que el cálculo sea verificable con pytest. En lugar de elegir, se tienen los dos y se exige que den el mismo resultado.
4. **La semilla es del backend.** Sale del HTML y pasa a `backend/datos/semilla_sistema.json`. La interfaz la recibe como script (`/api/v1/sistema/semilla.js`).
5. **Los dos modelos de patio conviven.** Unificarlos obligaría a reescribir el laboratorio o el plan, y no cabe en el plazo. Se añade un puente de nomenclatura y se difiere la unificación a TRL 4.
6. **Sin dependencias nuevas.** `requirements.txt` y `render.yaml` no cambian. Node se usa solo en el equipo de desarrollo, para regenerar la referencia de paridad.

### Arquitectura

```mermaid
flowchart LR
    subgraph Navegador
        UI["Interfaz del sistema<br/>js/sistema · js/modulos"]
        MJS["Motores JavaScript<br/>js/motores"]
        LS[("localStorage<br/>estado del turno")]
        LAB["Interfaz del laboratorio<br/>/laboratorio/"]
    end
    subgraph Servidor["Servidor FastAPI (backend/app)"]
        API["api.py"]
        SIS["sistema.py<br/>semilla · turno · respaldo"]
        MPY["Motores Python<br/>dercas · citas · motor_plan<br/>percepcion · trazabilidad · kpis"]
        V1["Laboratorio 0.1.0<br/>iso6346 · patio · eventos<br/>optimizador · simulador · gate"]
        MET["metricas.py"]
    end
    SEM[("semilla_sistema.json")]
    CSV[("evidencias/metricas.csv")]
    UI --> MJS
    UI <--> LS
    UI -- "semilla.js, turno, verificar, respaldo" --> API
    LAB -- "gemelo, grúa, gate" --> API
    API --> SIS --> MPY
    API --> V1
    SIS --> SEM
    V1 --> MET --> CSV
```

### Estructura de archivos

| Ruta | Contenido |
|---|---|
| `backend/app/utiles.py` | Azar determinista, redondeo y formato equivalentes a los de JavaScript |
| `backend/app/dercas.py` | Nomenclatura, geometría del layout (`Trazado`) y puente con el laboratorio |
| `backend/app/citas.py` | Validación de citas y conflictos con el plan |
| `backend/app/motor_plan.py` | Plan de movimientos: `PatioPlan`, `Motor`, `comparar` |
| `backend/app/percepcion.py` | Percepción simulada |
| `backend/app/trazabilidad.py` | Registro encadenado, incidencias, sellos y matriz de controles |
| `backend/app/kpis.py` | 14 indicadores |
| `backend/app/sistema.py` | Semilla, turno completo y respaldo |
| `backend/datos/semilla_sistema.json` | Semilla (DATOS_SINTETICOS) |
| `frontend/index.html` | Página del sistema; carga los scripts en orden |
| `frontend/js/motores/` | Motores JavaScript y escritor de hojas de cálculo |
| `frontend/js/sistema/` | Núcleo (módulos, roles), estado, ingreso, operación en vivo e interfaz base |
| `frontend/js/modulos/` | Pantallas: operación, planificación, control, administración y servidor |
| `frontend/js/vendor/` | Three.js r147 y OrbitControls |
| `frontend/laboratorio/` | Interfaz de la versión 0.1.0 |
| `scripts/paridad_js.mjs` | Genera la referencia JavaScript |
| `tests/datos/paridad_js.json` | Referencia JavaScript |

### Cadena de cálculo del turno

`sistema.calcular_turno()` ejecuta cuatro pasos sobre la semilla. Cada uno recibe la salida del anterior.

1. **Plan** (`motor_plan.comparar`). Simula el día con la política tradicional y con la optimizada. La optimizada puntúa cada destino posible con un peso por remoción y un peso por metro recorrido; los pesos dependen del objetivo (servicio, costos o equilibrio). Devuelve el plan y sus indicadores.
2. **Percepción** (`percepcion.Motor.simular`). Recorre el plan optimizado sobre el patio *físico* de la semilla, que difiere del gemelo en casos sembrados a propósito. Decide cada lectura con el azar determinista y emite alertas cuando lo visto no coincide con el gemelo.
3. **Trazabilidad** (`trazabilidad.Motor.construir`). Convierte citas, movimientos, lecturas y alertas en eventos; los ordena por hora y los encadena. Abre y cierra incidencias y calcula la matriz de controles.
4. **Indicadores** (`kpis.Indicadores.calcular`). Calcula los 14 indicadores y su semáforo.

El turno base se calcula una vez y queda en memoria (`sistema.turno()`); tarda alrededor de 0,65 s.

### Registro encadenado

Cada evento tiene 17 campos. El hash de un evento es el SHA-256 de un texto canónico formado por su número de secuencia, el hash del evento anterior y sus campos firmados, en orden fijo. El primer evento usa un valor de génesis.

`verificar(registro)` recorre la lista, recalcula cada hash y devuelve si la cadena es íntegra y, si no, el número del primer evento que no coincide. Cambiar un campo firmado o quitar un evento rompe la cadena en ese punto.

El formato canónico es el mismo en los dos lenguajes. Por eso `POST /api/v1/trazabilidad/verificar` puede comprobar en el servidor una cadena que se generó en el navegador durante la operación en vivo.

Es una cadena de hashes sin firma ni tercero de confianza: detecta alteraciones parciales, pero quien controle el registro completo puede recalcularlo entero. Anclar los sellos horarios fuera del sistema queda para TRL 4.

### Paridad Python–JavaScript

Para que los dos lenguajes den exactamente lo mismo se fijaron estas reglas:

| Asunto | Regla |
|---|---|
| Azar | `azar(clave)`: hash FNV-1a de la clave más una mezcla de 32 bits. No se usa `random` ni `Math.random` |
| Redondeo | `redondear(x, n)` = piso(x·10ⁿ + 0,5) / 10ⁿ, como `Math.round`. `a_fijo` reproduce `toFixed` |
| Sumas | Mismo orden de suma en coma flotante; no se usa `math.fsum` |
| Ordenamientos | Estables y con las mismas claves |
| Texto | Mismos literales, incluido el texto de los valores nulos en los mensajes |

Flujo de trabajo: se cambia el motor en los dos lenguajes, se ejecuta `node scripts/paridad_js.mjs` y luego `pytest`. Si solo se cambia uno, las pruebas `test_paridad_con_javascript` fallan.

### Puente entre los dos modelos de patio

| Sistema integrado | Laboratorio |
|---|---|
| Bloque (`PA`) | `bloque` |
| Fila (`02`) | `bahia` |
| Columna (`C` = tercera) | `fila` |
| Nivel (`.2`) | `nivel` |

`dercas.a_ubicacion` y `dercas.desde_ubicacion` hacen la conversión. Es solo de nomenclatura: los inventarios de los dos modelos son independientes.

### Endpoints nuevos

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/api/v1/sistema/semilla` | Semilla en JSON |
| GET | `/api/v1/sistema/semilla.js` | Semilla como script (`window.SEMILLA_SISTEMA`) |
| GET | `/api/v1/sistema/turno` | Resumen del turno, mejoras y tiempos de cálculo |
| POST / GET | `/api/v1/sistema/respaldo` | Guarda o devuelve el estado de la interfaz con checksum; límite de 8 MB, en memoria |
| GET | `/api/v1/dercas/{codigo}` | Posición descompuesta, coordenadas y ubicación del laboratorio; 400 si el formato es inválido |
| POST | `/api/v1/citas/validar` | `{valida, errores}` |
| POST | `/api/v1/plan/comparar` | Indicadores de las dos políticas; el plan completo es opcional |
| GET | `/api/v1/percepcion/turno` | Indicadores, alertas y una muestra de lecturas |
| GET | `/api/v1/trazabilidad/turno` | Indicadores, incidencias, sellos y matriz de controles |
| GET | `/api/v1/trazabilidad/contenedor/{codigo}` | Historia de un contenedor; 400 o 404 |
| POST | `/api/v1/trazabilidad/verificar` | `{integra, eventos, primer_evento_alterado, ultimo_hash}` |
| GET | `/api/v1/kpis/turno` | 14 indicadores |

### Interfaz

- **Núcleo** (`nucleo.js`): lista de módulos, roles y permisos por nivel (ver, editar, aprobar).
- **Estado** (`estado.js`): un objeto `ST` guardado en `localStorage`. `migrar()` añade el módulo "Servidor y laboratorio" a estados guardados por versiones anteriores.
- **Operación en vivo** (`operacion.js`): avanza el reloj y ejecuta el plan paso a paso; genera eventos encadenados con la misma función que el motor de trazabilidad.
- **Módulo "Servidor y laboratorio"** (`modulos/servidor.js`): compara 49 cifras del turno calculado en el servidor con el calculado en el navegador, verifica la cadena en el servidor, guarda y restaura el respaldo, incrusta el laboratorio y muestra `metricas.csv`.

### Propiedades de corrección nuevas

Continúan la numeración de las propiedades 1 a 17.

| # | Propiedad | Prueba |
|---|---|---|
| 18 | Round-trip de la posición: parsear y formatear devuelve la cadena original | `tests/test_dercas.py` (hypothesis) |
| 19 | Round-trip del puente: de posición a ubicación del laboratorio y de vuelta | `tests/test_dercas.py` (hypothesis) |
| 20 | Cualquier cambio en un campo firmado de un evento se detecta exactamente en ese evento | `tests/test_trazabilidad.py` (hypothesis) |
| 21 | Los motores Python y JavaScript dan el mismo resultado sobre la semilla | `test_paridad_con_javascript` en cinco archivos |
| 22 | El turno es reproducible: dos corridas dan el mismo hash final | `tests/test_sistema.py` |
| 23 | Sin discrepancias entre patio físico y gemelo no hay alertas de inventario | `tests/test_percepcion.py` |

### Límites conocidos

- El ingreso se comprueba en el navegador y la API no pide credenciales.
- El respaldo vive en la memoria del servidor.
- El plan se evaluó con un solo escenario sembrado.
- El sistema integrado guarda placas y nombres ficticios completos (criterios 9.3, 9.5 y 9.6, diferidos a TRL 4).
- "Face ID" y fatiga son eventos de guion rotulados como simulados.

## Conclusion

Este diseño proporciona una arquitectura completa para el Optimizador de Patio TRL 3, con:

✅ **Componentes modulares** separados por responsabilidad
✅ **Validación automática** con Pydantic en todos los endpoints
✅ **Property-based testing** para garantías formales de corrección
✅ **Estrategia de optimización** verificable contra baseline tradicional
✅ **Cumplimiento legal** (Ley 29733) por diseño
✅ **Trazabilidad completa** de métricas en evidencias/metricas.csv
✅ **Documentación automática** con OpenAPI

El sistema está diseñado para demostrar viabilidad técnica (TRL 3) antes del 6 de diciembre de 2026, con arquitectura que facilita evolución futura hacia sistemas productivos (TRL 7-9).
