// Módulo «Servidor y laboratorio»: une la interfaz con el backend FastAPI.
//  - Estado del servidor y paridad de motores: el turno completo calculado en Python (servidor) frente al mismo
//    turno calculado en JavaScript (este navegador). Deben coincidir cifra por cifra.
//  - Verificación independiente de la cadena de eventos (SHA-256 con hashlib) y respaldo del estado.
//  - Laboratorio del gemelo (ciclo Tomar–Dejar medido, optimizador por fecha de salida, OCR) y evidencias (metricas.csv).
const API = {
  async error(r) { try { const j = await r.json(); return typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail); } catch (e) { return `HTTP ${r.status}`; } },
  async get(ruta) { const r = await fetch(ruta); if (!r.ok) throw new Error(await API.error(r)); return r.json(); },
  async post(ruta, cuerpo) {
    const r = await fetch(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    if (!r.ok) throw new Error(await API.error(r)); return r.json();
  },
};

// Mismo cálculo que backend/app/sistema.py::calcular_turno, con los motores JavaScript y la misma semilla.
function turnoNavegador() {
  const S = SEED, copia = o => JSON.parse(JSON.stringify(o)), t0 = performance.now();
  const [tr, op] = MotorPlan.comparar(S.deposito, copia(S.gemelo.contenedores), copia(S.citas.citas), S.parametros);
  const per = new Percepcion.Motor(S.deposito, copia(S.gemelo.contenedores), copia(S.fisico.contenedores), op.plan, S.citas.citas, S.escenario.asignacion, S.escenario.inicio_equipos).simular();
  const tz = new Trazabilidad.Motor(S.deposito, S.citas.citas, op.plan, per, S.escenario).construir();
  const kp = new KPIs.Indicadores(S.deposito, S.gemelo.contenedores, S.fisico.contenedores, S.citas.citas, { tradicional: tr, optimizado: op }, per, tz).calcular();
  return { plan: { tradicional: tr.kpi, optimizado: op.kpi }, percepcion: per.kpi,
    trazabilidad: { ...tz.kpi, ultimo_hash: tz.registro[tz.registro.length - 1].hash }, kpis: kp.indicadores, ms: performance.now() - t0 };
}

// Filas de comparación [grupo, indicador, valor servidor, valor navegador]
function filasParidad(srv, nav) {
  const F = [], P = [['citas', 'Citas'], ['atendidas', 'Citas atendidas'], ['remociones', 'Remociones'], ['remociones_fondo', 'Remociones de fondo'], ['movimientos', 'Movimientos'],
    ['metros', 'Metros recorridos'], ['horas_maquina', 'Horas-máquina'], ['ttt_prom', 'TTT promedio (min)'], ['cumplimiento_ttt', 'Cumplimiento de TTT (%)'], ['fin_turno', 'Fin de turno']];
  for (const pol of ['tradicional', 'optimizado']) for (const [k, n] of P) F.push([`Plan ${pol}`, n, srv.plan[pol][k], nav.plan[pol][k]]);
  for (const [k, n] of [['lecturas', 'Lecturas de código'], ['intentos_ocr', 'Intentos de lectura'], ['tasa_ocr', 'Tasa de lectura (%)'], ['contenedores_verificados', 'Contenedores verificados'],
    ['pct_rumas_verificadas', 'Rumas verificadas (%)'], ['alertas', 'Alertas'], ['movimientos', 'Movimientos Tomar–Dejar'], ['ciclo_prom_min', 'Ciclo promedio (min)']])
    F.push(['Percepción (simulada)', n, srv.percepcion[k], nav.percepcion[k]]);
  for (const [k, n] of [['eventos', 'Eventos encadenados'], ['trazabilidad_completa_pct', 'Trazabilidad completa (%)'], ['verificaciones', 'Verificaciones'], ['incidencias', 'Incidencias'],
    ['notificaciones', 'Notificaciones'], ['cadena_integra', 'Cadena íntegra'], ['ultimo_hash', 'Huella del último evento']])
    F.push(['Trazabilidad', n, srv.trazabilidad[k], nav.trazabilidad[k]]);
  const kn = Object.fromEntries(nav.kpis.map(i => [i.clave, i]));
  for (const i of srv.kpis) F.push(['Indicadores (KPI)', `${i.nombre} (${i.unidad})`, i.valor, (kn[i.clave] || {}).valor]);
  return F;
}
const igual = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b;
const corto = v => typeof v === 'string' && v.length > 20 ? `<span class="mono" title="${esc(v)}">${v.slice(0, 16)}…</span>` : v === true ? 'Sí' : v === false ? 'No' : esc(v);

