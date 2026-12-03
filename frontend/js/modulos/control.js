// Módulos de control: incidencias, trazabilidad (registro encadenado) y reportes / KPI
// ======================= INCIDENCIAS =======================
UI.registrar('incidencias', {
  render(el) {
    const s = this.s = this.s || { f: 'abiertas', sel: null }, r = rolActual(), ed = puede('incidencias', 'editar');
    const F2 = { abiertas: i => i.estado === 'Abierta', mias: i => i.rol === r && i.estado === 'Abierta', seguridad: i => ['FATIGA', 'ZONA_PEATONAL', 'FALTANTE', 'FALLA_ACOPLE', 'PUERTA_ABIERTA'].includes(i.tipo), inventario: i => ['DISCREPANCIA_UBICACION', 'NO_REGISTRADO', 'FALTANTE', 'TOMAR_RECHAZADO', 'DESTINO_OCUPADO', 'MAL_ALINEADO'].includes(i.tipo), grueros: i => i.origen.startsWith('Grúero'), todas: () => true };
    const L = ST.incidencias.filter(F2[s.f]); if (!s.sel && L.length) s.sel = L[0].id; const i = ST.incidencias.find(x => x.id === s.sel);
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Incidencias</h2><span class="sp"></span>${ed ? UI.btn('+ Registrar incidencia', 'nueva', { cls: 'pri' }) : ''}</div>
      <div class="kps">${UI.kpi('Abiertas', ST.incidencias.filter(x => x.estado === 'Abierta').length, '', 'var(--a)')}${UI.kpi('Asignadas a mi rol', ST.incidencias.filter(F2.mias).length)}${UI.kpi('Resueltas', ST.incidencias.filter(x => x.estado === 'Resuelta').length, '', 'var(--g)')}${UI.kpi('Programadas', ST.incidencias.filter(x => x.estado === 'Programada').length)}${UI.kpi('En investigación', ST.incidencias.filter(x => x.estado === 'En investigación').length, '', 'var(--r)')}</div>
      <div class="tools">${[['abiertas', 'Abiertas'], ['mias', 'Asignadas a mi rol'], ['inventario', 'Inventario'], ['seguridad', 'Seguridad'], ['grueros', 'Reportadas por grúeros'], ['todas', 'Todas']].map(([k, n]) => `<button class="b sm ${s.f === k ? 'pri' : ''}" data-f="${k}">${n} · ${ST.incidencias.filter(F2[k]).length}</button>`).join('')}</div>
      <div class="row" style="min-height:420px"><div class="card" style="padding:0;overflow:auto;flex:1.2">${UI.tabla([['Hora', x => x.hora.slice(0, 5)], ['Incidencia', x => `<b>${x.id}</b> ${esc(x.nombre)}<div class="mut" style="font-size:11px">${esc(x.origen)}</div>`], ['Lugar', x => esc(x.posicion || x.equipo || '—')],
        ['Prioridad', x => UI.chip(x.prioridad, x.prioridad === 'Alta' ? '#ff5a4a' : x.prioridad === 'Media' ? '#f2c230' : '#8aa0ad')], ['Estado', x => UI.chip(x.estado, { Abierta: '#f2c230', Resuelta: '#2fd12a', Programada: '#22d3ee', 'En investigación': '#ff5a4a' }[x.estado])]], L, { click: true, sel: x => x.id === s.sel, vacio: 'Sin incidencias en este filtro' })}</div>
        <div class="card" style="flex:1">${i ? this.detalle(i, ed) : '<p class="mut">Seleccione una incidencia.</p>'}</div></div></div>`;
    $$('[data-f]').forEach(b => b.onclick = () => { s.f = b.dataset.f; s.sel = null; this.render(el); });
    UI.enlazarTabla(el, L, x => { s.sel = x.id; this.render(el); });
    acciones(el, {
      nueva: () => { const d = UI.modal('Registrar incidencia', `${UI.campo('Tipo', UI.sel('nt', Object.keys(NOMBRE_INC).filter(k => !['TOMAR_RECHAZADO', 'DESTINO_OCUPADO'].includes(k)).map(k => [k, NOMBRE_INC[k]])))}
        ${UI.campo('Contenedor (opcional)', UI.inp('nc'))}${UI.campo('Ubicación', UI.inp('np', '', 'placeholder="PA03B.2, calle 2, gate…"'))}${UI.campo('Descripción', '<textarea id="nd"></textarea>')}`,
        [['Cancelar', null], ['Registrar', dd => { const t = UI.val(dd, 'nt'), u = usuarioActual(); if (!UI.val(dd, 'nd')) { UI.toast('Describa la incidencia.', 'er'); return false; }
          const inc = OP.incidencia(t, { contenedor: ISO6346.norm(UI.val(dd, 'nc')) || null, posicion: UI.val(dd, 'np') || null, descripcion: UI.val(dd, 'nd'), origen: `Manual · ${ST.roles[u.rol].nombre}`, reporta: u.nombre });
          s.sel = inc.id; s.f = 'todas'; UI.toast(`${inc.id} registrada y notificada.`); this.render(el); }]]); },
      cerrar: (id) => { const x = ST.incidencias.find(y => y.id === id), [, , est, txt] = RESPUESTA[x.tipo];
        UI.modal(`Cerrar ${x.id}`, `${UI.campo('Nuevo estado', UI.sel('ce', ['Resuelta', 'Programada', 'En investigación'], est === 'En investigación' ? 'En investigación' : est))}${UI.campo('Resolución', `<textarea id="cr">${esc(txt)}</textarea>`)}`,
          [['Cancelar', null], ['Guardar', dd => { OP.cerrarIncidencia(x, usuarioActual(), UI.val(dd, 'ce'), UI.val(dd, 'cr')); UI.toast(`${x.id} · ${UI.val(dd, 'ce')}`); this.render(el); }]]); },
      seg: (id) => { const x = ST.incidencias.find(y => y.id === id); UI.modal(`Seguimiento · ${x.id}`, UI.campo('Nota', '<textarea id="sn"></textarea>'), [['Cancelar', null], ['Agregar', dd => { x.seguimiento.push({ hora: hhmmss(ST.T), por: usuarioActual().nombre, nota: UI.val(dd, 'sn') }); guardar(); this.render(el); }]]); },
    });
  },
  detalle(i, ed) {
    const pasos = [[i.hora, '#f2c230', `<b>Detección</b> · ${esc(i.origen)}${i.reporta !== 'Sistema' ? ' · ' + esc(i.reporta) : ''}<br>${esc(i.descripcion)}`],
      ...i.notificaciones.map(n => [n.hora, n.estado === 'Fallido' ? '#ff5a4a' : '#22d3ee', `<b>Aviso ${n.estado.toLowerCase()}</b> · ${esc(n.destinatario)} · ${n.canal}`]),
      [i.hora, '#22d3ee', `<b>Responsable</b> · ${esc(i.responsable)} · prioridad ${i.prioridad}`], ...i.seguimiento.map(s => [s.hora, '#8aa0ad', `<b>Seguimiento</b> · ${esc(s.por)}: ${esc(s.nota)}`]),
      ...(i.cierre ? [[i.cierre, i.estado === 'Resuelta' ? '#2fd12a' : '#22d3ee', `<b>${i.estado}</b> · ${esc(i.por)}<br>${esc(i.resolucion)}`]] : [])];
    const mio = ed && (i.rol === rolActual() || ['JEFE', 'GERENTE', 'ADMIN'].includes(rolActual()) || (i.rol === 'SISTEMA' && rolActual() === 'JEFE'));
    return `<h3>${i.id} · ${esc(i.nombre)}</h3><div class="kvs"><span>Contenedor</span><b class="mono">${i.contenedor ? F(i.contenedor) : '—'}</b><span>Ubicación</span><b>${esc(i.posicion || '—')}</b><span>Equipo</span><b>${esc(i.equipo || '—')}</b><span>Estado</span><b>${i.estado}</b></div>
      <div style="margin-top:12px">${pasos.map(p => `<div style="display:grid;grid-template-columns:70px 14px 1fr;gap:8px;padding:6px 0;font-size:12.8px"><span class="mono mut">${p[0].slice(0, 8)}</span><span style="width:12px;height:12px;border-radius:50%;background:${p[1]};margin-top:3px"></span><span>${p[2]}</span></div>`).join('')}</div>
      ${i.estado === 'Abierta' || i.estado === 'En investigación' || i.estado === 'Programada' ? `<div class="tools" style="margin-top:10px">${mio ? UI.btn('Resolver / cambiar estado', 'cerrar:' + i.id, { cls: 'pri' }) : ''}${ed ? UI.btn('Agregar seguimiento', 'seg:' + i.id) : ''}</div>` : ''}
      ${i.estado === 'Abierta' && !rolManual(i.rol) && i.t_auto !== null ? `<p class="nota" style="margin-top:10px">Si nadie con el rol «${esc(i.responsable)}» está conectado, el sistema simula su respuesta a las ${hhmm(i.t_auto)}.</p>` : ''}`;
  },
  refrescar(el, tipo) { if (tipo === 'incidencia' && !$('#modal')) this.render(el); },
});

// ======================= TRAZABILIDAD =======================
UI.registrar('trazabilidad', {
  render(el) {
    const s = this.s = this.s || { q: '', tab: 'hist', ver: null };
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Trazabilidad y cadena de custodia</h2><span class="tag">${fmtN(ST.registro.length)} eventos encadenados · SHA-256</span></div>
      <div class="tabs">${[['hist', 'Historial del contenedor'], ['reg', 'Registro del turno'], ['int', 'Integridad']].map(([k, n]) => `<a data-t="${k}" class="${s.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div><div id="zC" class="col"></div></div>`;
    $$('.tabs a').forEach(a => a.onclick = () => { s.tab = a.dataset.t; this.render(el); });
    const C = $('#zC');
    if (s.tab === 'hist') {
      const ej = [...new Set(ST.registro.filter(e => e.contenedor && ['TOMAR', 'GATE_IN', 'TOMAR_BLOQUEADO'].includes(e.tipo)).map(e => e.contenedor))].slice(-6).reverse();
      const evs = s.q ? ST.registro.filter(e => e.contenedor === s.q) : [], u = s.q ? ubicar(ST.sis, s.q) : null;
      C.innerHTML = `<div class="tools"><input class="in" id="zq" placeholder="Código de contenedor" value="${esc(s.q)}" style="width:240px">${UI.btn('Buscar', 'bus')}<span class="mut">Recientes:</span>${ej.map(c => `<button class="b sm" data-c="${c}">${F(c)}</button>`).join('')}</div>
        ${s.q ? `<div class="row"><div class="card" style="flex:0 0 300px"><h3 class="mono">${F(s.q)}</h3><div class="kvs"><span>Ubicación actual</span><b>${u ? u.pos : ST.citas.some(c => (c.contenedor === s.q || c.contenedor_asignado === s.q) && c.estado === 'Despachada') ? 'Despachado' : '—'}</b><span>Naviera / tipo</span><b>${u ? u.c.naviera + ' · ' + u.c.tipo_iso : '—'}</b><span>Eventos</span><b>${evs.length}</b><span>Última verificación</span><b>${ST.verificados[s.q] ? hhmm(ST.verificados[s.q]) : '—'}</b></div></div>
          <div class="card" style="flex:1">${evs.length ? `<div class="feed">${evs.map(e => `<div style="grid-template-columns:70px 1fr"><span class="mono mut">${e.hora}</span><span><b>${e.tipo.replace(/_/g, ' ')}</b>${e.desde || e.hacia ? ` <span class="mono" style="color:var(--c)">${e.desde || ''}${e.hacia ? ' → ' + e.hacia : ''}</span>` : ''}<br>${esc(e.detalle)}<small class="mut" style="display:block;font-size:11px">${esc(e.actor)} · ${e.canal}${e.evidencias.length ? ` · 📷 ${e.evidencias.length} evidencia(s)` : ''} · #${e.seq} ${e.hash.slice(0, 12)}…</small></span></div>`).join('')}</div>`
            : '<p class="mut">Este contenedor aún no tiene eventos en el turno. Avance la simulación o elija uno reciente.</p>'}</div></div>` : '<p class="mut">Busque un contenedor para ver quién lo tuvo, dónde estuvo y con qué evidencia.</p>'}`;
      const go = () => { s.q = ISO6346.norm($('#zq').value); this.render(el); }; $('#zq').onkeydown = e => { if (e.key === 'Enter') go(); };
      acciones(C, { bus: go }); C.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { s.q = b.dataset.c; this.render(el); });
    } else if (s.tab === 'reg') {
      const L = ST.registro.slice(-250).reverse();
      C.innerHTML = `<div class="card" style="padding:0;overflow:auto;max-height:70vh">${UI.tabla([['#', e => e.seq], ['Hora', e => e.hora], ['Evento', e => e.tipo.replace(/_/g, ' ')], ['Contenedor', e => e.contenedor ? `<span class="mono">${F(e.contenedor)}</span>` : ''], ['Actor', e => esc(e.actor)], ['Detalle', e => esc(e.detalle).slice(0, 110)], ['Hash anterior → hash', e => `<span class="mono mut" style="font-size:11px">${e.hash_prev.slice(0, 8)} → ${e.hash.slice(0, 8)}</span>`]], L)}</div>`;
    } else {
      C.innerHTML = `<div class="card"><h3>Verificación de integridad</h3><p class="mut">Recalcula la huella SHA-256 de cada evento y comprueba que cada uno apunte al anterior. Si alguien modificara un registro después, la cadena se rompe exactamente ahí.</p>
        <div class="tools">${UI.btn('Verificar cadena', 'ver', { cls: 'pri' })}${UI.btn('Verificar también en el servidor (Python)', 'srv')}</div><div id="zv" style="margin-top:12px">${s.ver ? s.ver : ''}${s.verSrv || ''}</div></div>`;
      acciones(C, { ver: () => { const [ok, roto] = Trazabilidad.verificar(ST.registro); s.ver = ok ? `<div class="val ok">✓ Cadena íntegra: ${fmtN(ST.registro.length)} eventos verificados, último hash ${ST.registro.length ? ST.registro[ST.registro.length - 1].hash.slice(0, 24) : '—'}…</div>` : `<div class="val er">✗ Cadena rota en el evento #${roto}.</div>`; auditar('trazabilidad', 'Verificación de integridad', null, ok ? 'Íntegra' : 'Rota en #' + roto); this.render(el); },
        // segunda opinión: el backend recalcula las huellas con hashlib (ver js/modulos/servidor.js)
        srv: async () => { s.verSrv = '<p class="mut">Verificando en el servidor…</p>'; this.render(el); s.verSrv = await htmlVerificacionServidor(); if (UI.actual() === 'trazabilidad') this.render(el); } });
    }
  },
});

