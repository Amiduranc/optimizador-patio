// Vista 3D del gemelo digital con Three.js (cargado por CDN). Req. 4.5-4.7.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const App = window.AppPatio;
window.__vista3dCargada = true;
const COLORES = { bajo: 0x2e9d5b, medio: 0xe0a400, alto: 0xd64541 };
// Separación entre slots (m): un contenedor de 20' mide 6,06 x 2,44 x 2,59.
const PASO_BAHIA = 6.6, PASO_FILA = 2.8, PASO_NIVEL = 2.65, SEP_BLOQUE = 10;
const DIM = { largo: 6.06, ancho: 2.44, alto: 2.59 };

const lienzo = document.getElementById("lienzo-3d");
let escena, camara, render, controles, grupo, iniciado = false;
const raycaster = new THREE.Raycaster(), puntero = new THREE.Vector2();
const geometria = new THREE.BoxGeometry(DIM.largo, DIM.alto, DIM.ancho);
const materiales = Object.fromEntries(Object.entries(COLORES).map(([k, c]) =>
  [k, new THREE.MeshLambertMaterial({ color: c })]));
const materialSel = new THREE.MeshLambertMaterial({ color: 0x0b5cab });
const bordes = new THREE.EdgesGeometry(geometria);
const materialBorde = new THREE.LineBasicMaterial({ color: 0x1d2733, transparent: true, opacity: 0.35 });

function anchoBloque(cfg) { return cfg.filas * PASO_FILA + SEP_BLOQUE; }
function posicion(s, cfg) {
  const ib = cfg.bloques.indexOf(s.bloque);
  return new THREE.Vector3((s.bahia - 1) * PASO_BAHIA, (s.nivel - 0.5) * PASO_NIVEL,
                           ib * anchoBloque(cfg) + (s.fila - 1) * PASO_FILA);
}

function iniciar() {
  const cfg = App.estado.config;
  escena = new THREE.Scene();
  escena.background = new THREE.Color(0xe9eef3);
  camara = new THREE.PerspectiveCamera(45, lienzo.clientWidth / lienzo.clientHeight, 0.5, 2000);
  render = new THREE.WebGLRenderer({ antialias: true });
  render.setPixelRatio(window.devicePixelRatio);
  render.setSize(lienzo.clientWidth, lienzo.clientHeight);
  lienzo.appendChild(render.domElement);

  escena.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
  const sol = new THREE.DirectionalLight(0xffffff, 1.4);
  sol.position.set(60, 120, 40);
  escena.add(sol);

  // Piso y marcas de cada bloque.
  const largo = cfg.bahias * PASO_BAHIA, ancho = cfg.bloques.length * anchoBloque(cfg);
  const piso = new THREE.Mesh(new THREE.PlaneGeometry(largo + 30, ancho + 20),
                              new THREE.MeshLambertMaterial({ color: 0xc9d2db }));
  piso.rotation.x = -Math.PI / 2;
  piso.position.set(largo / 2 - PASO_BAHIA / 2, 0, ancho / 2 - SEP_BLOQUE / 2 - PASO_FILA / 2);
  escena.add(piso);
  cfg.bloques.forEach((b, i) => {
    const marca = new THREE.Mesh(new THREE.PlaneGeometry(largo, cfg.filas * PASO_FILA),
      new THREE.MeshLambertMaterial({ color: 0xb3bfcc }));
    marca.rotation.x = -Math.PI / 2;
    marca.position.set(largo / 2 - PASO_BAHIA / 2, 0.02, i * anchoBloque(cfg) + (cfg.filas - 1) * PASO_FILA / 2);
    escena.add(marca);
    escena.add(etiqueta(`Bloque ${b}`, -PASO_BAHIA * 1.4, 1, i * anchoBloque(cfg) + (cfg.filas - 1) * PASO_FILA / 2));
  });

  grupo = new THREE.Group();
  escena.add(grupo);
  controles = new OrbitControls(camara, render.domElement);
  const centro = new THREE.Vector3(largo / 2 - PASO_BAHIA, 0, (ancho - SEP_BLOQUE) / 2);
  controles.target.copy(centro);
  camara.position.set(centro.x - largo * 0.25, largo * 0.8, centro.z + ancho * 1.35);
  controles.update();

  render.domElement.addEventListener("click", alHacerClic);
  window.addEventListener("resize", redimensionar);
  iniciado = true;
  (function animar() { requestAnimationFrame(animar); controles.update(); render.render(escena, camara); })();
}

function etiqueta(texto, x, y, z) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.font = "bold 36px system-ui"; ctx.fillStyle = "#102a43"; ctx.fillText(texto, 8, 44);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  sprite.scale.set(12, 3, 1);
  sprite.position.set(x, y, z);
  return sprite;
}

function actualizar() {
  if (!App.estado || !lienzo.offsetParent) return; // solo si la pestaña 3D está visible
  if (!iniciado) iniciar();
  const cfg = App.estado.config, sel = App.seleccion;
  grupo.clear();
  for (const s of App.estado.contenedores) {
    if (!App.pasaFiltro(s)) continue;
    const enSel = sel && sel.bloque === s.bloque && sel.bahia === s.bahia && sel.fila === s.fila;
    const caja = new THREE.Mesh(geometria, enSel ? materialSel : materiales[s.riesgo]);
    caja.position.copy(posicion(s, cfg));
    caja.userData = s;
    caja.add(new THREE.LineSegments(bordes, materialBorde));
    grupo.add(caja);
  }
}

function alHacerClic(ev) {
  const r = render.domElement.getBoundingClientRect();
  puntero.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(puntero, camara);
  const hit = raycaster.intersectObjects(grupo.children, false)[0];
  if (hit) App.seleccionarPila(hit.object.userData.bloque, hit.object.userData.bahia, hit.object.userData.fila);
}

function redimensionar() {
  if (!iniciado || !lienzo.clientWidth) return;
  camara.aspect = lienzo.clientWidth / lienzo.clientHeight;
  camara.updateProjectionMatrix();
  render.setSize(lienzo.clientWidth, lienzo.clientHeight);
}

document.addEventListener("estado-actualizado", actualizar);
document.addEventListener("pila-seleccionada", actualizar);
document.addEventListener("vista-cambiada", (e) => {
  if (e.detail === "3d") requestAnimationFrame(() => { actualizar(); redimensionar(); });
});
