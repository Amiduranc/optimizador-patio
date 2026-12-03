// Trazabilidad, cadena de custodia y control BASC · Optimizador de Patio (E4)
// Port 1:1 de src/py/trazabilidad.py (mismo registro encadenado SHA-256). tests/test_paridad_trazabilidad.js verifica la igualdad.
const Trazabilidad = (() => {
  const FECHA = '2026-12-02', FECHA_ANT = '2026-12-01', T_GATE_IN = 6.0, T_GATE_OUT = 5.0, GENESIS = '0'.repeat(64);
  const PERSONAS = { 'Planner': 'M. Ruiz', 'Jefe de patio': 'J. Valdiviezo', 'Checker de gate': 'L. Ramos', 'Documentación': 'C. Silva',
    'Seguridad patrimonial': 'P. Navarro', 'Supervisor SSOMA': 'E. Zapata', 'Gerencia de operaciones': 'R. Castillo' };
  const TIPOS_INCIDENCIA = ['DISCREPANCIA_UBICACION', 'NO_REGISTRADO', 'FALTANTE', 'MAL_ALINEADO', 'TOMAR_RECHAZADO', 'DESTINO_OCUPADO', 'FATIGA', 'ZONA_PEATONAL', 'RESTRICCION'];
  const RESPUESTA = {
    DISCREPANCIA_UBICACION: ['Planner', 22.0, 'Programada', 'Foto revisada: posición marcada en revisión; el gemelo se corrige con la evidencia de la grúa al manipularlo.'],
    NO_REGISTRADO: ['Documentación', 41.0, 'Resuelta', 'Ingreso regularizado: el contenedor llegó sin cita digitada; se registra con su EIR.'],
    FALTANTE: ['Seguridad patrimonial', null, 'En investigación', 'Revisión de CCTV y de salidas de gate del día anterior; reporte BASC abierto.'],
    MAL_ALINEADO: ['Jefe de patio', 48.0, 'Resuelta', 'Contenedor reacomodado en eje; ruma liberada para operar.'],
    TOMAR_RECHAZADO: ['Sistema', 40.0 / 60.0, 'Resuelta', 'Gemelo corregido automáticamente con la posición vista por las cámaras; toma en la posición real.'],
    DESTINO_OCUPADO: ['Sistema', 1.0, 'Resuelta', 'Contenedor intruso registrado; el ingreso se dejó encima y el inventario quedó actualizado.'],
    FATIGA: ['Supervisor SSOMA', 6.0, 'Resuelta', 'Pausa activa de 15 minutos y relevo del operador; equipo detenido durante la pausa.'],
    ZONA_PEATONAL: ['Supervisor SSOMA', 10.0, 'Resuelta', 'Recorrido reconvenido; se refuerza señalización.'],
    RESTRICCION: ['Planner', 30.0, 'Programada', 'Traslado a M&R incluido en las citas internas del día siguiente.'],
    FALLA_ACOPLE: ['Jefe de patio', 18.0, 'Resuelta', 'Mantenimiento revisó el twistlock; equipo liberado tras prueba de giro.'],
    PUERTA_ABIERTA: ['Jefe de patio', 12.0, 'Resuelta', 'Puerta cerrada y precinto de control colocado; evidencia fotográfica adjunta.'],
    DANO_VISIBLE: ['Planner', 25.0, 'Programada', 'Contenedor marcado para inspección IICL y traslado a M&R.'] };
  const NOMBRE_TIPO = { DISCREPANCIA_UBICACION: 'Ubicación no coincide', NO_REGISTRADO: 'Contenedor no registrado', FALTANTE: 'Faltante (posible robo)',
    MAL_ALINEADO: 'Contenedor mal alineado', TOMAR_RECHAZADO: 'Tomar bloqueado', DESTINO_OCUPADO: 'Destino ocupado', FATIGA: 'Somnolencia del operador',
    ZONA_PEATONAL: 'Ingreso a zona peatonal', RESTRICCION: 'Restricción operativa', FALLA_ACOPLE: 'Falla de acoplamiento', PUERTA_ABIERTA: 'Puerta del contenedor abierta', DANO_VISIBLE: 'Daño visible' };
  const PRIORIDAD = { FALTANTE: 'Alta', FATIGA: 'Alta', NO_REGISTRADO: 'Media', DISCREPANCIA_UBICACION: 'Media', TOMAR_RECHAZADO: 'Media', DESTINO_OCUPADO: 'Media',
    MAL_ALINEADO: 'Media', ZONA_PEATONAL: 'Media', FALLA_ACOPLE: 'Media', PUERTA_ABIERTA: 'Media', DANO_VISIBLE: 'Baja', RESTRICCION: 'Baja' };
  const TIPO_CITA = { INGRESO: 'Ingreso', RETIRO: 'Retiro', TRASLADO_MR: 'Traslado a M&R' };
  const MANUALES = [
    ['EH-01', 31, 'FALLA_ACOPLE', 'Catálogo', 'Falla de acoplamiento: un twistlock no giró al primer intento.'],
    ['RS-01', 9, 'PUERTA_ABIERTA', 'Dictado por voz', '«La puerta derecha del contenedor está abierta, no tiene precinto.»'],
    ['EH-02', 58, 'DANO_VISIBLE', 'Dictado por voz', '«Veo una abolladura grande en el techo, cerca de la esquina de las puertas.»']];

  function fnv1a(s) { let h = 0x811C9DC5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function azar(clave) { let a = (fnv1a(clave) + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a) >>> 0;
    t = (((t + (Math.imul(t ^ (t >>> 7), 61 | t) >>> 0)) >>> 0) ^ t) >>> 0; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const redondear = (x, n = 0) => { const k = 10 ** n; return Math.floor(x * k + 0.5) / k; };
  const p2 = (n, w = 2) => String(n).padStart(w, '0');
  const hhmmss = t => { const s = Math.floor(t * 60 + 0.5); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; };
  const sello = t => t < 0 ? [FECHA_ANT, hhmmss(t + 1440.0)] : [FECHA, hhmmss(t)];
  const minutos = hm => { const [h, m] = hm.split(':'); return +h * 60 + +m; };
  // SHA-256 (FIPS 180-4) sobre UTF-8, síncrono, sin dependencias
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const ENC = new TextEncoder(), W = new Uint32Array(64);
  function sha256(str) {
    const d = ENC.encode(str), l = d.length, n = ((l + 9 + 63) >> 6) << 6, b = new Uint8Array(n); b.set(d); b[l] = 0x80;
    const bits = l * 8; b[n - 4] = bits >>> 24; b[n - 3] = (bits >>> 16) & 255; b[n - 2] = (bits >>> 8) & 255; b[n - 1] = bits & 255; b[n - 5] = Math.floor(bits / 4294967296) & 255;
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = (b[o + 4 * i] << 24) | (b[o + 4 * i + 1] << 16) | (b[o + 4 * i + 2] << 8) | b[o + 4 * i + 3];
      for (let i = 16; i < 64; i++) { const x = W[i - 15], y = W[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3), s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0; }
      let a = h0, bb = h1, c = h2, dd = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7)), ch = (e & f) ^ (~e & g), t1 = (h + S1 + ch + K[i] + W[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10)), mj = (a & bb) ^ (a & c) ^ (bb & c), t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (dd + t1) | 0; dd = c; c = bb; bb = a; a = (t1 + t2) | 0; }
      h0 = (h0 + a) | 0; h1 = (h1 + bb) | 0; h2 = (h2 + c) | 0; h3 = (h3 + dd) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const canonico = e => [String(e.seq), e.fecha, e.hora, e.tipo, e.contenedor || '', e.cita || '', e.actor, e.rol, e.equipo || '', e.canal, e.detalle, e.desde || '', e.hacia || '', e.evidencias.join(','), e.hash_prev].join('|');
  function verificar(reg) { let prev = GENESIS; for (const e of reg) { if (e.hash_prev !== prev || sha256(canonico(e)) !== e.hash) return [false, e.seq]; prev = e.hash; } return [true, null]; }

  class Motor {
    constructor(dep, citas, plan, per, esc) { Object.assign(this, { dep, citas, plan, per, esc }); this.ev = []; this.g = 0; }
    evento(t, tipo, actor, rol, canal, detalle, o = {}) {
      const [f, h] = sello(t), tt = redondear(t, 3);
      this.ev.push([tt, this.g++, { t: tt, fecha: f, hora: h, tipo, contenedor: o.contenedor ?? null, cita: o.cita ?? null, actor, rol, equipo: o.equipo ?? null, canal, detalle,
        desde: o.desde ?? null, hacia: o.hacia ?? null, evidencias: o.evidencias || [] }]);
    }
    persona(rol) { return rol in PERSONAS ? `${PERSONAS[rol]} (${rol})` : rol; }
    construir() {
      const gr = Object.fromEntries(this.esc.asignacion.map(a => [a.equipo, a.gruero]));
      this.evento(-420.0, 'LAYOUT_VIGENTE', this.persona('Jefe de patio'), 'Jefe de patio', 'Web', 'Layout v2 activo sin cambios: 7 bloques, calles de 22 m (E1).');
      this.citas.forEach((c, i) => {
        const ext = c.clase === 'EXTERNA', obj = c.contenedor || `booking ${c.naviera} ${c.tipo_iso}`;
        this.evento(-480.0 + i * 1.5, 'CITA_REGISTRADA', ext ? `Portal · ${c.transportista}` : this.persona('Planner'), ext ? 'Transportista' : 'Planner', ext ? 'Portal web' : 'Web',
          `${TIPO_CITA[c.tipo] || c.tipo} · ${obj} · ventana ${c.ventana}–${c.ventana_fin}` + (ext ? ` · placa ${c.placa}` : ''), { contenedor: c.contenedor || null, cita: c.id });
      });
      this.evento(390.0, 'PLAN_CARGADO', this.persona('Planner'), 'Planner', 'Web', `Plan de posicionamientos cargado: ${this.citas.length} citas.`);
      const porCita = Object.fromEntries(this.plan.map(p => [p.cita, p]));
      this.evento(405.0, 'PLAN_APROBADO', this.persona('Jefe de patio'), 'Jefe de patio', 'Web', 'Plan óptimo aprobado (E2) · objetivo: equilibrio sostenible.');
      for (const c of this.citas) if (c.tipo === 'RETIRO' && !c.contenedor) { const p = porCita[c.id];
        if (p && p.contenedor) this.evento(405.0, 'CONTENEDOR_ASIGNADO', 'Motor de plan', 'Sistema', 'Sistema', `Booking ${c.naviera} ${c.tipo_iso}: el plan asigna el contenedor más accesible.`, { contenedor: p.contenedor, cita: c.id }); }
      for (const a of this.per.alertas) if (a.tipo === 'FACE_ID') this.evento(a.t, 'ACCESO_OPERADOR', 'Cámara de cabina C8', 'Percepción automática', 'Grúa', a.mensaje, { equipo: a.equipo });
      const citas = Object.fromEntries(this.citas.map(c => [c.id, c])), kEq = {};
      this.movs = this.per.movimientos; this.movId = this.movs.map(m => { kEq[m.equipo] = (kEq[m.equipo] || 0) + 1; return `MV-${m.equipo}-${p2(kEq[m.equipo], 3)}`; });
      const vistosGate = new Set();
      this.movs.forEach((m, i) => {
        const mid = this.movId[i], c = citas[m.cita] || {}, ev = [1, 2, 3, 4, 5, 6].map(j => `${mid}-F${j}`), ext = c.clase === 'EXTERNA', g = `${gr[m.equipo]} · ${m.equipo}`;
        if (ext && !vistosGate.has(m.cita) && (m.tipo === 'CAMION_A_RUMA' || m.tipo === 'RUMA_A_CAMION')) { vistosGate.add(m.cita);
          this.evento(minutos(c.hora_llegada) + T_GATE_IN - 0.5, 'GATE_IN', this.persona('Checker de gate'), 'Checker', 'Móvil',
            `Ingreso autorizado · placa ${c.placa} · ${c.transportista} · conductor ${c.conductor}` + (m.tipo === 'CAMION_A_RUMA' ? ` · trae ${m.contenedor}` : ' · viene a retirar'),
            { contenedor: m.tipo === 'CAMION_A_RUMA' ? m.contenedor : null, cita: m.cita }); }
        if (m.rechazo) { const rch = this.per.alertas.find(a => a.tipo === 'TOMAR_RECHAZADO' && a.equipo === m.equipo && Math.abs(a.t - m.t_tomar) < 0.001);
          this.evento(m.t_tomar + 21 / 60.0, 'TOMAR_BLOQUEADO', g, 'Grúero', 'Grúa', `C1 lee ${rch.leido} en ${rch.posicion}: contenedor fuera de ubicación registrada. Operación bloqueada.`,
            { contenedor: m.contenedor, cita: m.cita, equipo: m.equipo, desde: rch.posicion, evidencias: [`${mid}-R1`] });
          this.evento(m.t_tomar + 40 / 60.0, 'GEMELO_CORREGIDO', 'Motor de percepción', 'Sistema', 'Sistema', `Visto por los 8 ojos en ${rch.real}: se intercambian los registros y se toma de la posición real.`,
            { contenedor: m.contenedor, cita: m.cita, equipo: m.equipo, desde: rch.posicion, hacia: rch.real }); }
        this.evento(m.levante, 'TOMAR', g, 'Grúero', 'Grúa', (m.tipo === 'REMOCION' ? 'Remoción · ' : '') + `Tomado por el costado desde la calle ${m.lado === 'FRENTE' ? 'frontal' : 'posterior'}. ` + m.val_tomar.slice(-2).join(' '),
          { contenedor: m.contenedor, cita: m.cita, equipo: m.equipo, desde: m.origen, evidencias: ev.slice(0, 4) });
        this.evento(m.desenganche, 'DEJAR', g, 'Grúero', 'Grúa', (m.tipo === 'REMOCION' ? 'Remoción · ' : '') + m.val_dejar.slice(0, 2).join(' '),
          { contenedor: m.contenedor, cita: m.cita, equipo: m.equipo, desde: m.origen, hacia: m.destino, evidencias: ev.slice(4) });
        if (m.tipo === 'RUMA_A_CAMION') this.evento(m.desenganche + T_GATE_OUT, 'GATE_OUT', this.persona('Checker de gate'), 'Checker', 'Móvil',
          `Salida autorizada · ${m.contenedor} sobre placa ${c.placa === undefined ? '' : c.placa} · contenedor y placa leídos por la cámara de gate.`, { contenedor: m.contenedor, cita: m.cita });
      });
      const visto = new Set();
      for (const l of this.per.lecturas) { if (l.resultado !== 'CONFIRMADO') continue; const k = `${l.contenedor}|${Math.floor(l.t / 60.0)}`; if (visto.has(k)) continue; visto.add(k);
        this.evento(l.t, 'VERIFICACION', `Grúa ${l.equipo} · ${l.camara}`, 'Percepción automática', 'Grúa', `Código leído y confirmado en su posición (confianza ${Math.floor(l.confianza * 100 + 0.5)} %).`,
          { contenedor: l.contenedor, equipo: l.equipo, desde: l.posicion }); }
      this.incidencias = []; const cand = [];
      for (const a of this.per.alertas) if (TIPOS_INCIDENCIA.includes(a.tipo)) cand.push([a.t, cand.length, [a.t, a.tipo, 'Automática · 8 ojos', a.equipo, a.contenedor, a.posicion, a.mensaje, a.notificar, a.canal, null]]);
      const movsEq = {}; this.movs.forEach((m, i) => (movsEq[m.equipo] = movsEq[m.equipo] || []).push(i));
      for (const [eq, n, tipo, via, texto] of MANUALES) { const m = this.movs[movsEq[eq][n - 1]], pos = !m.origen.startsWith('Camión') ? m.origen : m.destino;
        cand.push([m.t_tomar + 0.4, cand.length, [m.t_tomar + 0.4, tipo, `Grúero · ${via}`, eq, m.contenedor, pos, texto, ['Jefe de patio'].concat(tipo === 'DANO_VISIBLE' ? ['Planner'] : []), 'WhatsApp', gr[eq]]]); }
      cand.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      for (const [, , a] of cand) this.incidencia(...a);
      this.ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      this.registro = []; let prev = GENESIS;
      this.ev.forEach(([, , e], i) => { e.seq = i + 1; e.hash_prev = prev; e.hash = sha256(canonico(e)); prev = e.hash; this.registro.push(e); });
      this.sellos = [];
      for (let h = 7; h < 16; h++) { const ult = this.registro.filter(e => e.t < h * 60.0); if (ult.length) { const u = ult[ult.length - 1]; this.sellos.push({ hora: `${p2(h)}:00`, seq: u.seq, hash: u.hash, eventos: ult.length }); } }
      return this.resultado();
    }
    incidencia(t, tipo, origen, equipo, cont, pos, texto, notificar, canal, reporta) {
      const iid = `INC-${p2(this.incidencias.length + 1, 3)}`, [rol, dt, estado, res] = RESPUESTA[tipo], notifs = [];
      notificar.forEach((dest, j) => { let tn = t + 0.15 + 0.05 * j; const d = this.persona(dest);
        if (azar(`${iid}|${dest}`) < 0.12) { notifs.push({ t: redondear(tn, 3), hora: hhmmss(tn), destinatario: d, canal, estado: 'Fallido' }); tn += 2.0;
          notifs.push({ t: redondear(tn, 3), hora: hhmmss(tn), destinatario: d, canal, estado: 'Reintento enviado' }); }
        else notifs.push({ t: redondear(tn, 3), hora: hhmmss(tn), destinatario: d, canal, estado: 'Enviado' }); });
      const tc = dt === null ? null : t + dt;
      this.incidencias.push({ id: iid, tipo, nombre: NOMBRE_TIPO[tipo], origen, prioridad: PRIORIDAD[tipo], t: redondear(t, 3), hora: hhmmss(t), equipo, contenedor: cont, posicion: pos, descripcion: texto,
        reporta: reporta || 'Sistema', responsable: rol !== 'Sistema' ? this.persona(rol) : 'Sistema', estado, resolucion: res, t_cierre: tc === null ? null : redondear(tc, 3),
        hora_cierre: tc === null ? null : hhmmss(tc), min_cierre: dt === null ? null : redondear(dt, 1), notificaciones: notifs });
      this.evento(t, 'INCIDENCIA', reporta ? `${reporta} · ${equipo}` : `Motor de percepción · ${equipo}`, reporta ? 'Grúero' : 'Sistema', reporta ? 'Grúa' : 'Sistema', `${iid} · ${NOMBRE_TIPO[tipo]}: ${texto}`, { contenedor: cont, equipo, desde: pos });
      if (tc !== null && rol !== 'Sistema') this.evento(tc, 'INCIDENCIA_CIERRE', this.persona(rol), rol, 'Web', `${iid} · ${estado}: ${res}`, { contenedor: cont, desde: pos });
    }
    resultado() {
      const cont = {}; for (const e of this.registro) if (e.contenedor) (cont[e.contenedor] = cont[e.contenedor] || []).push(e.seq);
      const movidos = [...new Set(this.movs.map(m => m.contenedor))].sort(); let completos = 0;
      for (const c of movidos) { const tipos = new Set(cont[c].map(s => this.registro[s - 1].tipo)), ms = this.movs.filter(m => m.contenedor === c);
        const entra = ms.some(m => m.tipo === 'CAMION_A_RUMA'), sale = ms.some(m => m.tipo === 'RUMA_A_CAMION');
        if (tipos.has('TOMAR') && tipos.has('DEJAR') && (!entra || tipos.has('GATE_IN')) && (!sale || tipos.has('GATE_OUT'))) completos++; }
      const [ok, roto] = verificar(this.registro), inc = this.incidencias, cerr = inc.filter(i => i.min_cierre !== null), notif = inc.flatMap(i => i.notificaciones);
      const kpi = { eventos: this.registro.length, contenedores_trazados: Object.keys(cont).length, contenedores_movidos: movidos.length,
        trazabilidad_completa_pct: redondear(100.0 * completos / Math.max(1, movidos.length), 1), movimientos: this.movs.length, movimientos_con_evidencia_pct: 100.0,
        fotos_evidencia: 6 * this.movs.length, verificaciones: this.registro.filter(e => e.tipo === 'VERIFICACION').length, incidencias: inc.length,
        incidencias_abiertas: inc.filter(i => i.estado === 'En investigación').length, incidencias_programadas: inc.filter(i => i.estado === 'Programada').length,
        incidencias_resueltas: inc.filter(i => i.estado === 'Resuelta').length, incidencias_grueros: inc.filter(i => i.origen.startsWith('Grúero')).length,
        cierre_prom_min: redondear(cerr.reduce((s, i) => s + i.min_cierre, 0) / Math.max(1, cerr.length), 1), notificaciones: notif.length,
        notificaciones_fallidas: notif.filter(n => n.estado === 'Fallido').length, cadena_integra: ok, primer_evento_alterado: roto };
      return { kpi, registro: this.registro, incidencias: inc, sellos: this.sellos, por_contenedor: cont,
        movimientos: this.movs.map((m, i) => ({ id: this.movId[i], cita: m.cita, equipo: m.equipo, contenedor: m.contenedor, tipo: m.tipo })), basc: this.basc(kpi) };
    }
    basc(k) {
      const inc = this.incidencias, f = tipo => inc.filter(i => i.tipo === tipo), fal = f('FALTANTE'), acc = this.registro.filter(e => e.tipo === 'ACCESO_OPERADOR');
      return [
        { control: 'Integridad del registro de operaciones', requisito: 'Registros protegidos contra modificación no autorizada', evidencia: `${k.eventos} eventos encadenados con SHA-256; ${this.sellos.length} sellos horarios`, estado: k.cadena_integra ? 'Cumple' : 'No cumple' },
        { control: 'Trazabilidad de la unidad de carga', requisito: 'Cada contenedor movido con ingreso, ubicación y salida registrados', evidencia: `${k.trazabilidad_completa_pct.toFixed(1)} % de ${k.contenedores_movidos} contenedores con cadena completa`, estado: k.trazabilidad_completa_pct >= 100 ? 'Cumple' : 'Observación' },
        { control: 'Evidencia de cada movimiento', requisito: 'Registro fotográfico asociado a cada manipulación', evidencia: `${k.movimientos} ciclos Tomar–Dejar con 6 fotos cada uno (${k.fotos_evidencia} fotos)`, estado: 'Cumple' },
        { control: 'Control de acceso a equipos', requisito: 'Solo operadores autorizados operan las grúas', evidencia: `Verificación de operador simulada en ${acc.length}/${acc.length} equipos al inicio del turno (sin cámara ni biometría)`, estado: 'Cumple' },
        { control: 'Inventario y detección de faltantes', requisito: 'Conciliación del inventario y reporte de faltantes', evidencia: `Inventario verificado por oportunidad; ${fal.length} faltante(s) escalado(s) a Seguridad patrimonial`, estado: fal.some(i => i.estado === 'En investigación') ? 'Hallazgo abierto' : 'Cumple' },
        { control: 'Contenedores no declarados', requisito: 'Toda unidad en patio con ingreso documentado', evidencia: `${f('NO_REGISTRADO').length} detectado(s) por las cámaras y regularizado(s) por Documentación`, estado: 'Cumple' },
        { control: 'Gestión de incidentes', requisito: 'Incidentes notificados, con responsable y cierre', evidencia: `${k.incidencias} incidencias; cierre promedio ${k.cierre_prom_min.toFixed(1)} min; ${k.notificaciones_fallidas} notificación(es) fallida(s) reintentada(s)`, estado: 'Cumple' },
        { control: 'Seguridad del personal', requisito: 'Control de fatiga y de zonas peatonales', evidencia: `${f('FATIGA').length} alerta(s) de somnolencia simulada(s) atendida(s); ${f('ZONA_PEATONAL').length} ingreso(s) a zona peatonal`, estado: 'Cumple' },
        { control: 'Integridad de la unidad (puertas y daños)', requisito: 'Revisión de puertas, precintos y daños en la manipulación', evidencia: `${f('PUERTA_ABIERTA').length} puerta abierta reportada desde cabina y cerrada; ${f('DANO_VISIBLE').length + f('RESTRICCION').length} contenedores con daño derivados a M&R`, estado: 'Cumple' }];
    }
  }
  return { Motor, verificar, canonico, sha256, GENESIS, hhmmss, NOMBRE_TIPO };
})();
if (typeof module !== 'undefined') module.exports = Trazabilidad;
