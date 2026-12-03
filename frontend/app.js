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
