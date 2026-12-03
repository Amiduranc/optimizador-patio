// Módulos de operación: torre de control, inventario y gemelo, equipos, gate y terminal de cabina
const TIPO_TXT = { INGRESO: 'Ingreso', RETIRO: 'Retiro', TRASLADO_MR: 'Traslado a M&R', PTI: 'PTI' };
const contDeCita = c => c.contenedor || c.contenedor_asignado || (c.tipo === 'RETIRO' ? `booking ${c.naviera} ${c.tipo_iso}` : '—');
function detalleRuma(r) {
  const b = BL[r.slice(0, 2)] || ST.dep.bloques.find(x => x.codigo === r.slice(0, 2)), sp = ST.sis[r] || [], nav = NAV();
  const filas = []; for (let n = b.niveles_max; n >= 1; n--) { const c = sp[n - 1];
    filas.push(c ? `<div style="background:${(nav[c.naviera] || {}).color || '#33434d'}55;border:1px solid ${(nav[c.naviera] || {}).color || '#33434d'}"><span>${n} · ${F(c.contenedor)}</span><span>${c.tipo_iso} · ${c.condicion}${ST.verificados[c.contenedor] ? ' · 👁 ' + hhmm(ST.verificados[c.contenedor]) : ''}</span></div>` : `<div style="border:1px dashed #2b3d49;color:#5c7280"><span>${n} · libre</span><span></span></div>`); }
  UI.modal(`Ruma ${r} · ${b.uso}`, `<div class="kvs" style="margin-bottom:12px"><span>Bloque</span><b>${b.codigo} · acceso ${(b.acceso || ['FRENTE', 'FONDO']).map(l => l === 'FRENTE' ? 'calle frontal' : 'calle posterior').join(' y ')}</b><span>Altura</span><b>${sp.length} / ${b.niveles_max}</b></div><div class="pila">${filas.reverse().join('')}</div>
    <p class="mut" style="font-size:12px">👁 = última verificación de las cámaras de las grúas en el turno.</p>`, [['Cerrar', null]], 520);
}

