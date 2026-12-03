// Motor de operación en vivo: reloj, llegada de camiones, gate, ejecución de tareas por las grúas (motor de plan del E2),
// validación por cámaras (8 ojos del E3) y registro encadenado (E4). Todo lo que el usuario conectado hace a mano,
// el simulador NO lo hace por él (grúero de su equipo, checker en el gate, responsables al cerrar incidencias).
const OP = (() => {
  const VEL = 120, T_TOMAR = 1.5, T_DEJAR = 1.3, T_CUADRE = .5, T_GATE_IN = 6, T_GATE_OUT = 5;
  const PESOS = { servicio: [60, 1], costos: [150, .4], equilibrio: [100, .7] };
  let LY = null;
  const rumaDe = p => p.split('.')[0];
  const gruero = eq => eq.gruero || 'Sin operador';
  const cita = id => ST.citas.find(c => c.id === id);
  const item = id => ST.plan.items.find(i => i.cita === id);
  const alertado = new Set();

  function init() {
    LY = new Percepcion.Layout(ST.dep);
    for (const e of ST.equipos) if (!e.pos) e.pos = LY.acceso(e.inicio);
    alertado.clear(); (ST.alertados || []).forEach(k => alertado.add(k));
  }
  const acceso = (r, lado) => LY.acceso(r, lado);
  const dist = (a, b) => { const R = LY.ruta(a, b); let l = 0; for (let i = 0; i < R.length - 1; i++) l += Math.hypot(R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]); return l; };
  function ruta(a, b) { return LY.ruta(a, b); }

  // ---------------- reloj ----------------
  let ultimo = null;
  function tick(ahora) {
    if (ultimo === null) ultimo = ahora; const dt = Math.min(1, (ahora - ultimo) / 1000); ultimo = ahora;
    if (!ST || !ST.play) return;
    let resto = dt * ST.vel / 60;
    while (resto > 1e-6) { const h = Math.min(.25, resto); ST.T += h; resto -= h; paso(); }
    if (ST.T >= 15 * 60 + 30) { ST.play = false; aviso('Fin del turno simulado (15:30). Puede seguir revisando o reiniciar el día.', 'info'); }
    emitir('tick');
  }
  function avanzar(min) { const fin = ST.T + min; while (ST.T < fin - 1e-6) { ST.T = Math.min(fin, ST.T + .25); paso(); } emitir('tick'); guardar(); }

  // ---------------- un paso de simulación ----------------
  function paso() {
    const T = ST.T;
    if (T >= 420) for (const eq of ST.equipos) if (eq.estado === 'Operativo' && eq.gruero && !eq.face) { eq.face = true;
      evento('ACCESO_OPERADOR', 'Cámara de cabina C8', 'Percepción automática', 'Grúa', `Face ID simulado (sin cámara ni biometría): ${eq.gruero} verificado en ${eq.codigo}. Inicio de turno.`, { equipo: eq.codigo }); }
    for (const c of ST.citas) {
      if (c.estado !== 'Programada') continue;
      const ll = minDe(c.hora_llegada);
      if (T >= ll) { c.t_llegada = ll; c.estado = c.clase === 'EXTERNA' ? 'En cola de gate' : 'En patio'; if (c.clase === 'EXTERNA') emitir('gate'); }
    }
    if (!gateManual()) for (const c of ST.citas) {
      if (c.estado === 'En cola de gate' && T >= c.t_llegada + T_GATE_IN) gateIn(c, null);
      else if (c.estado === 'Lista para salida' && T >= c.t_listo + T_GATE_OUT) gateOut(c, null);
    }
    for (const eq of ST.equipos) {
      if (eq.estado !== 'Operativo') continue;
      if (!manualEquipo(eq.codigo)) {
        while (eq.pasos.length && eq.pasos[0].t <= T) ejecutarPaso(eq, eq.pasos.shift());
        if (!eq.tarea) { const it = siguiente(eq); if (it) iniciar(eq, it, false); }
        else if (!eq.pasos.length) programarPasos(eq);
      }
    }
    for (const i of ST.incidencias) if (i.estado === 'Abierta' && i.t_auto !== null && T >= i.t_auto && !rolManual(i.rol)) cerrarIncidencia(i, null, RESPUESTA[i.tipo][2], RESPUESTA[i.tipo][3]);
    guion(T);
  }
  function guion(T) {   // eventos de seguridad del día simulado
    const eh2 = ST.equipos.find(e => e.codigo === 'EH-02'), rs = ST.equipos.find(e => e.codigo === 'RS-01');
    if (T >= 9 * 60 + 47 && rs && !alertado.has('ZONA|RS-01')) { marca('ZONA|RS-01'); incidencia('ZONA_PEATONAL', { equipo: 'RS-01', posicion: 'Zona de oficina', descripcion: 'RS-01 ingresó a la zona peatonal frente a la oficina administrativa.', origen: 'Automática · GPS de equipo' }); }
    if (T >= 11 * 60 + 20 && eh2 && !manualEquipo('EH-02') && !alertado.has('FATIGA|EH-02')) { marca('FATIGA|EH-02'); incidencia('FATIGA', { equipo: 'EH-02', descripcion: `Cámara de cabina C8: ojos cerrados 2.4 s en ${eh2.gruero}. Alerta sonora en cabina.`, origen: 'Automática · cámara de cabina' }); }
  }
  const marca = k => { alertado.add(k); ST.alertados = [...alertado]; };

  // ---------------- elección e inicio de tareas ----------------
  function lista(c) { return c && (c.estado === 'En patio' || (c.clase === 'INTERNA' && c.estado === 'Programada' && ST.T >= minDe(c.hora_llegada))); }
  function siguiente(eq) {
    const P = ST.plan.items.filter(i => i.equipo === eq.codigo && i.estado === 'Pendiente').sort((a, b) => a.inicio - b.inicio);
    for (const it of P.slice(0, 4)) { const c = cita(it.cita); if (c && (c.estado === 'Cancelada' || c.estado === 'Rechazada en gate')) { it.estado = 'Cancelada'; continue; } if (lista(c) && ST.T >= it.inicio - 8) return it; }
    return null;
  }
  function contsSistema() { return contenedoresDe(ST.sis).map(c => ({ ...c })); }
  function motor() {
    const activas = ST.citas.filter(c => !['Cancelada', 'Despachada', 'Atendida', 'No atendida', 'Rechazada en gate'].includes(c.estado));
    const m = new MotorPlan.Motor(ST.dep, contsSistema(), activas, ST.plan.parametros, ST.equipos.map(e => ({ codigo: e.codigo, pool: e.pool, tipo: e.tipo, inicio: e.inicio })));
    m.pesos = PESOS[ST.plan.parametros.objetivo || 'equilibrio'] || PESOS.equilibrio;
    m.reservados = new Set(activas.filter(c => c.contenedor && c.tipo !== 'INGRESO').map(c => c.contenedor));
    m.demanda = {}; for (const c of activas) if (c.tipo === 'RETIRO' && !c.contenedor) { const k = c.naviera + '|' + c.tipo_iso; m.demanda[k] = (m.demanda[k] || 0) + 1; }
    return m;
  }
  function iniciar(eq, it, manual) {
    const c = cita(it.cita); if (!c) { it.estado = 'Cancelada'; return null; }
    const m = motor(); m.reservados.delete(c.contenedor);
    if (c.tipo === 'RETIRO' && !c.contenedor) { const k = c.naviera + '|' + c.tipo_iso; m.demanda[k] = (m.demanda[k] || 1) - 1; }
    const P = new MotorPlan.Patio(ST.dep, contsSistema(), ST.plan.parametros.capacidad_depot_pct ?? 100);
    const eqS = { codigo: eq.codigo, pool: eq.pool, tipo: eq.tipo, pos: eq.pos.slice() };
    const res = m.ejecutar(P, { ...c, fecha: c.fecha || FECHA }, eqS, true);
    if (!res) { it.estado = 'No atendida'; c.estado = 'No atendida'; aviso(`${c.id}: el motor no encontró contenedor o ubicación (${c.tipo.toLowerCase()} ${c.naviera} ${c.tipo_iso}).`, 'alerta', 'PLANNER'); return null; }
    if (c.tipo === 'RETIRO' && !c.contenedor) { c.contenedor_asignado = res.contenedor;
      evento('CONTENEDOR_ASIGNADO', 'Motor de plan', 'Sistema', 'Sistema', `Booking ${c.naviera} ${c.tipo_iso}: se asigna el contenedor más accesible.`, { contenedor: res.contenedor, cita: c.id }); }
    it.estado = 'En ejecución'; it.t_inicio = ST.T; it.remociones = res.remociones; c.estado = 'En atención';
    eq.tarea = { cita: c.id, movs: res.movs.map(x => ({ ...x })), i: 0, fase: 'IR', inicio: ST.T, externa: c.clase === 'EXTERNA' };
    eq.fase = `Tarea ${c.id}`; eq.pasos = []; eq.segs = [];
    if (!manual) programarPasos(eq);
    emitir('tarea', { eq: eq.codigo }); return eq.tarea;
  }
  // agenda Tomar/Dejar de los movimientos pendientes según distancias reales por calles
  function programarPasos(eq) {
    const tr = eq.tarea; if (!tr) return; let t = ST.T + (tr.externa && tr.i === 0 && tr.fase === 'IR' ? T_CUADRE : 0), pos = eq.pos.slice(); eq.pasos = []; eq.segs = [];
    for (let k = tr.i; k < tr.movs.length; k++) {
      const mv = tr.movs[k], o = mv.desde === 'Camión' ? rumaDe(mv.hacia) : rumaDe(mv.desde), d = mv.hacia === 'Camión' ? o : rumaDe(mv.hacia);
      const a = acceso(o, mv.lado), b = acceso(d, mv.lado_destino || mv.lado);
      if (!(k === tr.i && tr.fase === 'DEJAR')) { const tv = dist(pos, a) / VEL; eq.segs.push({ t0: t, t1: t + tv, a: pos, b: a }); t += tv; eq.pasos.push({ t: t + T_TOMAR * .8, k, acc: 'TOMAR' }); t += T_TOMAR; pos = a; }
      const tv2 = dist(pos, b) / VEL; eq.segs.push({ t0: t, t1: t + tv2, a: pos, b }); t += tv2; eq.pasos.push({ t: t + T_DEJAR * .7, k, acc: 'DEJAR' }); t += T_DEJAR; pos = b;
    }
    eq.pasos.push({ t, acc: 'FIN' });
  }
  function ejecutarPaso(eq, p) {
    if (p.acc === 'TOMAR') tomar(eq, null); else if (p.acc === 'DEJAR') dejar(eq, null); else if (p.acc === 'FIN') finTarea(eq);
  }
  function posEn(eq, T = ST.T) {
    for (const s of eq.segs || []) if (T >= s.t0 && T <= s.t1) { const u = (T - s.t0) / Math.max(1e-6, s.t1 - s.t0), R = ruta(s.a, s.b);
      let L = 0; const ls = []; for (let i = 0; i < R.length - 1; i++) { const l = Math.hypot(R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]); ls.push(l); L += l; }
      let q = u * L; for (let i = 0; i < ls.length; i++) { if (q <= ls[i] || i === ls.length - 1) { const f = ls[i] ? q / ls[i] : 0; return [lerp(R[i][0], R[i + 1][0], cl(f)), lerp(R[i][1], R[i + 1][1], cl(f))]; } q -= ls[i]; } }
    return eq.pos;
  }

  // ---------------- Tomar: validación con la cámara del spreader (C1) ----------------
  function tomar(eq, usuario) {
    const tr = eq.tarea, mv = tr.movs[tr.i], c = cita(tr.cita), g = usuario ? usuario.nombre : gruero(eq), actor = `${g} · ${eq.codigo}`;
    const res = { ok: true, mensajes: [] };
    if (mv.desde === 'Camión') {
      const r = rumaDe(mv.hacia); eq.pos = acceso(r, mv.lado); mv.t_tomar = ST.T; mv.levante = ST.T;
      eq.carga = { contenedor: mv.contenedor, naviera: c.naviera, tipo_iso: c.tipo_iso, condicion: c.condicion || 'AV', fecha_ingreso: FECHA };
      evento('TOMAR', actor, 'Grúero', 'Grúa', `Tomado del chasis del camión ${c.placa || ''} (cuadrado al costado de la ruma). C1 lee ${mv.contenedor} ✓`, { contenedor: mv.contenedor, cita: c.id, equipo: eq.codigo, desde: `Camión ${c.placa || ''}`, evidencias: evid(eq, 4) });
      if (c.estado === 'En atención' && c.clase === 'EXTERNA') { c.estado = 'Lista para salida'; c.t_listo = ST.T; }
      res.mensajes.push('Contenedor tomado correctamente desde el camión.'); tr.fase = 'DEJAR'; emitir('op'); return res;
    }
    let o = rumaDe(mv.desde); const fp = ST.fis[o] || [], fc = fp[fp.length - 1];
    eq.pos = acceso(o, mv.lado); mv.t_tomar = ST.T;
    if (!fc || fc.contenedor !== mv.contenedor) {
      const real = ubicar(ST.fis, mv.contenedor);
      incidencia('TOMAR_RECHAZADO', { equipo: eq.codigo, contenedor: mv.contenedor, posicion: mv.desde, descripcion: `C1 lee ${fc ? fc.contenedor : 'posición vacía'} en ${mv.desde}; el plan esperaba ${mv.contenedor}. Operación bloqueada.`, origen: 'Automática · cámara del spreader' });
      evento('TOMAR_BLOQUEADO', actor, 'Grúero', 'Grúa', `C1 lee ${fc ? fc.contenedor : 'vacío'} en ${mv.desde}: contenedor fuera de ubicación registrada. Operación bloqueada.`, { contenedor: mv.contenedor, cita: c.id, equipo: eq.codigo, desde: mv.desde, evidencias: evid(eq, 1, 'R') });
      res.ok = false; res.leido = fc ? fc.contenedor : null; res.mensajes.push(`Contenedor fuera de ubicación registrada: C1 lee ${fc ? F(fc.contenedor) : 'una posición vacía'}.`);
      if (!real || ST.fis[real.ruma].length !== real.nivel) {   // no está o está tapado: no se puede continuar
        if (!real) incidencia('FALTANTE', { equipo: eq.codigo, contenedor: mv.contenedor, posicion: mv.desde, descripcion: `${mv.contenedor} no está en su posición registrada ni fue visto por las cámaras.`, origen: 'Automática · 8 ojos' });
        abortar(eq, real ? 'El contenedor real está tapado; se reprograma.' : 'Contenedor no ubicado.'); res.abortado = true; return res;
      }
      // corrección del gemelo: lo que la cámara ve manda
      const sR = ubicar(ST.sis, mv.contenedor); if (sR) ST.sis[sR.ruma].splice(sR.nivel - 1, 1);
      if (fc) { const sY = ubicar(ST.sis, fc.contenedor); if (sY) ST.sis[sY.ruma].splice(sY.nivel - 1, 1); const pila = ST.sis[o] = ST.sis[o] || []; pila.splice(Math.min(pila.length, fp.length - 1), 0, { ...fc }); }
      const pr = ST.sis[real.ruma] = ST.sis[real.ruma] || []; pr.splice(real.nivel - 1, 0, { ...real.c });
      evento('GEMELO_CORREGIDO', 'Motor de percepción', 'Sistema', 'Sistema', `Visto por los 8 ojos en ${real.pos}: se corrige el gemelo y se toma de la posición real.`, { contenedor: mv.contenedor, cita: c.id, equipo: eq.codigo, desde: mv.desde, hacia: real.pos });
      res.mensajes.push(`Gemelo corregido: el contenedor está en ${real.pos}. Reubicar la grúa frente a esa ruma.`);
      mv.desde = real.pos; mv.rechazo = true; o = real.ruma; eq.pos = acceso(o, mv.lado);
    }
    const ff = ST.fis[o].pop(), sp = ST.sis[o] || []; const si = sp.findIndex(x => x.contenedor === mv.contenedor); if (si >= 0) sp.splice(si, 1);
    eq.carga = ff; mv.levante = ST.T;
    if (ff.desalineado) delete ff.desalineado;
    const ev = evid(eq, 4);
    evento('TOMAR', actor, 'Grúero', 'Grúa', (mv.tipo === 'REMOCION' ? 'Remoción · ' : '') + `Tomado por el costado desde la calle ${mv.lado === 'FONDO' ? 'posterior' : 'frontal'}. C1 lee ${mv.contenedor} ✓. Contenedor tomado correctamente.`,
      { contenedor: mv.contenedor, cita: c.id, equipo: eq.codigo, desde: mv.desde, evidencias: ev });
    verificar(o, mv.lado, eq);
    res.mensajes.push(res.ok ? 'Contenedor tomado correctamente.' : 'Contenedor tomado en la posición real.'); tr.fase = 'DEJAR'; emitir('op'); return res;
  }
  // ---------------- Dejar: validación de destino ----------------
  function dejar(eq, usuario) {
    const tr = eq.tarea, mv = tr.movs[tr.i], c = cita(tr.cita), g = usuario ? usuario.nombre : gruero(eq), actor = `${g} · ${eq.codigo}`, res = { ok: true, mensajes: [] };
    const cont = eq.carga || { contenedor: mv.contenedor, naviera: c.naviera, tipo_iso: c.tipo_iso, condicion: 'AV', fecha_ingreso: FECHA };
    mv.t_dejar = ST.T; let destino;
    if (mv.hacia === 'Camión') {
      eq.pos = acceso(rumaDe(mv.desde), mv.lado); destino = `Camión ${c.placa || ''}`;
      evento('DEJAR', actor, 'Grúero', 'Grúa', `Contenedor ubicado sobre el chasis del camión ${c.placa || ''} (cuadrado entre la grúa y la ruma). Inventario actualizado.`, { contenedor: cont.contenedor, cita: c.id, equipo: eq.codigo, desde: mv.desde, hacia: destino, evidencias: evid(eq, 2) });
      c.estado = 'Lista para salida'; c.t_listo = ST.T;
    } else {
      const d = rumaDe(mv.hacia), lado = mv.lado_destino || mv.lado; eq.pos = acceso(d, lado);
      const fp = ST.fis[d] = ST.fis[d] || [], sp = ST.sis[d] = ST.sis[d] || [];
      if (fp.length > sp.length) {   // hay contenedores que el sistema no tenía en el destino
        for (let i = sp.length; i < fp.length; i++) { const x = fp[i];
          incidencia('DESTINO_OCUPADO', { equipo: eq.codigo, contenedor: x.contenedor, posicion: `${d}.${i + 1}`, descripcion: `Destino ${mv.hacia} ocupado por ${x.contenedor}, no registrado. Se registra y se deja encima.`, origen: 'Automática · cámara del spreader' });
          if (!ubicar(ST.sis, x.contenedor)) sp.push({ ...x }); }
        res.ok = false; res.mensajes.push('Destino ocupado por un contenedor no registrado: se registró y el contenedor se deja encima.');
      }
      fp.push({ ...cont }); sp.push({ ...cont }); destino = `${d}.${sp.length}`; mv.hacia = destino;
      evento('DEJAR', actor, 'Grúero', 'Grúa', (mv.tipo === 'REMOCION' ? 'Remoción · ' : '') + `Contenedor ubicado correctamente en ${destino}. Movimiento finalizado. Inventario actualizado.`,
        { contenedor: cont.contenedor, cita: c.id, equipo: eq.codigo, desde: mv.desde, hacia: destino, evidencias: evid(eq, 2) });
      verificar(d, lado, eq);
      if (c.tipo === 'TRASLADO_MR' && mv.tipo === 'TRASLADO') c.estado = 'Atendida';
      if (c.tipo === 'INGRESO' && c.clase === 'INTERNA') c.estado = 'Atendida';
    }
    mv.desenganche = ST.T;
    ST.movs.push({ cita: c.id, equipo: eq.codigo, gruero: g, contenedor: cont.contenedor, tipo: mv.tipo, origen: mv.desde, destino: mv.hacia, lado: mv.lado, lado_destino: mv.lado_destino || mv.lado,
      t_tomar: mv.t_tomar ?? ST.T, levante: mv.levante ?? ST.T, t_dejar: mv.t_dejar, desenganche: ST.T, rechazo: !!mv.rechazo, fondo: !!mv.fondo });
    eq.carga = null; res.mensajes.push('Contenedor ubicado correctamente. Inventario actualizado.');
    tr.i++; tr.fase = 'IR';
    if (tr.i >= tr.movs.length && manualEquipo(eq.codigo)) finTarea(eq);
    emitir('op'); guardar(); return res;
  }
  function finTarea(eq) {
    const tr = eq.tarea; if (!tr) return; const it = item(tr.cita), c = cita(tr.cita);
    if (it) { it.estado = 'Completada'; it.t_fin = ST.T; it.fuera_ventana = ST.T > minDe(c.ventana_fin) + 15; }
    if (c && c.estado === 'En atención') c.estado = c.clase === 'EXTERNA' ? 'Lista para salida' : 'Atendida';
    if (c && c.estado === 'Lista para salida' && !c.t_listo) c.t_listo = ST.T;
    eq.horas += (ST.T - tr.inicio) / 60; eq.tarea = null; eq.pasos = []; eq.segs = []; eq.fase = 'Libre'; emitir('tarea', { eq: eq.codigo }); guardar();
  }
  function abortar(eq, motivo) {
    const tr = eq.tarea, it = item(tr.cita), c = cita(tr.cita);
    if (it) { it.estado = 'Pendiente'; it.inicio = ST.T + 20; } if (c) c.estado = c.clase === 'EXTERNA' ? 'En patio' : 'Programada';
    if (eq.carga) { eq.carga = null; }
    eq.tarea = null; eq.pasos = []; eq.segs = []; eq.fase = 'Libre'; aviso(`${tr.cita} interrumpida en ${eq.codigo}: ${motivo}`, 'alerta', 'JEFE');
  }
  const evid = (eq, n, pre = 'F') => { eq.nev = (eq.nev || 0) + 1; return Array.from({ length: n }, (_, j) => `EV-${eq.codigo}-${p2(eq.nev, 4)}-${pre}${j + 1}`); };

  // ---------------- 8 ojos: lo que las cámaras ven al trabajar en una calle ----------------
  function verificar(r, lado, eq) {
    const x = centroR(r).x, fis = { pila: k => ST.fis[k] || [] };
    for (const f of LY.caras) {
      if (f.bloque !== r.slice(0, 2) || Math.abs(f.x - x) > 14.5 || (f.tipo === 'COSTADO' && f.lado !== lado)) continue;
      for (const [k, desde] of LY.columnasVistas(f, fis)) {
        const fp = ST.fis[k] || [], sp = ST.sis[k] || [];
        for (let i = desde; i < fp.length; i++) { const fc = fp[i], sc = sp[i]; ST.lecturas++;
          if (sc && sc.contenedor === fc.contenedor) { ST.verificados[fc.contenedor] = ST.T;
            if (fc.desalineado && !alertado.has('MAL|' + fc.contenedor)) { marca('MAL|' + fc.contenedor); ST.con_dif[fc.contenedor] = 1; incidencia('MAL_ALINEADO', { equipo: eq.codigo, contenedor: fc.contenedor, posicion: `${k}.${i + 1}`, descripcion: `${fc.contenedor} desalineado ${fc.desalineado} m respecto del eje de la ruma.`, origen: 'Automática · 8 ojos' }); }
            if (fc.condicion === 'DM' && !k.startsWith('PG') && !alertado.has('DM|' + fc.contenedor)) { marca('DM|' + fc.contenedor); incidencia('RESTRICCION', { equipo: eq.codigo, contenedor: fc.contenedor, posicion: `${k}.${i + 1}`, descripcion: `${fc.contenedor} (dañado) fuera de la zona de reparaciones.`, origen: 'Automática · 8 ojos' }); }
            continue; }
          if (alertado.has('DIF|' + fc.contenedor)) continue; marca('DIF|' + fc.contenedor); ST.con_dif[fc.contenedor] = 1;
          const loc = ubicar(ST.sis, fc.contenedor);
          if (loc) incidencia('DISCREPANCIA_UBICACION', { equipo: eq.codigo, contenedor: fc.contenedor, posicion: `${k}.${i + 1}`, descripcion: `Visto en ${k}.${i + 1}; el sistema lo registra en ${loc.pos}.`, origen: 'Automática · 8 ojos' });
          else incidencia('NO_REGISTRADO', { equipo: eq.codigo, contenedor: fc.contenedor, posicion: `${k}.${i + 1}`, descripcion: `${fc.contenedor} visto en ${k}.${i + 1} y no figura en el sistema.`, origen: 'Automática · 8 ojos' });
        }
        for (let i = Math.max(desde, fp.length); i < sp.length; i++) { const sc = sp[i]; if (alertado.has('FAL|' + sc.contenedor)) continue;
          if (ubicar(ST.fis, sc.contenedor)) continue; marca('FAL|' + sc.contenedor); ST.con_dif[sc.contenedor] = 1;
          incidencia('FALTANTE', { equipo: eq.codigo, contenedor: sc.contenedor, posicion: `${k}.${i + 1}`, descripcion: `Posición vacía: el sistema registra ${sc.contenedor} en ${k}.${i + 1}. Posible salida no registrada o robo.`, origen: 'Automática · 8 ojos' }); }
      }
    }
  }

  // ---------------- incidencias ----------------
  function incidencia(tipo, o) {
    const [rol, dt, , ] = RESPUESTA[tipo], n = ST.incidencias.length + 1, id = `INC-${p2(n, 3)}`, dest = rol === 'SISTEMA' ? ['JEFE'] : [rol, ...(PRIORIDAD_INC[tipo] === 'Alta' ? ['GERENTE'] : [])];
    const notif = []; dest.forEach((r, j) => usuariosDeRol(r).slice(0, 1).forEach(u => { const fallo = azar(id + r) < .1;
      notif.push({ hora: hhmmss(ST.T + .1), destinatario: `${u.nombre} (${ST.roles[r].nombre})`, canal: 'WhatsApp', estado: fallo ? 'Fallido' : 'Enviado' });
      if (fallo) notif.push({ hora: hhmmss(ST.T + 2.1), destinatario: `${u.nombre} (${ST.roles[r].nombre})`, canal: 'WhatsApp', estado: 'Reintento enviado' }); }));
    const inc = { id, tipo, nombre: NOMBRE_INC[tipo], t: ST.T, hora: hhmmss(ST.T), prioridad: PRIORIDAD_INC[tipo] || 'Media', equipo: o.equipo || null, contenedor: o.contenedor || null, posicion: o.posicion || null,
      descripcion: o.descripcion, origen: o.origen, reporta: o.reporta || 'Sistema', rol, responsable: rol === 'SISTEMA' ? 'Sistema' : ST.roles[rol].nombre, estado: 'Abierta',
      t_auto: dt === null ? null : ST.T + dt, resolucion: null, cierre: null, por: null, notificaciones: notif, seguimiento: [] };
    ST.incidencias.unshift(inc);
    evento('INCIDENCIA', o.reporta ? `${o.reporta} · ${o.equipo}` : `Motor de percepción · ${o.equipo || '—'}`, o.reporta ? 'Grúero' : 'Sistema', o.reporta ? 'Grúa' : 'Sistema', `${id} · ${inc.nombre}: ${o.descripcion}`, { contenedor: inc.contenedor, equipo: inc.equipo, desde: inc.posicion });
    aviso(`${id} · ${inc.nombre}${inc.contenedor ? ' · ' + F(inc.contenedor) : ''}`, inc.prioridad === 'Alta' ? 'critico' : 'alerta', rol);
    if (dt === null && rol !== 'SISTEMA') inc.t_auto = null;
    emitir('incidencia', inc); return inc;
  }
  function cerrarIncidencia(inc, usuario, estado, texto) {
    inc.estado = estado; inc.resolucion = texto; inc.cierre = hhmmss(ST.T); inc.t_cierre = ST.T; inc.por = usuario ? usuario.nombre : (inc.rol === 'SISTEMA' ? 'Sistema' : `${(usuariosDeRol(inc.rol)[0] || {}).nombre || inc.responsable} (simulado)`);
    if (inc.tipo === 'NO_REGISTRADO' && estado === 'Resuelta') { const f = ubicar(ST.fis, inc.contenedor); if (f && !ubicar(ST.sis, inc.contenedor)) { const pila = ST.sis[f.ruma] = ST.sis[f.ruma] || []; pila.splice(f.nivel - 1, 0, { ...f.c }); } }
    if (inc.tipo === 'DISCREPANCIA_UBICACION' && estado === 'Resuelta') { const f = ubicar(ST.fis, inc.contenedor), s = ubicar(ST.sis, inc.contenedor);
      if (f && s && f.pos !== s.pos) { const otro = (ST.sis[f.ruma] || [])[f.nivel - 1]; if (otro) { const fo = ubicar(ST.fis, otro.contenedor); if (fo && fo.pos === s.pos) { ST.sis[f.ruma][f.nivel - 1] = { ...f.c }; ST.sis[s.ruma][s.nivel - 1] = { ...fo.c }; } } } }
    if (inc.tipo === 'MAL_ALINEADO' && estado === 'Resuelta') { const f = ubicar(ST.fis, inc.contenedor); if (f) delete f.c.desalineado; }
    evento('INCIDENCIA_CIERRE', inc.por, usuario ? ST.roles[usuario.rol].nombre : 'Sistema', usuario ? 'Web' : 'Sistema', `${inc.id} · ${estado}: ${texto}`, { contenedor: inc.contenedor, desde: inc.posicion });
    emitir('incidencia', inc); guardar();
  }

  // ---------------- gate ----------------
  function gateIn(c, usuario, datos = {}) {
    c.estado = 'En patio'; c.t_gate_in = ST.T;
    evento('GATE_IN', usuario ? `${usuario.nombre} (Checker de gate)` : 'L. Ramos (Checker de gate · simulado)', 'Checker', 'Móvil',
      `Ingreso autorizado · placa ${c.placa} · ${c.transportista} · conductor ${c.conductor || '—'}` + (c.tipo === 'INGRESO' ? ` · trae ${c.contenedor} (${datos.estado_cont || 'sin daños visibles'})` : ' · viene a retirar'), { contenedor: c.tipo === 'INGRESO' ? c.contenedor : null, cita: c.id });
    emitir('gate'); guardar();
  }
  function gateOut(c, usuario) {
    c.estado = 'Despachada'; c.t_gate_out = ST.T; const cont = c.contenedor || c.contenedor_asignado;
    evento('GATE_OUT', usuario ? `${usuario.nombre} (Checker de gate)` : 'L. Ramos (Checker de gate · simulado)', 'Checker', 'Móvil',
      c.tipo === 'RETIRO' ? `Salida autorizada · ${cont} sobre placa ${c.placa} · contenedor y placa leídos por la cámara de gate.` : `Salida autorizada · camión ${c.placa} sale vacío.`, { contenedor: c.tipo === 'RETIRO' ? cont : null, cita: c.id });
    emitir('gate'); guardar();
  }
  function rechazarGate(c, usuario, motivo) {
    c.estado = 'Rechazada en gate'; const it = item(c.id); if (it && it.estado === 'Pendiente') it.estado = 'Cancelada';
    evento('GATE_RECHAZO', `${usuario.nombre} (Checker de gate)`, 'Checker', 'Móvil', `Ingreso rechazado · placa ${c.placa} · motivo: ${motivo}`, { cita: c.id, contenedor: c.contenedor || null });
    emitir('gate'); guardar();
  }

  // ---------------- plan: programar citas nuevas y recalcular ----------------
  function programar(c) {
    const pool = c.condicion === 'FL' ? 'LLENOS' : 'VACIOS', cand = ST.equipos.filter(e => e.estado === 'Operativo' && (e.pool === pool || e.pool === 'AMBOS'));
    let best = null; for (const e of cand) { const n = ST.plan.items.filter(i => i.equipo === e.codigo && i.estado === 'Pendiente').length; if (!best || n < best[1]) best = [e, n]; }
    if (!best) return null; const ll = Math.max(minDe(c.hora_llegada) + (c.clase === 'EXTERNA' ? T_GATE_IN : 0), ST.T);
    const it = { cita: c.id, equipo: best[0].codigo, inicio: ll, fin: ll + 4, estado: 'Pendiente', movs_plan: [], remociones: null, agregada: true };
    ST.plan.items.push(it); return it;
  }
  function proponerPlan(parametros) {
    const off = Math.max(0, ST.T - 420), pend = ST.citas.filter(c => ['Programada', 'En cola de gate', 'En patio', 'Registrada'].includes(c.estado) && (!item(c.id) || item(c.id).estado === 'Pendiente'));
    const sh = pend.map(c => ({ ...c, hora_llegada: hhmm(Math.max(420, minDe(c.hora_llegada) - off)), ventana_fin: hhmm(Math.max(421, minDe(c.ventana_fin) - off)) }));
    const eqs = ST.equipos.filter(e => e.estado === 'Operativo').map(e => ({ codigo: e.codigo, tipo: e.tipo, pool: parametros.habilitar_simultaneo && e.tipo === 'RS' ? 'AMBOS' : e.pool, inicio: e.inicio }));
    const [tr, op] = MotorPlan.comparar(ST.dep, contsSistema(), sh, parametros, eqs);
    const mov = p => ({ ...p, inicio: p.inicio + off, fin: p.fin + off });
    return { parametros: { ...parametros }, generado: `${hhmm(ST.T)} · ${usuarioActual().nombre}`, citas: pend.length, items: op.plan.map(mov), tradicional: tr.kpi, optimizado: op.kpi, estado: 'Propuesta' };
  }
  function aprobarPlan(prop, usuario) {
    const ids = new Set(prop.items.map(p => p.cita));
    ST.plan.items = ST.plan.items.filter(i => !(ids.has(i.cita) && i.estado === 'Pendiente'))
      .concat(prop.items.map(p => ({ cita: p.cita, equipo: p.equipo, inicio: p.inicio, fin: p.fin, estado: p.estado === 'PLANIFICADA' ? 'Pendiente' : 'No atendida', movs_plan: p.movs, remociones: p.remociones })));
    ST.plan.version++; ST.plan.parametros = { ...prop.parametros }; ST.plan.generado = prop.generado; ST.plan.aprobado = `${hhmm(ST.T)} · ${usuario.nombre}`; ST.plan.estado = 'Aprobado';
    ST.plan.comparacion = { tradicional: prop.tradicional, optimizado: prop.optimizado }; ST.plan.propuesta = null;
    for (const e of ST.equipos) if (e.tipo === 'RS') e.pool = prop.parametros.habilitar_simultaneo ? 'AMBOS' : 'LLENOS';
    evento('PLAN_APROBADO', `${usuario.nombre} (${ST.roles[usuario.rol].nombre})`, ST.roles[usuario.rol].nombre, 'Web', `Plan v${ST.plan.version} aprobado · ${prop.items.length} citas · objetivo ${prop.parametros.objetivo}.`);
    auditar('plan', `Aprobación del plan v${ST.plan.version}`, null, `${prop.items.length} citas`); emitir('plan');
  }

  return { init, tick, avanzar, posEn, iniciar, tomar, dejar, finTarea, programarPasos, incidencia, cerrarIncidencia, gateIn, gateOut, rechazarGate, programar, proponerPlan, aprobarPlan,
    acceso: (r, l) => LY.acceso(r, l), layout: () => LY, cita, item, siguiente, lista, constantes: { T_GATE_IN, T_GATE_OUT } };
})();
