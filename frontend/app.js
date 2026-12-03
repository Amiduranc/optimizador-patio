// Gemelo digital: vista 2D, panel de operación y polling cada 2 s (Req. 4).
"use strict";

const INTERVALO_MS = 2000;
const $ = (id) => document.getElementById(id);
const App = (window.AppPatio = {
  estado: null,
  secuencia: null,
  seleccion: null, // {bloque, bahia, fila}
  filtros: { bloque: "", bahia: "", fila: "", nivel: "" },
});

// ------------------------------------------------------------------ utilidades
async function api(ruta, opciones = {}) {
  const r = await fetch(ruta, opciones);
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    const det = cuerpo.detail;
    throw new Error(Array.isArray(det) ? det.map((d) => d.msg).join("; ") : det || r.statusText);
  }
  return cuerpo;
}
const postJSON = (ruta, datos) =>
  api(ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });

function mensaje(id, texto, ok) {
  const el = $(id);
  el.textContent = texto;
  el.className = "mensaje " + (ok ? "ok" : "error");
}
const fecha = (iso) => new Date(iso).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "short" });
const hora = (iso) => new Date(iso).toLocaleTimeString("es-PE");
const claveP = (b, ba, f) => `${b}|${ba}|${f}`;
const RIESGOS = ["bajo", "medio", "alto"];

function pasaFiltro(s) {
  const f = App.filtros;
  return (!f.bloque || s.bloque === f.bloque) && (!f.bahia || s.bahia === +f.bahia) &&
         (!f.fila || s.fila === +f.fila) && (!f.nivel || s.nivel === +f.nivel);
}
App.pasaFiltro = pasaFiltro;

// Agrupa los contenedores por pila (ordenados de abajo hacia arriba).
function pilas() {
  const m = new Map();
  for (const s of App.estado.contenedores) {
    const k = claveP(s.bloque, s.bahia, s.fila);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(s);
  }
  for (const v of m.values()) v.sort((a, b) => a.nivel - b.nivel);
  return m;
}

// ------------------------------------------------------------------ filtros
function llenarSelect(id, valores) {
  const sel = $(id), actual = sel.value;
  sel.innerHTML = '<option value="">Todos</option>' +
    valores.map((v) => `<option value="${v}">${v}</option>`).join("");
  sel.value = valores.map(String).includes(actual) ? actual : "";
}
function prepararFiltros(cfg) {
  const rango = (n) => Array.from({ length: n }, (_, i) => i + 1);
  llenarSelect("f-bloque", cfg.bloques);
  llenarSelect("f-bahia", rango(cfg.bahias));
  llenarSelect("f-fila", rango(cfg.filas));
  llenarSelect("f-nivel", rango(cfg.altura_maxima));
}
for (const k of ["bloque", "bahia", "fila", "nivel"]) {
  $("f-" + k).addEventListener("change", (e) => {
    App.filtros[k] = e.target.value;
    dibujar();
  });
}

// ------------------------------------------------------------------ vista 2D
let anteriores = new Map(); // pila -> firma, para resaltar cambios

