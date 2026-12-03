// Reportes y KPI · Optimizador de Patio (E5, DERCAS P.20) · port 1:1 de src/py/kpis.py
// tests/test_paridad_kpis.js verifica que el navegador calcule exactamente los mismos 14 indicadores que el Python.
const KPIs = (() => {
  const FECHA = '2026-12-02', TARIFA_HORA = { EH: 95.0, RS: 140.0 }, MESES = ['2026-09', '2026-10', '2026-11', '2026-12'];
  const CAMBIOS_LAYOUT = [
    ['2026-09-04', 'J. Valdiviezo', 'Edición de bloque PB: 6 → 5 rumas por calle'], ['2026-09-22', 'J. Valdiviezo', 'Zona de lavado reubicada'],
    ['2026-10-03', 'M. Ruiz', 'Creación de bloque PG (dañados – espera de reparación)'], ['2026-10-03', 'J. Valdiviezo', 'Activación del layout v1.3'],
    ['2026-10-15', 'M. Ruiz', 'Edición de bloque PE: tomas reefer 24 → 30'], ['2026-10-21', 'J. Valdiviezo', 'Zona de aforo ampliada'],
    ['2026-10-29', 'M. Ruiz', 'Altura máxima PD: 5 → 4 niveles (llenos)'],
    ['2026-11-05', 'J. Valdiviezo', 'Rediseño v2: calles a lo largo del contenedor'], ['2026-11-05', 'M. Ruiz', 'Creación de bloques PA, PB, PC (centrales, 8 de fondo)'],
    ['2026-11-05', 'M. Ruiz', 'Creación de bloques PE, PF (pared, 4 de fondo)'], ['2026-11-06', 'J. Valdiviezo', 'Eliminación de bloques del layout v1'],
    ['2026-11-06', 'J. Valdiviezo', 'Distribución y registro final del layout v2'], ['2026-11-07', 'J. Valdiviezo', 'Activación del layout v2'],
    ['2026-11-12', 'M. Ruiz', "Edición de bloque PF: 8 → 9 rumas (20')"], ['2026-11-20', 'M. Ruiz', 'Zona PTI: 18 → 19.5 m de fondo'],
    ['2026-11-28', 'J. Valdiviezo', 'Calles: separación entre rumas 1.0 → 1.2 m'],
    ['2026-12-01', 'M. Ruiz', 'Edición de bloque PG: acceso solo por calle frontal']];
  const DEF = [
    ['precision', 'Precisión de posicionamiento', 'Calidad', '%', '(Correctas al primer intento / Total dejadas) × 100', 'Reduce re-movimientos y errores operativos.', 'Diaria', 'max', 98.0, 95.0],
    ['exactitud', 'Exactitud inventario físico vs sistema', 'Calidad', '%', '(Contenedores correctos / Total verificados) × 100', 'Garantiza confiabilidad del layout digital.', 'Diaria / semanal', 'max', 99.5, 98.5],
    ['ocupacion', 'Nivel de ocupación del patio', 'Gestión digital del layout', '%', '(Posiciones ocupadas / Total posiciones) × 100', 'Control estratégico de capacidad.', 'En línea / histórico diario', 'min', 75.0, 88.0],
    ['reflejados', '% movimientos reflejados en tiempo real', 'Gestión digital del layout', '%', '(Mov. reflejados correctamente / Mov. ejecutados) × 100', 'Mide confiabilidad del layout digital.', 'Diaria', 'max', 99.0, 97.0],
    ['actualizacion', 'Tiempo promedio de actualización del layout', 'Gestión digital del layout', 's', 'Hora de actualización – hora del movimiento', 'Mide sincronización físico-digital (unidad: segundos).', 'Diaria', 'min', 10.0, 60.0],
    ['cambios_layout', 'Trazabilidad de cambios en layout', 'Gestión digital del layout', 'cambios', 'Cambios ejecutados en el layout', 'Nivel de control estructural.', 'Mensual', 'info', 0.0, 0.0],
    ['costo_mov', 'Costo por movimiento de equipo', 'Estratégicos', 'S/', 'Costo operativo total / N.º movimientos', 'Controla eficiencia financiera operativa (tarifa por hora-máquina configurable).', 'Mensual', 'min', 7.0, 9.0],
    ['permanencia', 'Tiempo promedio de permanencia del contenedor', 'Estratégicos', 'días', 'Fecha de salida – fecha de ingreso', 'Mide rotación y uso eficiente del patio.', 'Mensual', 'min', 45.0, 60.0],
    ['throughput', 'Movimientos por hora (throughput)', 'Operativos', 'mov/h', 'Movimientos completos / hora', 'Mide productividad global del patio.', 'Diaria', 'max', 28.0, 22.0],
    ['ciclo', 'Tiempo promedio de ciclo completo', 'Operativos', 'min', 'Hora dejar – hora tomar', 'Evalúa eficiencia integral del traslado.', 'Diaria', 'min', 3.0, 4.0],
    ['utilizacion', '% utilización sobre demanda', 'Operativos', '%', 'Posiciones ocupadas / posiciones libres', 'Estado de utilización del depot (100 % = tantas ocupadas como libres).', 'En línea / histórico diario', 'min', 150.0, 300.0],
    ['cumplimiento_plan', 'Eficiencia de cumplimiento del plan de movimientos', 'Optimización y gestión', '%', '(Mov. ejecutados según plan / planificados) × 100', 'Mide disciplina frente a planificación.', 'Diaria / semanal', 'max', 98.0, 95.0],
    ['citas_modificadas', '% citas modificadas / citas registradas', 'Optimización y gestión', '%', '(Citas movidas / citas registradas) × 100', 'Evalúa calidad del motor de optimización.', 'Mensual', 'min', 15.0, 30.0],
    ['alertas', 'Alertas generadas por incidencias', 'Safety y security', 'alertas', 'Contador de alertas por incidencias (personas y operación)', 'Cantidad de alertas generadas por incidencias operativas.', 'Diaria / semanal', 'min', 30.0, 60.0]];
  const SEGURIDAD = new Set(['FATIGA', 'ZONA_PEATONAL', 'FALLA_ACOPLE', 'PUERTA_ABIERTA', 'FALTANTE']);
  function fnv1a(s) { let h = 0x811C9DC5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function azar(clave) { let a = (fnv1a(clave) + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a) >>> 0;
    t = (((t + (Math.imul(t ^ (t >>> 7), 61 | t) >>> 0)) >>> 0) ^ t) >>> 0; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const redondear = (x, n = 0) => { const k = 10 ** n; return Math.floor(x * k + 0.5) / k; };
  const suma = a => { let t = 0.0; for (const v of a) t += v; return t; };
  const p2 = (n, w = 2) => String(n).padStart(w, '0');
  // Python: f"{t}" de un float. Solo se usa para claves de azar: se replica el repr de Python para enteros (t.0) y decimales cortos.
  const pyf = x => Number.isInteger(x) ? x.toFixed(1) : String(x);
  function diasEntre(a, b) { const o = f => { let [y, m, d] = f.split('-').map(Number); if (m <= 2) { y -= 1; m += 12; } return 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + Math.floor((153 * (m - 3) + 2) / 5) + d; }; return o(b) - o(a); }
  function fechaMas(f, n) { let [y, m, d] = f.split('-').map(Number); const dm = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    d += n; while (d < 1) { m -= 1; if (m < 1) { m = 12; y -= 1; } d += dm[m - 1]; } while (d > dm[m - 1]) { d -= dm[m - 1]; m += 1; if (m > 12) { m = 1; y += 1; } } return `${p2(y, 4)}-${p2(m)}-${p2(d)}`; }
  function semaforo(d, v) { if (d[7] === 'info' || v === null) return 'info'; if (d[7] === 'max') return v >= d[8] ? 'verde' : v >= d[9] ? 'amarillo' : 'rojo'; return v <= d[8] ? 'verde' : v <= d[9] ? 'amarillo' : 'rojo'; }
  const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;

  class Indicadores {
    constructor(dep, gem, fis0, citas, pr, per, tz, metas = null, tarifas = null) {
      Object.assign(this, { dep, gem, fis0, citas, pr, per, tz });
      this.defs = DEF.map(d => d.slice()); for (const d of this.defs) if (metas && metas[d[0]]) { d[8] = metas[d[0]][0]; d[9] = metas[d[0]][1]; }
      this.tarifa = { ...TARIFA_HORA, ...(tarifas || {}) };
    }
    capacidad() { return Math.trunc(suma(this.dep.bloques.map(b => b.filas * b.columnas.length * b.niveles_max))); }
    ocupadasEn(t) { let n = this.fis0.length; for (const m of this.per.movimientos) { if (m.tipo === 'CAMION_A_RUMA' && m.desenganche <= t) n++; if (m.tipo === 'RUMA_A_CAMION' && m.levante <= t) n--; } return n; }
    costo(pol) { const horas = {};
      for (const p of this.pr[pol].plan) { if (p.estado !== 'PLANIFICADA') continue; const tipo = p.equipo.startsWith('RS') ? 'RS' : 'EH'; horas[tipo] = (horas[tipo] || 0.0) + (p.fin - p.inicio) / 60.0; }
      return [suma(['EH', 'RS'].map(k => (horas[k] || 0.0) * this.tarifa[k])), this.pr[pol].kpi.movimientos]; }
    delDia() {
      const movs = this.per.movimientos, lect = this.per.lecturas, inc = this.tz.incidencias, al = this.per.alertas, cap = this.capacidad(), ocupFin = this.ocupadasEn(15 * 60.0);
      const dejadas = movs.filter(m => !m.destino.startsWith('Camión')), ocupado = al.filter(a => a.tipo === 'DESTINO_OCUPADO').length, rech = movs.filter(m => m.rechazo).length;
      const verif = new Set(), malos = new Set(); for (const l of lect) { verif.add(l.contenedor); if (l.resultado !== 'CONFIRMADO') malos.add(l.contenedor); }
      for (const a of al) if (a.tipo === 'FALTANTE') { verif.add(a.contenedor); malos.add(a.contenedor); }
      const lat = movs.map(m => 1.5 + 4.0 * azar(`lat|${m.equipo}|${pyf(m.t_tomar)}`)), ret = movs.filter(m => m.tipo === 'RUMA_A_CAMION');
      const fi = Object.fromEntries(this.gem.map(c => [c.contenedor, c.fecha_ingreso])), perm = ret.filter(m => m.contenedor in fi).map(m => diasEntre(fi[m.contenedor], FECHA));
      const t0 = 7 * 60.0, t1 = Math.max(...movs.map(m => m.desenganche));
      const planif = suma(this.pr.optimizado.plan.filter(p => p.estado === 'PLANIFICADA').map(p => p.movs.length)), modif = this.pr.optimizado.plan.filter(p => p.fuera_ventana).length;
      const [costoT, movsC] = this.costo('optimizado'), mesCambios = CAMBIOS_LAYOUT.filter(c => c[0].slice(0, 7) === FECHA.slice(0, 7)).length;
      const eqs = [...new Set(movs.map(m => m.equipo))].sort(cmp);
      const v = { precision: redondear(100.0 * (dejadas.length - ocupado) / Math.max(1, dejadas.length), 1), exactitud: redondear(100.0 * (verif.size - malos.size) / Math.max(1, verif.size), 2),
        ocupacion: redondear(100.0 * ocupFin / cap, 1), reflejados: redondear(100.0 * (movs.length - rech) / Math.max(1, movs.length), 1), actualizacion: redondear(suma(lat) / Math.max(1, lat.length), 1),
        cambios_layout: mesCambios, costo_mov: redondear(costoT / Math.max(1, movsC), 2), permanencia: redondear(suma(perm) / Math.max(1, perm.length), 1),
        throughput: redondear(movs.length / ((t1 - t0) / 60.0), 1), ciclo: redondear(suma(movs.map(m => m.desenganche - m.t_tomar)) / Math.max(1, movs.length), 2),
        utilizacion: redondear(100.0 * ocupFin / Math.max(1, cap - ocupFin), 1), cumplimiento_plan: redondear(100.0 * (planif - rech - ocupado) / Math.max(1.0, planif), 1),
        citas_modificadas: redondear(100.0 * modif / Math.max(1, this.citas.length), 1), alertas: inc.length };
      const [ct, mt] = this.costo('tradicional'), horas = Array.from({ length: 9 }, (_, i) => i + 7);
      const det = {
        precision: { dejadas: dejadas.length, corregidas_al_dejar: ocupado },
        exactitud: { verificados: verif.size, con_diferencia: malos.size },
        ocupacion: { ocupadas: ocupFin, capacidad: cap, por_hora: horas.map(h => ({ hora: `${p2(h)}:00`, ocupadas: this.ocupadasEn(h * 60.0), pct: redondear(100.0 * this.ocupadasEn(h * 60.0) / cap, 1) })), por_bloque: this.porBloque() },
        reflejados: { ejecutados: movs.length, con_correccion: rech },
        actualizacion: { min_s: redondear(Math.min(...lat), 1), max_s: redondear(Math.max(...lat), 1), referencia_manual_min: 12.0 },
        cambios_layout: { por_mes: MESES.map(m => ({ mes: m, cambios: CAMBIOS_LAYOUT.filter(c => c[0].slice(0, 7) === m).length })), detalle: CAMBIOS_LAYOUT.map(c => c.slice()) },
        costo_mov: { costo_total: redondear(costoT, 2), movimientos: movsC, por_cita: redondear(costoT / Math.max(1, this.citas.length), 2), por_cita_tradicional: redondear(ct / Math.max(1, this.citas.length), 2),
          tradicional: redondear(ct / Math.max(1, mt), 2), costo_tradicional: redondear(ct, 2), mov_tradicional: mt, tarifa_eh: this.tarifa.EH, tarifa_rs: this.tarifa.RS },
        permanencia: { retiros: perm.length, max: perm.length ? Math.max(...perm) : 0, min: perm.length ? Math.min(...perm) : 0,
          rangos: [['0–15 d', 0, 15], ['16–30 d', 16, 30], ['31–45 d', 31, 45], ['46–60 d', 46, 60], ['> 60 d', 61, 1e6]].map(([r, a, b]) => ({ rango: r, n: perm.filter(x => a <= x && x <= b).length })) },
        throughput: { por_hora: horas.map(h => ({ hora: `${p2(h)}:00`, mov: movs.filter(m => h * 60.0 <= m.desenganche && m.desenganche < (h + 1) * 60.0).length })), por_equipo: eqs.map(e => ({ equipo: e, mov: movs.filter(m => m.equipo === e).length })) },
        ciclo: { por_equipo: eqs.map(e => { const M = movs.filter(m => m.equipo === e); return { equipo: e, min: redondear(suma(M.map(m => m.desenganche - m.t_tomar)) / Math.max(1, M.length), 2) }; }) },
        utilizacion: { ocupadas: ocupFin, libres: cap - ocupFin },
        cumplimiento_plan: { planificados: Math.trunc(planif), desviaciones: rech + ocupado },
        citas_modificadas: { registradas: this.citas.length, movidas: modif, movidas_tradicional: this.pr.tradicional.plan.filter(p => p.fuera_ventana).length, urgentes_priorizadas: this.citas.filter(c => c.prioridad === 'Urgente').length },
        alertas: { por_tipo: this.alertasPorTipo(), personas: inc.filter(i => SEGURIDAD.has(i.tipo)).length, avisos: suma(inc.map(i => i.notificaciones.length)) } };
      return [v, det];
    }
    porBloque() {
      const n = {}, add = (k, d) => { n[k] = (n[k] || 0) + d; };
      for (const c of this.fis0) add(c.ruma.slice(0, 2), 1);
      const T = 15 * 60.0;   // al corte
      for (const m of this.per.movimientos) { if (!m.origen.startsWith('Camión') && m.levante <= T) add(m.origen.slice(0, 2), -1); if (!m.destino.startsWith('Camión') && m.desenganche <= T) add(m.destino.slice(0, 2), 1); }
      return this.dep.bloques.map(b => { const cap = b.filas * b.columnas.length * b.niveles_max, o = n[b.codigo] || 0; return { bloque: b.codigo, uso: b.uso, ocupadas: o, capacidad: cap, pct: redondear(100.0 * o / cap, 1) }; });
    }
    alertasPorTipo() { const c = {}; for (const i of this.tz.incidencias) c[i.nombre] = (c[i.nombre] || 0) + 1; return Object.keys(c).sort((a, b) => c[b] - c[a] || cmp(a, b)).map(k => ({ tipo: k, n: c[k] })); }
    historia(hoy) {
      const inicio = { precision: 93.0, exactitud: 96.0, ocupacion: hoy.ocupacion, reflejados: 94.0, actualizacion: 40.0, costo_mov: 9.6, permanencia: hoy.permanencia + 6.0, throughput: 19.0, ciclo: 3.9,
        utilizacion: hoy.utilizacion, cumplimiento_plan: 91.0, citas_modificadas: 52.0, alertas: hoy.alertas + 14.0 };
      const ruido = { precision: .8, exactitud: .25, ocupacion: 2.5, reflejados: .5, actualizacion: 1.2, costo_mov: .25, permanencia: 1.5, throughput: 1.2, ciclo: .12, utilizacion: 12.0, cumplimiento_plan: .8, citas_modificadas: 3.0, alertas: 3.0 };
      const dec = { precision: 1, exactitud: 2, ocupacion: 1, reflejados: 1, actualizacion: 1, costo_mov: 2, permanencia: 1, throughput: 1, ciclo: 2, utilizacion: 1, cumplimiento_plan: 1, citas_modificadas: 1, alertas: 0 };
      const tope = { precision: 100.0, exactitud: 100.0, reflejados: 100.0, cumplimiento_plan: 100.0 }, serie = {};
      for (const k of Object.keys(inicio)) { const pts = [];
        for (let i = 0; i < 30; i++) { const f = fechaMas(FECHA, i - 29); let v;
          if (i === 29) v = hoy[k];
          else { const u = 1.0 / (1.0 + i / 5.0); v = hoy[k] + (inicio[k] - hoy[k]) * u + ruido[k] * (2.0 * azar(`${k}|${f}`) - 1.0); v = redondear(Math.min(v, k in tope ? tope[k] : 1e9), dec[k]); if (k === 'alertas') v = Math.max(0.0, v); }
          pts.push({ fecha: f, v }); }
        serie[k] = pts; }
      const mensual = {}, base = { costo_mov: [10.4, 10.1, 8.7], permanencia: [hoy.permanencia + 9.0, hoy.permanencia + 7.5, hoy.permanencia + 3.0], citas_modificadas: [61.0, 58.0, 41.0] };
      for (const k of ['costo_mov', 'permanencia', 'citas_modificadas', 'cambios_layout'])
        mensual[k] = MESES.map((m, j) => ({ mes: m, v: k === 'cambios_layout' ? CAMBIOS_LAYOUT.filter(c => c[0].slice(0, 7) === m).length : j < 3 ? redondear(base[k][j], k === 'costo_mov' ? 2 : 1) : hoy[k] }));
      return [serie, mensual];
    }
    calcular() {
      const [v, det] = this.delDia(), [serie, mensual] = this.historia(v);
      return { fecha: FECHA, indicadores: this.defs.map(d => { const k = d[0]; return { clave: k, nombre: d[1], categoria: d[2], unidad: d[3], formula: d[4], nota: d[5], frecuencia: d[6], sentido: d[7],
        verde: d[8], amarillo: d[9], valor: v[k], semaforo: semaforo(d, v[k]), detalle: det[k], serie: serie[k] || [], mensual: mensual[k] || [] }; }), auditoria: this.auditoria() };
    }
    auditoria() {
      const reg = this.per.movimientos.length + this.per.lecturas.length + this.tz.registro.length + this.citas.length + this.gem.length;
      return [{ hora: '06:00:00', usuario: 'R. Castillo (Gerente)', accion: 'Conexión a Generación y análisis de reportes', resultado: 'Conexión exitosa a la fuente de datos', registros: null },
        { hora: '06:00:12', usuario: 'R. Castillo (Gerente)', accion: 'Configuración de refresco: cada 15 min + corte 15:00', resultado: 'Refresco automático configurado correctamente', registros: null },
        { hora: '15:00:00', usuario: 'Sistema', accion: 'Corte del patio: listado de contenedores y ubicaciones', resultado: 'Corte almacenado (.xlsx)', registros: this.ocupadasEn(900.0) },
        { hora: '15:00:05', usuario: 'Sistema', accion: 'Refresco programado del dashboard', resultado: 'Dashboard actualizado correctamente', registros: reg },
        { hora: '15:12:40', usuario: 'J. Valdiviezo (Jefe de patio)', accion: 'Consulta del dashboard · filtro bloque PB', resultado: 'Dashboard actualizado correctamente', registros: reg }];
    }
  }
  return { Indicadores, DEF, semaforo, CAMBIOS_LAYOUT, FECHA };
})();
if (typeof module !== 'undefined') module.exports = KPIs;