// ======================= TORRE DE CONTROL =======================
UI.registrar('torre', {
  cada: 600,
  render(el) {
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Torre de control</h2><span class="tag">En vivo</span><span class="sp"></span><span class="mut" id="tPlan"></span></div>
      <div class="kps" id="tK"></div>
      <div class="row" style="min-height:430px"><div class="card mapa" style="flex:1.45;align-self:flex-start;height:560px"><canvas id="tM"></canvas></div>
        <div class="col" style="flex:1"><div class="card" style="flex:0 0 auto"><h3>Equipos</h3><div id="tE"></div></div><div class="card" style="flex:1;overflow:auto"><h3>Últimos eventos del registro</h3><div class="feed" id="tF"></div></div></div></div>
      <div class="row"><div class="card"><h3>Próximas tareas</h3><div id="tP"></div></div><div class="card"><h3>Incidencias abiertas</h3><div id="tI"></div></div></div></div>`;
    $('#tM').onclick = ev => { const r = UI.rumaEn($('#tM'), ev); if (r) detalleRuma(r); };
    this.refrescar(el);
  },
  refrescar(el) {
    if (!$('#tK')) return;
    const C = ST.citas, aten = C.filter(c => ['Despachada', 'Atendida'].includes(c.estado)).length, cola = C.filter(c => c.estado === 'En cola de gate').length, enp = C.filter(c => ['En patio', 'En atención', 'Lista para salida'].includes(c.estado)).length;
    const rem = ST.movs.filter(m => m.tipo === 'REMOCION').length, abiertas = ST.incidencias.filter(i => i.estado === 'Abierta').length, ocu = 100 * ocupadas() / capacidad();
    const des = C.filter(c => c.t_gate_out && c.t_llegada !== null), ttt = des.length ? des.reduce((s, c) => s + (c.t_gate_out - c.t_llegada), 0) / des.length : null;
    $('#tK').innerHTML = [UI.kpi('Citas atendidas', `${aten}<small class="mut"> / ${C.length}</small>`), UI.kpi('Camiones en cola de gate', cola, '', cola > 4 ? 'var(--a)' : ''), UI.kpi('Camiones / citas en patio', enp),
      UI.kpi('Movimientos', ST.movs.length, `${rem} remociones`), UI.kpi('TTT promedio', ttt === null ? '—' : fmtN(ttt, 1) + ' min', 'tiempo del camión en el depósito'), UI.kpi('Incidencias abiertas', abiertas, '', abiertas ? 'var(--a)' : ''), UI.kpi('Ocupación', fmtN(ocu, 1) + ' %')].join('');
    $('#tPlan').textContent = `Plan v${ST.plan.version} · aprobado ${ST.plan.aprobado}`;
    UI.mapa($('#tM'));
    $('#tE').innerHTML = UI.tabla([['Equipo', e => `<b>${e.codigo}</b><div class="mut" style="font-size:11px">${e.nombre}</div>`], ['Grúero', e => esc(e.gruero || '—') + (manualEquipo(e.codigo) ? ' <span class="chip" style="--c:#2fd12a">en línea</span>' : '')],
      ['Estado', e => e.estado !== 'Operativo' ? UI.chip(e.estado, '#ff9a4d') : e.tarea ? UI.chip(`${e.tarea.cita} · ${e.tarea.i + 1}/${e.tarea.movs.length}`, '#22d3ee') : UI.chip('Libre', '#8aa0ad')],
      ['Carga', e => e.carga ? `<span class="mono">${F(e.carga.contenedor)}</span>` : '—'], ['Horas', e => fmtN(e.horas, 1), 'r']], ST.equipos);
    $('#tF').innerHTML = ST.registro.slice(-14).reverse().map(e => `<div><span class="mono mut">${e.hora.slice(0, 5)}</span><span><b>${e.tipo.replace(/_/g, ' ').toLowerCase()}</b> · ${esc(e.detalle).slice(0, 130)}</span></div>`).join('') || '<p class="mut">Inicie la simulación con ▶ en la barra superior.</p>';
    const prox = ST.plan.items.filter(i => i.estado === 'Pendiente').sort((a, b) => a.inicio - b.inicio).slice(0, 8);
    $('#tP').innerHTML = UI.tabla([['Hora', i => hhmm(i.inicio)], ['Equipo', i => i.equipo], ['Cita', i => i.cita], ['Operación', i => { const c = OP.cita(i.cita); return c ? `${TIPO_TXT[c.tipo]} · ${esc(contDeCita(c))}` : '—'; }], ['Estado cita', i => { const c = OP.cita(i.cita); return c ? UI.estadoCita(c.estado) : ''; }]], prox, { vacio: 'Sin tareas pendientes' });
    const inc = ST.incidencias.filter(i => i.estado === 'Abierta').slice(0, 6);
    $('#tI').innerHTML = UI.tabla([['Hora', i => i.hora.slice(0, 5)], ['Incidencia', i => `<b>${i.id}</b> ${esc(i.nombre)}`], ['Lugar', i => esc(i.posicion || i.equipo || '—')], ['Responsable', i => esc(i.responsable)]], inc, { vacio: 'Sin incidencias abiertas' });
  },
});

// ======================= INVENTARIO Y GEMELO =======================
let E3D = null;
UI.registrar('inventario', {
  render(el) {
    const s = this.s = this.s || { tab: 'mapa', q: '', bl: '', nav: '', cond: '' };
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Inventario y gemelo digital</h2><span class="tag">${fmtN(ocupadas())} contenedores · ${fmtN(100 * ocupadas() / capacidad(), 1)} % de ocupación</span></div>
      <div class="tabs">${[['mapa', 'Mapa del patio'], ['3d', 'Gemelo 3D'], ['lista', 'Listado y búsqueda']].map(([k, n]) => `<a data-t="${k}" class="${s.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div><div id="iC" style="flex:1;display:flex;flex-direction:column;gap:14px;min-height:0"></div></div>`;
    $$('.tabs a').forEach(a => a.onclick = () => { s.tab = a.dataset.t; this.render(el); });
    const C = $('#iC');
    if (s.tab === 'mapa') {
      C.innerHTML = `<div class="tools"><input class="in" id="iq" placeholder="Buscar contenedor (ej. NANU4333025)" style="width:300px" value="${esc(s.q)}"><button class="b" id="ib">Buscar</button><span class="mut">Clic en una ruma para ver su pila</span></div><div class="card mapa" style="flex:1;min-height:520px"><canvas id="iM"></canvas></div>`;
      const pintar = (hl = {}) => UI.mapa($('#iM'), { resaltar: hl });
      requestAnimationFrame(() => pintar()); $('#iM').onclick = ev => { const r = UI.rumaEn($('#iM'), ev); if (r) detalleRuma(r); };
      const buscar = () => { const q = ISO6346.norm($('#iq').value); s.q = q; const u = ubicar(ST.sis, q);
        if (!u) return UI.toast(`${esc(q)} no figura en el gemelo.`, 'wa'); pintar({ [u.ruma]: '#f2c230' }); UI.toast(`${F(q)} está en <b>${u.pos}</b> (${u.c.naviera} · ${u.c.tipo_iso} · ${u.c.condicion}).`); };
      $('#ib').onclick = buscar; $('#iq').onkeydown = e => { if (e.key === 'Enter') buscar(); };
    } else if (s.tab === '3d') {
      C.innerHTML = `<div class="nota">Arrastre para girar · rueda para acercar · clic derecho para desplazar. Muestra el gemelo del sistema en este instante de la simulación.</div><div class="card mapa" style="flex:1;min-height:560px;padding:0;overflow:hidden"><canvas id="i3"></canvas></div>`;
      requestAnimationFrame(() => vista3D($('#i3')));
    } else {
      const L = contenedoresDe(ST.sis).filter(c => (!s.q || c.contenedor.includes(s.q)) && (!s.bl || c.ruma.startsWith(s.bl)) && (!s.nav || c.naviera === s.nav) && (!s.cond || c.condicion === s.cond));
      C.innerHTML = `<div class="tools"><input class="in" id="lq" placeholder="Contenedor" value="${esc(s.q)}">${UI.sel('lb', [['', 'Todos los bloques'], ...ST.dep.bloques.map(b => [b.codigo, b.codigo])], s.bl).replace('<select', '<select class="in"')}
        ${UI.sel('ln', [['', 'Todas las navieras'], ...ST.cat.navieras.map(n => [n.codigo, n.nombre])], s.nav).replace('<select', '<select class="in"')}${UI.sel('lc', [['', 'Todas las condiciones'], ...ST.cat.condiciones.map(n => [n.codigo, n.descripcion])], s.cond).replace('<select', '<select class="in"')}
        <span class="mut">${fmtN(L.length)} contenedores${L.length > 300 ? ' (se muestran 300)' : ''}</span></div>
        <div class="card" style="flex:1;overflow:auto;padding:0">${UI.tabla([['Contenedor', c => `<b class="mono">${F(c.contenedor)}</b>`], ['Naviera', c => c.naviera], ['Tipo', c => c.tipo_iso], ['Condición', c => c.condicion], ['Posición', c => `<span class="mono">${c.posicion}</span>`], ['Ingreso', c => c.fecha_ingreso],
          ['Verificado hoy', c => ST.verificados[c.contenedor] ? `<span class="ok">👁 ${hhmm(ST.verificados[c.contenedor])}</span>` : '<span class="mut">—</span>']], L.slice(0, 300), { click: true })}</div>`;
      const upd = () => { s.q = ISO6346.norm($('#lq').value); s.bl = $('#lb').value; s.nav = $('#ln').value; s.cond = $('#lc').value; this.render(el); };
      $('#lq').onkeydown = e => { if (e.key === 'Enter') upd(); }; ['#lb', '#ln', '#lc'].forEach(k => $(k).onchange = upd);
      UI.enlazarTabla(C, L.slice(0, 300), c => detalleRuma(c.ruma));
    }
  },
  refrescar(el, tipo) { if (this.s && this.s.tab === 'mapa' && $('#iM') && tipo === 'op') UI.mapa($('#iM')); },
});
function vista3D(cv) {
  Escena3D.init(cv, ST.dep, ST.cat);
  const E = Escena3D, R = E.S.R, cam = E.S.cam, rc = cv.getBoundingClientRect(); R.setSize(rc.width, rc.height, false);
  cam.position.set(130, 150, 210); const O = new THREE.OrbitControls(cam, cv); O.target.set(130, 0, 36); O.maxPolarAngle = 1.45; O.update();
  E.setPatio(ST.sis, new Set()); const eq = ST.equipos.find(e => e.estado === 'Operativo'); if (eq) { const p = OP.posEn(eq); E.setGrua(p[0], p[1], 0); E.setBoom(3.4, 6.5, 0, 1); }
  E.sombras(130, 36); let k = ST.registro.length;
  (function loop() { if (!document.body.contains(cv)) return; if (ST.registro.length !== k) { k = ST.registro.length; E.setPatio(ST.sis, new Set()); }
    const r = cv.getBoundingClientRect(); if (r.width > 0) { if (Math.abs(cv.width - r.width * (devicePixelRatio || 1)) > 2) R.setSize(r.width, r.height, false); E.vista(cam, [0, 0, r.width, r.height], r.height); } O.update(); requestAnimationFrame(loop); })();
}