function dibujar2D() {
  const e = App.estado, cfg = e.config, mapa = pilas(), cont = $("vista-2d");
  const nuevas = new Map();
  let html = "";
  for (const b of cfg.bloques) {
    if (App.filtros.bloque && App.filtros.bloque !== b) continue;
    html += `<div class="bloque"><h2>Bloque ${b}</h2>
      <div class="rejilla" style="grid-template-columns: 48px repeat(${cfg.bahias}, minmax(44px, 1fr))">
      <div></div>`;
    for (let ba = 1; ba <= cfg.bahias; ba++) html += `<div class="cab">Bahía ${ba}</div>`;
    for (let f = 1; f <= cfg.filas; f++) {
      html += `<div class="cab fila">Fila ${f}</div>`;
      for (let ba = 1; ba <= cfg.bahias; ba++) {
        const k = claveP(b, ba, f), pila = mapa.get(k) || [];
        const firma = pila.map((s) => s.codigo).join(",");
        nuevas.set(k, firma);
        const cambio = anteriores.size && anteriores.get(k) !== firma ? " cambio" : "";
        const visible = pila.length ? pila.some(pasaFiltro) : !App.filtros.nivel && pasaFiltro({ bloque: b, bahia: ba, fila: f, nivel: 1 });
        const sel = App.seleccion && claveP(App.seleccion.bloque, App.seleccion.bahia, App.seleccion.fila) === k ? " sel" : "";
        const titulo = pila.length
          ? pila.map((s) => `N${s.nivel} ${s.codigo} · sale ${fecha(s.fecha_salida_estimada)} · ${s.encima} encima`).reverse().join("\n")
          : "Vacía";
        // Cada nivel se pinta con su propio riesgo (abajo = nivel 1).
        let niveles = "";
        for (let n = 1; n <= cfg.altura_maxima; n++) {
          const c = pila[n - 1];
          niveles += `<i class="${c ? "r-" + c.riesgo : ""}"></i>`;
        }
        html += `<div class="pila${pila.length ? "" : " vacia"}${sel}${cambio}${visible ? "" : " atenuada"}"
          data-b="${b}" data-ba="${ba}" data-f="${f}" title="${titulo}">
          <span class="niveles">${niveles}</span><b>${pila.length || ""}</b></div>`;
      }
    }
    html += "</div></div>";
  }
  cont.innerHTML = html;
  anteriores = nuevas;
}

$("vista-2d").addEventListener("click", (ev) => {
  const el = ev.target.closest(".pila");
  if (el) seleccionarPila(el.dataset.b, +el.dataset.ba, +el.dataset.f);
});

// ------------------------------------------------------------------ panel
function seleccionarPila(bloque, bahia, fila) {
  App.seleccion = { bloque, bahia, fila };
  const pila = pilas().get(claveP(bloque, bahia, fila)) || [];
  // Precarga el formulario: si la grúa del operador está vacía, el tope; si no, el siguiente nivel libre.
  const operador = +$("operador").value;
  const sostiene = App.estado.en_grua.some((g) => g.operador_id === operador);
  $("u-bloque").value = bloque; $("u-bahia").value = bahia; $("u-fila").value = fila;
  $("u-nivel").value = sostiene || !pila.length ? pila.length + 1 : pila.length;
  dibujarDetalle();
  dibujar2D();
  document.dispatchEvent(new CustomEvent("pila-seleccionada"));
}
App.seleccionarPila = seleccionarPila;

function dibujarDetalle() {
  const s = App.seleccion;
  if (!s) return;
  const pila = (pilas().get(claveP(s.bloque, s.bahia, s.fila)) || []).slice().reverse();
  $("detalle-pila").innerHTML = `<strong>${s.bloque}-${s.bahia}-${s.fila}</strong>
    (${pila.length}/${App.estado.config.altura_maxima})` + (pila.length ? `
    <table><tr><th>N</th><th>Código</th><th>Salida est.</th><th>Encima</th></tr>
    ${pila.map((c) => `<tr><td>${c.nivel}</td><td>${c.codigo}</td><td>${fecha(c.fecha_salida_estimada)}</td>
      <td><span class="punto r-${c.riesgo}"></span> ${c.encima}${c.remociones_esperadas ? ` (${c.remociones_esperadas} rem.)` : ""}</td></tr>`).join("")}
    </table>` : `<p class="tenue">Pila vacía.</p>`);
}

function dibujarPanel() {
  const e = App.estado;
  $("lista-grua").innerHTML = e.en_grua.length
    ? e.en_grua.map((g) => `<li>${g.codigo} · operador ${g.operador_id}</li>`).join("")
    : '<li class="tenue">Ninguno</li>';
  $("kpi-ocupacion").textContent = `${e.ocupacion.porcentaje}%`;
  $("kpi-alto").textContent = e.contenedores.filter((c) => c.riesgo === "alto").length;
  $("kpi-grua").textContent = e.en_grua.length;
  dibujarDetalle();
}