async function htmlVerificacionServidor() {
  try {
    const r = await API.post('/api/v1/trazabilidad/verificar', { registro: ST.registro });
    auditar('trazabilidad', 'Verificación de integridad en el servidor', null, r.integra ? 'Íntegra' : 'Rota en #' + r.primer_evento_alterado);
    return r.integra ? `<div class="val ok">✓ Servidor (${esc(r.verificado_con)}): cadena íntegra, ${fmtN(r.eventos)} eventos verificados en ${fmtN(r.tiempo_ms, 1)} ms${r.ultimo_hash ? `, último hash ${r.ultimo_hash.slice(0, 24)}…` : ''}</div>`
      : `<div class="val er">✗ Servidor: cadena rota en el evento #${r.primer_evento_alterado}.</div>`;
  } catch (e) { return `<div class="val er">No se pudo verificar en el servidor: ${esc(e.message)}</div>`; }
}

UI.registrar('servidor', {
  render(el) {
    const s = this.s = this.s || { tab: 'srv', salud: null, turno: null, nav: null, err: null, cadena: '', resp: '', met: null, filtro: '', pos: 'PA02C.2', posR: '' };
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Servidor y laboratorio</h2><span class="tag">Backend FastAPI · Python</span><span class="tag ds">DATOS_SINTETICOS</span><span class="sp"></span>
        <a class="b" href="/docs" target="_blank" rel="noopener">API · OpenAPI</a></div>
      <div class="tabs">${[['srv', 'Servidor y paridad de motores'], ['cad', 'Cadena y respaldo'], ['lab', 'Laboratorio del gemelo'], ['evi', 'Evidencias (métricas)']].map(([k, n]) => `<a data-t="${k}" class="${s.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div>
      <div id="sv" class="col"></div></div>`;
    $$('.tabs a').forEach(a => a.onclick = () => { s.tab = a.dataset.t; this.render(el); });
    this[s.tab]($('#sv'), s, el);
  },

  // ---------------- servidor y paridad ----------------
  srv(C, s, el) {
    const pintar = () => this.render(el), H = s.salud, T = s.turno, N = s.nav;
    if (!H && !s.err) { API.get('/health').then(h => API.get('/api/v1/iso/ocr-estado').then(o => { s.salud = { ...h, ocr: o }; if (UI.actual() === 'servidor' && s.tab === 'srv') pintar(); })).catch(e => { s.err = e.message; pintar(); }); }
    const filas = T && N ? filasParidad(T, N) : null, distintas = filas ? filas.filter(f => !igual(f[2], f[3])).length : 0, m = T ? T.plan.mejora_pct : null;
    C.innerHTML = `<div class="kps">
        ${UI.kpi('Servidor', s.err ? 'Sin conexión' : H ? 'En línea' : '…', s.err ? esc(s.err) : H ? `versión ${esc(H.version)}` : 'consultando /health', s.err ? 'var(--r)' : 'var(--g)')}
        ${UI.kpi('Lectura por imagen (OCR)', H ? (H.ocr.disponible ? 'Disponible' : 'No disponible') : '…', H ? esc(H.ocr.mensaje) + ' · opcional' : '')}
        ${UI.kpi('Remociones (plan del día)', T ? `${T.plan.tradicional.remociones} → ${T.plan.optimizado.remociones}` : '—', m ? `−${fmtN(m.remociones, 1)} % · estimación en simulación` : 'tradicional → optimizado', 'var(--c)')}
        ${UI.kpi('Cálculo del turno', T ? `${fmtN(T.duracion_ms.total, 0)} ms` : '—', N ? `navegador: ${fmtN(N.ms, 0)} ms` : 'servidor (Python)')}
        ${UI.kpi('Paridad Python ↔ JavaScript', filas ? (distintas ? `${distintas} diferencias` : '100 %') : '—', filas ? `${filas.length} cifras comparadas` : 'pulse «Comparar motores»', filas ? (distintas ? 'var(--r)' : 'var(--g)') : '')}</div>
      <div class="card"><h3>Paridad de motores</h3>
        <p class="mut">El servidor recalcula el turno completo con los motores en Python (plan de movimientos, percepción simulada, trazabilidad y 14 indicadores) y este navegador hace lo mismo con los motores en JavaScript, sobre la misma semilla de datos sintéticos. Si las dos columnas coinciden, ambas implementaciones son equivalentes.</p>
        <div class="tools">${UI.btn(s.calc ? 'Calculando…' : 'Comparar motores', 'cmp', { cls: 'pri', dis: !!s.calc })}<span class="mut">Todas las cifras son una estimación en simulación con datos sintéticos.</span></div>
        ${s.errT ? `<div class="val er">${esc(s.errT)}</div>` : ''}
        ${filas ? `<div class="val ${distintas ? 'er' : 'ok'}">${distintas ? `✗ ${distintas} cifra(s) no coinciden.` : `✓ ${filas.length} de ${filas.length} cifras coinciden, incluida la huella SHA-256 del último de ${fmtN(T.trazabilidad.eventos)} eventos.`}</div>
          <div class="tw par">${UI.tabla([['Motor', f => esc(f[0])], ['Indicador', f => esc(f[1])], ['Servidor (Python)', f => corto(f[2]), 'num'], ['Navegador (JavaScript)', f => corto(f[3]), 'num'], ['', f => igual(f[2], f[3]) ? '<span class="ok">✓</span>' : '<span class="er">✗</span>']], filas)}</div>` : ''}</div>
      <div class="card"><h3>Posición DERCAS</h3><p class="mut">El servidor interpreta la nomenclatura BLOQUE + FILA + COLUMNA . NIVEL y da su equivalente en el gemelo de laboratorio (bloque, bahía, fila, nivel).</p>
        <div class="tools"><input class="in mono" id="svp" value="${esc(s.pos)}" style="width:130px">${UI.btn('Consultar', 'pos')}</div><div id="svpr">${s.posR}</div></div>`;
    acciones(C, {
      cmp: async () => {
        s.calc = true; s.errT = null; pintar();
        try { s.turno = await API.get('/api/v1/sistema/turno'); await new Promise(r => setTimeout(r, 30)); s.nav = turnoNavegador(); } catch (e) { s.errT = `No se pudo comparar: ${e.message}`; }
        s.calc = false; if (UI.actual() === 'servidor') pintar();
      },
      pos: async () => {
        s.pos = $('#svp').value.trim().toUpperCase();
        try { const r = await API.get('/api/v1/dercas/' + encodeURIComponent(s.pos)), u = r.ubicacion_laboratorio;
          s.posR = `<div class="kvs" style="margin-top:10px"><span>Ruma</span><b class="mono">${r.ruma}</b><span>Nivel</span><b>${r.nivel}</b><span>En el depósito</span><b>${r.existe_en_deposito ? 'Sí · ' + esc(r.uso_bloque) : 'No existe en el layout vigente'}</b>
            <span>Gemelo de laboratorio</span><b class="mono">${u.bloque}-${u.bahia}-${u.fila}-${u.nivel}</b>${r.coordenadas_m ? `<span>Coordenadas</span><b class="mono">x ${r.coordenadas_m.x} · y ${r.coordenadas_m.y} · z ${r.coordenadas_m.z} m</b>` : ''}</div>`;
        } catch (e) { s.posR = `<div class="val er">${esc(e.message)}</div>`; }
        pintar();
      },
    });
    const ip = $('#svp'); if (ip) ip.onkeydown = e => { if (e.key === 'Enter') C.querySelector('[data-act="pos"]').click(); };
  },

  // ---------------- cadena y respaldo ----------------
  cad(C, s, el) {
    const pintar = () => this.render(el), ed = puede('servidor', 'editar');
    C.innerHTML = `<div class="card"><h3>Verificación independiente de la cadena</h3>
        <p class="mut">El registro de este turno (${fmtN(ST.registro.length)} eventos) se generó en el navegador. Aquí se envía al servidor, que recalcula con Python cada huella SHA-256 y comprueba el encadenamiento. Dos implementaciones distintas deben llegar al mismo resultado.</p>
        <div class="tools">${UI.btn('Verificar en el servidor', 'ver', { cls: 'pri', dis: !ST.registro.length })}${ST.registro.length ? '' : '<span class="mut">Aún no hay eventos: inicie la simulación (▶).</span>'}</div><div>${s.cadena}</div></div>
      <div class="card"><h3>Respaldo del estado en el servidor</h3>
        <p class="mut">Guarda una copia del estado de esta simulación en la memoria del servidor, con su checksum SHA-256, para continuarla en otro navegador. El respaldo se pierde cuando el servidor se reinicia.</p>
        <div class="tools">${UI.btn('Guardar respaldo', 'gua', { dis: !ed })}${UI.btn('Restaurar respaldo', 'res', { dis: !ed })}${ed ? '' : '<span class="mut">Su rol solo puede consultar.</span>'}</div><div>${s.resp}</div></div>`;
    acciones(C, {
      ver: async () => { s.cadena = '<p class="mut">Verificando…</p>'; pintar(); s.cadena = await htmlVerificacionServidor(); if (UI.actual() === 'servidor') pintar(); },
      gua: async () => {
        try { const r = await API.post('/api/v1/sistema/respaldo', { ...ST, sesion: null });
          auditar('servidor', 'Respaldo del estado en el servidor', null, r.checksum.slice(0, 16));
          s.resp = `<div class="val ok">✓ Respaldo guardado · ${fmtN(r.bytes / 1024, 0)} KB · checksum ${r.checksum.slice(0, 24)}…</div>`;
        } catch (e) { s.resp = `<div class="val er">No se pudo guardar: ${esc(e.message)}</div>`; }
        pintar();
      },
      res: () => UI.confirmar('Se reemplazará el estado de esta simulación por el último respaldo del servidor.', async () => {
        try { const r = await API.get('/api/v1/sistema/respaldo'), sesion = ST.sesion;
          if (!r.estado || r.estado.version !== ST.version) throw new Error('El respaldo no corresponde a esta versión del sistema.');
          ST = { ...r.estado, sesion, play: false }; OP.init(); guardar();
          auditar('servidor', 'Restauración del estado desde el servidor', null, r.checksum.slice(0, 16));
          s.resp = `<div class="val ok">✓ Estado restaurado (respaldo de ${esc(r.timestamp)}), hora de simulación ${hhmm(ST.T)}.</div>`; emitir('tick');
        } catch (e) { s.resp = `<div class="val er">No se pudo restaurar: ${esc(e.message)}</div>`; }
        if (UI.actual() === 'servidor') pintar();
      }, 'Restaurar'),
    });
  },

  // ---------------- laboratorio del gemelo ----------------
  lab(C) {
    C.innerHTML = `<div class="nota">Laboratorio TRL 3: gemelo digital mantenido en el servidor con el modelo simplificado bloque–bahía–fila–nivel. Incluye el ciclo Tomar–Dejar con latencia medida, el optimizador de ubicación por fecha de salida, la comparación con 100 y 500 contenedores, el Gate y la validación ISO 6346 (con lectura de imagen si el servidor tiene OCR).
        <a href="/laboratorio/" target="_blank" rel="noopener" style="color:var(--c)">Abrir en una pestaña nueva ↗</a></div>
      <iframe class="lab" src="/laboratorio/" title="Laboratorio del gemelo digital"></iframe>`;
  },

  // ---------------- evidencias ----------------
  evi(C, s, el) {
    const pintar = () => this.render(el);
    if (!s.met && !s.errM) API.get('/api/v1/metricas?limite=5000').then(m => { s.met = m; if (UI.actual() === 'servidor' && s.tab === 'evi') pintar(); }).catch(e => { s.errM = e.message; pintar(); });
    const M = (s.met || []).filter(m => !s.filtro || m.metrica.startsWith(s.filtro)).slice().reverse(), pref = [...new Set((s.met || []).map(m => m.metrica.split('_')[0]))].sort();
    C.innerHTML = `<div class="tools"><select class="in" id="svf"><option value="">Todas las métricas</option>${pref.map(p => `<option value="${p}_" ${s.filtro === p + '_' ? 'selected' : ''}>${p}_*</option>`).join('')}</select>
        ${UI.btn('Actualizar', 'act')}${UI.btn('⬇ Exportar (.xlsx)', 'exp', { dis: !M.length })}<span class="mut">${s.met ? `${fmtN(M.length)} de ${fmtN(s.met.length)} registros de evidencias/metricas.csv` : s.errM ? esc(s.errM) : 'Cargando…'}</span></div>
      <div class="card" style="padding:0;overflow:auto;max-height:68vh">${UI.tabla([['Fecha', m => `<span class="mono">${esc(m.fecha_iso8601.slice(0, 19).replace('T', ' '))}</span>`], ['Versión', m => esc(m.version)], ['Métrica', m => `<b>${esc(m.metrica)}</b>`], ['Valor', m => esc(m.valor), 'num'], ['Condiciones', m => esc(m.condiciones)], ['Notas', m => esc(m.notas)]], M.slice(0, 400), { vacio: 'Sin métricas registradas.' })}</div>
      <p class="nota">Cada métrica se registra con fecha ISO 8601, versión del sistema, condiciones y notas. Las cifras son una estimación en simulación con datos sintéticos.</p>`;
    $('#svf').onchange = e => { s.filtro = e.target.value; pintar(); };
    acciones(C, { act: () => { s.met = null; s.errM = null; pintar(); },
      exp: () => XLSX.descargar(`metricas_${FECHA}.xlsx`, [{ nombre: 'Métricas', filas: [['fecha_iso8601', 'version', 'metrica', 'valor', 'condiciones', 'notas'], ...M.map(m => [m.fecha_iso8601, m.version, m.metrica, m.valor, m.condiciones, m.notas])], anchos: [30, 9, 34, 12, 60, 60] }]) });
  },
});
