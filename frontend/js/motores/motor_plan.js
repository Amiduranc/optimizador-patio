// Motor de plan de movimientos óptimos · Optimizador de Patio (E2, DERCAS P.09–P.15) · v2
// Port 1:1 de src/py/motor_plan.py: calles paralelas al contenedor, toma por el costado, remociones de
// altura y de fondo, elección de calle, espera del camión. tests/test_paridad_motor.js verifica la igualdad.
const MotorPlan = (() => {
  const VEL_M_MIN = 120.0, T_TOMAR = 1.5, T_DEJAR = 1.3, T_CUADRE = 0.5, T_GATE_IN = 6.0, T_GATE_OUT = 5.0, MEDIA_CALLE = 11.0;
  const COND_BLOQUE = { PD: ['FL'], PG: ['DM', 'RP'], PE: ['AV', 'PTI'] }, COND_DEFECTO = ['AV', 'BL', 'DM'];
  const GATE = [52.0, -14.0];
  const PESOS = { servicio: [60.0, 1.0], costos: [150.0, 0.4], equilibrio: [100.0, 0.7] };
  const minutos = s => { const [h, m] = s.split(':'); return +h * 60 + +m; };
  const redondear = (x, n = 0) => { const k = 10 ** n; return Math.floor(x * k + 0.5) / k; };
  const hhmm = t => { t = redondear(t); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
  const p2 = n => String(n).padStart(2, '0');
  const mismo = (a, b) => a.naviera === b.naviera && a.tipo_iso === b.tipo_iso;
  const clave = (n, t) => n + '|' + t;

  class Patio {
    constructor(dep, conts, cap = 100) {
      this.bloques = {}; this.orden = []; this.rumas = {}; this.centro = {}; const ext = {};
      for (const b of dep.bloques) {
        this.bloques[b.codigo] = b; const pf = b.largo_slot + b.sep_filas, pc = b.ancho_slot + b.sep_columnas;
        ext[b.codigo] = [b.x0, b.z0, b.filas * pf - b.sep_filas, b.columnas.length * pc - b.sep_columnas];
        for (let f = 1; f <= b.filas; f++) b.columnas.forEach((col, ci) => {
          const r = b.codigo + p2(f) + col; this.orden.push(r); this.rumas[r] = [];
          this.centro[r] = [b.x0 + (f - 1) * pf + b.largo_slot / 2.0, b.z0 + ci * pc + b.ancho_slot / 2.0];
        });
      }
      this.calle = {};
      for (const [c, [x0, z0, w, d]] of Object.entries(ext)) {
        let fr = MEDIA_CALLE, bk = MEDIA_CALLE;
        for (const [c2, [x1, z1, w1, d1]] of Object.entries(ext)) {
          if (c2 === c || x1 > x0 + w || x1 + w1 < x0) continue;
          if (z1 + d1 <= z0) fr = Math.min(fr, (z0 - (z1 + d1)) / 2.0);
          if (z1 >= z0 + d) bk = Math.min(bk, (z1 - (z0 + d)) / 2.0);
        }
        this.calle[c] = { FRENTE: z0 - fr, FONDO: z0 + d + bk };
      }
      const ivs = Object.values(ext).map(([x0, , w]) => [x0, x0 + w]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const lanes = [ivs[0][0] - 7.0]; let fin = ivs[0][1];
      for (const [a, b] of ivs.slice(1)) { if (a > fin) lanes.push((fin + a) / 2.0); fin = Math.max(fin, b); }
      lanes.push(fin + 7.0); this.transversales = lanes;
      const ord = conts.slice().sort((a, b) => a.ruma < b.ruma ? -1 : a.ruma > b.ruma ? 1 : a.nivel - b.nivel);
      for (const c of ord) this.rumas[c.ruma].push({ ...c });
      this.donde = {}; for (const c of conts) this.donde[c.contenedor] = c.ruma;
      this.cap = cap;
    }
    columnas(r) { return this.bloques[r.slice(0, 2)].columnas.map(c => r.slice(0, 4) + c); }
    lados(r) { return this.bloques[r.slice(0, 2)].acceso || ['FRENTE', 'FONDO']; }
    delante(r, lado) { const cols = this.columnas(r), i = cols.indexOf(r); return lado === 'FRENTE' ? cols.slice(0, i) : cols.slice(i + 1).reverse(); }
    acceso(r, lado) { return [this.centro[r][0], this.calle[r.slice(0, 2)][lado]]; }
    ruta(a, b) {
      if (Math.abs(a[1] - b[1]) < 0.5) return Math.abs(a[0] - b[0]);
      let best = null; for (const xl of this.transversales) { const l = Math.abs(a[0] - xl) + Math.abs(b[0] - xl) + Math.abs(a[1] - b[1]); if (best === null || l < best) best = l; }
      return best;
    }
    alturaMax(r) { const b = this.bloques[r.slice(0, 2)]; return Math.max(1, Math.floor(b.niveles_max * this.cap / 100.0)); }
    planExtraccion(cid, lado, rs) {
      const r = this.donde[cid], pila = this.rumas[r], n = pila.findIndex(c => c.contenedor === cid) + 1, pasos = [], dl = this.delante(r, lado);
      dl.forEach((rc, k) => { const h = this.rumas[rc].length, cerca = dl.length - k; const quitar = rs && cerca <= 2 ? Math.max(0, h - (n - 1)) : h; if (quitar) pasos.push([rc, quitar]); });
      if (pila.length - n) pasos.push([r, pila.length - n]);
      return pasos;
    }
    bloqueos(cid, rs) {
      const r = this.donde[cid]; let best = null;
      for (const lado of this.lados(r)) { const n = this.planExtraccion(cid, lado, rs).reduce((s, q) => s + q[1], 0); if (best === null || n < best[0]) best = [n, lado]; }
      return best;
    }
    colocable(r, lado, rs, c = null) {
      const h = this.rumas[r].length; if (h >= this.alturaMax(r)) return false;
      if (c !== null) { const b = this.bloques[r.slice(0, 2)]; if (!b.tipos_permitidos.includes(c.tipo_iso) || !(COND_BLOQUE[b.codigo] || COND_DEFECTO).includes(c.condicion)) return false; }
      const dl = this.delante(r, lado);
      for (let k = 0; k < dl.length; k++) { const hc = this.rumas[dl[k]].length; if (hc === 0) continue; if (rs && dl.length - k <= 2 && hc <= h) continue; return false; }
      return true;
    }
    sacar(r) { const c = this.rumas[r].pop(); delete this.donde[c.contenedor]; return c; }
    poner(r, c) { this.rumas[r].push(c); c.ruma = r; c.nivel = this.rumas[r].length; this.donde[c.contenedor] = r; }
  }

  const ordinal = c => { const [y, m, d] = c.fecha_ingreso.split('-').map(Number); return (y - 2026) * 372 + m * 31 + d; };

  class Motor {
    constructor(dep, conts, citas, par, equipos) { Object.assign(this, { dep, cont0: conts, citas, par, equipos }); }
    elegirBooking(P, cita, pos, opt, rs) {
      const cands = [];
      for (const r of P.orden) for (const c of P.rumas[r]) if (c.naviera === cita.naviera && c.tipo_iso === cita.tipo_iso && c.condicion === 'AV' && !this.reservados.has(c.contenedor)) cands.push(c);
      if (!cands.length) return null;
      if (!opt) {
        const libres = cands.filter(c => P.bloqueos(c.contenedor, rs)[0] === 0), pool = libres.length ? libres : cands;
        let best = pool[0]; for (const c of pool.slice(1)) if (c.fecha_ingreso < best.fecha_ingreso || (c.fecha_ingreso === best.fecha_ingreso && c.contenedor < best.contenedor)) best = c;
        return best;
      }
      const [wr, wd] = this.pesos, wa = this.par.servicio === 'F' ? 3.0 : 0.5;
      let best = null, bc = null;
      for (const c of cands) { const [n, lado] = P.bloqueos(c.contenedor, rs), costo = n * wr + P.ruta(pos, P.acceso(P.donde[c.contenedor], lado)) * wd + wa * ordinal(c); if (bc === null || costo < bc) { best = c; bc = costo; } }
      return best;
    }
    demandaPendiente(c) { return (this.demanda[clave(c.naviera, c.tipo_iso)] || 0) > 0 && c.condicion === 'AV'; }
    tapaReservado(P, r, lado) {
      if (P.rumas[r].some(c => this.reservados.has(c.contenedor))) return true;
      const cols = P.columnas(r), i = cols.indexOf(r), detras = lado === 'FRENTE' ? cols.slice(i + 1) : cols.slice(0, i);
      return detras.some(rc => P.rumas[rc].some(c => this.reservados.has(c.contenedor)));
    }
    elegirDestino(P, cont, evitarBahia, ref, opt, mismoBloque, rs) {
      let best = null, bc = null;
      for (const r of P.orden) {
        if (evitarBahia && r.slice(0, 4) === evitarBahia) continue;
        if (mismoBloque && r.slice(0, 2) !== mismoBloque) continue;
        for (const lado of P.lados(r)) {
          if (!P.colocable(r, lado, rs, cont)) continue;
          const d = P.ruta(ref, P.acceso(r, lado)); let costo;
          if (!opt) { if (mismoBloque) costo = d; else return [r, lado]; }
          else {
            const pila = P.rumas[r]; costo = d * this.pesos[1];
            if (pila.length) { const top = pila[pila.length - 1]; if (!mismo(top, cont)) costo += 35; if (this.demandaPendiente(top) && !mismo(top, cont)) costo += 25; }
            else costo += 10;
            if (this.tapaReservado(P, r, lado)) costo += 80;
            costo += 3.0 * (P.columnas(r).length - 1 - P.delante(r, lado).length);
          }
          if (bc === null || costo < bc) { best = [r, lado]; bc = costo; }
        }
      }
      return best;
    }
    ejecutar(P, cita, eq, opt) {
      const movs = []; let metros = 0, t = 0; const rs = eq.tipo === 'RS';
      const viaje = (a, b) => { const d = P.ruta(a, b); metros += d; t += d / VEL_M_MIN; };
      if (cita.clase === 'EXTERNA') t += T_CUADRE;
      if (cita.tipo === 'INGRESO') {
        const cont = { contenedor: cita.contenedor, naviera: cita.naviera, tipo_iso: cita.tipo_iso, condicion: cita.condicion, fecha_ingreso: cita.fecha };
        const dest = this.elegirDestino(P, cont, null, GATE, opt, null, rs); if (dest === null) return null;
        const [r, lado] = dest; viaje(eq.pos, P.acceso(r, lado)); t += T_TOMAR + T_DEJAR; P.poner(r, cont);
        movs.push({ tipo: 'CAMION_A_RUMA', contenedor: cont.contenedor, desde: 'Camión', hacia: `${r}.${cont.nivel}`, lado });
        eq.pos = P.acceso(r, lado);
        return { movs, metros, dur: t, contenedor: cont.contenedor, remociones: 0, rem_fondo: 0 };
      }
      let cid;
      if (cita.tipo === 'RETIRO' && !cita.contenedor) { const tg = this.elegirBooking(P, cita, eq.pos, opt, rs); if (!tg) return null; cid = tg.contenedor; }
      else { cid = cita.contenedor; if (!(cid in P.donde)) return null; }
      const origen = P.donde[cid], lado = P.bloqueos(cid, rs)[1], bahia = origen.slice(0, 4);
      viaje(eq.pos, P.acceso(origen, lado));
      let rem = 0, remF = 0;
      for (const [rc, q] of P.planExtraccion(cid, lado, rs)) for (let i = 0; i < q; i++) {
        const b = P.rumas[rc][P.rumas[rc].length - 1];
        const dest = this.elegirDestino(P, b, bahia, P.acceso(rc, lado), opt, rc.slice(0, 2), rs) || this.elegirDestino(P, b, bahia, P.acceso(rc, lado), opt, null, rs);
        if (dest === null) return null;
        const [dr, dl] = dest;
        P.sacar(rc); t += T_TOMAR; viaje(P.acceso(rc, lado), P.acceso(dr, dl)); t += T_DEJAR; P.poner(dr, b); viaje(P.acceso(dr, dl), P.acceso(origen, lado));
        rem++; if (rc !== origen) remF++;
        movs.push({ tipo: 'REMOCION', contenedor: b.contenedor, desde: `${rc}.${P.rumas[rc].length + 1}`, hacia: `${dr}.${b.nivel}`, lado, lado_destino: dl, fondo: rc !== origen });
      }
      const nivel = P.rumas[origen].length, c = P.sacar(origen); t += T_TOMAR;
      if (cita.tipo === 'TRASLADO_MR') {
        const dest = this.elegirDestino(P, c, bahia, P.acceso(origen, lado), opt, cita.destino_bloque || 'PG', rs); if (dest === null) return null;
        const [dr, dl] = dest; viaje(P.acceso(origen, lado), P.acceso(dr, dl)); t += T_DEJAR; P.poner(dr, c);
        movs.push({ tipo: 'TRASLADO', contenedor: cid, desde: `${origen}.${nivel}`, hacia: `${dr}.${c.nivel}`, lado, lado_destino: dl });
        eq.pos = P.acceso(dr, dl);
      } else {
        t += T_DEJAR; movs.push({ tipo: 'RUMA_A_CAMION', contenedor: cid, desde: `${origen}.${nivel}`, hacia: 'Camión', lado }); eq.pos = P.acceso(origen, lado);
      }
      return { movs, metros, dur: t, contenedor: cid, remociones: rem, rem_fondo: remF };
    }
    pool(c) { return c.condicion === 'FL' ? 'LLENOS' : 'VACIOS'; }
    llegada(c) { return minutos(c.hora_llegada) + (c.clase === 'EXTERNA' ? T_GATE_IN : 0.0); }
    puntaje(P, cita, eq, opt) {
      const lleg = this.llegada(cita); if (!opt) return lleg;
      let s = lleg; if (this.par.servicio === 'E' && cita.prioridad === 'Urgente') s -= 30;
      const ef = this.par.eficiencia || 'B', r = P.donde[cita.contenedor || ''];
      const ref = r !== undefined ? P.acceso(r, P.lados(r)[0]) : (cita.tipo === 'INGRESO' ? GATE : eq.pos), d = P.ruta(eq.pos, ref);
      if (ef === 'C') s += d / 25.0; else if (ef === 'B') s += d / 60.0;
      if (cita.clase === 'INTERNA') s += 20;
      return s;
    }
    simular(politica = 'OPTIMIZADO', secuencia = null) {
      const opt = politica === 'OPTIMIZADO';
      this.pesos = PESOS[this.par.objetivo || 'equilibrio'] || PESOS.equilibrio;
      const P = new Patio(this.dep, JSON.parse(JSON.stringify(this.cont0)), opt ? (this.par.capacidad_depot_pct ?? 100) : 100);
      let pend = this.citas.slice();
      if (secuencia) { const idx = {}; secuencia.forEach((id, i) => idx[id] = i); pend.sort((a, b) => (idx[a.id] ?? 1e6) - (idx[b.id] ?? 1e6)); }
      this.reservados = new Set(pend.filter(c => c.contenedor && c.tipo !== 'INGRESO').map(c => c.contenedor));
      this.demanda = {}; for (const c of pend) if (c.tipo === 'RETIRO' && !c.contenedor) { const k = clave(c.naviera, c.tipo_iso); this.demanda[k] = (this.demanda[k] || 0) + 1; }
      const eqs = this.equipos.map(e => ({ codigo: e.codigo, pool: e.pool, tipo: e.tipo || (e.codigo.startsWith('RS') ? 'RS' : 'EH'), pos: P.acceso(e.inicio, P.lados(e.inicio)[0]), libre: minutos('07:00'), ocupado: 0 }));
      const plan = [];
      while (pend.length) {
        let mejor = null;
        for (const eq of eqs) {
          const compat = pend.filter(c => eq.pool === this.pool(c) || eq.pool === 'AMBOS'); if (!compat.length) continue;
          let c;
          if (secuencia) c = compat[0];
          else {
            const disp = compat.filter(x => this.llegada(x) <= eq.libre);
            if (!disp.length) { c = compat[0]; for (const x of compat.slice(1)) if (this.llegada(x) < this.llegada(c)) c = x; }
            else { let sc = null; c = null; for (const x of disp) { const v = this.puntaje(P, x, eq, opt); if (sc === null || v < sc) { c = x; sc = v; } } }
          }
          const ini = Math.max(eq.libre, this.llegada(c)); if (mejor === null || ini < mejor[0]) mejor = [ini, eq, c];
        }
        if (mejor === null) break;
        const [ini, eq, cita] = mejor;
        pend.splice(pend.indexOf(cita), 1);
        if (cita.contenedor && cita.tipo !== 'INGRESO') this.reservados.delete(cita.contenedor);
        if (cita.tipo === 'RETIRO' && !cita.contenedor) { const k = clave(cita.naviera, cita.tipo_iso); this.demanda[k] = (this.demanda[k] || 0) - 1; }
        const res = this.ejecutar(P, cita, eq, opt);
        if (res === null) { plan.push({ cita: cita.id, equipo: eq.codigo, estado: 'NO_ATENDIDA', inicio: ini, fin: ini, movs: [], metros: 0, remociones: 0, rem_fondo: 0, contenedor: null, ttt: null }); continue; }
        const fin = ini + res.dur; eq.libre = fin; eq.ocupado += res.dur;
        const ttt = cita.clase === 'EXTERNA' ? fin - minutos(cita.hora_llegada) + T_GATE_OUT : null;
        plan.push({ cita: cita.id, equipo: eq.codigo, estado: 'PLANIFICADA', inicio: redondear(ini, 2), fin: redondear(fin, 2), movs: res.movs, metros: redondear(res.metros, 1),
          remociones: res.remociones, rem_fondo: res.rem_fondo, contenedor: res.contenedor, ttt: ttt === null ? null : redondear(ttt, 2), fuera_ventana: fin > minutos(cita.ventana_fin) + 15 });
      }
      return { politica, plan, kpi: this.kpis(plan, eqs), patio: P };
    }
    kpis(plan, eqs) {
      const meta = this.par.meta_ttt_min ?? 40, ok = plan.filter(p => p.estado === 'PLANIFICADA'), ext = ok.filter(p => p.ttt !== null);
      const ret = ok.filter(p => p.movs.some(m => m.tipo === 'RUMA_A_CAMION')), sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
      return { citas: plan.length, atendidas: ok.length, remociones: sum(ok, p => p.remociones), remociones_fondo: sum(ok, p => p.rem_fondo),
        remociones_por_retiro: redondear(sum(ret, p => p.remociones) / Math.max(1, ret.length), 2), movimientos: sum(ok, p => p.movs.length),
        metros: redondear(sum(ok, p => p.metros)), horas_maquina: redondear(sum(eqs, e => e.ocupado) / 60.0, 2),
        ttt_prom: redondear(sum(ext, p => p.ttt) / Math.max(1, ext.length), 1), cumplimiento_ttt: redondear(100.0 * ext.filter(p => p.ttt <= meta).length / Math.max(1, ext.length), 1),
        fin_turno: hhmm(Math.max(...(ok.length ? ok.map(p => p.fin) : [0]))) };
    }
  }
  const EQUIPOS_DEFECTO = [{ codigo: 'EH-01', pool: 'VACIOS', tipo: 'EH', inicio: 'PA03A' }, { codigo: 'EH-02', pool: 'VACIOS', tipo: 'EH', inicio: 'PC03A' }, { codigo: 'RS-01', pool: 'LLENOS', tipo: 'RS', inicio: 'PD03A' }];
  const comparar = (dep, conts, citas, par, equipos = EQUIPOS_DEFECTO) => { const m = new Motor(dep, conts, citas, par, equipos); return [m.simular('TRADICIONAL'), m.simular('OPTIMIZADO')]; };
  return { Motor, Patio, comparar, minutos, hhmm, redondear, EQUIPOS_DEFECTO, GATE, constantes: { VEL_M_MIN, T_TOMAR, T_DEJAR, T_CUADRE, T_GATE_IN, T_GATE_OUT } };
})();
if (typeof module !== 'undefined') module.exports = MotorPlan;
