// Interfaz: login, marco (barra superior, menú por rol, reloj de simulación, avisos), router y componentes comunes
const UI = (() => {
  const VISTAS = {};       // modulo -> { render(el), refrescar?(el, tipo) }
  let actual = null, sub = {};
  function registrar(m, def) { VISTAS[m] = def; }

  // ---------- componentes ----------
  function tabla(cols, filas, o = {}) {   // cols: [[titulo, fn(row)->html, clase?]]
    const id = 't' + Math.random().toString(36).slice(2, 8);
    return `<div class="tw" id="${id}"><table class="tb"><thead><tr>${cols.map(c => `<th class="${c[2] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${filas.length ? filas.map((r, i) => `<tr ${o.click ? `data-i="${i}" class="clk ${o.sel && o.sel(r) ? 'sel' : ''}"` : ''}>${cols.map(c => `<td class="${c[2] || ''}">${c[1](r)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="vacio">${o.vacio || 'Sin registros'}</td></tr>`}</tbody></table></div>`;
  }
  function enlazarTabla(cont, filas, fn) { cont.querySelectorAll('tr.clk').forEach(tr => tr.onclick = () => fn(filas[+tr.dataset.i], tr)); }
  const chip = (txt, color) => `<span class="chip" style="--c:${color || '#8aa0ad'}">${esc(txt)}</span>`;
  const estadoCita = e => chip(e, ESTADO_CITA_COLOR[e] || '#8aa0ad');
  const btn = (txt, act, o = {}) => `<button class="b ${o.cls || ''}" data-act="${act}" ${o.dis ? 'disabled' : ''} ${o.title ? `title="${esc(o.title)}"` : ''}>${txt}</button>`;
  const kpi = (l, v, s = '', c = '') => `<div class="kp"><div class="kl">${l}</div><div class="kv" style="${c ? 'color:' + c : ''}">${v}</div>${s ? `<div class="ks">${s}</div>` : ''}</div>`;
  function modal(titulo, cuerpo, botones = [['Cerrar', null]], ancho = 560) {
    cerrarModal(); const d = document.createElement('div'); d.id = 'modal'; d.innerHTML = `<div class="mo" style="width:${ancho}px"><div class="mh"><b>${titulo}</b><span class="mx">✕</span></div><div class="mb">${cuerpo}</div><div class="mf">${botones.map((b, i) => `<button class="b ${b[2] || (i === botones.length - 1 && b[1] ? 'pri' : '')}" data-i="${i}">${b[0]}</button>`).join('')}</div></div>`;
    document.body.appendChild(d); d.querySelector('.mx').onclick = cerrarModal; d.onclick = e => { if (e.target === d) cerrarModal(); };
    d.querySelectorAll('.mf button').forEach(b => b.onclick = () => { const f = botones[+b.dataset.i][1]; if (!f) return cerrarModal(); const r = f(d); if (r !== false) cerrarModal(); });
    const pri = d.querySelector('input,select,textarea'); if (pri) setTimeout(() => pri.focus(), 30); return d;
  }
  function cerrarModal() { const m = $('#modal'); if (m) m.remove(); }
  function toast(t, nivel = 'ok') { const d = document.createElement('div'); d.className = 'toast ' + nivel; d.innerHTML = t; $('#toasts').appendChild(d); setTimeout(() => d.classList.add('fuera'), 3800); setTimeout(() => d.remove(), 4400); }
  const campo = (l, html, ancho = '') => `<label class="cp ${ancho}"><span>${l}</span>${html}</label>`;
  const inp = (id, v = '', o = '') => `<input id="${id}" value="${esc(v)}" ${o}>`;
  const sel = (id, ops, v = '') => `<select id="${id}">${ops.map(o => Array.isArray(o) ? `<option value="${esc(o[0])}" ${String(o[0]) === String(v) ? 'selected' : ''}>${esc(o[1])}</option>` : `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  const val = (root, id) => (root.querySelector('#' + id) || {}).value;
  function confirmar(texto, fn, si = 'Confirmar') { modal('Confirmar', `<p>${texto}</p>`, [['Cancelar', null], [si, () => fn()]], 440); }

  // ---------- mapa 2D del patio ----------
  function mapa(cv, o = {}) {
    const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = Math.max(10, r.width * d); cv.height = Math.max(10, r.height * d);
    const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); const W = r.width, H = r.height, E = { x0: 6, x1: 260, z0: -42, z1: 116 };
    const s = Math.min(W / (E.x1 - E.x0), H / (E.z1 - E.z0)), ox = (W - (E.x1 - E.x0) * s) / 2, oz = (H - (E.z1 - E.z0) * s) / 2, X = v => ox + (v - E.x0) * s, Z = v => oz + (v - E.z0) * s;
    g.fillStyle = '#0b141a'; g.fillRect(0, 0, W, H);
    ST.dep.zonas.forEach(z => { g.fillStyle = z.color + '16'; g.strokeStyle = z.color + '55'; g.fillRect(X(z.x), Z(z.z), z.w * s, z.d * s); g.strokeRect(X(z.x), Z(z.z), z.w * s, z.d * s);
      g.fillStyle = z.color; g.font = `600 ${Math.max(9, 3.3 * s)}px Montserrat`; g.fillText(z.nombre, X(z.x) + 3, Z(z.z) + 3.8 * s + 2); });
    const rumas = o.rumas || ST.sis, hl = o.resaltar || {}, hits = [];
    ST.dep.bloques.forEach(b => { for (let f = 1; f <= b.filas; f++) b.columnas.forEach(col => { const k = b.codigo + p2(f) + col, c = Geometria.centroRuma(b, f, col), h = (rumas[k] || []).length, u = h / b.niveles_max;
      const x = X(c.x - b.largo_slot / 2), z = Z(c.z - b.ancho_slot / 2), w = b.largo_slot * s, hh = b.ancho_slot * s;
      g.fillStyle = hl[k] || (h ? `rgb(${Math.round(lerp(38, 40, u))},${Math.round(lerp(66, 190, u))},${Math.round(lerp(58, 40, u))})` : '#152029'); g.fillRect(x, z, w - .6, hh - .4); hits.push([x, z, w, hh, k]); });
      const e = Geometria.extension(b); g.fillStyle = '#c9d6de'; g.font = `700 ${Math.max(11, 4.4 * s)}px "Saira Condensed"`; g.textAlign = 'right'; g.fillText(b.codigo, X(e.x0) - 4, Z(e.z0) + 4.4 * s); g.textAlign = 'left'; });
    if (o.equipos !== false) for (const eq of ST.equipos) { if (eq.estado !== 'Operativo' || !eq.pos) continue; const [x, z] = OP.posEn(eq);
      g.fillStyle = eq.tipo === 'RS' ? '#ff9a4d' : '#22d3ee'; g.beginPath(); g.arc(X(x), Z(z), Math.max(5, 2.2 * s), 0, 7); g.fill(); g.strokeStyle = '#0b141a'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#fff'; g.font = `700 ${Math.max(10, 3.2 * s)}px Montserrat`; g.fillText(eq.codigo + (eq.carga ? ' ▣' : ''), X(x) + 7, Z(z) - 6); }
    if (o.camiones !== false) { const cola = ST.citas.filter(c => c.estado === 'En cola de gate').length, z = ST.dep.zonas.find(z => z.tipo === 'gate');
      if (z && cola) { g.fillStyle = '#f2c230'; g.font = `700 ${Math.max(11, 3.6 * s)}px Montserrat`; g.fillText(`🚚 ${cola} en cola`, X(z.x) + 4, Z(z.z + z.d) - 6); } }
    cv._hits = hits; return { X, Z, s, g };
  }
  function rumaEn(cv, ev) { const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; for (const h of cv._hits || []) if (x >= h[0] && x <= h[0] + h[2] && y >= h[1] && y <= h[1] + h[3]) return h[4]; return null; }

  // ---------- marco ----------
  function iniciar() {
    OYENTES.push((tipo, d) => {
      if (tipo === 'sesion' || tipo === 'reinicio') { const tt = $('#toasts'); if (tt) tt.innerHTML = ''; return pintar(); }
      if (tipo === 'tick') reloj();
      if (tipo === 'aviso') campana();
      if (actual && VISTAS[actual] && VISTAS[actual].refrescar) { const r = Date.now(); if (tipo !== 'tick' || r - (sub.ult || 0) > (VISTAS[actual].cada || 700)) { sub.ult = r; VISTAS[actual].refrescar($('#vista'), tipo, d); } }
    });
    pintar();
  }
  function pintar() {
    const u = usuarioActual();
    if (!u) return login();
    const mods = modulosVisibles(), grupos = {};
    mods.forEach(m => (grupos[MODULOS[m].grupo] = grupos[MODULOS[m].grupo] || []).push(m));
    const cab = u.rol === 'GRUERO';
    $('#app').innerHTML = `<div class="top"><div class="lg"><img src="${LOGO_SRC}" alt="05TEAM"></div><div class="tt"><b>Optimizador de <span>Patio</span></b><small>${esc(ST.dep.deposito.nombre)}</small></div>
      <div class="sp"></div><div class="sim" id="sim"></div><div class="bell" id="bell">🔔<i id="nb"></i></div>
      <div class="usr" id="usr"><div class="av">${u.nombre.split(' ').map(x => x[0]).join('').slice(0, 2)}</div><div><b>${esc(u.nombre)}</b><small>${esc(ST.roles[u.rol].nombre)}${u.equipo ? ' · ' + u.equipo : ''}</small></div></div></div>
      <div class="cuerpo ${cab ? 'cab' : ''}"><nav id="menu">${Object.entries(grupos).map(([gname, ms]) => `<div class="gr">${gname}</div>` + ms.map(m => `<a data-m="${m}"><i>${MODULOS[m].icono}</i>${MODULOS[m].nombre}</a>`).join('')).join('')}
      <div class="pie">Prototipo TRL 3 · DATOS_SINTETICOS<br>PROCIENCIA E041-2027-02 · UNDC<br>Sesión: ${esc(u.usuario)} · ${hhmm(ST.sesion.desde)}</div></nav><main id="vista"></main></div>`;
    $$('#menu a').forEach(a => a.onclick = () => ir(a.dataset.m));
    $('#usr').onclick = menuUsuario; $('#bell').onclick = panelAvisos;
    reloj(); campana(); ir(mods.includes(actual) ? actual : ST.roles[u.rol].inicio || mods[0]);
  }
  function ir(m) { cerrarModal();
    if (!puede(m)) { toast('No tiene permisos para este módulo.', 'er'); return; }
    actual = m; sub = {}; $$('#menu a').forEach(a => a.classList.toggle('on', a.dataset.m === m));
    const v = $('#vista'); v.innerHTML = ''; v.scrollTop = 0; (VISTAS[m] || { render: el => el.innerHTML = `<div class="pg"><h2>${MODULOS[m].nombre}</h2></div>` }).render(v);
  }
  function reloj() {
    const e = $('#sim'); if (!e) return; const ed = puede('torre', 'editar') || ['ADMIN', 'GERENTE', 'GRUERO', 'CHECKER', 'PLANNER', 'SSOMA', 'TRANSPORTISTA'].includes(rolActual());
    const html = `<span class="lbl">Simulación</span><b class="hr">${hhmmss(ST.T).slice(0, 5)}</b><span class="dt">02/12/2026</span>
      ${ed ? `<button data-s="play" title="${ST.play ? 'Pausar' : 'Reproducir'}">${ST.play ? '❚❚' : '▶'}</button><select data-s="vel">${[1, 10, 30, 60, 120].map(v => `<option value="${v}" ${ST.vel === v ? 'selected' : ''}>×${v}</option>`).join('')}</select><button data-s="+15" title="Adelantar 15 min">+15'</button>` : ''}`;
    if (e._h !== html) { e._h = html; e.innerHTML = html;
      e.querySelectorAll('[data-s]').forEach(b => { if (b.dataset.s === 'play') b.onclick = () => { ST.play = !ST.play; reloj(); guardar(); };
        else if (b.dataset.s === 'vel') b.onchange = () => { ST.vel = +b.value; guardar(); }; else b.onclick = () => { OP.avanzar(15); }; }); }
  }
  function misAvisos() { const r = rolActual(); return ST.avisos.filter(a => !a.para || a.para === r || ['GERENTE', 'ADMIN', 'JEFE'].includes(r) && a.nivel === 'critico'); }
  function campana() { const n = misAvisos().filter(a => !a.leido).length, e = $('#nb'); if (e) { e.textContent = n > 99 ? '99+' : n; e.style.display = n ? 'block' : 'none'; } }
  function panelAvisos() { const L = misAvisos().slice(0, 40);
    modal('Avisos', L.length ? `<div class="avs">${L.map(a => `<div class="av-${a.nivel}"><span class="mono">${a.hora}</span> ${esc(a.texto)}</div>`).join('')}</div>` : '<p class="mut">Sin avisos.</p>', [['Marcar como leídos', () => { L.forEach(a => a.leido = true); campana(); guardar(); }]], 520); }
  function menuUsuario() {
    const u = usuarioActual();
    modal('Mi cuenta', `<div class="kvs"><span>Usuario</span><b>${esc(u.usuario)}</b><span>Rol</span><b>${esc(ST.roles[u.rol].nombre)}</b><span>Correo</span><b>${esc(u.email || '—')}</b><span>Último acceso</span><b>${esc(u.ultimo_acceso || '—')}</b></div>
      <p class="mut" style="margin-top:14px">Este es un prototipo con datos simulados (DATOS_SINTETICOS). «Reiniciar datos de demostración» vuelve todo al inicio del turno (06:40) para todos los usuarios de este navegador.</p>`,
      [['Reiniciar datos de demostración', () => { confirmar('Se borrará todo lo registrado en esta simulación y se volverá a las 06:40.', () => { reiniciarDemo(); toast('Datos de demostración reiniciados.'); }, 'Reiniciar'); }, 'sec'], ['Cerrar sesión', () => AUTH.logout()]], 460);
  }
  function login() {
    actual = null;
    const demo = Object.keys(ST.roles).map(r => { const u = ST.usuarios.find(x => x.rol === r && x.estado === 'Activo'); return u ? [u.usuario, u.nombre, ST.roles[r].nombre] : null; }).filter(Boolean);
    $('#app').innerHTML = `<div class="login"><div class="lbox"><div class="lgw"><img src="${LOGO_SRC}"></div><h1>Optimizador de <span>Patio</span></h1><p class="mut">${esc(ST.dep.deposito.nombre)} · Sistema de gestión de patio de contenedores</p>
      <label class="cp"><span>Usuario</span><input id="lu" autocomplete="username"></label><label class="cp"><span>Contraseña</span><input id="lp" type="password" autocomplete="current-password"></label>
      <button class="b pri" id="lb" style="width:100%;margin-top:6px">Ingresar</button><div id="le" class="er" style="min-height:20px;margin-top:8px"></div>
      <div class="demo"><b>Usuarios de demostración</b> · contraseña <code>demo</code><div class="dl">${demo.map(d => `<a data-u="${d[0]}"><b>${esc(d[2])}</b><span>${esc(d[1])} · ${d[0]}</span></a>`).join('')}</div></div>
      <p class="mut" style="font-size:11px;margin-top:12px">Prototipo funcional TRL 3 · DATOS_SINTETICOS (datos ficticios) · PROCIENCIA E041-2027-02 · UNDC · 05TEAM</p></div></div>`;
    const go = () => { const [ok, err] = AUTH.login(val(document, 'lu'), val(document, 'lp')); if (!ok) $('#le').textContent = err; };
    $('#lb').onclick = go; $('#lp').onkeydown = e => { if (e.key === 'Enter') go(); };
    $$('.dl a').forEach(a => a.onclick = () => { $('#lu').value = a.dataset.u; $('#lp').value = 'demo'; go(); });
  }
  return { registrar, iniciar, ir, tabla, enlazarTabla, chip, estadoCita, btn, kpi, modal, cerrarModal, toast, campo, inp, sel, val, confirmar, mapa, rumaEn, actual: () => actual };
})();
// delegación de botones con data-act dentro de una vista
function acciones(el, mapa) { el.querySelectorAll('[data-act]').forEach(b => { const [a, arg] = b.dataset.act.split(':'); if (mapa[a]) b.onclick = e => { e.stopPropagation(); mapa[a](arg, b); }; }); }
