// Optimizador de Patio · Sistema (prototipo funcional) — utilidades, roles, módulos y permisos
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
const p2 = (n, w = 2) => String(n).padStart(w, '0');
const hhmm = t => { t = Math.max(0, Math.round(t)); return `${p2(Math.floor(t / 60) % 24)}:${p2(t % 60)}`; };
const hhmmss = t => { const s = Math.max(0, Math.floor(t * 60 + .5)); return `${p2(Math.floor(s / 3600) % 24)}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; };
const minDe = hm => { const [h, m] = String(hm).split(':'); return +h * 60 + +m; };
const fmtN = (n, d = 0) => Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });
const F = c => c ? ISO6346.formatear(c) : '—';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FECHA = '2026-12-02';
function azar(clave) { let h = 0x811C9DC5; for (let i = 0; i < clave.length; i++) { h ^= clave.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  let a = (h + 0x6D2B79F5) >>> 0, t = Math.imul(a ^ (a >>> 15), 1 | a) >>> 0; t = (((t + (Math.imul(t ^ (t >>> 7), 61 | t) >>> 0)) >>> 0) ^ t) >>> 0; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

// ---------------- módulos del sistema ----------------
const MODULOS = {
  torre: { nombre: 'Torre de control', icono: '◉', grupo: 'Operación' },
  inventario: { nombre: 'Inventario y gemelo', icono: '▦', grupo: 'Operación' },
  citas: { nombre: 'Citas', icono: '📅', grupo: 'Planificación' },
  plan: { nombre: 'Plan de movimientos', icono: '⇄', grupo: 'Planificación' },
  equipos: { nombre: 'Equipos y grúeros', icono: '🏗', grupo: 'Operación' },
  gate: { nombre: 'Gate', icono: '⛩', grupo: 'Operación' },
  cabina: { nombre: 'Terminal de cabina', icono: '🎛', grupo: 'Operación' },
  incidencias: { nombre: 'Incidencias', icono: '⚠', grupo: 'Control' },
  trazabilidad: { nombre: 'Trazabilidad', icono: '⛓', grupo: 'Control' },
  reportes: { nombre: 'Reportes y KPI', icono: '📊', grupo: 'Control' },
  portal: { nombre: 'Mis citas', icono: '🚚', grupo: 'Portal' },
  layout: { nombre: 'Depósito y layout', icono: '🗺', grupo: 'Administración' },
  maestros: { nombre: 'Maestros', icono: '📚', grupo: 'Administración' },
  usuarios: { nombre: 'Usuarios y accesos', icono: '👥', grupo: 'Administración' },
  auditoria: { nombre: 'Auditoría', icono: '🔎', grupo: 'Administración' },
  servidor: { nombre: 'Servidor y laboratorio', icono: '🧪', grupo: 'Laboratorio TRL 3' },
};
// niveles: null (sin acceso) · 'ver' · 'editar' · 'aprobar' (incluye editar)
const ROLES_BASE = {
  ADMIN: { nombre: 'Administrador del sistema', inicio: 'usuarios', permisos: { torre: 'ver', inventario: 'ver', citas: 'ver', plan: 'ver', equipos: 'editar', gate: 'ver', incidencias: 'ver', trazabilidad: 'ver', reportes: 'ver', layout: 'aprobar', maestros: 'editar', usuarios: 'aprobar', auditoria: 'ver', servidor: 'editar' } },
  GERENTE: { nombre: 'Gerente de operaciones', inicio: 'reportes', permisos: { torre: 'ver', inventario: 'ver', citas: 'ver', plan: 'aprobar', equipos: 'ver', incidencias: 'ver', trazabilidad: 'ver', reportes: 'aprobar', layout: 'ver', auditoria: 'ver', servidor: 'ver' } },
  JEFE: { nombre: 'Jefe de patio', inicio: 'torre', permisos: { torre: 'editar', inventario: 'editar', citas: 'ver', plan: 'aprobar', equipos: 'editar', gate: 'ver', incidencias: 'editar', trazabilidad: 'ver', reportes: 'ver', layout: 'editar', servidor: 'editar' } },
  PLANNER: { nombre: 'Planner', inicio: 'plan', permisos: { torre: 'ver', inventario: 'ver', citas: 'editar', plan: 'editar', equipos: 'ver', incidencias: 'editar', trazabilidad: 'ver', reportes: 'ver', servidor: 'ver' } },
  CHECKER: { nombre: 'Checker de gate', inicio: 'gate', permisos: { gate: 'editar', citas: 'ver', inventario: 'ver', incidencias: 'editar', trazabilidad: 'ver' } },
  GRUERO: { nombre: 'Grúero (operador de grúa)', inicio: 'cabina', permisos: { cabina: 'editar' } },
  SSOMA: { nombre: 'Supervisor SSOMA y seguridad', inicio: 'incidencias', permisos: { torre: 'ver', incidencias: 'editar', trazabilidad: 'ver', equipos: 'ver', reportes: 'ver', servidor: 'ver' } },
  TRANSPORTISTA: { nombre: 'Transportista (portal)', inicio: 'portal', permisos: { portal: 'editar' } },
};
const NIVEL = { null: 0, ver: 1, editar: 2, aprobar: 3 };

// responsables por tipo de incidencia (rol que la atiende) y tiempo de respuesta simulado (min)
const RESPUESTA = {
  DISCREPANCIA_UBICACION: ['PLANNER', 22, 'Resuelta', 'Posición validada con la foto de la grúa; registro del gemelo corregido.'],
  NO_REGISTRADO: ['CHECKER', 35, 'Resuelta', 'Ingreso regularizado con su EIR: el contenedor llegó sin cita digitada.'],
  FALTANTE: ['SSOMA', null, 'En investigación', 'Revisión de CCTV y de salidas de gate; reporte BASC abierto.'],
  MAL_ALINEADO: ['JEFE', 40, 'Resuelta', 'Contenedor reacomodado en eje; ruma liberada para operar.'],
  TOMAR_RECHAZADO: ['SISTEMA', .7, 'Resuelta', 'Gemelo corregido automáticamente con la posición vista por las cámaras.'],
  DESTINO_OCUPADO: ['SISTEMA', 1, 'Resuelta', 'Contenedor intruso registrado; el ingreso se dejó encima y el inventario quedó actualizado.'],
  FATIGA: ['SSOMA', 6, 'Resuelta', 'Pausa activa de 15 minutos y relevo del operador.'],
  ZONA_PEATONAL: ['SSOMA', 10, 'Resuelta', 'Recorrido reconvenido; se refuerza señalización.'],
  RESTRICCION: ['PLANNER', 30, 'Programada', 'Traslado a M&R incluido en las citas internas.'],
  FALLA_ACOPLE: ['JEFE', 18, 'Resuelta', 'Mantenimiento revisó el twistlock; equipo liberado tras prueba de giro.'],
  PUERTA_ABIERTA: ['JEFE', 12, 'Resuelta', 'Puerta cerrada y precinto de control colocado.'],
  DANO_VISIBLE: ['PLANNER', 25, 'Programada', 'Contenedor marcado para inspección IICL y traslado a M&R.'],
  CONTENEDOR_EXTRA: ['PLANNER', 20, 'Resuelta', 'Contenedor identificado y registrado en el gemelo.'],
  NO_ENCUENTRA: ['JEFE', 25, 'Resuelta', 'Contenedor ubicado con apoyo de la torre de control.'],
  PROBLEMA_PATIO: ['JEFE', 30, 'Resuelta', 'Área despejada y señalizada.'],
  OTRO: ['JEFE', 30, 'Resuelta', 'Atendido por el jefe de patio.'],
};
const NOMBRE_INC = { DISCREPANCIA_UBICACION: 'Ubicación no coincide', NO_REGISTRADO: 'Contenedor no registrado', FALTANTE: 'Faltante (posible robo)', MAL_ALINEADO: 'Contenedor mal alineado',
  TOMAR_RECHAZADO: 'Tomar bloqueado', DESTINO_OCUPADO: 'Destino ocupado', FATIGA: 'Somnolencia del operador', ZONA_PEATONAL: 'Ingreso a zona peatonal', RESTRICCION: 'Restricción operativa',
  FALLA_ACOPLE: 'Falla de acoplamiento', PUERTA_ABIERTA: 'Puerta del contenedor abierta', DANO_VISIBLE: 'Daño visible', CONTENEDOR_EXTRA: 'Contenedor extra', NO_ENCUENTRA: 'No se encuentra el contenedor',
  PROBLEMA_PATIO: 'Problema en patio', OTRO: 'Otro' };
const PRIORIDAD_INC = { FALTANTE: 'Alta', FATIGA: 'Alta', DANO_VISIBLE: 'Baja', RESTRICCION: 'Baja' };
const CATALOGO_CABINA = ['CONTENEDOR_EXTRA', 'NO_ENCUENTRA', 'FALLA_ACOPLE', 'PUERTA_ABIERTA', 'DANO_VISIBLE', 'PROBLEMA_PATIO', 'OTRO'];
const ESTADO_CITA_COLOR = { 'Programada': '#8aa0ad', 'Registrada': '#8aa0ad', 'En cola de gate': '#f2c230', 'En patio': '#22d3ee', 'En atención': '#22d3ee', 'Lista para salida': '#c084fc', 'Atendida': '#2fd12a', 'Despachada': '#2fd12a', 'Cancelada': '#56636b', 'No atendida': '#ff5a4a', 'Rechazada en gate': '#ff5a4a' };
