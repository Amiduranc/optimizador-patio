// Genera tests/datos/paridad_js.json: resultados de referencia de los motores JavaScript del navegador
// (frontend/js/motores/*.js) sobre la semilla DATOS_SINTETICOS. Las pruebas de pytest comparan contra este
// archivo la salida de los motores Python (backend/app/*.py), sin necesitar Node en la nube.
//
// Uso (desde la raíz del repositorio):   node scripts/paridad_js.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const MOTORES = ['iso6346', 'nomenclatura', 'geometria', 'citas', 'motor_plan', 'percepcion', 'trazabilidad', 'kpis'];
const fuente = MOTORES.map(m => readFileSync(join(RAIZ, 'frontend', 'js', 'motores', `${m}.js`), 'utf8')).join('\n');
const M = new Function(`${fuente}\nreturn { ISO6346, Nomenclatura, Geometria, Citas, MotorPlan, Percepcion, Trazabilidad, KPIs };`)();
const S = JSON.parse(readFileSync(join(RAIZ, 'backend', 'datos', 'semilla_sistema.json'), 'utf8'));

const dep = S.deposito, gem = S.gemelo.contenedores, fis = S.fisico.contenedores, citas = S.citas.citas, par = S.parametros, esc = S.escenario;
const copia = o => JSON.parse(JSON.stringify(o));

// E2 · plan de movimientos: tradicional vs. optimizado
const [tr, op] = M.MotorPlan.comparar(dep, copia(gem), copia(citas), par);
const sinPatio = r => ({ politica: r.politica, kpi: r.kpi, plan: r.plan });
// E3 · percepción «8 ojos» sobre el plan optimizado
const per = new M.Percepcion.Motor(dep, copia(gem), copia(fis), op.plan, citas, esc.asignacion, esc.inicio_equipos).simular();
// E4 · trazabilidad y control BASC
const tz = new M.Trazabilidad.Motor(dep, citas, op.plan, per, esc).construir();
// E5 · 14 indicadores
const kp = new M.KPIs.Indicadores(dep, gem, fis, citas, { tradicional: tr, optimizado: op }, per, tz).calcular();

// casos de validación de citas (P.09–P.11)
const ctx = { ventanas: S.citas.ventanas, cupo_por_ventana: S.citas.cupo_por_ventana, citas, gemelo: Object.fromEntries(gem.map(c => [c.contenedor, c])) };
const casosCitas = [...S.citas.carga_masiva_demo, ...citas.slice(0, 12)].map(c => ({ cita: c, resultado: M.Citas.validar(c, ctx) }));
// azar determinista y redondeo
const claves = ['a', 'INC-001|Jefe de patio', 'INC-014|Documentación', 'OSRU6467323|EH-01|853', 'lat|RS-01|431.5', 'precision|2026-11-20'];

const porSeq = n => { const e = tz.registro[n - 1]; return { seq: e.seq, tipo: e.tipo, hora: e.hora, detalle: e.detalle, hash: e.hash }; };
const salida = {
  origen_datos: 'DATOS_SINTETICOS',
  nota: 'Referencia generada con Node a partir de frontend/js/motores (node scripts/paridad_js.mjs). No editar a mano.',
  azar: claves.map(k => [k, M.Percepcion.azar(k)]),
  citas: casosCitas,
  conflictos: M.Citas.conflictos(Object.fromEntries(citas.map(c => [c.id, c])), op.plan, par.meta_ttt_min),
  plan: { tradicional: sinPatio(tr), optimizado: sinPatio(op), semilla_coincide: JSON.stringify(tr.kpi) === JSON.stringify(S.plan.tradicional.kpi) && JSON.stringify(op.kpi) === JSON.stringify(S.plan.optimizado.kpi) },
  percepcion: { kpi: per.kpi, alertas: per.alertas, zonas: per.zonas, verif_ruma: per.verif_ruma,
    movimientos_muestra: per.movimientos.filter((_, i) => i % 6 === 0),
    movimientos_firma: per.movimientos.map(m => [m.cita, m.equipo, m.contenedor, m.tipo, m.origen, m.destino, m.t_tomar, m.desenganche, m.ciclo_min, m.rechazo]),
    n_lecturas: per.lecturas.length, lecturas_muestra: per.lecturas.filter((_, i) => i % 97 === 0),
    huella_lecturas: M.Trazabilidad.sha256(per.lecturas.map(l => [l.hora, l.equipo, l.camara, l.contenedor, l.posicion, l.resultado, Math.round(l.confianza * 1000), Math.round(l.distancia * 10)].join('|')).join('\n')),
    trayectos_puntos: Object.fromEntries(Object.entries(per.trayectos).map(([k, v]) => [k, v.length])) },
  trazabilidad: { kpi: tz.kpi, sellos: tz.sellos, basc: tz.basc, incidencias: tz.incidencias, n_eventos: tz.registro.length,
    ultimo_hash: tz.registro[tz.registro.length - 1].hash, muestra: [1, 2, 131, 200, 500, 1000, tz.registro.length].filter(n => n <= tz.registro.length).map(porSeq) },
  kpis: kp,
};
mkdirSync(join(RAIZ, 'tests', 'datos'), { recursive: true });
const destino = join(RAIZ, 'tests', 'datos', 'paridad_js.json');
writeFileSync(destino, JSON.stringify(salida));
console.log(`plan: semilla coincide = ${salida.plan.semilla_coincide} · remociones ${tr.kpi.remociones} → ${op.kpi.remociones}`);
console.log(`percepción: ${per.kpi.lecturas} lecturas, ${per.kpi.alertas} alertas, ${per.kpi.movimientos} movimientos`);
console.log(`trazabilidad: ${tz.kpi.eventos} eventos, cadena íntegra = ${tz.kpi.cadena_integra}, último hash ${salida.trazabilidad.ultimo_hash.slice(0, 16)}…`);
console.log(`kpis: ${kp.indicadores.map(i => `${i.clave}=${i.valor}`).join(' · ')}`);
console.log(`escrito ${destino} (${(JSON.stringify(salida).length / 1024).toFixed(0)} KB)`);
