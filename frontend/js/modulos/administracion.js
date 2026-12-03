// Módulos de administración: usuarios y accesos, maestros, depósito y layout, auditoría
UI.registrar('usuarios', {
  render(el) {
    const s = this.s = this.s || { tab: 'us', q: '', rol: '' }, ed = puede('usuarios', 'editar');
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Usuarios y accesos</h2><span class="sp"></span>${ed && s.tab === 'us' ? UI.btn('+ Nuevo usuario', 'nuevo', { cls: 'pri' }) : ''}</div>
      <div class="tabs">${[['us', 'Usuarios'], ['ro', 'Roles y permisos'], ['ac', 'Log de accesos']].map(([k, n]) => `<a data-t="${k}" class="${s.tab === k ? 'on' : ''}">${n}</a>`).join('')}</div><div id="uC" class="col"></div></div>`;
    $$('.tabs a').forEach(a => a.onclick = () => { s.tab = a.dataset.t; this.render(el); });
    const C = $('#uC');
    if (s.tab === 'us') {
      const L = ST.usuarios.filter(u => (!s.rol || u.rol === s.rol) && (!s.q || (u.nombre + u.usuario + (u.email || '')).toLowerCase().includes(s.q.toLowerCase())));
      C.innerHTML = `<div class="kps">${Object.keys(ST.roles).map(r => UI.kpi(ST.roles[r].nombre, ST.usuarios.filter(u => u.rol === r && u.estado === 'Activo').length)).join('')}</div>
        <div class="tools"><input class="in" id="uq" placeholder="Buscar" value="${esc(s.q)}">${UI.sel('ur', [['', 'Todos los roles'], ...Object.keys(ST.roles).map(r => [r, ST.roles[r].nombre])], s.rol).replace('<select', '<select class="in"')}</div>
        <div class="card" style="padding:0;overflow:auto">${UI.tabla([['Usuario', u => `<b class="mono">${u.usuario}</b>`], ['Nombre', u => esc(u.nombre)], ['Rol', u => esc(ST.roles[u.rol].nombre)], ['Asignación', u => esc(u.equipo || u.empresa || '—')], ['Correo', u => esc(u.email || '—')],
          ['Estado', u => UI.chip(u.estado, u.estado === 'Activo' ? '#2fd12a' : '#56636b')], ['Último acceso', u => esc(u.ultimo_acceso || '—')],
          ['', u => ed ? UI.btn('Editar', 'ed:' + u.id, { cls: 'sm' }) + ' ' + UI.btn(u.estado === 'Activo' ? 'Desactivar' : 'Activar', 'tg:' + u.id, { cls: 'sm ' + (u.estado === 'Activo' ? 'dan' : '') }) + ' ' + UI.btn('Clave', 'pw:' + u.id, { cls: 'sm' }) : '']], L)}</div>`;
      $('#uq').onkeydown = e => { if (e.key === 'Enter') { s.q = e.target.value; this.render(el); } }; $('#ur').onchange = e => { s.rol = e.target.value; this.render(el); };
      acciones(el, {
        nuevo: () => this.form(el), ed: id => this.form(el, ST.usuarios.find(u => u.id === +id)),
        tg: id => { const u = ST.usuarios.find(x => x.id === +id); if (u.usuario === usuarioActual().usuario) return UI.toast('No puede desactivar su propio usuario.', 'er');
          const a = u.estado; u.estado = a === 'Activo' ? 'Inactivo' : 'Activo'; auditar('usuarios', `Estado de ${u.usuario}`, a, u.estado); UI.toast(`${u.usuario}: ${u.estado}`); this.render(el); },
        pw: id => { const u = ST.usuarios.find(x => x.id === +id); UI.modal(`Restablecer clave · ${u.usuario}`, UI.campo('Nueva contraseña', UI.inp('np', 'demo')), [['Cancelar', null], ['Guardar', d => { u.clave = UI.val(d, 'np') || 'demo'; auditar('usuarios', `Cambio de clave de ${u.usuario}`); UI.toast('Clave actualizada.'); }]]); },
      });
    } else if (s.tab === 'ro') {
      const mods = Object.keys(MODULOS), ed2 = puede('usuarios', 'aprobar');
      C.innerHTML = `<div class="nota">Nivel de acceso de cada rol por módulo: — sin acceso · ver · editar · aprobar. Los cambios aplican desde el siguiente inicio de sesión y quedan en auditoría.</div>
        <div class="card" style="padding:0;overflow:auto"><table class="tb perm"><thead><tr><th>Módulo</th>${Object.keys(ST.roles).map(r => `<th>${esc(ST.roles[r].nombre)}</th>`).join('')}</tr></thead><tbody>
        ${mods.map(m => `<tr><td><b>${MODULOS[m].icono} ${MODULOS[m].nombre}</b></td>${Object.keys(ST.roles).map(r => { const v = ST.roles[r].permisos[m] || ''; return `<td>${ed2 ? `<select data-r="${r}" data-m="${m}">${[['', '—'], ['ver', 'ver'], ['editar', 'editar'], ['aprobar', 'aprobar']].map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('')}</select>` : (v || '—')}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
      C.querySelectorAll('select[data-r]').forEach(x => x.onchange = () => { const R = ST.roles[x.dataset.r], a = R.permisos[x.dataset.m] || '—'; if (x.value) R.permisos[x.dataset.m] = x.value; else delete R.permisos[x.dataset.m];
        auditar('usuarios', `Permiso ${R.nombre} · ${MODULOS[x.dataset.m].nombre}`, a, x.value || '—'); UI.toast('Permiso actualizado.'); });
    } else {
      C.innerHTML = `<div class="card" style="padding:0;overflow:auto;max-height:70vh">${UI.tabla([['Fecha y hora', a => esc(a.real)], ['Hora simulada', a => a.hora], ['Usuario', a => `<span class="mono">${esc(a.usuario)}</span>`], ['Nombre', a => esc(a.nombre)], ['Rol', a => esc(a.rol)], ['Evento', a => a.evento], ['Resultado', a => `<span class="${a.resultado === 'Exitoso' ? 'ok' : 'er'}">${esc(a.resultado)}</span>`], ['IP', a => `<span class="mono">${a.ip}</span>`]], ST.accesos, { vacio: 'Sin accesos registrados' })}</div>`;
    }
  },
  form(el, u = null) {
    const roles = Object.keys(ST.roles).map(r => [r, ST.roles[r].nombre]), empresas = [...new Set(ST.citas.filter(c => c.transportista).map(c => c.transportista))].sort();
    UI.modal(u ? `Editar usuario · ${u.usuario}` : 'Nuevo usuario', `<div class="frm">${UI.campo('Usuario', UI.inp('fu', u ? u.usuario : '', u ? 'disabled' : ''))}${UI.campo('Nombre', UI.inp('fn', u ? u.nombre : ''))}
      ${UI.campo('Rol', UI.sel('fr', roles, u ? u.rol : 'PLANNER'))}${UI.campo('Correo', UI.inp('fe', u ? u.email : ''))}
      ${UI.campo('Equipo (solo grúero)', UI.sel('fq', [['', '—'], ...ST.equipos.map(e => [e.codigo, e.codigo])], u ? u.equipo || '' : ''))}${UI.campo('Empresa (solo transportista)', UI.sel('fm', [['', '—'], ...empresas.map(e => [e, e])], u ? u.empresa || '' : ''))}
      ${u ? '' : UI.campo('Contraseña inicial', UI.inp('fp', 'demo'))}<div class="full" id="ferr"></div></div>`,
      [['Cancelar', null], ['Guardar', d => { const v = id => (UI.val(d, id) || '').trim(), usr = (v('fu') || '').toLowerCase();
        if (!u && (!usr || ST.usuarios.some(x => x.usuario === usr))) { d.querySelector('#ferr').innerHTML = '<div class="val er">El usuario es obligatorio y no debe repetirse.</div>'; return false; }
        if (!v('fn')) { d.querySelector('#ferr').innerHTML = '<div class="val er">El nombre es obligatorio.</div>'; return false; }
        const datos = { nombre: v('fn'), rol: v('fr'), email: v('fe'), equipo: v('fr') === 'GRUERO' ? v('fq') || null : undefined, empresa: v('fr') === 'TRANSPORTISTA' ? v('fm') || null : undefined };
        if (u) { const a = `${u.nombre} · ${u.rol}`; Object.assign(u, datos); auditar('usuarios', `Edición de ${u.usuario}`, a, `${u.nombre} · ${u.rol}`); }
        else { const n = { id: Math.max(...ST.usuarios.map(x => x.id)) + 1, usuario: usr, clave: v('fp') || 'demo', estado: 'Activo', ultimo_acceso: null, creado: FECHA, ...datos }; ST.usuarios.push(n); auditar('usuarios', `Alta de ${usr}`, null, ST.roles[n.rol].nombre); }
        if (datos.equipo) { const e = ST.equipos.find(x => x.codigo === datos.equipo); if (e) e.gruero = datos.nombre; }
        UI.toast('Usuario guardado.'); this.render(el); }]], 640);
  },
});

UI.registrar('maestros', {
  render(el) {
    const s = this.s = this.s || { tab: 'nav' }, ed = puede('maestros', 'editar');
    const T = { nav: ['Navieras', ST.cat.navieras, [['codigo', 'Código'], ['nombre', 'Nombre'], ['prefijo', 'Prefijo ISO'], ['color', 'Color']]], iso: ['Tipos ISO', ST.cat.tipos_iso, [['codigo', 'Código'], ['descripcion', 'Descripción'], ['largo_pies', 'Largo (pies)'], ['teu', 'TEU']]],
      cond: ['Condiciones', ST.cat.condiciones, [['codigo', 'Código'], ['descripcion', 'Descripción'], ['color', 'Color']]], reg: ['Reglas de negocio', ST.cat.reglas_negocio, [['id', 'ID'], ['regla', 'Regla'], ['activa', 'Activa']]] };
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Maestros</h2></div><div class="tabs">${Object.entries(T).map(([k, v]) => `<a data-t="${k}" class="${s.tab === k ? 'on' : ''}">${v[0]}</a>`).join('')}<a data-t="ven" class="${s.tab === 'ven' ? 'on' : ''}">Ventanas y cupos</a></div><div id="mC" class="col"></div></div>`;
    $$('.tabs a').forEach(a => a.onclick = () => { s.tab = a.dataset.t; this.render(el); });
    const C = $('#mC');
    if (s.tab === 'ven') {
      C.innerHTML = `<div class="card" style="max-width:620px"><h3>Ventanas de atención</h3>${UI.campo('Ventanas (separadas por coma)', UI.inp('mv', ST.ventanas.join(', '), ed ? '' : 'disabled'))}${UI.campo('Cupo por ventana', UI.inp('mc', ST.cupo, `type="number" ${ed ? '' : 'disabled'}`))}${ed ? UI.btn('Guardar', 'gv', { cls: 'pri' }) : ''}</div>`;
      acciones(C, { gv: () => { const a = `${ST.ventanas.join(',')} · ${ST.cupo}`; ST.ventanas = $('#mv').value.split(',').map(x => x.trim()).filter(x => /^\d\d:\d\d$/.test(x)); ST.cupo = +$('#mc').value || ST.cupo; auditar('maestros', 'Ventanas y cupos', a, `${ST.ventanas.join(',')} · ${ST.cupo}`); UI.toast('Guardado.'); } });
      return;
    }
    const [n, L, cols] = T[s.tab];
    C.innerHTML = `<div class="card" style="padding:0;overflow:auto"><table class="tb"><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}${ed ? '<th></th>' : ''}</tr></thead><tbody>${L.map((r, i) => `<tr>${cols.map(([k]) => `<td>${ed && k !== 'codigo' && k !== 'id' ? (typeof r[k] === 'boolean' ? `<input type="checkbox" data-i="${i}" data-k="${k}" ${r[k] ? 'checked' : ''}>` : `<input class="in" data-i="${i}" data-k="${k}" value="${esc(r[k])}" style="width:100%">`) : `<b>${esc(r[k])}</b>`}</td>`).join('')}${ed ? `<td>${UI.btn('Eliminar', 'del:' + i, { cls: 'sm dan' })}</td>` : ''}</tr>`).join('')}</tbody></table></div>
      ${ed ? `<div class="tools">${UI.btn('+ Agregar', 'add')}</div>` : ''}`;
    C.querySelectorAll('[data-k]').forEach(x => x.onchange = () => { const r = L[+x.dataset.i], k = x.dataset.k, a = r[k]; r[k] = x.type === 'checkbox' ? x.checked : (typeof a === 'number' ? +x.value : x.value); auditar('maestros', `${n} · ${r[cols[0][0]]} · ${k}`, String(a), String(r[k])); UI.toast('Guardado.'); });
    acciones(C, { add: () => { const o = {}; cols.forEach(([k]) => o[k] = k === 'activa' ? true : ''); o[cols[0][0]] = s.tab === 'reg' ? 'R' + p2(L.length + 1) : 'NUEVO'; L.push(o); auditar('maestros', `${n} · alta`); this.render(el); },
      del: i => UI.confirmar(`¿Eliminar «${L[+i][cols[1][0]]}» de ${n}?`, () => { const x = L.splice(+i, 1)[0]; auditar('maestros', `${n} · baja`, JSON.stringify(x), null); this.render(el); }, 'Eliminar') });
  },
});

UI.registrar('layout', {
  render(el) {
    const ed = puede('layout', 'editar');
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Depósito y layout</h2><span class="tag">${esc(ST.dep.deposito.nombre)} · ${esc(ST.dep.deposito.ubicacion)}</span></div>
      <div class="row"><div class="card mapa" style="flex:1.2;min-height:420px"><canvas id="lM"></canvas></div><div class="card" style="flex:1"><h3>Datos del depósito</h3><div class="kvs"><span>Código</span><b>${ST.dep.deposito.codigo}</b><span>Capacidad</span><b>${fmtN(capacidad())} posiciones</b><span>Bloques</span><b>${ST.dep.bloques.length}</b><span>Zonas</span><b>${ST.dep.zonas.length}</b><span>Calles</span><b>${esc(ST.dep.deposito.calles || '')}</b></div>
        <p class="nota" style="margin-top:12px">Las calles corren a lo largo del contenedor; la grúa toma siempre por el costado. Rumas centrales de 8 de fondo con acceso por ambas calles; rumas de pared de 4 de fondo con acceso por un lado.</p></div></div>
      <div class="card" style="padding:0;overflow:auto"><table class="tb"><thead><tr><th>Bloque</th><th>Uso</th><th>Rumas por calle</th><th>Fondo</th><th>Niveles máx.</th><th>Acceso</th><th>Equipo</th><th>Tipos permitidos</th><th>Ocupación</th></tr></thead><tbody>
        ${ST.dep.bloques.map((b, i) => { const n = Object.entries(ST.sis).filter(([r]) => r.startsWith(b.codigo)).reduce((s, [, p]) => s + p.length, 0), cap = b.filas * b.columnas.length * b.niveles_max;
          return `<tr><td><b>${b.codigo}</b></td><td>${ed ? `<input class="in" data-i="${i}" data-k="uso" value="${esc(b.uso)}" style="width:100%">` : esc(b.uso)}</td><td>${b.filas}</td><td>${b.columnas.length}</td>
          <td>${ed ? `<input class="in" type="number" min="1" max="7" data-i="${i}" data-k="niveles_max" value="${b.niveles_max}" style="width:64px">` : b.niveles_max}</td>
          <td>${ed ? `<select class="in" data-i="${i}" data-k="acceso">${[['FRENTE,FONDO', 'Ambas calles'], ['FRENTE', 'Solo calle frontal']].map(([k, nn]) => `<option value="${k}" ${(b.acceso || []).join(',') === k ? 'selected' : ''}>${nn}</option>`).join('')}</select>` : (b.acceso || []).join(' / ')}</td>
          <td>${esc(b.equipo)}</td><td>${b.tipos_permitidos.join(', ')}</td><td>${n} / ${cap} (${fmtN(100 * n / cap, 0)} %)</td></tr>`; }).join('')}</tbody></table></div></div>`;
    requestAnimationFrame(() => UI.mapa($('#lM'), { equipos: false }));
    el.querySelectorAll('[data-k]').forEach(x => x.onchange = () => { const b = ST.dep.bloques[+x.dataset.i], k = x.dataset.k, a = Array.isArray(b[k]) ? b[k].join(',') : b[k];
      b[k] = k === 'niveles_max' ? +x.value : k === 'acceso' ? x.value.split(',') : x.value; auditar('layout', `Bloque ${b.codigo} · ${k}`, String(a), String(x.value));
      evento('LAYOUT_MODIFICADO', usuarioActual().nombre, ST.roles[rolActual()].nombre, 'Web', `Bloque ${b.codigo}: ${k} ${a} → ${x.value}`); OP.init(); UI.toast('Layout actualizado y registrado en auditoría.'); });
  },
});