// ======================= EQUIPOS Y GRÚEROS =======================
UI.registrar('equipos', {
  render(el) {
    const ed = puede('equipos', 'editar'), gr = ST.usuarios.filter(u => u.rol === 'GRUERO'), rec = SEED.recursos;
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Equipos y grúeros</h2></div>
      <div class="card"><h3>Equipos del patio</h3>${UI.tabla([['Equipo', e => `<b>${e.codigo}</b>`], ['Tipo', e => e.nombre], ['Atiende', e => e.pool === 'AMBOS' ? 'Vacíos y llenos' : e.pool === 'LLENOS' ? 'Llenos' : 'Vacíos'],
        ['Estado', e => ed ? UI.sel('es-' + e.codigo, ['Operativo', 'Mantenimiento', 'Fuera de servicio'], e.estado).replace('<select', '<select class="in"') : UI.chip(e.estado, e.estado === 'Operativo' ? '#2fd12a' : '#ff9a4d')],
        ['Grúero asignado', e => ed ? UI.sel('eg-' + e.codigo, [['', '— sin asignar —'], ...gr.map(u => [u.nombre, u.nombre])], e.gruero || '').replace('<select', '<select class="in"') : esc(e.gruero || '—')],
        ['Tarea actual', e => e.tarea ? `${e.tarea.cita} (${e.tarea.i + 1}/${e.tarea.movs.length})` : '—'], ['Horas-máquina hoy', e => fmtN(e.horas, 2), 'r']], ST.equipos)}</div>
      <div class="card"><h3>Grúeros certificados</h3>${UI.tabla([['ID', g => g.id], ['Nombre', g => esc(g.nombre)], ['Licencia', g => g.licencia], ['Tipo', g => g.tipo], ['Estado', g => g.estado],
        ['Usuario del sistema', g => { const u = ST.usuarios.find(x => x.rol === 'GRUERO' && g.nombre.endsWith(x.nombre)); return u ? `<span class="mono">${u.usuario}</span>${u.equipo ? ' · ' + u.equipo : ''}` : '<span class="mut">sin usuario</span>'; }]], rec.grueros)}</div></div>`;
    if (!ed) return;
    ST.equipos.forEach(e => {
      $('#es-' + e.codigo).onchange = ev => { const a = e.estado; e.estado = ev.target.value; auditar('equipos', `Estado de ${e.codigo}`, a, e.estado); UI.toast(`${e.codigo}: ${e.estado}`); };
      $('#eg-' + e.codigo).onchange = ev => { const a = e.gruero; e.gruero = ev.target.value || null; ST.usuarios.forEach(u => { if (u.rol === 'GRUERO' && u.equipo === e.codigo) u.equipo = null; if (u.rol === 'GRUERO' && u.nombre === e.gruero) u.equipo = e.codigo; });
        auditar('equipos', `Asignación de grúero a ${e.codigo}`, a, e.gruero); UI.toast(`${e.codigo} asignado a ${e.gruero || 'nadie'}`); };
    });
  },
});

// ======================= GATE =======================
UI.registrar('gate', {
  render(el) {
    const ed = puede('gate', 'editar'), cola = ST.citas.filter(c => c.estado === 'En cola de gate').sort((a, b) => a.t_llegada - b.t_llegada), sal = ST.citas.filter(c => c.estado === 'Lista para salida');
    const hoy = ST.registro.filter(e => ['GATE_IN', 'GATE_OUT', 'GATE_RECHAZO'].includes(e.tipo)).slice(-12).reverse();
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Gate de ingreso y salida</h2><span class="sp"></span>${gateManual() ? '<span class="tag">Gate en modo manual: usted autoriza cada camión</span>' : '<span class="mut">El sistema simula al checker mientras no haya uno conectado</span>'}</div>
      <div class="kps">${UI.kpi('En cola', cola.length, cola.length ? `espera máx. ${fmtN(Math.max(...cola.map(c => ST.T - c.t_llegada)), 0)} min` : '')}${UI.kpi('Listos para salir', sal.length)}${UI.kpi('Ingresos hoy', ST.registro.filter(e => e.tipo === 'GATE_IN').length)}${UI.kpi('Salidas hoy', ST.registro.filter(e => e.tipo === 'GATE_OUT').length)}</div>
      <div class="card"><h3>🚚 Cola de ingreso</h3>${UI.tabla([['Llegada', c => hhmm(c.t_llegada)], ['Espera', c => `${fmtN(ST.T - c.t_llegada, 0)} min`], ['Placa', c => `<b class="mono">${c.placa}</b>`], ['Transportista', c => esc(c.transportista)], ['Cita', c => `${c.id} · ${TIPO_TXT[c.tipo]}`], ['Contenedor', c => `<span class="mono">${esc(c.contenedor ? F(c.contenedor) : contDeCita(c))}</span>`],
        ['', c => ed ? UI.btn('Autorizar ingreso', 'in:' + c.id, { cls: 'pri sm' }) + ' ' + UI.btn('Rechazar', 'rj:' + c.id, { cls: 'dan sm' }) : '']], cola, { vacio: 'No hay camiones en cola' })}</div>
      <div class="card"><h3>⬆ Listos para salida</h3>${UI.tabla([['Desde', c => hhmm(c.t_listo || ST.T)], ['Placa', c => `<b class="mono">${c.placa}</b>`], ['Cita', c => `${c.id} · ${TIPO_TXT[c.tipo]}`], ['Lleva', c => c.tipo === 'RETIRO' ? `<span class="mono">${F(c.contenedor || c.contenedor_asignado)}</span>` : 'Sale vacío'], ['', c => ed ? UI.btn('Autorizar salida', 'out:' + c.id, { cls: 'pri sm' }) : '']], sal, { vacio: 'Ningún camión listo para salir' })}</div>
      <div class="card"><h3>Movimientos de gate</h3><div class="feed">${hoy.map(e => `<div><span class="mono mut">${e.hora.slice(0, 5)}</span><span>${esc(e.detalle)}</span></div>`).join('') || '<p class="mut">Aún no hay movimientos de gate.</p>'}</div></div></div>`;
    acciones(el, {
      in: id => { const c = OP.cita(id), ok = ISO6346.valido(c.contenedor || 'MSCU0000000') || c.tipo !== 'INGRESO';
        UI.modal(`Ingreso · ${c.placa}`, `<div class="kvs"><span>Cita</span><b>${c.id} · ${TIPO_TXT[c.tipo]} · ventana ${c.ventana}–${c.ventana_fin}</b><span>Transportista</span><b>${esc(c.transportista)}</b><span>Conductor</span><b>${esc(c.conductor || '—')}</b>
          <span>Contenedor</span><b class="mono">${esc(c.contenedor ? F(c.contenedor) : contDeCita(c))} ${c.contenedor ? (ok ? '<span class="ok">✓ dígito verificador</span>' : '<span class="er">✗ dígito verificador</span>') : ''}</b></div>
          <div style="margin-top:12px">${UI.campo('Placa leída por la cámara de gate', UI.inp('gp', c.placa))}${c.tipo === 'INGRESO' ? UI.campo('Estado visual del contenedor', UI.sel('ge', ['Sin daños visibles', 'Daño leve (registrar EIR)', 'Daño mayor (derivar a M&R)'])) : ''}</div>`,
          [['Cancelar', null], ['Autorizar ingreso', d => { if (UI.val(d, 'gp').toUpperCase() !== c.placa) { UI.toast('La placa no coincide con la cita.', 'er'); return false; } OP.gateIn(c, usuarioActual(), { estado_cont: UI.val(d, 'ge') }); UI.toast(`Ingreso autorizado · ${c.placa}`); this.render(el); }]]); },
      rj: id => { const c = OP.cita(id); UI.modal(`Rechazar ingreso · ${c.placa}`, UI.campo('Motivo', UI.sel('gm', ['Documentación incompleta', 'Placa no coincide con la cita', 'Contenedor con daño mayor no declarado', 'Fuera de ventana', 'Otro'])),
        [['Cancelar', null], ['Rechazar', d => { OP.rechazarGate(c, usuarioActual(), UI.val(d, 'gm')); UI.toast(`Ingreso rechazado · ${c.placa}`, 'wa'); this.render(el); }, 'dan']]); },
      out: id => { const c = OP.cita(id); OP.gateOut(c, usuarioActual()); UI.toast(`Salida autorizada · ${c.placa}`); this.render(el); },
    });
  },
  refrescar(el, tipo) { if (tipo === 'gate' || tipo === 'tick') { if (!$('#modal')) this.render(el); } },
  cada: 3000,
});

