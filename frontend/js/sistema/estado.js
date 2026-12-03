// Estado del sistema: datos iniciales, persistencia local, registro encadenado (SHA-256), auditoría y avisos
// Los datos iniciales (DATOS_SINTETICOS) los entrega el backend: GET /api/v1/sistema/semilla(.js)
const SEED = window.SEMILLA_SISTEMA;
const BL = Object.fromEntries(SEED.deposito.bloques.map(b => [b.codigo, b]));
const NAV = () => Object.fromEntries(ST.cat.navieras.map(n => [n.codigo, n]));
let ST = null;
const CLAVE_LS = 'optimizador_patio_sistema_v1';
const OYENTES = [];
const emitir = (tipo, d) => OYENTES.forEach(f => { try { f(tipo, d); } catch (e) { console.error(e); } });

function rumasDe(lista) { const R = {}; for (const c of lista.slice().sort((a, b) => a.ruma < b.ruma ? -1 : a.ruma > b.ruma ? 1 : a.nivel - b.nivel)) (R[c.ruma] = R[c.ruma] || []).push(limpio(c)); return R; }
function limpio(c) { const o = { contenedor: c.contenedor, naviera: c.naviera, tipo_iso: c.tipo_iso, condicion: c.condicion, fecha_ingreso: c.fecha_ingreso }; if (c.desalineado) o.desalineado = c.desalineado; return o; }

function estadoInicial() {
  const S = SEED, gr = Object.fromEntries(S.escenario.asignacion.map(a => [a.equipo, a.gruero]));
  const transp = [...new Set(S.citas.citas.filter(c => c.transportista).map(c => c.transportista))].sort();
  const usuarios = [
    ['admin', 'A. Ríos', 'ADMIN', 'sistemas@deposito-demo.example'], ['rcastillo', 'R. Castillo', 'GERENTE', 'gerencia@deposito-demo.example'], ['jvaldiviezo', 'J. Valdiviezo', 'JEFE', 'patio@deposito-demo.example'],
    ['mruiz', 'M. Ruiz', 'PLANNER', 'planner@deposito-demo.example'], ['lramos', 'L. Ramos', 'CHECKER', 'gate@deposito-demo.example'], ['ezapata', 'E. Zapata', 'SSOMA', 'ssoma@deposito-demo.example'],
    ...S.escenario.asignacion.map((a, i) => [`gruero${p2(i + 1)}`, a.gruero.split('· ')[1], 'GRUERO', '', { equipo: a.equipo }]),
    ['bnunura', 'B. Nunura', 'GRUERO', '', { equipo: null }],
    ...transp.map((t, i) => [`transp${p2(i + 1)}`, t, 'TRANSPORTISTA', `citas@${t.split(' ')[0].toLowerCase()}.example`, { empresa: t }]),
  ].map(([u, n, r, e, x], i) => ({ id: i + 1, usuario: u, nombre: n, rol: r, email: e, estado: 'Activo', clave: 'demo', ultimo_acceso: null, creado: '2026-11-07', ...(x || {}) }));
  const plan = S.plan.optimizado.plan.map(p => ({ cita: p.cita, equipo: p.equipo, inicio: p.inicio, fin: p.fin, estado: p.estado === 'PLANIFICADA' ? 'Pendiente' : 'No atendida', movs_plan: p.movs, remociones: p.remociones }));
  const citas = S.citas.citas.map(c => ({ ...c, estado: 'Programada', t_llegada: null, t_gate_in: null, t_gate_out: null, origen: c.clase === 'EXTERNA' ? 'Portal transportista' : 'Planner' }));
  const equipos = S.catalogos.equipos.map(e => { const tipo = e.codigo.startsWith('RS') ? 'RS' : 'EH', ini = S.escenario.inicio_equipos[e.codigo];
    return { codigo: e.codigo, tipo, nombre: e.tipo, estado: e.estado, pool: tipo === 'RS' ? 'LLENOS' : 'VACIOS', gruero: gr[e.codigo] ? gr[e.codigo].split('· ')[1] : null, inicio: ini || 'PB03A',
      pos: null, tarea: null, pasos: [], fase: 'Libre', face: false, horas: 0 }; });
  return {
    version: 1, T: 6 * 60 + 40, vel: 10, play: false, sesion: null,
    usuarios, roles: JSON.parse(JSON.stringify(ROLES_BASE)), accesos: [], auditoria: [],
    dep: JSON.parse(JSON.stringify(S.deposito)), cat: JSON.parse(JSON.stringify(S.catalogos)), ventanas: S.citas.ventanas.slice(), cupo: S.citas.cupo_por_ventana,
    sis: rumasDe(S.gemelo.contenedores), fis: rumasDe(S.fisico.contenedores),
    citas, plan: { estado: 'Aprobado', version: 1, generado: '06:30 · M. Ruiz', aprobado: '06:45 · J. Valdiviezo', parametros: { ...S.parametros }, items: plan,
      comparacion: { tradicional: S.plan.tradicional.kpi, optimizado: S.plan.optimizado.kpi } },
    equipos, movs: [], lecturas: 0, verificados: {}, con_dif: {}, ult_lectura: {}, incidencias: [], registro: [], avisos: [], gate_manual: false, seq_cita: S.citas.citas.length,
    simulado_desde: Date.now(),
  };
}