async function cargarEventos() {
  const ev = await api("/api/v1/grua/eventos?n=12");
  $("lista-eventos").innerHTML = ev.length
    ? ev.map((x) => `<li>${hora(x.timestamp)} · ${x.tipo} ${x.codigo} · ${x.ubicacion.bloque}-${x.ubicacion.bahia}-${x.ubicacion.fila}-${x.ubicacion.nivel} · op ${x.operador_id} · ${x.duracion_ms.toFixed(2)} ms</li>`).join("")
    : '<li class="tenue">Sin eventos</li>';
}

function dibujar() {
  if (!App.estado) return;
  dibujar2D();
  dibujarPanel();
  document.dispatchEvent(new CustomEvent("estado-actualizado"));
}

// ------------------------------------------------------------------ polling (2 s)
async function sondear() {
  try {
    const q = App.secuencia === null ? "" : `?desde_secuencia=${App.secuencia}`;
    const r = await api("/api/v1/gemelo/estado" + q);
    $("kpi-act").textContent = new Date().toLocaleTimeString("es-PE");
    if (!r.sin_cambios) {
      const primera = !App.estado;
      App.estado = r;
      App.secuencia = r.secuencia;
      if (primera) prepararFiltros(r.config);
      dibujar();
      cargarEventos();
    }
  } catch (err) {
    $("kpi-act").textContent = "sin conexión";
  } finally {
    setTimeout(sondear, INTERVALO_MS);
  }
}

// ------------------------------------------------------------------ acciones
const ubicacionForm = () => ({
  bloque: $("u-bloque").value.trim().toUpperCase(), bahia: +$("u-bahia").value,
  fila: +$("u-fila").value, nivel: +$("u-nivel").value,
});

async function operar(tipo) {
  try {
    const ev = await postJSON(`/api/v1/grua/${tipo}`, { ubicacion: ubicacionForm(), operador_id: +$("operador").value });
    mensaje("msg-grua", `${ev.tipo} ${ev.codigo} registrado en ${ev.duracion_ms.toFixed(2)} ms`, true);
    App.secuencia = null; // fuerza refresco inmediato
  } catch (err) {
    mensaje("msg-grua", err.message, false);
  }
}
$("btn-tomar").onclick = () => operar("tomar");
$("btn-dejar").onclick = () => operar("dejar");

$("btn-sugerir").onclick = async () => {
  const operador = +$("operador").value;
  const g = App.estado && App.estado.en_grua.find((x) => x.operador_id === operador);
  if (!g) return mensaje("msg-grua", "Primero tome un contenedor: se sugiere dónde dejarlo.", false);
  try {
    const r = await postJSON("/api/v1/optimizador/sugerir", { codigo: g.codigo });
    const u = r.ubicacion;
    $("u-bloque").value = u.bloque; $("u-bahia").value = u.bahia; $("u-fila").value = u.fila; $("u-nivel").value = u.nivel;
    App.seleccion = { bloque: u.bloque, bahia: u.bahia, fila: u.fila };
    dibujar();
    mensaje("msg-grua", `Sugerido ${u.bloque}-${u.bahia}-${u.fila}-${u.nivel} (score ${r.score_optimizacion}). ${r.razonamiento}`, true);
  } catch (err) {
    mensaje("msg-grua", err.message, false);
  }
};

