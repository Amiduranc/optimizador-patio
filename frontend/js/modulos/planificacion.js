// Módulos de planificación: citas, plan de movimientos y portal del transportista
function ctxCitas(excluir = null) {
  const gem = {}; for (const c of contenedoresDe(ST.sis)) gem[c.contenedor] = { posicion: c.posicion, condicion: c.condicion };
  return { ventanas: ST.ventanas, cupo_por_ventana: ST.cupo, citas: ST.citas.filter(c => c.id !== excluir && !['Cancelada', 'Rechazada en gate'].includes(c.estado)), gemelo: gem };
}
function nuevaCitaId() { ST.seq_cita++; return `CT-${p2(ST.seq_cita, 3)}`; }
function cupoLibre(v) { return ST.cupo - ST.citas.filter(c => c.ventana === v && !['Cancelada', 'Rechazada en gate'].includes(c.estado)).length; }
function formCita(c = {}, portal = null) {
  const navs = ST.cat.navieras.map(n => [n.codigo, n.nombre]), tipos = ST.cat.tipos_iso.map(t => [t.codigo, `${t.codigo} · ${t.descripcion}`]);
  const vent = ST.ventanas.filter(v => minDe(v) + 60 > ST.T).map(v => [v, `${v} (${cupoLibre(v)} cupos)`]);
  return `<div class="frm">
    ${portal ? '' : UI.campo('Clase', UI.sel('fc_clase', [['EXTERNA', 'Externa (transportista)'], ['INTERNA', 'Interna (patio)']], c.clase || 'EXTERNA'))}
    ${UI.campo('Tipo de operación', UI.sel('fc_tipo', portal ? [['INGRESO', 'Ingreso (drop-off)'], ['RETIRO', 'Retiro (pick-up)']] : [['INGRESO', 'Ingreso'], ['RETIRO', 'Retiro'], ['TRASLADO_MR', 'Traslado a M&R'], ['PTI', 'PTI (reefer)']], c.tipo || 'INGRESO'))}
    ${UI.campo('Ventana', UI.sel('fc_ven', vent.length ? vent : [['', 'Sin ventanas disponibles hoy']], c.ventana || (vent[0] || [''])[0]))}
    ${UI.campo('Prioridad', UI.sel('fc_pri', ['Normal', 'Urgente'], c.prioridad || 'Normal'))}
    ${portal ? '' : UI.campo('Transportista', UI.sel('fc_tra', [['', '—'], ...[...new Set(ST.citas.filter(x => x.transportista).map(x => x.transportista))].sort().map(t => [t, t])], c.transportista || ''))}
    ${UI.campo('Placa', UI.inp('fc_pla', c.placa || '', 'placeholder="ABC-123"'))}${UI.campo('Conductor', UI.inp('fc_con', c.conductor || ''))}
    ${UI.campo('Contenedor (ingreso, retiro específico, M&R)', UI.inp('fc_cnt', c.contenedor || '', 'placeholder="NANU1234560"'))}
    ${UI.campo('Booking / release (retiro por booking)', UI.inp('fc_bkg', c.booking || ''))}
    ${UI.campo('Naviera', UI.sel('fc_nav', navs, c.naviera || 'NAN'))}${UI.campo('Tipo ISO', UI.sel('fc_iso', tipos, c.tipo_iso || '45G1'))}
    <div class="full" id="fc_err"></div></div>`;
}
function leerCita(d, base = {}, portal = null) {
  const v = id => (UI.val(d, id) || '').trim(), cnt = ISO6346.norm(v('fc_cnt')), ven = v('fc_ven');
  const c = { ...base, clase: portal ? 'EXTERNA' : v('fc_clase'), tipo: v('fc_tipo'), ventana: ven, ventana_fin: ven ? hhmm(minDe(ven) + 60) : '', prioridad: v('fc_pri'), transportista: portal || v('fc_tra') || null,
    placa: v('fc_pla').toUpperCase(), conductor: v('fc_con'), contenedor: cnt || null, booking: v('fc_bkg') || null, naviera: v('fc_nav'), tipo_iso: v('fc_iso'), fecha: FECHA };
  if (c.clase === 'INTERNA') { c.transportista = null; c.placa = ''; }
  c.servicio = { INGRESO: 'Drop-off', RETIRO: 'Pick-up', TRASLADO_MR: 'Reubicación a M&R', PTI: 'PTI' }[c.tipo];
  const g = cnt ? ubicar(ST.sis, cnt) : null; if (g) { c.naviera = g.c.naviera; c.tipo_iso = g.c.tipo_iso; c.condicion = g.c.condicion; } else c.condicion = c.condicion || 'AV';
  if (c.tipo === 'TRASLADO_MR') c.destino_bloque = 'PG';
  return c;
}
function guardarCita(c, editando) {
  const [ok, errs] = Citas.validar(c, ctxCitas(editando ? c.id : null));
  if (!ok) return errs;
  if (editando) { const i = ST.citas.findIndex(x => x.id === c.id), a = ST.citas[i]; ST.citas[i] = { ...a, ...c }; auditar('citas', `Edición de cita ${c.id}`, `${a.ventana} · ${a.placa || ''}`, `${c.ventana} · ${c.placa || ''}`);
    evento('CITA_MODIFICADA', `${usuarioActual().nombre}`, ST.roles[rolActual()].nombre, rolActual() === 'TRANSPORTISTA' ? 'Portal web' : 'Web', `Cita ${c.id} modificada · ventana ${c.ventana}`, { cita: c.id, contenedor: c.contenedor });
    const it = OP.item(c.id); if (it && it.estado === 'Pendiente') it.inicio = Math.max(it.inicio, minDe(c.ventana)); }
  else { c.id = nuevaCitaId(); c.hora_llegada = hhmm(Math.max(minDe(c.ventana) + Math.floor(azar(c.id) * 40), ST.T + 2)); c.estado = 'Programada'; c.t_llegada = null; c.origen = rolActual() === 'TRANSPORTISTA' ? 'Portal transportista' : 'Planner';
    c.ruc = c.ruc || '20600000' + p2(ST.seq_cita, 3); ST.citas.push(c);
    evento('CITA_REGISTRADA', rolActual() === 'TRANSPORTISTA' ? `Portal · ${c.transportista}` : usuarioActual().nombre, ST.roles[rolActual()].nombre, rolActual() === 'TRANSPORTISTA' ? 'Portal web' : 'Web', `${TIPO_TXT[c.tipo]} · ${c.contenedor || 'booking ' + c.naviera + ' ' + c.tipo_iso} · ventana ${c.ventana}–${c.ventana_fin}${c.placa ? ' · placa ' + c.placa : ''}`, { cita: c.id, contenedor: c.contenedor });
    const it = OP.programar(c); auditar('citas', `Registro de cita ${c.id}`, null, `${TIPO_TXT[c.tipo]} ${c.ventana}`);
    if (it) aviso(`${c.id} registrada y programada en ${it.equipo} (${hhmm(it.inicio)}).`, 'info', 'PLANNER'); }
  guardar(); return null;
}
function cancelarCita(c) { const a = c.estado; c.estado = 'Cancelada'; const it = OP.item(c.id); if (it && it.estado === 'Pendiente') it.estado = 'Cancelada';
  evento('CITA_CANCELADA', usuarioActual().nombre, ST.roles[rolActual()].nombre, rolActual() === 'TRANSPORTISTA' ? 'Portal web' : 'Web', `Cita ${c.id} cancelada`, { cita: c.id, contenedor: c.contenedor });
  auditar('citas', `Cancelación de cita ${c.id}`, a, 'Cancelada'); }