// ---------------- registro encadenado ----------------
function evento(tipo, actor, rol, canal, detalle, o = {}) {
  const R = ST.registro, prev = R.length ? R[R.length - 1].hash : Trazabilidad.GENESIS;
  const e = { seq: R.length + 1, t: Math.round(ST.T * 1000) / 1000, fecha: FECHA, hora: hhmmss(ST.T), tipo, contenedor: o.contenedor || null, cita: o.cita || null, actor, rol, equipo: o.equipo || null,
    canal, detalle, desde: o.desde || null, hacia: o.hacia || null, evidencias: o.evidencias || [], hash_prev: prev };
  e.hash = Trazabilidad.sha256(Trazabilidad.canonico(e)); R.push(e); emitir('evento', e); return e;
}
function auditar(modulo, accion, antes = null, despues = null) {
  const u = ST.sesion ? usuarioActual() : null;
  ST.auditoria.push({ t: ST.T, hora: hhmmss(ST.T), usuario: u ? u.nombre : 'Sistema', rol: u ? ST.roles[u.rol].nombre : 'Sistema', modulo, accion, antes, despues });
  guardar();
}
function aviso(texto, nivel = 'info', para = null) { ST.avisos.unshift({ t: ST.T, hora: hhmm(ST.T), texto, nivel, para, leido: false }); if (ST.avisos.length > 200) ST.avisos.length = 200; emitir('aviso'); }

// ---------------- persistencia ----------------
let GUARDAR_H = null;
function guardar() { clearTimeout(GUARDAR_H); GUARDAR_H = setTimeout(() => { try { localStorage.setItem(CLAVE_LS, JSON.stringify(ST)); } catch (e) { /* almacenamiento no disponible: el sistema sigue en memoria */ } }, 600); }
function cargar() {
  try { const s = localStorage.getItem(CLAVE_LS); if (s) { const o = JSON.parse(s); if (o && o.version === 1) { ST = o; migrar(ST); return true; } } } catch (e) { }
  ST = estadoInicial(); return false;
}
// estados guardados antes de la fusión: se les agrega el permiso del módulo «Servidor y laboratorio»
function migrar(st) { if (st.fusion) return; st.fusion = 1; for (const r in ROLES_BASE) { const p = ROLES_BASE[r].permisos.servidor; if (p && st.roles[r] && !('servidor' in st.roles[r].permisos)) st.roles[r].permisos.servidor = p; } }
function reiniciarDemo() { try { localStorage.removeItem(CLAVE_LS); } catch (e) { } ST = estadoInicial(); OP.init(); emitir('reinicio'); }

// ---------------- consultas sobre el gemelo ----------------
function ubicar(rumas, cid) { for (const r in rumas) { const i = rumas[r].findIndex(c => c.contenedor === cid); if (i >= 0) return { ruma: r, nivel: i + 1, pos: `${r}.${i + 1}`, c: rumas[r][i] }; } return null; }
function contenedoresDe(rumas) { const L = []; for (const r of Object.keys(rumas).sort()) rumas[r].forEach((c, i) => L.push({ ...c, ruma: r, nivel: i + 1, posicion: `${r}.${i + 1}` })); return L; }
function capacidad() { return ST.dep.bloques.reduce((s, b) => s + b.filas * b.columnas.length * b.niveles_max, 0); }
function ocupadas(rumas = ST.sis) { return Object.values(rumas).reduce((s, p) => s + p.length, 0); }
const centroR = r => { const b = ST.dep.bloques.find(x => x.codigo === r.slice(0, 2)); return Geometria.centroRuma(b, +r.slice(2, 4), r[4]); };