$("btn-entrada").onclick = async () => {
  const salida = new Date(Date.now() + +$("g-dias").value * 86400000).toISOString();
  try {
    const r = await postJSON("/api/v1/gate/entrada", { codigo: $("g-codigo").value,
      fecha_salida_estimada: salida, operador_gate_id: +$("g-operador").value });
    const u = r.ubicacion_sugerida;
    mensaje("msg-gate", `Entrada ${r.codigo} → ${u.bloque}-${u.bahia}-${u.fila}-${u.nivel} (score ${r.score_optimizacion})`, true);
    App.secuencia = null;
  } catch (err) {
    mensaje("msg-gate", err.message, false);
  }
};

$("btn-salida").onclick = async () => {
  try {
    const r = await postJSON("/api/v1/gate/salida", { codigo: $("g-codigo").value, operador_gate_id: +$("g-operador").value });
    mensaje("msg-gate", `Salida ${r.codigo}: estadía ${r.estadia_dias} días, desviación ${r.desviacion_dias} días`, true);
    App.secuencia = null;
  } catch (err) {
    mensaje("msg-gate", err.message, false);
  }
};

$("btn-iso").onclick = async () => {
  try {
    const c = await postJSON("/api/v1/iso/parsear", { codigo: $("iso-codigo").value });
    mensaje("msg-iso", `Válido: propietario ${c.codigo_propietario}, categoría ${c.categoria_equipo}, serie ${c.numero_serie}, dígito ${c.digito_control}`, true);
  } catch (err) {
    mensaje("msg-iso", err.message, false);
  }
};

$("btn-ocr").onclick = async () => {
  const archivo = $("iso-imagen").files[0];
  if (!archivo) return mensaje("msg-iso", "Seleccione una imagen.", false);
  const datos = new FormData();
  datos.append("imagen", archivo);
  try {
    const r = await api("/api/v1/iso/leer", { method: "POST", body: datos });
    mensaje("msg-iso", r.exitoso ? `Leído ${r.codigo} (confianza ${r.confianza}, ${r.tiempo_procesamiento_ms} ms)` : r.mensaje, r.exitoso);
  } catch (err) {
    mensaje("msg-iso", err.message, false);
  }
};

$("btn-reiniciar").onclick = async (ev) => {
  ev.preventDefault();
  await api("/api/v1/demo/reiniciar", { method: "POST" });
  App.secuencia = null; App.seleccion = null; anteriores = new Map();
};

// ------------------------------------------------------------------ pestañas
for (const b of document.querySelectorAll(".pestana")) {
  b.onclick = () => {
    document.querySelectorAll(".pestana").forEach((x) => x.classList.toggle("activa", x === b));
    document.querySelectorAll(".vista").forEach((v) => v.classList.toggle("activa", v.id === "vista-" + b.dataset.vista));
    document.dispatchEvent(new CustomEvent("vista-cambiada", { detail: b.dataset.vista }));
    if (b.dataset.vista === "3d" && !window.__vista3dCargada) {
      $("lienzo-3d").innerHTML = '<div class="aviso3d">No se pudo cargar Three.js desde el CDN (¿sin internet?). La vista 2D y la API siguen disponibles.</div>';
    }
  };
}

sondear();

// ------------------------------------------------------------------ comparación (Req. 7)
const num = (v) => (typeof v === "number" ? v.toLocaleString("es-PE", { maximumFractionDigits: 2 }) : v);

function barras(titulo, filas) {
  const max = Math.max(...filas.map((f) => f[1])) || 1;
  return `<h3>${titulo}</h3><div class="barras">${filas.map(([n, v, c]) =>
    `<span>${n}</span><div class="barra-h ${c}" style="width:${Math.max(2, (100 * v) / max)}%"></div><span>${num(v)}</span>`).join("")}</div>`;
}