UI.registrar('auditoria', {
  render(el) {
    const s = this.s = this.s || { m: '' }, L = ST.auditoria.filter(a => !s.m || a.modulo === s.m).slice().reverse();
    el.innerHTML = `<div class="pg"><div class="ph"><h2>Auditoría</h2><span class="tag">${ST.auditoria.length} cambios · ${fmtN(ST.registro.length)} eventos operativos · ${ST.accesos.length} accesos</span></div>
      <div class="tools">${UI.sel('am', [['', 'Todos los módulos'], ...Object.keys(MODULOS).map(m => [m, MODULOS[m].nombre])], s.m).replace('<select', '<select class="in"')}${UI.btn('⬇ Exportar (.xlsx)', 'exp')}</div>
      <div class="card" style="padding:0;overflow:auto">${UI.tabla([['Hora', a => a.hora], ['Usuario', a => esc(a.usuario)], ['Rol', a => esc(a.rol)], ['Módulo', a => esc((MODULOS[a.modulo] || {}).nombre || a.modulo)], ['Acción', a => esc(a.accion)], ['Antes', a => `<span class="mut">${esc(a.antes ?? '—')}</span>`], ['Después', a => esc(a.despues ?? '—')]], L, { vacio: 'Aún no hay cambios de configuración, citas o planes en esta simulación.' })}</div></div>`;
    $('#am').onchange = e => { s.m = e.target.value; this.render(el); };
    acciones(el, { exp: () => { XLSX.descargar(`auditoria_${FECHA}.xlsx`, [{ nombre: 'Auditoría', filas: [['Hora', 'Usuario', 'Rol', 'Módulo', 'Acción', 'Antes', 'Después'], ...ST.auditoria.map(a => [a.hora, a.usuario, a.rol, a.modulo, a.accion, a.antes ?? '', a.despues ?? ''])] },
      { nombre: 'Accesos', filas: [['Fecha', 'Usuario', 'Rol', 'Evento', 'Resultado', 'IP'], ...ST.accesos.map(a => [a.real, a.usuario, a.rol, a.evento, a.resultado, a.ip])] }]); } });
  },
});