// ======================= TERMINAL DE CABINA (GRÚERO) =======================
UI.registrar('cabina', {
  render(el) {
    const u = usuarioActual(), eq = ST.equipos.find(e => e.codigo === u.equipo);
    if (!eq) { el.innerHTML = `<div class="pg"><div class="card"><h3>Sin equipo asignado</h3><p class="mut">Pida al jefe de patio que le asigne una grúa en «Equipos y grúeros».</p></div></div>`; return; }
    const tr = eq.tarea, est = this.est = this.est || {};
    let izq;
    if (eq.estado !== 'Operativo') izq = `<div class="tarea"><div class="big">${eq.codigo} en ${eq.estado.toLowerCase()}</div><p class="mut">No puede operar hasta que el jefe de patio libere el equipo.</p></div>`;
    else if (!tr) {
      const pend = ST.plan.items.filter(i => i.equipo === eq.codigo && i.estado === 'Pendiente').sort((a, b) => a.inicio - b.inicio).slice(0, 5);
      const sig = pend.find(i => OP.lista(OP.cita(i.cita)));
      izq = `<div class="tarea"><div class="mut">Siguiente tarea</div>${sig ? (() => { const c = OP.cita(sig.cita); return `<div class="big">${TIPO_TXT[c.tipo]} · ${c.id}</div><div style="font-size:16px;margin-top:6px">${esc(contDeCita(c))}${c.placa ? ' · camión ' + c.placa : ''}</div>
        <div class="acc">${UI.btn('▶ Iniciar tarea', 'ini:' + sig.cita, { cls: 'pri' })}</div>`; })() : `<div class="big" style="font-size:28px">Sin tareas listas</div><p class="mut">${pend.length ? 'Esperando que los camiones pasen el gate o que llegue la hora de la cita.' : 'No tiene tareas pendientes en el plan.'}</p>`}
        ${pend.length ? `<div style="margin-top:14px">${UI.tabla([['Hora', i => hhmm(i.inicio)], ['Cita', i => i.cita], ['Operación', i => { const c = OP.cita(i.cita); return `${TIPO_TXT[c.tipo]} · ${esc(contDeCita(c))}`; }], ['Estado', i => UI.estadoCita(OP.cita(i.cita).estado)]], pend)}</div>` : ''}</div>`;
    } else {
      const mv = tr.movs[tr.i], c = OP.cita(tr.cita);
      const pasos = tr.movs.map((m, k) => `<div class="paso ${k < tr.i ? 'hecho' : k === tr.i ? 'act' : ''}"><b>${k + 1}.</b> ${m.tipo === 'REMOCION' ? 'Remoción' : m.tipo === 'CAMION_A_RUMA' ? 'Descarga del camión' : m.tipo === 'RUMA_A_CAMION' ? 'Entrega al camión' : 'Traslado'} · <span class="mono">${F(m.contenedor)}</span> ${m.desde} → ${m.hacia}${k < tr.i ? ' ✓' : ''}</div>`).join('');
      const accion = mv ? (tr.fase === 'DEJAR' ? `DEJAR en ${mv.hacia === 'Camión' ? 'camión ' + (c.placa || '') : mv.hacia}` : `TOMAR ${F(mv.contenedor)}`) : 'Tarea terminada';
      izq = `<div class="tarea"><div class="mut">Tarea en curso · ${c.id} · ${TIPO_TXT[c.tipo]}${c.placa ? ' · camión ' + c.placa : ''}</div><div class="big">${accion}</div>
        ${mv ? `<div style="font-size:16px;margin-top:4px">${tr.fase === 'DEJAR' ? '' : `Posición ${mv.desde} · `}calle ${(tr.fase === 'DEJAR' ? (mv.lado_destino || mv.lado) : mv.lado) === 'FONDO' ? 'posterior' : 'frontal'} · tomar por el costado</div>` : ''}
        <div class="acc">${mv ? (tr.fase === 'DEJAR' ? UI.btn('⤓ Dejar', 'dej', { cls: 'pri' }) : UI.btn('⤒ Tomar', 'tom', { cls: 'pri' })) : ''}</div>
        ${est.val ? `<div class="val ${est.val.ok ? 'ok' : 'er'}">${est.val.mensajes.map(m => (est.val.ok ? '✓ ' : '⚠ ') + esc(m)).join('<br>')}</div>` : ''}
        <div style="margin-top:14px">${pasos}</div></div>`;
    }
    const mios = ST.movs.filter(m => m.equipo === eq.codigo).slice(-8).reverse();
    const luz = tr && tr.fase === 'DEJAR' ? '#22ff55' : '#3a4750';
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Cabina ${eq.codigo}</h2><span class="tag" title="Simulación: el prototipo no usa cámara ni datos biométricos">Face ID simulado · ${esc(u.nombre)}</span><span class="sp"></span>${UI.btn('⚠ Reportar incidencia', 'inc', { cls: 'dan' })}${UI.btn('Cerrar sesión', 'salir', { cls: 'sec' })}</div>
      <div class="term"><div class="col">${izq}</div><div class="col">
        <div class="card"><h3>Lo que ve el sistema</h3>${bahia(tr)}<div class="tl4" style="margin-top:12px"><span class="mut">Twistlocks</span>${[0, 1, 2, 3].map(() => `<i style="background:${luz}"></i>`).join('')}<span>${tr && tr.fase === 'DEJAR' ? 'bloqueados · con carga' : 'libres'}</span></div></div>
        <div class="card"><h3>Mis movimientos del turno · ${ST.movs.filter(m => m.equipo === eq.codigo).length}</h3>${UI.tabla([['Hora', m => hhmm(m.desenganche)], ['Contenedor', m => `<span class="mono">${F(m.contenedor)}</span>`], ['De → a', m => `${m.origen} → ${m.destino}`], ['', m => m.rechazo ? UI.chip('corregido', '#f2c230') : '']], mios, { vacio: 'Aún sin movimientos' })}</div></div></div></div>`;
    acciones(el, {
      ini: id => { const it = OP.item(id); eq.pasos = []; const r = OP.iniciar(eq, it, true); this.est = {}; if (!r) UI.toast('No se pudo iniciar: el motor no encontró contenedor o ubicación.', 'er'); this.render(el); },
      tom: () => { eq.pasos = []; eq.segs = []; const r = OP.tomar(eq, usuarioActual()); this.est = { val: r }; if (r.abortado) UI.toast('Tarea interrumpida: avisado al jefe de patio.', 'er'); this.render(el); },
      dej: () => { eq.pasos = []; eq.segs = []; const r = OP.dejar(eq, usuarioActual()); this.est = { val: r }; if (!eq.tarea) UI.toast('Tarea terminada. Inventario actualizado.'); this.render(el); },
      inc: () => reportarIncidencia(eq),
      salir: () => AUTH.logout(),
    });
  },
  refrescar(el, tipo) { if (['gate', 'tarea', 'plan', 'tick'].includes(tipo) && !$('#modal')) this.render(el); },
  cada: 4000,
});
function bahia(tr) {
  if (!tr || !tr.movs[tr.i]) return '<p class="mut">Sin objetivo.</p>';
  const mv = tr.movs[tr.i], dejar = tr.fase === 'DEJAR', pos = dejar ? mv.hacia : mv.desde, lado = dejar ? (mv.lado_destino || mv.lado) : mv.lado;
  if (pos === 'Camión' || pos.startsWith('Camión')) return `<div class="big" style="font-size:22px">Camión cuadrado entre la grúa y la ruma</div><p class="mut">Bajar el contenedor sobre el chasis.</p>`;
  const r = pos.split('.')[0], b = ST.dep.bloques.find(x => x.codigo === r.slice(0, 2)), bay = r.slice(0, 4), cols = lado === 'FONDO' ? b.columnas.slice().reverse() : b.columnas, n = +pos.split('.')[1] || 0, nav = NAV();
  let h = `<div class="mut" style="font-size:12px;margin-bottom:6px">Bahía ${bay} vista desde la calle ${lado === 'FONDO' ? 'posterior' : 'frontal'} · objetivo ${pos}</div><div style="display:flex;gap:4px;align-items:flex-end">`;
  for (const col of cols) { const p = ST.sis[bay + col] || []; h += `<div style="display:flex;flex-direction:column-reverse;gap:2px;width:${Math.min(44, 300 / cols.length)}px">`;
    for (let k = 1; k <= b.niveles_max; k++) { const c = p[k - 1], es = bay + col === r && k === n, enc = bay + col === r && k > n && !dejar;
      h += `<div title="${c ? c.contenedor : ''}" style="height:20px;border-radius:3px;${c ? `background:${es ? '#2fd12a' : enc ? '#ff9a3e' : ((nav[c.naviera] || {}).color || '#56636b')}` : es || (dejar && bay + col === r && k === p.length + 1) ? 'border:2px dashed #2fd12a' : 'border:1px solid #1f2d36'}"></div>`; }
    h += `<div style="text-align:center;font-size:11px;color:#8aa0ad">${col}</div></div>`; }
  return h + '</div>';
}
function reportarIncidencia(eq) {
  let sel = null, txt = '';
  const d = UI.modal('Reportar incidencia', `<div class="cat3">${CATALOGO_CABINA.map(k => `<a data-k="${k}">${NOMBRE_INC[k]}</a>`).join('')}</div>
    ${UI.campo('Descripción (puede dictarla)', '<textarea id="rt" placeholder="Escriba o use el micrófono"></textarea>')}<button class="b" id="mic">🎙 Dictar por voz</button><span class="mut" id="mst" style="margin-left:8px"></span>`,
    [['Cancelar', null], ['Enviar', dd => { if (!sel) { UI.toast('Elija un tipo de incidencia.', 'er'); return false; }
      const t = UI.val(dd, 'rt') || NOMBRE_INC[sel], u = usuarioActual(), tr = eq.tarea, mv = tr && tr.movs[tr.i];
      const inc = OP.incidencia(sel, { equipo: eq.codigo, contenedor: mv ? mv.contenedor : null, posicion: mv ? (tr.fase === 'DEJAR' ? mv.hacia : mv.desde) : null, descripcion: t, origen: `Grúero · ${txt ? 'Dictado por voz' : 'Catálogo'}`, reporta: u.nombre });
      UI.toast(`${inc.id} registrada · aviso enviado a ${inc.responsable}.`); }]], 560);
  d.querySelectorAll('.cat3 a').forEach(a => a.onclick = () => { sel = a.dataset.k; d.querySelectorAll('.cat3 a').forEach(x => x.classList.toggle('on', x === a)); });
  d.querySelector('#mic').onclick = () => { const frases = { FALLA_ACOPLE: 'Un twistlock no giró al primer intento, lo reintenté y quedó.', PUERTA_ABIERTA: 'La puerta derecha del contenedor está abierta, no tiene precinto.', DANO_VISIBLE: 'Veo una abolladura grande en el techo, cerca de la esquina de las puertas.', NO_ENCUENTRA: 'No encuentro el contenedor en la posición que me indica la tablet.', CONTENEDOR_EXTRA: 'Hay un contenedor extra encima de la ruma que no figura en la tablet.' };
    txt = frases[sel] || 'Hay un charco grande en la calle frente al bloque, conviene señalizar.'; const ta = d.querySelector('#rt'); let i = 0; d.querySelector('#mst').textContent = 'Escuchando…';
    const h = setInterval(() => { i += 3; ta.value = txt.slice(0, i); if (i >= txt.length) { clearInterval(h); d.querySelector('#mst').textContent = 'Transcripción lista'; } }, 40); };
}