function tarjetaResultado(r) {
  return `<div class="tarjeta">
    <h2>${r.tamanio_muestra} contenedores · ${r.configuracion_patio} · ocupación máx. ${num(r.ocupacion_maxima_pct)} %</h2>
    <div style="display:flex;gap:32px;flex-wrap:wrap">
      <div><div class="mejora">${num(r.mejora_remociones_pct)} %</div><span class="tenue">menos remociones vs. tradicional</span></div>
      <div><div class="mejora">${num(r.mejora_tiempo_pct)} %</div><span class="tenue">menos tiempo promedio vs. tradicional</span></div>
      <div><div class="mejora" style="color:var(--primario)">${num(r.mejora_remociones_vs_nivelada_pct)} %</div><span class="tenue">menos remociones vs. nivelada</span></div>
    </div>
    ${barras("Remociones totales (media de " + r.semillas.length + " corridas)", [
      ["Optimizador", r.remociones_optimizador, "opt"], ["Nivelada", r.remociones_nivelada, "tra"],
      ["Tradicional", r.remociones_tradicional, "tra"]])}
    ${barras("Tiempo promedio de recuperación (min)", [
      ["Optimizador", r.tiempo_promedio_optimizador_min, "opt"], ["Nivelada", r.tiempo_promedio_nivelada_min, "tra"],
      ["Tradicional", r.tiempo_promedio_tradicional_min, "tra"]])}
    <p class="tenue">σ salida real vs. estimada: ${r.sigma_horas} h · decisión p95: ${r.decision_optimizador_ms_p95} ms ·
      <strong class="sintetico">DATOS_SINTETICOS</strong> — estimación en simulación con datos sintéticos.</p>
  </div>`;
}

async function cargarComparacion() {
  const cont = $("comparacion");
  let html = `<div class="tarjeta"><h2>Ejecutar simulación</h2>
    <div class="fila-form" style="max-width:640px">
      <label>Contenedores <input id="c-n" type="number" min="20" max="1000" value="100"></label>
      <label>Corridas (semillas) <input id="c-s" type="number" min="1" max="10" value="3"></label>
      <label>σ salida (h) <input id="c-sigma" type="number" min="0" max="96" value="12"></label>
      <button id="btn-comparar">Simular</button>
    </div><div id="c-res"></div></div>`;
  try {
    const d = await api("/api/v1/optimizador/comparacion");
    html += `<p class="tenue">Resultados oficiales generados el ${fecha(d.generado)} (versión ${d.version_sistema}).
      Ver <code>evidencias/reporte_comparacion.md</code>.</p>` + d.principales.map(tarjetaResultado).join("");
    html += `<div class="tarjeta"><h2>Sensibilidad a la calidad de la fecha de salida</h2>
      <table><tr><th>n</th><th>σ (h)</th><th>Rem. opt.</th><th>Rem. trad.</th><th>Rem. niv.</th><th>Mejora vs. trad.</th><th>Mejora vs. niv.</th></tr>
      ${d.sensibilidad.map((x) => `<tr><td>${x.tamanio_muestra}</td><td>${x.sigma_horas}</td><td>${num(x.remociones_optimizador)}</td>
        <td>${num(x.remociones_tradicional)}</td><td>${num(x.remociones_nivelada)}</td><td>${num(x.mejora_remociones_pct)} %</td>
        <td>${num(x.mejora_remociones_vs_nivelada_pct)} %</td></tr>`).join("")}</table></div>`;
  } catch (err) {
    html += `<p class="tenue">${err.message}</p>`;
  }
  cont.innerHTML = html;
  $("btn-comparar").onclick = async (ev) => {
    ev.target.disabled = true;
    $("c-res").innerHTML = '<p class="tenue">Simulando…</p>';
    try {
      const r = await postJSON("/api/v1/optimizador/comparar", {
        tamanio_muestra: +$("c-n").value, semillas: +$("c-s").value, sigma_horas: +$("c-sigma").value });
      $("c-res").innerHTML = tarjetaResultado(r);
    } catch (err) {
      $("c-res").innerHTML = `<p class="mensaje error">${err.message}</p>`;
    } finally {
      ev.target.disabled = false;
    }
  };
}
document.addEventListener("vista-cambiada", (e) => { if (e.detail === "comparacion") cargarComparacion(); });
