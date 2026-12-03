// Motor de percepción continua «8 ojos» · Optimizador de Patio (E3, DERCAS P.16–P.19)
// Port 1:1 de src/py/percepcion.py (mismo algoritmo, mismo azar determinista, mismo redondeo).
const Percepcion = (() => {
  const PASO_M = 4.0, PROF_PASILLO = 18.0, MEDIA_CALLE = 11.0, ALCANCE_LAT = 22.0, ALCANCE_TECHO = 16.0, ENFRIA_LECTURA = 10.0, ENFRIA_FALTANTE = 30.0, T_TOMAR = 1.5, T_DEJAR = 1.3;
  const FASES_TOMAR = [['Posicionamiento', 30], ['Descenso del spreader', 20], ['Enganche y bloqueo', 10], ['Levantamiento del contenedor', 20], ['Registro', 10]];
  const FASES_DEJAR = [['Posicionamiento y validación de destino', 35], ['Descenso', 20], ['Desenganche', 8], ['Levantamiento del spreader', 15]];
  const CAMARAS = [
    { id: 'C1', nombre: 'Spreader', uso: 'Contenedor enganchado, ruma de origen y destino' },
    { id: 'C2', nombre: 'Frontal de mástil', uso: 'Costado de la ruma que se opera' },
    { id: 'C3', nombre: 'Lateral izquierda', uso: 'Caras al costado izquierdo' },
    { id: 'C4', nombre: 'Lateral derecha', uso: 'Caras al costado derecho' },
    { id: 'C5', nombre: 'Trasera', uso: 'Caras detrás del equipo y retroceso' },
    { id: 'C6', nombre: 'Mástil alto izq.', uso: 'Techos de rumas vecinas' },
    { id: 'C7', nombre: 'Mástil alto der.', uso: 'Techos de rumas vecinas' },
    { id: 'C8', nombre: 'Cabina', uso: 'Face ID y somnolencia del operador (simulado: sin imágenes)' }];
  const AVISO = {
    FALTANTE: [['Jefe de patio', 'Seguridad patrimonial', 'Gerencia de operaciones'], 'WhatsApp + correo', 'Error'],
    NO_REGISTRADO: [['Jefe de patio', 'Documentación'], 'WhatsApp + correo', 'Advertencia'],
    DISCREPANCIA_UBICACION: [['Jefe de patio', 'Planner'], 'WhatsApp', 'Advertencia'],
    MAL_ALINEADO: [['Jefe de patio', 'Supervisor SSOMA'], 'WhatsApp', 'Advertencia'],
    RESTRICCION: [['Planner'], 'Panel', 'Advertencia'],
    TOMAR_RECHAZADO: [['Jefe de patio', 'Planner'], 'WhatsApp', 'Advertencia'],
    DESTINO_OCUPADO: [['Jefe de patio', 'Planner'], 'WhatsApp', 'Advertencia'],
    ZONA: [['Supervisor SSOMA'], 'Panel', 'Informativo'],
    ZONA_PEATONAL: [['Supervisor SSOMA', 'Jefe de patio'], 'WhatsApp', 'Advertencia'],
    FATIGA: [['Jefe de patio', 'Supervisor SSOMA'], 'WhatsApp + alarma en cabina', 'Error'],
    FACE_ID: [['Jefe de patio'], 'Panel', 'Informativo'] };

  function fnv1a(s) { let h = 0x811C9DC5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function azar(clave) {
    let a = (fnv1a(clave) + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a) >>> 0;
    t = (((t + (Math.imul(t ^ (t >>> 7), 61 | t) >>> 0)) >>> 0) ^ t) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const redondear = (x, n = 0) => { const k = 10 ** n; return Math.floor(x * k + 0.5) / k; };
  const p2 = n => String(n).padStart(2, '0');
  const hhmm = t => { const s = Math.floor(t * 60 + 0.5); return `${p2(Math.floor(s / 3600))}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`; };
  const dist = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return Math.sqrt(dx * dx + dz * dz); };
  const ruma = pos => pos.split('.')[0];

  class Layout {   // v2: calles paralelas al largo del contenedor; FILA a lo largo de la calle (x), COLUMNA = fondo (z)
    constructor(dep) {
      this.dep = dep; this.bloques = {}; this.zonas = dep.zonas; this.ext = {};
      for (const b of dep.bloques) { this.bloques[b.codigo] = b; const pf = b.largo_slot + b.sep_filas, pc = b.ancho_slot + b.sep_columnas;
        this.ext[b.codigo] = [b.x0, b.z0, b.filas * pf - b.sep_filas, b.columnas.length * pc - b.sep_columnas]; }
      this.calle = {};
      for (const [c, [x0, z0, w, d]] of Object.entries(this.ext)) {
        let fr = MEDIA_CALLE, bk = MEDIA_CALLE;
        for (const [c2, [x1, z1, w1, d1]] of Object.entries(this.ext)) {
          if (c2 === c || x1 > x0 + w || x1 + w1 < x0) continue;
          if (z1 + d1 <= z0) fr = Math.min(fr, (z0 - (z1 + d1)) / 2.0);
          if (z1 >= z0 + d) bk = Math.min(bk, (z1 - (z0 + d)) / 2.0);
        }
        this.calle[c] = { FRENTE: z0 - fr, FONDO: z0 + d + bk };
      }
      const ivs = Object.values(this.ext).map(([x0, z0, w]) => [x0, x0 + w]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const lanes = [ivs[0][0] - 7.0]; let fin = ivs[0][1];
      for (const [a, b] of ivs.slice(1)) { if (a > fin) lanes.push((fin + a) / 2.0); fin = Math.max(fin, b); }
      lanes.push(fin + 7.0); this.transversales = lanes;
      this.caras = this._caras();
    }
    pasoCol(b) { return b.ancho_slot + b.sep_columnas; }
    centro(r) { const b = this.bloques[r.slice(0, 2)], f = +r.slice(2, 4), ci = b.columnas.indexOf(r[4]);
      return [b.x0 + (f - 1) * (b.largo_slot + b.sep_filas) + b.largo_slot / 2.0, b.z0 + ci * this.pasoCol(b) + b.ancho_slot / 2.0]; }
    lados(r) { return this.bloques[r.slice(0, 2)].acceso || ['FRENTE', 'FONDO']; }
    acceso(r, lado = null) { lado = lado || this.lados(r)[0]; const [x] = this.centro(r); return [x, this.calle[r.slice(0, 2)][lado]]; }
    borde(r, lado) { const [, z0, , d] = this.ext[r.slice(0, 2)]; return lado === 'FRENTE' ? z0 : z0 + d; }
    _caras() {
      const out = [];
      for (const b of this.dep.bloques) {
        const c = b.codigo, [x0, z0, w, d] = this.ext[c], cols = b.columnas;
        for (const lado of (b.acceso || ['FRENTE', 'FONDO'])) {
          const orden = lado === 'FRENTE' ? cols : cols.slice().reverse();
          for (let f = 1; f <= b.filas; f++) { const [x] = this.centro(`${c}${p2(f)}${cols[0]}`);
            out.push({ bloque: c, rumas: orden.map(col => `${c}${p2(f)}${col}`), x, z: lado === 'FRENTE' ? z0 : z0 + d, nx: 0.0, nz: lado === 'FRENTE' ? -1.0 : 1.0, tipo: 'COSTADO', lado }); }
        }
        for (const col of cols) { const ra = `${c}01${col}`, rb = `${c}${p2(b.filas)}${col}`, [, z] = this.centro(ra);
          out.push({ bloque: c, rumas: [ra], x: x0, z, nx: -1.0, nz: 0.0, tipo: 'EXTREMO', lado: 'OESTE' }); out.push({ bloque: c, rumas: [rb], x: x0 + w, z, nx: 1.0, nz: 0.0, tipo: 'EXTREMO', lado: 'ESTE' }); }
      }
      return out;
    }
    columnasVistas(f, fis) {
      if (f.tipo === 'EXTREMO') return [[f.rumas[0], 0, 0]];
      const nmax = this.bloques[f.bloque].niveles_max, out = []; let maxh = 0;
      for (let k = 0; k < f.rumas.length; k++) { const r = f.rumas[k]; out.push([r, maxh, k]); maxh = Math.max(maxh, fis.pila(r).length); if (maxh >= nmax) break; }
      return out;
    }
    zonaEn(x, z) { for (const zn of this.zonas) if (zn.x <= x && x <= zn.x + zn.w && zn.z <= z && z <= zn.z + zn.d) return zn; return null; }
    ruta(a, b) {
      if (Math.abs(a[1] - b[1]) < 0.5) return [a, b];
      let best = null, bl = null;
      for (const xl of this.transversales) { const l = Math.abs(a[0] - xl) + Math.abs(b[0] - xl); if (bl === null || l < bl) { best = xl; bl = l; } }
      return [a, [best, a[1]], [best, b[1]], b];
    }
  }

  class Estado {
    constructor(conts) {
      this.rumas = {}; this.donde = {};
      const ord = conts.slice().sort((a, b) => a.ruma < b.ruma ? -1 : a.ruma > b.ruma ? 1 : a.nivel - b.nivel);
      for (const c of ord) { (this.rumas[c.ruma] = this.rumas[c.ruma] || []).push({ ...c }); this.donde[c.contenedor] = c.ruma; }
    }
    pila(r) { return this.rumas[r] || (this.rumas[r] = []); }
    sacar(r) { const c = this.pila(r).pop(); delete this.donde[c.contenedor]; return c; }
    poner(r, c) { const p = this.pila(r); p.push(c); c.ruma = r; c.nivel = p.length; this.donde[c.contenedor] = r; }
    pos(cid) { const r = this.donde[cid]; if (r === undefined) return null; const k = this.rumas[r].findIndex(c => c.contenedor === cid); return `${r}.${k + 1}`; }
  }

  const cmpStr = (a, b) => a < b ? -1 : a > b ? 1 : 0;

  class Motor {
    constructor(dep, sistema, fisico, plan, citas, asig, inicio) {
      this.L = new Layout(dep); this.sis = new Estado(sistema); this.fis = new Estado(fisico);
      this.plan = plan.slice(); this.citas = Object.fromEntries(citas.map(c => [c.id, c])); this.asig = asig; this.inicio = inicio;
      this.lect = []; this.alertas = []; this.movs = []; this.zonaEv = []; this.ultLect = {}; this.ultFalt = {}; this.vistos = new Set();
      this.verifRuma = {}; this.verifCont = {}; this.observado = {}; this.intentos = 0; this.trayectos = {};
    }
    alerta(t, eq, tipo, msg, cont = null, pos = null, clave = null, extra = null) {
      const k = clave || `${tipo}|${cont === null ? 'None' : cont}|${pos === null ? 'None' : pos}`;
      if (this.vistos.has(k)) return null; this.vistos.add(k);
      const [dest, canal, nivel] = AVISO[tipo];
      const a = { t: redondear(t, 3), hora: hhmm(t), equipo: eq, tipo, nivel, mensaje: msg, contenedor: cont, posicion: pos, notificar: dest, canal };
      if (extra) Object.assign(a, extra);
      this.alertas.push(a); return a;
    }
    leer(t, eq, cam, c, pos, d, nivel) {
      const cid = c.contenedor, k = `${eq}|${cid}`;
      if (k in this.ultLect && t - this.ultLect[k] < ENFRIA_LECTURA) return;
      this.intentos++;
      const p = 0.985 - 0.005 * Math.max(0.0, d - 6.0) - (nivel >= 5 ? 0.03 : 0.0) - (c.condicion === 'DM' ? 0.05 : 0.0);
      const r = azar(`${cid}|${eq}|${Math.floor(t * 2)}`);
      if (r >= p) return;
      this.ultLect[k] = t;
      const conf = redondear(0.9 + 0.1 * (1.0 - r / p) - 0.002 * d, 3), sp = this.sis.pos(cid);
      let res;
      if (sp === null) { res = 'NO_REGISTRADO'; this.alerta(t, eq, res, 'Contenedor no registrado en el sistema.', cid, pos); }
      else if (sp !== pos) { res = 'DISCREPANCIA_UBICACION'; this.alerta(t, eq, res, `Ubicación física no coincide con ubicación digital (sistema: ${sp}).`, cid, pos); }
      else {
        res = 'CONFIRMADO'; this.verifCont[cid] = t; this.verifRuma[ruma(pos)] = t;
        const zn = this.L.zonaEn(...this.L.centro(ruma(pos)));
        if (['BL', 'RP'].includes(c.condicion) || (c.condicion === 'DM' && !(zn && zn.tipo === 'mr')))
          this.alerta(t, eq, 'RESTRICCION', 'Contenedor con restricción operativa' + (c.condicion === 'DM' ? ' (dañado fuera de M&R).' : ' (bloqueado / hold).'), cid, pos);
      }
      if (c.desalineado) this.alerta(t, eq, 'MAL_ALINEADO', `Contenedor mal alineado (${c.desalineado.toFixed(1)} m fuera de eje).`, cid, pos);
      this.observado[cid] = [pos, t, eq, cam];
      this.lect.push({ t: redondear(t, 3), hora: hhmm(t), equipo: eq, camara: cam, contenedor: cid, posicion: pos, confianza: conf, distancia: redondear(d, 1), resultado: res });
    }
    camaraDe(hx, hz, vx, vz) { const dot = vx * hx + vz * hz, crs = hx * vz - hz * vx; if (dot > Math.abs(crs) * 1.2) return 'C2'; if (dot < -Math.abs(crs)) return 'C5'; return crs > 0 ? 'C4' : 'C3'; }
    carasVisibles(x, z, hx, hz) {
      const out = [];
      for (const f of this.L.caras) { const vx = x - f.x, vz = z - f.z, dn = vx * f.nx + vz * f.nz; if (dn < 0.5 || dn > PROF_PASILLO) continue;
        if (Math.abs(vx * f.nz - vz * f.nx) > ALCANCE_LAT) continue; out.push([f, Math.sqrt(vx * vx + vz * vz), this.camaraDe(hx, hz, -vx, -vz)]); }
      return out;
    }
    visibles(x, z, hx, hz, fis = this.fis) {   // usado por la escena 3D: contenedores visibles desde un punto (sin efectos)
      const out = [];
      for (const [f, d, cam] of this.carasVisibles(x, z, hx, hz)) for (const [r, desde, k] of this.L.columnasVistas(f, fis)) out.push({ cara: f, ruma: r, desde, k, d, cam });
      return out;
    }
    barrer(t, eq, x, z, hx, hz) {
      for (const [f, d, cam] of this.carasVisibles(x, z, hx, hz)) {
        const paso = this.L.pasoCol(this.L.bloques[f.bloque]);
        for (const [r, desde, k] of this.L.columnasVistas(f, this.fis)) {
          const dd = d + k * paso, fp = this.fis.pila(r), sp = this.sis.pila(r);
          for (let i = desde; i < fp.length; i++) this.leer(t, eq, cam, fp[i], `${r}.${i + 1}`, dd, i + 1);
          for (let i = Math.max(desde, fp.length); i < sp.length; i++) {
            const pos = `${r}.${i + 1}`, kk = `${eq}|${pos}`;
            if (kk in this.ultFalt && t - this.ultFalt[kk] < ENFRIA_FALTANTE) continue;
            this.ultFalt[kk] = t;
            const cid = sp[i].contenedor;
            if (!(cid in this.observado)) this.alerta(t, eq, 'FALTANTE', `Posición vacía: el sistema registra ${cid} en ${pos}. Posible salida no registrada o robo.`, cid, pos);
          }
        }
      }
    }
    techos(t, eq, rm, lado) {
      const [cx, cz] = this.L.centro(rm), [ax, az] = this.L.acceso(rm, lado);
      let hx = cx - ax, hz = cz - az; const n = Math.sqrt(hx * hx + hz * hz) || 1.0; hx /= n; hz /= n;
      for (const b of this.L.dep.bloques) for (let f = 1; f <= b.filas; f++) for (const col of b.columnas) {
        const r = `${b.codigo}${p2(f)}${col}`, [x, z] = this.L.centro(r), d = dist(x, z, cx, cz);
        if (d > ALCANCE_TECHO || r === rm) continue;
        const p = this.fis.pila(r);
        if (p.length) { const crs = hx * (z - az) - hz * (x - ax); this.leer(t, eq, crs > 0 ? 'C7' : 'C6', p[p.length - 1], `${r}.${p.length}`, d, p.length); }
      }
    }
    recorrer(eq, pts, t0, t1, reg) {
      const tramos = []; let L = 0.0;
      for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = dist(a[0], a[1], b[0], b[1]); if (l > 0) { tramos.push([a, b, l]); L += l; } }
      if (L <= 0) return;
      reg.push([redondear(t0, 3), redondear(pts[0][0], 2), redondear(pts[0][1], 2)]);
      let s = 0.0;
      for (const [a, b, l] of tramos) {
        const hx = (b[0] - a[0]) / l, hz = (b[1] - a[1]) / l;
        for (let k = 0.0; k < l; k += PASO_M) { const x = a[0] + hx * k, z = a[1] + hz * k, t = t0 + (t1 - t0) * (s + k) / L; this.barrer(t, eq, x, z, hx, hz); this.zona(t, eq, x, z); }
        s += l;
        reg.push([redondear(t0 + (t1 - t0) * s / L, 3), redondear(b[0], 2), redondear(b[1], 2)]);
      }
    }
    zona(t, eq, x, z) {
      const zn = this.L.zonaEn(x, z), idz = zn ? zn.id : null;
      if ((eq in this.zonaAct ? this.zonaAct[eq] : undefined) === idz) return;
      this.zonaAct[eq] = idz;
      if (zn === null) return;
      this.zonaEv.push({ t: redondear(t, 3), hora: hhmm(t), equipo: eq, zona: zn.id, nombre: zn.nombre });
      if (zn.tipo === 'oficina') this.alerta(t, eq, 'ZONA_PEATONAL', `Equipo ${eq} en zona peatonal (${zn.nombre}).`, null, null, `ZP|${eq}|${Math.trunc(t)}`);
      else {
        const txt = { mr: 'lecturas en esta zona pasan el contenedor a «en reparación»', gate: 'lecturas asociadas a citas de gate', pti: 'reefers en conexión: lectura sin interrumpir PTI', lavado: 'contenedores en lavado', aforo: 'zona aduanera: contenedores bloqueados' }[zn.tipo] || '';
        this.alerta(t, eq, 'ZONA', `${eq} ingresa a ${zn.nombre}` + (txt ? `: ${txt}.` : '.'), null, null, `Z|${eq}|${zn.id}`);
      }
    }
    static fases(t, lista) { const out = []; let s = t; for (const [n, seg] of lista) { out.push({ fase: n, inicio: hhmm(s) }); s += seg / 60.0; } return out; }
    intercambiar(a, b) {
      const ra = this.sis.donde[a], rb = this.sis.donde[b], ca = this.sis.rumas[ra].find(c => c.contenedor === a), cb = this.sis.rumas[rb].find(c => c.contenedor === b);
      const ia = this.sis.rumas[ra].indexOf(ca), ib = this.sis.rumas[rb].indexOf(cb);
      this.sis.rumas[ra][ia] = cb; this.sis.rumas[rb][ib] = ca;
      cb.ruma = ra; cb.nivel = ia + 1; ca.ruma = rb; ca.nivel = ib + 1; this.sis.donde[a] = rb; this.sis.donde[b] = ra;
    }
    tomar(t, eq, rm, cid) {
      const fases = Motor.fases(t, FASES_TOMAR), val = ['Movimiento autorizado.'], pila = this.fis.pila(rm), top = pila.length ? pila[pila.length - 1] : null;
      let real = rm, rech = null;
      if (top === null || top.contenedor !== cid) {
        const leido = top ? top.contenedor : null, ob = this.observado[cid], fp = this.fis.pos(cid);
        let msg = `Contenedor fuera de ubicación registrada: en ${rm}.${pila.length} la cámara del spreader lee ${leido === null ? 'None' : leido}.`;
        if (ob) msg += ` ${cid} fue visto en ${ob[0]} a las ${hhmm(ob[1])} (${ob[2]} · ${ob[3]}).`;
        rech = this.alerta(t, eq, 'TOMAR_RECHAZADO', msg, cid, `${rm}.${pila.length}`, null, { leido, real: fp });
        val.push('Contenedor fuera de ubicación registrada.');
        if (fp) { real = ruma(fp); if (leido && this.sis.donde[leido] && this.sis.donde[cid]) this.intercambiar(cid, leido); val.push(`Gemelo corregido: ${cid} se toma de ${fp}.`); }
      }
      const pr = this.fis.pila(real);
      this.leer(t + 50 / 60.0, eq, 'C1', pr[pr.length - 1], `${real}.${pr.length}`, 2.0, pr.length);
      const c = this.fis.sacar(real), sp = this.sis.pila(real);
      if (this.sis.donde[c.contenedor] === real && sp.length && sp[sp.length - 1].contenedor === c.contenedor) this.sis.sacar(real);
      val.push('Contenedor tomado correctamente.', 'Inicio de traslado registrado.');
      return [c, { t_tomar: t, fases_tomar: fases, val_tomar: val, origen: `${real}.${c.nivel}`, rechazo: rech !== null, levante: t + 80 / 60.0 }];
    }
    dejar(t, eq, rm, c) {
      const fases = Motor.fases(t, FASES_DEJAR), val = [], b = this.L.bloques[rm.slice(0, 2)], fp = this.fis.pila(rm), sp = this.sis.pila(rm);
      if (fp.length > sp.length) {
        for (const e of fp.slice(sp.length)) { this.alerta(t, eq, 'DESTINO_OCUPADO', `Espacio ocupado: en ${rm} hay ${e.contenedor} no registrado. Se registra y se deja encima.`, e.contenedor, `${rm}.${e.nivel}`); this.sis.poner(rm, { ...e }); }
        val.push('Espacio ocupado.');
      }
      if (fp.length >= b.niveles_max) val.push('Ubicación destino no disponible.');
      else val.push(`Ubicación destino validada: nivel ${fp.length + 1} libre (espacio vacío confirmado por C1).`);
      if (fp.length) this.leer(t + 20 / 60.0, eq, 'C1', fp[fp.length - 1], `${rm}.${fp.length}`, 2.0, fp.length);
      this.fis.poner(rm, c); this.sis.poner(rm, { ...c });
      val.push('Contenedor ubicado correctamente.', 'Movimiento finalizado.', 'Inventario actualizado.');
      return { t_dejar: t, fases_dejar: fases, val_dejar: val, destino: `${rm}.${c.nivel}`, desenganche: t + 55 / 60.0 };
    }
    simular() {
      this.zonaAct = {}; this.posEq = {}; const gEq = {};
      for (const p of this.plan) {
        if (p.estado !== 'PLANIFICADA') continue;
        const eq = p.equipo;
        if (!(eq in this.posEq)) {
          const q = this.posEq[eq] = this.L.acceso(this.inicio[eq]);
          this.trayectos[eq] = [[redondear(p.inicio, 3), redondear(q[0], 2), redondear(q[1], 2)]];
          const a = this.asig.find(a => a.equipo === eq); gEq[eq] = a ? a.gruero : null;
          this.alerta(p.inicio, eq, 'FACE_ID', `Face ID simulado (sin cámara ni biometría): operador verificado en ${eq} (${gEq[eq]}).`, null, null, `F|${eq}`);
        }
        this.ejecutarItem(p, eq, gEq[eq]);
      }
      if ('EH-02' in this.posEq) this.alerta(13 * 60 + 20, 'EH-02', 'FATIGA', 'Cámara de cabina (evento simulado, sin imágenes): ojos cerrados 1.8 s (microsueño probable). Alarma sonora en cabina y aviso al jefe de patio.', null, null, 'FATIGA|EH-02');
      this.alertas.sort((a, b) => a.t - b.t || cmpStr(a.tipo, b.tipo) || cmpStr(String(a.contenedor === null ? 'None' : a.contenedor), String(b.contenedor === null ? 'None' : b.contenedor)));
      this.lect.sort((a, b) => a.t - b.t || cmpStr(a.equipo, b.equipo) || cmpStr(a.contenedor, b.contenedor));
      this.movs.sort((a, b) => a.t_tomar - b.t_tomar || cmpStr(a.equipo, b.equipo));
      return this.resumen();
    }
    ejecutarItem(p, eq, g) {
      const cita = this.citas[p.cita] || {}, reg = this.trayectos[eq], pos = this.posEq[eq], pasos = [];
      for (const m of p.movs) {
        if (m.tipo === 'CAMION_A_RUMA') { const d = ruma(m.hacia); pasos.push(['IR', d, m.lado], ['TOMAR_CAMION', d, m.lado, m], ['DEJAR', d, m.lado, m]); }
        else if (m.tipo === 'REMOCION' || m.tipo === 'TRASLADO') { const o = ruma(m.desde), d = ruma(m.hacia); pasos.push(['IR', o, m.lado], ['TOMAR', o, m.lado, m], ['IR', d, m.lado_destino], ['DEJAR', d, m.lado_destino, m]); }
        else { const o = ruma(m.desde); pasos.push(['IR', o, m.lado], ['TOMAR', o, m.lado, m], ['CAMION', o, m.lado, m]); }
      }
      const rutas = []; let cur = pos, larg = 0.0;
      for (const st of pasos) if (st[0] === 'IR') {
        const q = this.L.acceso(st[1], st[2]), r = this.L.ruta(cur, q); let l = 0.0;
        for (let i = 0; i < r.length - 1; i++) l += dist(r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]);
        rutas.push([r, l]); larg += l; cur = q;
      }
      const nT = pasos.filter(st => st[0] === 'TOMAR' || st[0] === 'TOMAR_CAMION').length, nD = pasos.filter(st => st[0] === 'DEJAR' || st[0] === 'CAMION').length;
      const disp = Math.max(0.2, (p.fin - p.inicio) - (nT * T_TOMAR + nD * T_DEJAR));
      let t = p.inicio, ir = 0, carga = null, mov = null, actual = pos;
      const placa = cita.placa === undefined ? '' : cita.placa;
      for (const st of pasos) {
        if (st[0] === 'IR') { const l = rutas[ir++][1], dur = larg > 0 ? disp * (l / larg) : 0.0, r = this.L.ruta(actual, this.L.acceso(st[1], st[2])); actual = r[r.length - 1]; this.recorrer(eq, r, t, t + dur, reg); t += dur; }
        else if (st[0] === 'TOMAR' || st[0] === 'TOMAR_CAMION') {
          const m = st[st.length - 1], lado = st[2], ac = this.L.acceso(st[1], lado); let info;
          if (st[0] === 'TOMAR') { [carga, info] = this.tomar(t, eq, st[1], m.contenedor); const real = ruma(info.origen);
            if (real !== st[1]) { const q2 = this.L.acceso(real, lado); reg.push([redondear(t + 26 / 60.0, 3), redondear(actual[0], 2), redondear(actual[1], 2)], [redondear(t + 40 / 60.0, 3), redondear(q2[0], 2), redondear(q2[1], 2)]); actual = q2; }
            this.techos(t + 75 / 60.0, eq, real, lado); }
          else {
            carga = { contenedor: m.contenedor, naviera: cita.naviera === undefined ? null : cita.naviera, tipo_iso: cita.tipo_iso === undefined ? null : cita.tipo_iso, condicion: cita.condicion || 'AV', fecha_ingreso: cita.fecha || '' };
            info = { t_tomar: t, fases_tomar: Motor.fases(t, FASES_TOMAR), val_tomar: ['Movimiento autorizado.', `Contenedor tomado correctamente (desde camión ${placa}, cuadrado al costado de la ruma).`], origen: `Camión ${placa}`, rechazo: false, levante: t + 80 / 60.0 };
          }
          mov = { cita: p.cita, equipo: eq, gruero: g, contenedor: carga.contenedor, tipo: m.tipo, lado, acceso: [redondear(ac[0], 2), redondear(ac[1], 2)],
            placa: st[0] === 'TOMAR_CAMION' || m.tipo === 'RUMA_A_CAMION' ? placa : '', ...info };
          t += T_TOMAR;
        } else {
          const m = st[st.length - 1], lado = st[2], ac = this.L.acceso(st[1], lado);
          const info = st[0] === 'DEJAR' ? this.dejar(t, eq, st[1], carga)
            : { t_dejar: t, fases_dejar: Motor.fases(t, FASES_DEJAR), val_dejar: [`Contenedor ubicado correctamente (camión ${placa}, cuadrado entre la grúa y la ruma).`, 'Movimiento finalizado.', 'Inventario actualizado.'], destino: `Camión ${placa}`, desenganche: t + 55 / 60.0 };
          Object.assign(mov, info);
          mov.lado_destino = lado; mov.acceso_destino = [redondear(ac[0], 2), redondear(ac[1], 2)];
          mov.ciclo_min = redondear(info.desenganche - mov.levante, 2); mov.productivo = m.tipo !== 'REMOCION';
          for (const k of ['t_tomar', 't_dejar', 'levante', 'desenganche']) mov[k] = redondear(mov[k], 3);
          this.movs.push(mov); t += T_DEJAR; carga = null;
        }
      }
      this.posEq[eq] = actual;
    }
    resumen() {
      const nFis = Object.values(this.fis.rumas).reduce((s, p) => s + p.length, 0), rumasFis = Object.keys(this.fis.rumas).filter(r => this.fis.rumas[r].length);
      const conf = this.lect.filter(x => x.resultado === 'CONFIRMADO').length, prod = this.movs.filter(m => m.productivo), nVer = Object.keys(this.verifCont).length;
      const rv = rumasFis.filter(r => r in this.verifRuma).length;
      const k = { lecturas: this.lect.length, intentos_ocr: this.intentos, tasa_ocr: redondear(100.0 * this.lect.length / Math.max(1, this.intentos), 1), lecturas_confirmadas: conf,
        contenedores_verificados: nVer, contenedores_en_patio: nFis, pct_contenedores_verificados: redondear(100.0 * nVer / Math.max(1, nFis), 1),
        rumas_verificadas: rv, rumas_con_contenedores: rumasFis.length, pct_rumas_verificadas: redondear(100.0 * rv / Math.max(1, rumasFis.length), 1),
        alertas: this.alertas.length, movimientos: this.movs.length, productivos: prod.length, improductivos: this.movs.length - prod.length,
        ciclo_prom_min: redondear(this.movs.reduce((s, m) => s + m.ciclo_min, 0) / Math.max(1, this.movs.length), 2) };
      const vr = {}; Object.keys(this.verifRuma).sort().forEach(r => vr[r] = redondear(this.verifRuma[r], 3));
      return { kpi: k, lecturas: this.lect, alertas: this.alertas, movimientos: this.movs, zonas: this.zonaEv, trayectos: this.trayectos, verif_ruma: vr };
    }
  }
  return { Motor, Layout, Estado, CAMARAS, azar, hhmm, redondear, FASES_TOMAR, FASES_DEJAR };
})();
if (typeof module !== 'undefined') module.exports = Percepcion;