const editable = c => ['Programada', 'Registrada'].includes(c.estado);

// ======================= CITAS =======================
UI.registrar('citas', {
  render(el) {
    const s = this.s = this.s || { q: '', est: '', tipo: '', ven: '' }, ed = puede('citas', 'editar');
    const L = ST.citas.filter(c => (!s.q || [c.id, c.placa, c.contenedor, c.contenedor_asignado, c.transportista].some(x => x && String(x).toUpperCase().includes(s.q.toUpperCase()))) && (!s.est || c.estado === s.est) && (!s.tipo || c.tipo === s.tipo) && (!s.ven || c.ventana === s.ven));
    const cnt = e => ST.citas.filter(c => c.estado === e).length;
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Citas</h2><span class="tag">${ST.citas.length} del día · cupo ${ST.cupo} por ventana</span><span class="sp"></span>${ed ? UI.btn('+ Nueva cita', 'nueva', { cls: 'pri' }) + UI.btn('Carga masiva', 'masiva') : ''}</div>
      <div class="kps">${['Programada', 'En cola de gate', 'En patio', 'En atención', 'Lista para salida', 'Despachada', 'Atendida', 'Cancelada'].map(e => UI.kpi(e, cnt(e), '', ESTADO_CITA_COLOR[e])).join('')}</div>
      <div class="tools"><input class="in" id="cq" placeholder="Buscar cita, placa, contenedor, transportista" style="width:320px" value="${esc(s.q)}">
        ${UI.sel('ce', [['', 'Todos los estados'], ...Object.keys(ESTADO_CITA_COLOR).map(e => [e, e])], s.est).replace('<select', '<select class="in"')}${UI.sel('ct', [['', 'Todos los tipos'], ...Object.entries(TIPO_TXT)], s.tipo).replace('<select', '<select class="in"')}
        ${UI.sel('cv', [['', 'Todas las ventanas'], ...ST.ventanas.map(v => [v, v])], s.ven).replace('<select', '<select class="in"')}<span class="mut">${L.length} citas</span></div>
      <div class="card" style="padding:0;flex:1;overflow:auto">${UI.tabla([['Cita', c => `<b>${c.id}</b>${c.prioridad === 'Urgente' ? ' ' + UI.chip('Urgente', '#ff5a4a') : ''}`], ['Clase', c => c.clase === 'EXTERNA' ? 'Externa' : 'Interna'], ['Tipo', c => TIPO_TXT[c.tipo]],
        ['Ventana', c => `${c.ventana}–${c.ventana_fin}`], ['Llegada', c => c.t_llegada !== null && c.t_llegada !== undefined ? hhmm(c.t_llegada) : `<span class="mut">${c.hora_llegada}</span>`], ['Transportista / placa', c => c.transportista ? `${esc(c.transportista)}<div class="mono mut">${c.placa}</div>` : '<span class="mut">—</span>'],
        ['Contenedor', c => `<span class="mono">${esc(c.contenedor ? F(c.contenedor) : c.contenedor_asignado ? F(c.contenedor_asignado) + ' ⟵' : 'booking ' + c.naviera + ' ' + c.tipo_iso)}</span>`],
        ['Equipo', c => { const i = OP.item(c.id); return i ? `${i.equipo} · ${hhmm(i.inicio)}` : '—'; }], ['Estado', c => UI.estadoCita(c.estado)],
        ['', c => ed && editable(c) ? UI.btn('Editar', 'ed:' + c.id, { cls: 'sm' }) + ' ' + UI.btn('Cancelar', 'ca:' + c.id, { cls: 'sm dan' }) : '']], L)}</div></div>`;
    const upd = () => { s.q = $('#cq').value; s.est = $('#ce').value; s.tipo = $('#ct').value; s.ven = $('#cv').value; this.render(el); };
    $('#cq').onkeydown = e => { if (e.key === 'Enter') upd(); }; ['#ce', '#ct', '#cv'].forEach(k => $(k).onchange = upd);
    acciones(el, {
      nueva: () => this.form(el),
      ed: id => this.form(el, OP.cita(id)),
      ca: id => { const c = OP.cita(id); UI.confirmar(`¿Cancelar la cita ${c.id} (${TIPO_TXT[c.tipo]} · ${c.placa || 'interna'})?`, () => { cancelarCita(c); UI.toast(`Cita ${c.id} cancelada.`); this.render(el); }, 'Cancelar cita'); },
      masiva: () => this.masiva(el),
    });
  },
  form(el, c = null) {
    UI.modal(c ? `Editar cita ${c.id}` : 'Nueva cita', formCita(c || {}), [['Cerrar', null], [c ? 'Guardar cambios' : 'Registrar cita', d => {
      const nc = leerCita(d, c ? { id: c.id } : {}), errs = guardarCita(nc, !!c);
      if (errs) { d.querySelector('#fc_err').innerHTML = `<div class="val er">${errs.map(esc).join('<br>')}</div>`; return false; }
      UI.toast(c ? `Cita ${c.id} actualizada.` : `Cita ${ST.citas[ST.citas.length - 1].id} registrada y programada.`); this.render(el); }]], 720);
  },
  masiva(el) {
    const filas = SEED.citas.carga_masiva_demo.map(r => ({ ...r, clase: 'EXTERNA', prioridad: 'Normal', ventana_fin: hhmm(minDe(r.ventana) + 60), fecha: FECHA, contenedor: r.contenedor || null, conductor: 'Por confirmar' }));
    const res = filas.map(r => [r, ...Citas.validar(r, ctxCitas())]);
    UI.modal('Carga masiva de citas · archivo citas_transportistas.xlsx', `<p class="mut">Archivo de ejemplo con ${filas.length} citas. El sistema valida cada fila con las reglas de P.09–P.11 antes de importar.</p>
      ${UI.tabla([['Tipo', x => TIPO_TXT[x[0].tipo]], ['Ventana', x => x[0].ventana], ['Placa', x => x[0].placa || '—'], ['Contenedor / booking', x => x[0].contenedor || x[0].booking], ['Resultado', x => x[1] ? '<span class="ok">✓ Válida</span>' : `<span class="er">${x[2].map(esc).join('<br>')}</span>`]], res)}`,
      [['Cancelar', null], [`Importar ${res.filter(x => x[1]).length} válidas`, () => { let n = 0; for (const [r, ok] of res) if (ok && !guardarCita({ ...r }, false)) n++; UI.toast(`${n} citas importadas y programadas.`); this.render(el); }]], 860);
  },
  refrescar(el, tipo) { if (tipo === 'gate' && !$('#modal')) this.render(el); },
});

// ======================= PLAN DE MOVIMIENTOS =======================
UI.registrar('plan', {
  render(el) {
    const s = this.s = this.s || { tab: 'vigente', eq: '' }, P = ST.plan, ap = puede('plan', 'aprobar'), ed = puede('plan', 'editar');
    const prop = P.propuesta;
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Plan de movimientos</h2><span class="tag">v${P.version} · ${P.estado} · aprobado ${P.aprobado}</span>${prop ? UI.chip('Propuesta pendiente de aprobación', '#f2c230') : ''}</div>
      <div class="tabs">${[['vigente', 'Plan vigente'], ['calibrar', 'Calibración y nueva propuesta'], ['comparar', 'Tradicional vs optimizado']].map(([k, n]) => `<a data-t="${k}" class="${s.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div><div id="pC" class="col"></div></div>`;
    $$('.tabs a').forEach(a => a.onclick = () => { s.tab = a.dataset.t; this.render(el); });
    const C = $('#pC');
    if (s.tab === 'vigente') {
      const I = P.items.filter(i => !s.eq || i.equipo === s.eq).sort((a, b) => a.inicio - b.inicio), cnt = e => P.items.filter(i => i.estado === e).length;
      C.innerHTML = `<div class="kps">${['Pendiente', 'En ejecución', 'Completada', 'No atendida', 'Cancelada'].map(e => UI.kpi(e, cnt(e))).join('')}${UI.kpi('Remociones ejecutadas', ST.movs.filter(m => m.tipo === 'REMOCION').length)}</div>
        <div class="tools">${UI.sel('pe', [['', 'Todos los equipos'], ...ST.equipos.map(e => [e.codigo, e.codigo])], s.eq).replace('<select', '<select class="in"')}<span class="mut">${I.length} tareas · la secuencia de cada grúa se recalcula con el estado real del patio al iniciar cada tarea</span></div>
        <div class="card" style="padding:0;overflow:auto;max-height:62vh">${UI.tabla([['Inicio', i => hhmm(i.inicio)], ['Equipo', i => i.equipo], ['Cita', i => `${i.cita}${i.agregada ? ' ' + UI.chip('agregada', '#22d3ee') : ''}`], ['Operación', i => { const c = OP.cita(i.cita); return c ? `${TIPO_TXT[c.tipo]} · <span class="mono">${esc(contDeCita(c))}</span>` : ''; }],
          ['Movimientos', i => (i.movs_plan || []).length ? (i.movs_plan || []).map(m => `${m.tipo === 'REMOCION' ? '↻' : '•'} ${m.desde}→${m.hacia}`).join('<br>') : '<span class="mut">se calcula al iniciar</span>'],
          ['Estado', i => UI.chip(i.estado, { Pendiente: '#8aa0ad', 'En ejecución': '#22d3ee', Completada: '#2fd12a', 'No atendida': '#ff5a4a', Cancelada: '#56636b' }[i.estado])],
          ['', i => ed && i.estado === 'Pendiente' ? `<select class="in" data-re="${i.cita}">${ST.equipos.filter(e => e.estado === 'Operativo').map(e => `<option ${e.codigo === i.equipo ? 'selected' : ''}>${e.codigo}</option>`).join('')}</select> ${UI.btn('↑ Priorizar', 'pr:' + i.cita, { cls: 'sm' })}` : '']], I)}</div>`;
      $('#pe').onchange = e => { s.eq = e.target.value; this.render(el); };
      C.querySelectorAll('[data-re]').forEach(x => x.onchange = () => { const i = OP.item(x.dataset.re), a = i.equipo; i.equipo = x.value; auditar('plan', `Reasignación de ${i.cita}`, a, i.equipo); UI.toast(`${i.cita} reasignada a ${i.equipo}`); });
      acciones(C, { pr: id => { const i = OP.item(id), a = i.inicio; i.inicio = Math.max(ST.T, Math.min(...P.items.filter(x => x.equipo === i.equipo && x.estado === 'Pendiente').map(x => x.inicio)) - 1); auditar('plan', `Priorización de ${id}`, hhmm(a), hhmm(i.inicio)); UI.toast(`${id} pasa primero en ${i.equipo}.`); this.render(el); } });
    } else if (s.tab === 'calibrar') {
      const p = prop ? prop.parametros : P.parametros;
      C.innerHTML = `<div class="row"><div class="card" style="flex:0 0 380px"><h3>Calibración gerencial</h3>
        ${UI.campo('Objetivo', UI.sel('ko', [['equilibrio', 'Equilibrio sostenible'], ['servicio', 'Servicio (menor TTT)'], ['costos', 'Costos (menos remociones)']], p.objetivo))}
        ${UI.campo('Eficiencia (prioridad por cercanía)', UI.sel('kf', [['A', 'A · no prioriza cercanía'], ['B', 'B · balanceada'], ['C', 'C · prioriza cercanía']], p.eficiencia))}
        ${UI.campo('Servicio', UI.sel('ks', [['E', 'E · urgentes primero'], ['F', 'F · FIFO por antigüedad'], ['G', 'G · estándar']], p.servicio))}
        ${UI.campo('Capacidad máxima del depósito (%)', UI.inp('kc', p.capacidad_depot_pct, 'type="number" min="50" max="100"'))}${UI.campo('Meta de TTT (min)', UI.inp('kt', p.meta_ttt_min, 'type="number"'))}
        <label class="cp" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="kh" ${p.habilitar_simultaneo ? 'checked' : ''}> <span>Habilitar recursos en simultáneo (el reach stacker apoya en vacíos)</span></label>
        ${ed ? UI.btn('Generar propuesta', 'gen', { cls: 'pri' }) : '<p class="mut">Solo lectura</p>'}</div>
        <div class="card"><h3>Propuesta</h3>${prop ? `<div class="kvs"><span>Generada</span><b>${prop.generado}</b><span>Citas replanificadas</span><b>${prop.citas}</b><span>Estado</span><b>${prop.estado}</b></div>
          ${cmpTabla(prop.tradicional, prop.optimizado)}<div class="tools" style="margin-top:12px">${ap ? UI.btn('Aprobar y enviar a las grúas', 'apr', { cls: 'pri' }) : ''}${ed && prop.estado === 'Propuesta' && !ap ? UI.btn('Enviar a aprobación', 'env', { cls: 'pri' }) : ''}${ed ? UI.btn('Descartar', 'des', { cls: 'sec' }) : ''}</div>`
          : '<p class="mut">Ajuste los parámetros y genere una propuesta. El motor replanifica las citas pendientes con el estado actual del patio y la compara contra el método tradicional (FIFO).</p>'}</div></div>`;
      acciones(C, {
        gen: () => { const par = { ...P.parametros, objetivo: $('#ko').value, eficiencia: $('#kf').value, servicio: $('#ks').value, capacidad_depot_pct: +$('#kc').value, meta_ttt_min: +$('#kt').value, habilitar_simultaneo: $('#kh').checked };
          UI.toast('Calculando plan óptimo…'); setTimeout(() => { P.propuesta = OP.proponerPlan(par); auditar('plan', 'Generación de propuesta', null, `${P.propuesta.citas} citas · ${par.objetivo}`); this.render(el); }, 30); },
        env: () => { prop.estado = 'Pendiente de aprobación'; aviso(`Plan propuesto por ${usuarioActual().nombre} pendiente de aprobación.`, 'alerta', 'JEFE'); auditar('plan', 'Envío a aprobación'); UI.toast('Enviado al jefe de patio para aprobación.'); this.render(el); },
        apr: () => { OP.aprobarPlan(prop, usuarioActual()); UI.toast(`Plan v${P.version} aprobado y enviado a las grúas.`); this.render(el); },
        des: () => { P.propuesta = null; auditar('plan', 'Propuesta descartada'); this.render(el); },
      });
    } else {
      const c = P.comparacion; C.innerHTML = `<div class="card"><h3>Mismo día, dos formas de planificar</h3>${cmpTabla(c.tradicional, c.optimizado)}<p class="nota" style="margin-top:12px">Tradicional: el patiero atiende por orden de llegada y toma el contenedor más antiguo que ve libre (FIFO). Optimizado: el motor elige el contenedor accesible, la calle con menos remociones y el destino que no tapa contenedores comprometidos.</p></div>`;
    }
  },
  refrescar(el, tipo) { if (['plan', 'tarea'].includes(tipo) && !$('#modal') && this.s && this.s.tab === 'vigente') this.render(el); },
});
function cmpTabla(t, o) {
  const F2 = [['Remociones', 'remociones', 0, -1], ['Remociones por retiro', 'remociones_por_retiro', 2, -1], ['Movimientos', 'movimientos', 0, -1], ['Metros recorridos', 'metros', 0, -1], ['Horas-máquina', 'horas_maquina', 2, -1], ['TTT promedio (min)', 'ttt_prom', 1, -1], ['Cumplimiento TTT (%)', 'cumplimiento_ttt', 1, 1], ['Fin del turno', 'fin_turno', null, -1]];
  return UI.tabla([['Indicador', r => r[0]], ['Tradicional', r => r[2] === null ? t[r[1]] : fmtN(t[r[1]], r[2]), 'r'], ['Optimizado', r => `<b>${r[2] === null ? o[r[1]] : fmtN(o[r[1]], r[2])}</b>`, 'r'],
    ['Diferencia', r => { if (r[2] === null) return ''; const d = o[r[1]] - t[r[1]], bien = d * r[3] > 0; return `<span class="${d === 0 ? 'mut' : bien ? 'ok' : 'er'}">${d > 0 ? '+' : ''}${fmtN(d, r[2])}${t[r[1]] ? ` (${d > 0 ? '+' : ''}${fmtN(100 * d / t[r[1]], 0)} %)` : ''}</span>`; }, 'r']], F2);
}