// ======================= REPORTES Y KPI =======================
function kpisVivos() {
  const movs = ST.movs; if (movs.length < 2) return null;
  const lect = Object.keys(ST.verificados).map(c => ({ contenedor: c, resultado: 'CONFIRMADO' })).concat(Object.keys(ST.con_dif).map(c => ({ contenedor: c, resultado: 'DIFERENCIA' })));
  const per = { movimientos: movs, lecturas: lect, alertas: ST.incidencias.map(i => ({ tipo: i.tipo, contenedor: i.contenedor })) };
  const tz = { incidencias: ST.incidencias.map(i => ({ ...i, nombre: i.nombre })), registro: ST.registro };
  const items = ST.plan.items.filter(i => i.estado === 'Completada' || i.estado === 'En ejecución');
  const pr = { tradicional: SEED.plan.tradicional, optimizado: { plan: items.map(i => ({ estado: 'PLANIFICADA', equipo: i.equipo, inicio: i.t_inicio ?? i.inicio, fin: i.t_fin ?? ST.T, movs: movs.filter(m => m.cita === i.cita), fuera_ventana: !!i.fuera_ventana })), kpi: { movimientos: movs.length } } };
  const gem = SEED.gemelo.contenedores.concat(ST.citas.filter(c => c.tipo === 'INGRESO' && c.contenedor).map(c => ({ contenedor: c.contenedor, fecha_ingreso: FECHA })));
  try { return new KPIs.Indicadores(ST.dep, gem, SEED.fisico.contenedores, ST.citas, pr, per, tz, ST.metas || null, ST.tarifas || null).calcular(); } catch (e) { console.error(e); return null; }
}
UI.registrar('reportes', {
  render(el) {
    const K = kpisVivos(), COL = { verde: '#2fd12a', amarillo: '#f2c230', rojo: '#ff5a4a', info: '#22d3ee' };
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Reportes y KPI</h2><span class="tag">Turno 02/12/2026 · al ${hhmm(ST.T)}</span><span class="sp"></span>${UI.btn('⬇ Corte del patio (.xlsx)', 'corte', { cls: 'pri' })}${UI.btn('⬇ Movimientos (.xlsx)', 'movs')}${UI.btn('⬇ Citas (.xlsx)', 'cit')}${UI.btn('⬇ Incidencias (.xlsx)', 'inc')}</div>
      ${K ? `<div class="kps" style="grid-template-columns:repeat(auto-fit,minmax(210px,1fr))">${K.indicadores.map(i => `<div class="kp" style="border-top:3px solid ${COL[i.semaforo]}"><div class="kl">${esc(i.categoria)}</div><div style="font-size:12.5px;font-weight:600;min-height:34px">${esc(i.nombre)}</div>
        <div class="kv" style="color:${COL[i.semaforo]}">${i.clave === 'costo_mov' ? 'S/ ' + fmtN(i.valor, 2) : fmtN(i.valor, ['exactitud', 'ciclo'].includes(i.clave) ? 2 : ['alertas', 'cambios_layout'].includes(i.clave) ? 0 : 1)} <small class="mut">${i.unidad === 'S/' ? '' : i.unidad}</small></div><div class="ks">${esc(i.formula)}</div></div>`).join('')}</div>
        <div class="row"><div class="card"><h3>Movimientos por hora</h3><canvas id="rH" style="width:100%;height:220px"></canvas></div><div class="card"><h3>Ocupación por bloque (al corte)</h3><canvas id="rB" style="width:100%;height:220px"></canvas></div></div>
        <p class="nota">Los indicadores se calculan en vivo con lo ocurrido hasta la hora de la simulación (mismo motor del E5). Antes de iniciar el turno no hay datos suficientes.</p>`
      : '<div class="card"><p class="mut">Aún no hay suficientes movimientos para calcular los indicadores. Inicie la simulación (▶) o adelante el reloj.</p></div>'}</div>`;
    if (K) requestAnimationFrame(() => { const i = Object.fromEntries(K.indicadores.map(x => [x.clave, x])); barras($('#rH'), i.throughput.detalle.por_hora.map(x => [x.hora.slice(0, 2) + 'h', x.mov]));
      barras($('#rB'), i.ocupacion.detalle.por_bloque.map(x => [x.bloque, x.pct]), v => fmtN(v, 0) + '%'); });
    const x = (n, hojas) => { XLSX.descargar(n, hojas); auditar('reportes', `Descarga ${n}`); UI.toast(`⬇ ${n}`); };
    acciones(el, {
      corte: () => x(`corte_${FECHA}_${hhmm(ST.T).replace(':', '')}.xlsx`, [{ nombre: 'Listado', filas: [['Contenedor', 'Naviera', 'Tipo ISO', 'Condición', 'Posición', 'Fecha ingreso', 'Última verificación'], ...contenedoresDe(ST.sis).map(c => [c.contenedor, c.naviera, c.tipo_iso, c.condicion, c.posicion, c.fecha_ingreso, ST.verificados[c.contenedor] ? hhmm(ST.verificados[c.contenedor]) : ''])], anchos: [15, 9, 9, 10, 10, 13, 16] },
        { nombre: 'Ubicaciones', filas: [['Ruma', 'Altura', 'Máximo', 'Tope'], ...Object.keys(ST.sis).sort().map(r => { const b = ST.dep.bloques.find(q => q.codigo === r.slice(0, 2)), p = ST.sis[r]; return [r, p.length, b.niveles_max, p.length ? p[p.length - 1].contenedor : '']; })] }]),
      movs: () => x(`movimientos_${FECHA}.xlsx`, [{ nombre: 'Movimientos', filas: [['Hora tomar', 'Hora dejar', 'Equipo', 'Grúero', 'Cita', 'Tipo', 'Contenedor', 'Origen', 'Destino', 'Corregido por cámaras'], ...ST.movs.map(m => [hhmmss(m.t_tomar), hhmmss(m.desenganche), m.equipo, m.gruero, m.cita, m.tipo, m.contenedor, m.origen, m.destino, m.rechazo ? 'Sí' : ''])] }]),
      cit: () => x(`citas_${FECHA}.xlsx`, [{ nombre: 'Citas', filas: [['Cita', 'Clase', 'Tipo', 'Ventana', 'Transportista', 'Placa', 'Contenedor', 'Estado', 'Llegada', 'Gate in', 'Gate out'], ...ST.citas.map(c => [c.id, c.clase, c.tipo, c.ventana, c.transportista || '', c.placa || '', c.contenedor || c.contenedor_asignado || '', c.estado, c.t_llegada != null ? hhmm(c.t_llegada) : '', c.t_gate_in ? hhmm(c.t_gate_in) : '', c.t_gate_out ? hhmm(c.t_gate_out) : ''])] }]),
      inc: () => x(`incidencias_${FECHA}.xlsx`, [{ nombre: 'Incidencias', filas: [['ID', 'Hora', 'Tipo', 'Prioridad', 'Origen', 'Equipo', 'Contenedor', 'Ubicación', 'Descripción', 'Responsable', 'Estado', 'Cierre', 'Resolución'], ...ST.incidencias.map(i => [i.id, i.hora, i.nombre, i.prioridad, i.origen, i.equipo || '', i.contenedor || '', i.posicion || '', i.descripcion, i.responsable, i.estado, i.cierre || '', i.resolucion || ''])] }]),
    });
  },
});
function barras(cv, L, fmt = v => fmtN(v)) {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; const g = cv.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0);
  const W = r.width, H = r.height, mx = Math.max(1, ...L.map(x => x[1])) * 1.15, bw = (W - 20) / L.length; g.font = '11px Montserrat'; g.textAlign = 'center';
  L.forEach(([l, v], i) => { const h = (H - 34) * v / mx, x = 10 + i * bw; g.fillStyle = '#22d3ee'; g.fillRect(x + bw * .18, H - 20 - h, bw * .64, h); g.fillStyle = '#8aa0ad'; g.fillText(l, x + bw / 2, H - 6); g.fillStyle = '#e6eef2'; g.fillText(fmt(v), x + bw / 2, H - 24 - h); });
}
