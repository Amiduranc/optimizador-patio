// Autenticación, sesión, permisos por rol y log de accesos
const AUTH = {
  login(usuario, clave) {
    const u = ST.usuarios.find(x => x.usuario === usuario.trim().toLowerCase());
    const reg = (r) => { ST.accesos.unshift({ t: ST.T, hora: hhmmss(ST.T), real: new Date().toLocaleString('es-PE'), usuario: usuario, nombre: u ? u.nombre : '—', rol: u ? ST.roles[u.rol].nombre : '—', evento: 'Inicio de sesión', resultado: r, ip: '10.0.0.' + (10 + (u ? u.id : 99)) }); };
    if (!u) { reg('Usuario no existe'); guardar(); return [false, 'Usuario o contraseña incorrectos.']; }
    if (u.estado !== 'Activo') { reg('Usuario inactivo'); guardar(); return [false, 'El usuario está desactivado. Contacte al administrador.']; }
    if (u.clave !== clave) { reg('Contraseña incorrecta'); guardar(); return [false, 'Usuario o contraseña incorrectos.']; }
    u.ultimo_acceso = new Date().toLocaleString('es-PE'); ST.sesion = { usuario: u.usuario, desde: ST.T }; reg('Exitoso');
    if (u.rol === 'GRUERO' && u.equipo) evento('ACCESO_OPERADOR', `${u.nombre} · ${u.equipo}`, 'Grúero', 'Grúa', `Inicio de sesión en la cabina de ${u.equipo}; Face ID simulado (sin cámara ni biometría).`, { equipo: u.equipo });
    guardar(); emitir('sesion'); return [true, null];
  },
  logout() { const u = usuarioActual(); if (u) ST.accesos.unshift({ t: ST.T, hora: hhmmss(ST.T), real: new Date().toLocaleString('es-PE'), usuario: u.usuario, nombre: u.nombre, rol: ST.roles[u.rol].nombre, evento: 'Cierre de sesión', resultado: 'Exitoso', ip: '10.0.0.' + (10 + u.id) });
    ST.sesion = null; guardar(); emitir('sesion'); },
};
function usuarioActual() { return ST && ST.sesion ? ST.usuarios.find(u => u.usuario === ST.sesion.usuario) : null; }
function rolActual() { const u = usuarioActual(); return u ? u.rol : null; }
function nivel(modulo) { const r = rolActual(); return r ? NIVEL[ST.roles[r].permisos[modulo] ?? null] || 0 : 0; }
const puede = (modulo, req = 'ver') => nivel(modulo) >= NIVEL[req];
function modulosVisibles() { return Object.keys(MODULOS).filter(m => puede(m)); }
// quién está operando manualmente: lo que hace el usuario conectado no lo simula el sistema
const manualEquipo = cod => { const u = usuarioActual(); return !!u && u.rol === 'GRUERO' && u.equipo === cod; };
const gateManual = () => rolActual() === 'CHECKER';
const rolManual = r => rolActual() === r;
const usuariosDeRol = r => ST.usuarios.filter(u => u.rol === r && u.estado === 'Activo');