// ======================= PORTAL DEL TRANSPORTISTA =======================
UI.registrar('portal', {
  render(el) {
    const u = usuarioActual(), mias = ST.citas.filter(c => c.transportista === u.empresa).sort((a, b) => a.ventana < b.ventana ? -1 : 1);
    const act = mias.filter(c => !['Despachada', 'Cancelada', 'Rechazada en gate', 'Atendida'].includes(c.estado));
    el.innerHTML = `<div class="pg"><div class="ph"><h2>${esc(u.empresa)}</h2><span class="tag">Portal del transportista</span><span class="sp"></span>${UI.btn('+ Solicitar cita', 'nueva', { cls: 'pri' })}</div>
      <div class="kps">${UI.kpi('Citas de hoy', mias.length)}${UI.kpi('Activas', act.length)}${UI.kpi('En el depósito', mias.filter(c => ['En cola de gate', 'En patio', 'En atención', 'Lista para salida'].includes(c.estado)).length)}${UI.kpi('Despachadas', mias.filter(c => c.estado === 'Despachada').length)}</div>
      <div class="card"><h3>Disponibilidad de ventanas</h3><div class="tools">${ST.ventanas.map(v => { const n = cupoLibre(v), pas = minDe(v) + 60 <= ST.T; return `<span class="chip" style="--c:${pas ? '#56636b' : n > 5 ? '#2fd12a' : n > 0 ? '#f2c230' : '#ff5a4a'}">${v} · ${pas ? 'cerrada' : n + ' cupos'}</span>`; }).join('')}</div></div>
      <div class="card" style="padding:0;overflow:auto">${UI.tabla([['Cita', c => `<b>${c.id}</b>`], ['Operación', c => TIPO_TXT[c.tipo]], ['Ventana', c => `${c.ventana}–${c.ventana_fin}`], ['Placa', c => `<span class="mono">${c.placa}</span>`], ['Contenedor', c => `<span class="mono">${esc(c.contenedor ? F(c.contenedor) : c.contenedor_asignado ? F(c.contenedor_asignado) : 'booking ' + (c.booking || c.naviera))}</span>`],
        ['Estado', c => UI.estadoCita(c.estado)], ['Tiempo en depósito', c => c.t_gate_in ? `${fmtN((c.t_gate_out || ST.T) - c.t_llegada, 0)} min` : '—'],
        ['', c => editable(c) ? UI.btn('Modificar', 'ed:' + c.id, { cls: 'sm' }) + ' ' + UI.btn('Cancelar', 'ca:' + c.id, { cls: 'sm dan' }) : '']], mias, { vacio: 'Sin citas hoy' })}</div></div>`;
    acciones(el, {
      nueva: () => this.form(el), ed: id => this.form(el, OP.cita(id)),
      ca: id => { const c = OP.cita(id); UI.confirmar(`¿Cancelar la cita ${c.id}?`, () => { cancelarCita(c); UI.toast('Cita cancelada.'); this.render(el); }, 'Cancelar cita'); },
    });
  },
  form(el, c = null) {
    const u = usuarioActual();
    UI.modal(c ? `Modificar cita ${c.id}` : 'Solicitar cita', formCita(c || {}, u.empresa), [['Cerrar', null], [c ? 'Guardar' : 'Solicitar', d => {
      const nc = leerCita(d, c ? { id: c.id } : {}, u.empresa), errs = guardarCita(nc, !!c);
      if (errs) { d.querySelector('#fc_err').innerHTML = `<div class="val er">${errs.map(esc).join('<br>')}</div>`; return false; }
      UI.toast(c ? 'Cita modificada.' : `Cita ${ST.citas[ST.citas.length - 1].id} confirmada. Preséntese en el gate en su ventana.`); this.render(el); }]], 720);
  },
  refrescar(el, tipo) { if (['gate', 'tarea'].includes(tipo) && !$('#modal')) this.render(el); },
});
