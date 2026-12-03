/* =====================================================================================
   Escena 3D del patio para el E3 · Optimizador de Patio (05TEAM)
   - Patio construido desde el estado FÍSICO (posiciones DERCAS del gemelo E1)
   - Contenedores con texturas procedurales por naviera (marcas ficticias)
   - Grúa con kit de visión de 8 cámaras (C1..C7 renderizables; C8 cabina se dibuja en 2D)
   Requiere THREE (r147) y Geometria (src/js/geometria.js).
   ===================================================================================== */
const Escena3D = (() => {
  const CL40 = 12.19, CL20 = 6.06, CW = 2.44;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, u) => a + (b - a) * u;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
  }
  function grime(x, w, h, n, a, seed) { const r = mulberry(seed); for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${r() < .5 ? '70,45,30' : '0,0,0'},${a * r()})`; const s = 2 + r() * 18; x.fillRect(r() * w, r() * h, s * (0.3 + r()), s * 0.3); } }
  const shade = (hex, k) => { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); };

  // ---------------- texturas por naviera ----------------
  function texLado(color, nombre, largo, reefer, seed) {
    const w = largo > 7 ? 1024 : 512;
    return canvasTex(w, 256, (x, W, H) => {
      const base = reefer ? '#e9ecee' : color;
      x.fillStyle = base; x.fillRect(0, 0, W, H);
      const n = reefer ? (largo > 7 ? 120 : 60) : (largo > 7 ? 64 : 32);
      for (let i = 0; i < n; i++) { const x0 = i * W / n, g = x.createLinearGradient(x0, 0, x0 + W / n, 0);
        g.addColorStop(0, shade(base, 1.02)); g.addColorStop(.35, shade(base, 1.12)); g.addColorStop(.5, shade(base, .82)); g.addColorStop(.8, shade(base, .74)); g.addColorStop(1, shade(base, .98));
        x.fillStyle = g; x.fillRect(x0, 14, W / n + 1, H - 28); }
      x.fillStyle = shade(base, .6); x.fillRect(0, 0, W, 14); x.fillRect(0, H - 16, W, 16); x.fillRect(0, 0, 20, H); x.fillRect(W - 20, 0, 20, H);
      // marca ficticia de la naviera
      x.font = `800 ${largo > 7 ? 76 : 50}px "Saira Condensed", Arial`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = reefer ? color : 'rgba(255,255,255,.92)'; x.fillText(nombre.toUpperCase(), W / 2, H / 2 + 4);
      x.fillStyle = 'rgba(255,255,255,.65)'; x.fillRect(W - 150, 30, 110, 12); x.fillRect(W - 150, 48, 70, 9);
      grime(x, W, H, 220, .12, seed);
    });
  }
  function texPuerta(color, reefer, seed) {
    return canvasTex(256, 320, (x, w, h) => {
      const base = reefer ? '#e6e9eb' : color; x.fillStyle = base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 2; i++) { const x0 = 14 + i * (w - 28) / 2;
        for (let k = 0; k < 6; k++) { x.fillStyle = shade(base, k % 2 ? .86 : 1.08); x.fillRect(x0 + 4, 26 + k * 46, (w - 28) / 2 - 8, 46); }
        x.strokeStyle = shade(base, .55); x.lineWidth = 3; x.strokeRect(x0 + 3, 22, (w - 28) / 2 - 6, h - 40);
        for (const bx of [0.22, 0.72]) { const X = x0 + bx * ((w - 28) / 2); x.fillStyle = '#5c5f62'; x.fillRect(X - 3, 18, 6, h - 30); x.fillStyle = '#3f4245'; x.fillRect(X - 7, h * .55, 14, 10); } }
      x.fillStyle = shade(base, .5); x.fillRect(0, 0, w, 16); x.fillRect(0, h - 14, w, 14); x.fillRect(0, 0, 12, h); x.fillRect(w - 12, 0, 12, h);
      x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(28, 40, 70, 9); x.fillRect(28, 54, 52, 7);   // placa CSC
      grime(x, w, h, 120, .12, seed);
    });
  }
  function texFrente(color, reefer) {
    return canvasTex(256, 320, (x, w, h) => {
      if (reefer) { x.fillStyle = '#e9ecee'; x.fillRect(0, 0, w, h); x.fillStyle = '#c3c8cc'; x.fillRect(18, 20, w - 36, h - 40); x.fillStyle = '#2a2f33';
        for (let r = 0; r < 2; r++) { x.beginPath(); x.arc(w * .32 + r * w * .36, h * .3, 34, 0, 7); x.fill(); }
        x.fillStyle = '#39424a'; x.fillRect(w * .62, h * .5, 56, 40); x.fillStyle = '#5cf08a'; x.fillRect(w * .64, h * .53, 16, 8); return; }
      x.fillStyle = color; x.fillRect(0, 0, w, h); for (let k = 0; k < 7; k++) { x.fillStyle = shade(color, k % 2 ? .85 : 1.08); x.fillRect(14, 18 + k * 41, w - 28, 41); }
      x.fillStyle = shade(color, .5); x.fillRect(0, 0, w, 14); x.fillRect(0, h - 14, w, 14); x.fillRect(0, 0, 12, h); x.fillRect(w - 12, 0, 12, h);
    });
  }
  function texTecho(color, reefer, seed) {
    return canvasTex(512, 128, (x, w, h) => { const base = reefer ? '#dfe3e6' : color; x.fillStyle = base; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { x.fillStyle = shade(base, i % 2 ? .9 : 1.06); x.fillRect(i * w / 40, 8, w / 40, h - 16); }
      x.fillStyle = shade(base, .6); x.fillRect(0, 0, w, 8); x.fillRect(0, h - 8, w, 8); grime(x, w, h, 260, .2, seed); });
  }

  // ---------------- escena ----------------
  const S = {};
  function init(canvas, dep, cat) {
    S.dep = dep; S.cat = cat;
    const R = S.R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.92;
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; R.autoClear = false;
    const sc = S.scene = new THREE.Scene(); sc.fog = new THREE.Fog(0xcfe0ee, 220, 900);
    S.cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 2500);
    sc.add(new THREE.HemisphereLight(0xdfeeff, 0x8a7d6a, 0.78));
    const sun = S.sun = new THREE.DirectionalLight(0xfff1dc, 1.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 700 }); sc.add(sun, sun.target);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x3d7cc9) }, mid: { value: new THREE.Color(0x9cc6ea) }, bot: { value: new THREE.Color(0xe9eef0) } },
      vertexShader: 'varying vec3 vp; void main(){ vp=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 top,mid,bot; varying vec3 vp; void main(){ float h=vp.y; vec3 c= h>0.12? mix(mid,top,smoothstep(.12,.7,h)) : mix(bot,mid,smoothstep(-.02,.12,h)); gl_FragColor=vec4(c,1.); }' }));
    sc.add(sky);
    // materiales por naviera / tamaño / reefer
    S.mat = {};
    cat.navieras.forEach((n, i) => {
      for (const largo of [CL40, CL20]) for (const reefer of [false, true]) {
        if (reefer && largo < 7) continue;
        const std = (map) => new THREE.MeshStandardMaterial({ map, roughness: .72, metalness: .25 });
        const lado = texLado(n.color, n.nombre, largo, reefer, 30 + i);
        S.mat[`${n.codigo}|${largo > 7 ? 40 : 20}|${reefer ? 'R' : 'D'}`] = [std(texPuerta(n.color, reefer, 40 + i)), std(texFrente(n.color, reefer)), std(texTecho(n.color, reefer, 50 + i)),
          new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: .9 }), std(lado), std(lado)];
      }
    });
    S.geo = { '45G1': new THREE.BoxGeometry(CL40, 2.90, CW), '45R1': new THREE.BoxGeometry(CL40, 2.90, CW), '42G1': new THREE.BoxGeometry(CL40, 2.59, CW), '22G1': new THREE.BoxGeometry(CL20, 2.59, CW) };
    S.patio = new THREE.Group(); sc.add(S.patio);
    entorno();
    S.grua = reachStacker(); sc.add(S.grua);
    S.camion = camion(0xc0392b, 'MU7-181'); sc.add(S.camion);
    S.etq = new THREE.Group(); sc.add(S.etq); S.etqCache = {};
    // cámaras del kit
    const k = S.grua.userData.kit;
    const camEn = (g, fov) => { const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.3, 400); c.rotation.y = Math.PI; c.position.z = .45; g.add(c); return c; };
    S.cams = { POV: (() => { const c = new THREE.PerspectiveCamera(68, 16 / 9, 0.08, 600); sc.add(c); return c; })(), C1: camEn(k.sprL, 72), C2: camEn(k.tip, 62), C3: camEn(k.sideL, 78), C4: camEn(k.sideR, 78), C5: camEn(k.rear, 78), C6: camEn(k.mastL, 70), C7: camEn(k.mastR, 70) };
  }

  function entorno() {
    const sc = S.scene, dep = S.dep;
    const TEXg = canvasTex(512, 512, (x, w, h) => { x.fillStyle = '#76736d'; x.fillRect(0, 0, w, h); const r = mulberry(5);
      for (let i = 0; i < 9000; i++) { const v = 95 + r() * 55 | 0; x.fillStyle = `rgba(${v},${v - 4},${v - 10},.35)`; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
      for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(60,55,50,${.02 + r() * .035})`; x.beginPath(); x.ellipse(r() * w, r() * h, 10 + r() * 60, 6 + r() * 30, r() * 3, 0, 7); x.fill(); } }, [90, 90]);
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: TEXg, roughness: .95 }));
    gnd.rotation.x = -Math.PI / 2; gnd.position.set(130, 0, 60); gnd.receiveShadow = true; sc.add(gnd);
    const linea = (x, z, w, d, col, op = .8) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op })); p.rotation.x = -Math.PI / 2; p.position.set(x, 0.02, z); sc.add(p); };
    dep.bloques.forEach(b => { const e = Geometria.extension(b);
      linea(e.x0 + e.w / 2, e.z0 - .6, e.w + 1.2, .18, 0xf2efe6); linea(e.x0 + e.w / 2, e.z0 + e.d + .6, e.w + 1.2, .18, 0xf2efe6);
      linea(e.x0 - .6, e.z0 + e.d / 2, .18, e.d + 1.2, 0xf2efe6); linea(e.x0 + e.w + .6, e.z0 + e.d / 2, .18, e.d + 1.2, 0xf2efe6);
      const t = canvasTex(256, 128, (x) => { x.clearRect(0, 0, 256, 128); x.fillStyle = '#f5f1e4'; x.font = '900 96px Arial'; x.textAlign = 'center'; x.fillText(b.codigo, 128, 100); });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .85 })); p.rotation.x = -Math.PI / 2; p.rotation.z = Math.PI; p.position.set(e.x0 + e.w / 2, .03, e.z0 - 3.5); sc.add(p);
      // números de fila pintados frente a cada ruma de la columna A
      for (let f = 1; f <= b.filas; f++) { const c = Geometria.centroRuma(b, f, b.columnas[0]);
        const tf = canvasTex(64, 64, x => { x.clearRect(0, 0, 64, 64); x.fillStyle = '#f5f1e4'; x.font = '800 40px Arial'; x.textAlign = 'center'; x.fillText(String(f).padStart(2, '0'), 32, 46); });
        const q = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.2), new THREE.MeshBasicMaterial({ map: tf, transparent: true, opacity: .8 })); q.rotation.x = -Math.PI / 2; q.rotation.z = Math.PI; q.position.set(c.x, .03, e.z0 - 1.4); sc.add(q); }
    });
    dep.zonas.forEach(z => { linea(z.x + z.w / 2, z.z, z.w, .25, new THREE.Color(z.color).getHex(), .9); linea(z.x + z.w / 2, z.z + z.d, z.w, .25, new THREE.Color(z.color).getHex(), .9);
      linea(z.x, z.z + z.d / 2, .25, z.d, new THREE.Color(z.color).getHex(), .9); linea(z.x + z.w, z.z + z.d / 2, .25, z.d, new THREE.Color(z.color).getHex(), .9); });
    const LY = new Percepcion.Layout(dep);   // ejes de calle (la grúa y el camión circulan por ellas)
    dep.bloques.forEach(b => { const e = Geometria.extension(b); for (const lado of (b.acceso || ['FRENTE', 'FONDO'])) { const zc = LY.calle[b.codigo][lado];
      for (let x = e.x0; x < e.x0 + e.w; x += 6) linea(x + 1.5, zc, 3, .2, 0xe8b923); } });
    const bm = new THREE.MeshStandardMaterial({ color: 0xeeeae2, roughness: .8 }), poleM = new THREE.MeshStandardMaterial({ color: 0x9aa2a8, metalness: .6, roughness: .4 });
    const caja = (x, y, z, w, h, d, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; sc.add(o); return o; };
    const of = dep.zonas.find(z => z.tipo === 'oficina'); caja(of.x + of.w / 2, 4, of.z + of.d / 2, of.w - 4, 8, of.d - 6, bm);
    caja(of.x + of.w / 2, 5, of.z + of.d / 2, of.w - 3.9, 2, of.d - 5.9, new THREE.MeshStandardMaterial({ color: 0x2c4d63, roughness: .2, metalness: .6 }));
    const ga = dep.zonas.find(z => z.tipo === 'gate'); for (const dx of [12, 26, 40]) { caja(ga.x + dx, 1.6, ga.z + ga.d / 2, 2.4, 3.2, 2.4, bm); caja(ga.x + dx + 4, 1.1, ga.z + ga.d / 2 - 3, .2, .2, 7, new THREE.MeshStandardMaterial({ color: 0xd63a2a })); }
    const can = caja(ga.x + ga.w / 2, 6.5, ga.z + ga.d / 2, ga.w - 6, .5, 12, new THREE.MeshStandardMaterial({ color: 0x1f6b2a }));
    const mr = dep.zonas.find(z => z.tipo === 'mr'); caja(mr.x + mr.w / 2, 9, mr.z + 20, mr.w - 4, .5, 30, new THREE.MeshStandardMaterial({ color: 0x9aa2a8, metalness: .5 }));
    for (const [dx, dz] of [[2, 6], [mr.w - 2, 6], [2, 34], [mr.w - 2, 34]]) caja(mr.x + dx, 4.5, mr.z + dz, .5, 9, .5, poleM);
    const lampM = new THREE.MeshStandardMaterial({ color: 0x222222 });
    [[40, -38], [100, -38], [160, -38], [220, -38], [8, 0], [8, 45], [8, 92], [256, 0], [256, 45], [256, 92], [100, 111.5], [180, 111.5]].forEach(([x, z]) => { caja(x, 14, z, .4, 28, .4, poleM); caja(x, 28.2, z, 3.2, .6, 1.6, lampM); });
    const wall = new THREE.MeshStandardMaterial({ color: 0xd9d3c4, roughness: .9 });
    caja(132, 2.5, -40, 252, 5, .4, wall); caja(132, 2.5, 113, 252, 5, .4, wall); caja(6, 2.5, 36.5, .4, 5, 153, wall); caja(258, 2.5, 36.5, .4, 5, 153, wall);
    const pg = dep.bloques.find(b => b.codigo === 'PG'); if (pg) { const e = Geometria.extension(pg); caja(e.x0 + e.w / 2, 2.5, e.z0 + e.d + 1.2, e.w + 4, 5, .4, wall); }   // pared de las rumas de un solo acceso
    const hill = new THREE.MeshStandardMaterial({ color: 0xc7b89a, roughness: 1, flatShading: true }), r = mulberry(77);
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, d = 700 + r() * 200, h = new THREE.Mesh(new THREE.ConeGeometry(110 + r() * 150, 30 + r() * 60, 6), hill); h.position.set(130 + Math.cos(a) * d, 10, 60 + Math.sin(a) * d); h.scale.z = .6; sc.add(h); }
  }

  // ---------------- patio desde el estado físico ----------------
  function setPatio(rumas, ocultar = new Set()) {
    while (S.patio.children.length) { const m = S.patio.children.pop(); m.dispose && m.dispose(); }
    const grupos = {}, BL = Object.fromEntries(S.dep.bloques.map(b => [b.codigo, b]));
    for (const [rm, pila] of Object.entries(rumas)) pila.forEach((c, i) => {
      if (ocultar.has(c.contenedor)) return;
      const t = S.geo[c.tipo_iso] ? c.tipo_iso : '42G1', k = `${c.naviera}|${t === '22G1' ? 20 : 40}|${t === '45R1' ? 'R' : 'D'}`;
      (grupos[k + '#' + t] = grupos[k + '#' + t] || []).push({ c, rm, nivel: i + 1, t, k });
    });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();   // v2: el largo del contenedor va a lo largo de la calle (x)
    for (const arr of Object.values(grupos)) {
      const im = new THREE.InstancedMesh(S.geo[arr[0].t], S.mat[arr[0].k], arr.length);
      arr.forEach((o, i) => { const b = BL[o.rm.slice(0, 2)], p = Geometria.posicion(b, +o.rm.slice(2, 4), o.rm[4], o.nivel, o.t);
        m4.compose(V3(p.x + (o.c.desalineado || 0), p.y, p.z + (o.c.desalineado ? .45 : 0)), q, V3(1, 1, 1)); im.setMatrixAt(i, m4);
        const v = .82 + .18 * ((o.c.contenedor.charCodeAt(7) * 37) % 100) / 100; im.setColorAt(i, col.setRGB(v, v, v)); });
      im.castShadow = im.receiveShadow = true; S.patio.add(im);
    }
  }
  // contenedor suelto (el que lleva la grúa)
  function contenedor(c) {
    const t = S.geo[c.tipo_iso] ? c.tipo_iso : '42G1', k = `${c.naviera}|${t === '22G1' ? 20 : 40}|${t === '45R1' ? 'R' : 'D'}`;
    const m = new THREE.Mesh(S.geo[t], S.mat[k] || S.mat[Object.keys(S.mat)[0]]); m.castShadow = true; m.userData.alto = t === '42G1' || t === '22G1' ? 2.59 : 2.9; return m;
  }
  // etiquetas de código en puertas (cara -z)
  function etiqueta(cid, tipo) {
    if (S.etqCache[cid]) return S.etqCache[cid];
    const t = canvasTex(256, 96, x => { x.clearRect(0, 0, 256, 96); x.font = '700 30px "Saira Condensed", Arial'; x.textAlign = 'right'; x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,.55)';
      const a = cid.slice(0, 4), b = cid.slice(4, 10), d = cid.slice(10); x.strokeText(`${a} ${b} ${d}`, 248, 34); x.fillStyle = '#f5f5f5'; x.fillText(`${a} ${b} ${d}`, 248, 34);
      x.font = '700 22px "Saira Condensed", Arial'; x.strokeText(tipo || '', 248, 66); x.fillText(tipo || '', 248, 66); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.15, .43), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    return S.etqCache[cid] = m;
  }
  function setEtiquetas(lista) {   // [{cid, tipo, x, y, z, cara: 'Z+'|'Z-'|'X+'|'X-'}] · código en la esquina superior derecha de la cara
    while (S.etq.children.length) S.etq.remove(S.etq.children[0]);
    for (const e of lista) { const k = e.cid + e.cara; if (!S.etqCache[k]) { const base = etiqueta(e.cid, e.tipo); S.etqCache[k] = new THREE.Mesh(base.geometry, base.material); }
      const m = S.etqCache[k], L = e.tipo === '22G1' ? CL20 : CL40, al = e.tipo === '42G1' || e.tipo === '22G1' ? 2.59 : 2.9, y = e.y + al / 2 - .55;
      if (e.cara === 'Z+') { m.rotation.set(0, 0, 0); m.position.set(e.x + L / 2 - 1.1, y, e.z + CW / 2 + .03); }
      else if (e.cara === 'Z-') { m.rotation.set(0, Math.PI, 0); m.position.set(e.x - L / 2 + 1.1, y, e.z - CW / 2 - .03); }
      else if (e.cara === 'X+') { m.rotation.set(0, Math.PI / 2, 0); m.position.set(e.x + L / 2 + .03, y, e.z - .5); }
      else { m.rotation.set(0, -Math.PI / 2, 0); m.position.set(e.x - L / 2 - .03, y, e.z + .5); }
      S.etq.add(m); }
  }

  // ---------------- reach stacker con kit de visión ----------------
  function reachStacker() {
    const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const red = new THREE.MeshStandardMaterial({ color: 0xd7332a, roughness: .45, metalness: .35 }), white = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: .5, metalness: .2 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: .8 }), steel = new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: .5, metalness: .7 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x9ec3d8, roughness: .05, metalness: .2, transparent: true, opacity: .16, side: THREE.DoubleSide, depthWrite: false }), yel = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: .5, metalness: .3 });
    const add = (geo, mat, x, y, z, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
    add(new THREE.BoxGeometry(3.6, 1.3, 9.2), red, 0, 1.45, -0.6); add(new THREE.BoxGeometry(3.8, 1.6, 2.6), red, 0, 1.6, -4.3); add(new THREE.BoxGeometry(3.9, .3, 1.0), dark, 0, .95, 3.7); add(new THREE.BoxGeometry(2.6, .5, 2.8), white, 0, 2.3, -3.8);
    const wf = new THREE.CylinderGeometry(.85, .85, .7, 22); wf.rotateZ(Math.PI / 2); const wr = new THREE.CylinderGeometry(.7, .7, .6, 20); wr.rotateZ(Math.PI / 2);
    for (const sx of [-1, 1]) { add(wf, dark, sx * 1.55, .85, 2.5); add(wf, dark, sx * 2.25, .85, 2.5); add(wr, dark, sx * 1.7, .7, -3.6); }
    const cab = new THREE.Group(); cab.position.set(-1.05, 2.1, 0.2); body.add(cab);
    add(new THREE.BoxGeometry(1.5, .3, 2.0), white, 0, .15, 0, cab);
    for (const [x, z] of [[-.72, -.95], [.72, -.95], [-.72, .95], [.72, .95]]) add(new THREE.BoxGeometry(.08, 2.0, .08), dark, x, 1.25, z, cab);
    const techoCab = add(new THREE.BoxGeometry(1.6, .12, 2.1), white, 0, 2.28, 0, cab); add(new THREE.BoxGeometry(1.46, 1.9, 1.9), glass, 0, 1.25, 0, cab);
    const marcoTecho = new THREE.Group(); cab.add(marcoTecho); marcoTecho.visible = false; for (const zz of [-1, -.35, .35, 1]) add(new THREE.BoxGeometry(1.6, .1, .1), dark, 0, 2.28, zz, marcoTecho);   // techo con ventana (vista desde la cabina)
    add(new THREE.BoxGeometry(1.3, .5, .35), dark, 0, .55, .72, cab); add(new THREE.BoxGeometry(1.36, .07, .07), dark, 0, 2.18, .93, cab); add(new THREE.BoxGeometry(1.36, .07, .07), dark, 0, .82, .93, cab);   // tablero y marcos del parabrisas
    const vol = new THREE.Mesh(new THREE.TorusGeometry(.19, .025, 8, 24), dark); vol.position.set(0, .98, .5); vol.rotation.x = -1.0; cab.add(vol);
    const tab = new THREE.Group(); tab.position.set(.5, 1.12, .62); tab.rotation.set(-.35, -.5, 0); cab.add(tab); add(new THREE.BoxGeometry(.34, .24, .03), dark, 0, 0, 0, tab);   // soporte de la tablet
    const boomPivot = new THREE.Group(); boomPivot.position.set(0.55, 3.3, -3.6); body.add(boomPivot);
    add(new THREE.BoxGeometry(.9, 1.1, 9.5), white, 0, 0, 4.75, boomPivot);
    const boomInner = new THREE.Group(); boomPivot.add(boomInner); add(new THREE.BoxGeometry(.7, .85, 8.0), white, 0, 0, -4.0, boomInner);
    const tip = new THREE.Group(); boomInner.add(tip); add(new THREE.BoxGeometry(.9, 1.0, .9), red, 0, -.2, .2, tip);
    const cyl = add(new THREE.CylinderGeometry(.22, .22, 1, 10), steel, 0, 0, 0);
    const spreader = new THREE.Group(); body.add(spreader); const rot = new THREE.Group(); spreader.add(rot);
    add(new THREE.BoxGeometry(.6, 1.2, .6), red, 0, .75, 0, spreader); add(new THREE.BoxGeometry(6.2, .55, .7), yel, 0, 0, 0, rot);
    const armL = add(new THREE.BoxGeometry(3.2, .4, .55), yel, -4.4, 0, 0, rot), armR = add(new THREE.BoxGeometry(3.2, .4, .55), yel, 4.4, 0, 0, rot);
    const tw = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) tw.push(add(new THREE.BoxGeometry(.3, .35, .3), dark, sx * (CL40 / 2 - .15), -.25, sz * (CW / 2 - .15), rot));
    const camMat = new THREE.MeshStandardMaterial({ color: 0x111316, roughness: .3, metalness: .5 }), lensMat = new THREE.MeshStandardMaterial({ color: 0x0b1a2a, emissive: 0x29ff66, emissiveIntensity: .9 });
    const mkCam = (parent, x, y, z, ry = 0, rx = 0) => { const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.order = 'YXZ'; c.rotation.set(rx, ry, 0); parent.add(c);
      add(new THREE.BoxGeometry(.32, .26, .42), camMat, 0, 0, 0, c); const l = add(new THREE.CylinderGeometry(.08, .08, .06, 14), lensMat, 0, 0, .23, c); l.rotation.x = Math.PI / 2; return c; };
    const kit = {};
    kit.sprL = mkCam(spreader, 0, -.2, .45, 0, 1.25);                 // C1 spreader: mira abajo/adelante
    kit.tip = mkCam(body, 1.35, 4.3, -1.2, 0, -.12);                  // C2 frontal de mástil (base de la pluma, mira a lo largo de ella)
    kit.sideL = mkCam(body, -1.95, 2.6, 2.6, -Math.PI / 2 + .25, -.04); // C3
    kit.sideR = mkCam(body, 1.95, 2.6, 2.6, Math.PI / 2 - .25, -.04);   // C4
    kit.rear = mkCam(body, 0, 2.9, -5.7, Math.PI, .06);                // C5
    kit.mastL = mkCam(boomInner, -.6, .55, -.6, -Math.PI / 2 + .35, .55); // C6 mástil alto
    kit.mastR = mkCam(boomInner, .6, .55, -.6, Math.PI / 2 - .35, .55);   // C7
    kit.cabin = mkCam(cab, .66, 2.08, .9, Math.PI + .5, .3);          // C8 cabina: esquina superior del parabrisas, mira al rostro
    const ed = new THREE.Group(); ed.position.set(1.2, 2.95, -2.4); body.add(ed); add(new THREE.BoxGeometry(.8, .45, .6), camMat, 0, 0, 0, ed); add(new THREE.BoxGeometry(.5, .06, .02), lensMat, 0, .05, .31, ed);
    const gn = new THREE.Group(); gn.position.set(-1.05, 4.55, -.2); body.add(gn); add(new THREE.CylinderGeometry(.22, .18, .14, 16), white, 0, .35, 0, gn);
    root.userData = { body, boomPivot, boomInner, tip, spreader, rot, cyl, cab, kit, armL, armR, tw, held: null, techoCab, marcoTecho };
    root.userData.twMat = tw.map(o => { o.material = o.material.clone(); return o.material; });
    root.userData.luces = [-1, 1].map(sx => add(new THREE.BoxGeometry(.4, .3, .4), new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x000000, emissiveIntensity: 1.6 }), sx * 2.7, .45, 0, rot));
    return root;
  }
  function setBoom(sy, sz, rotSpreader = 0, ancho40 = 1) {
    const u = S.grua.userData, P = u.boomPivot.position, tipY = sy + 1.35, dy = tipY - P.y, dz = sz - P.z, ang = Math.atan2(dy, dz), len = Math.hypot(dy, dz);
    u.boomPivot.rotation.x = -ang; u.boomInner.position.z = clamp(len - 0.2, 8, 22); u.spreader.position.set(P.x, sy, sz); u.rot.rotation.y = rotSpreader;
    const e = lerp(2.2, 4.4, ancho40); u.armL.position.x = -e; u.armR.position.x = e;
    const a = V3(P.x, 2.0, 1.2), b = V3(0, 0, 4.2).applyEuler(u.boomPivot.rotation).add(P), mid = a.clone().add(b).multiplyScalar(.5), d = b.clone().sub(a);
    u.cyl.position.copy(mid); u.cyl.scale.y = d.length(); u.cyl.quaternion.setFromUnitVectors(V3(0, 1, 0), d.normalize());
  }
  function luces(estado) {   // 'off' | 'alineado' (ámbar) | 'bloqueado' (verde) | 'error' (rojo) — indicadores de twistlocks del spreader
    const col = { off: 0x000000, alineado: 0xffb020, bloqueado: 0x22ff55, error: 0xff2a1a }[estado] || 0;
    S.grua.userData.luces.forEach(m => m.material.emissive.setHex(col)); S.grua.userData.twMat.forEach(m => { m.emissive = m.emissive || new THREE.Color(); m.emissive.setHex(col); m.emissiveIntensity = .6; });
  }
  function setGrua(x, z, yaw) { S.grua.position.set(x, 0, z); S.grua.rotation.y = yaw; S.grua.updateMatrixWorld(true); }
  function cargar(c) {   // c: contenedor o null
    const u = S.grua.userData; if (u.held) { u.rot.remove(u.held); u.held = null; }
    if (c) { const m = contenedor(c); m.position.set(0, -(m.userData.alto / 2 + .3), 0); u.rot.add(m); u.held = m; }
  }
  function camion(color, placa) {
    const t = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color, roughness: .45, metalness: .4 }), dark = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: .7 });
    const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; t.add(o); };
    add(new THREE.BoxGeometry(2.4, 2.6, 2.5), cm, 7.2, 2.35, 0); add(new THREE.BoxGeometry(1.6, 1.3, 2.3), cm, 9.1, 1.7, 0);
    add(new THREE.BoxGeometry(.05, 1.0, 2.2), new THREE.MeshStandardMaterial({ color: 0x1b2a36, roughness: .1, metalness: .8 }), 8.43, 3.0, 0);
    add(new THREE.BoxGeometry(18.5, .35, 1.1), dark, .6, 1.05, 0); add(new THREE.BoxGeometry(12.4, .22, 2.45), new THREE.MeshStandardMaterial({ color: 0x3a3d40, metalness: .5 }), -1.6, 1.32, 0);
    const wg = new THREE.CylinderGeometry(.52, .52, .4, 18); wg.rotateX(Math.PI / 2); for (const x of [9.0, 6.6, 5.4, -5.8, -7.0]) for (const z of [-1.05, 1.05]) add(wg, dark, x, .52, z);
    t.userData = { deckY: 1.43, deckX: -1.6 }; return t;
  }

  // ---------------- render multi-vista ----------------
  function vista(cam, rect, H) {
    const R = S.R, [x, y, w, h] = rect, yy = H - y - h;
    cam.aspect = w / h; cam.updateProjectionMatrix();
    R.setViewport(x, yy, w, h); R.setScissor(x, yy, w, h); R.setScissorTest(true); R.clear(); R.render(S.scene, cam);
  }
  function sombras(fx, fz) { S.sun.position.set(fx - 120, 230, fz - 80); S.sun.target.position.set(fx, 0, fz); S.sun.target.updateMatrixWorld(); S.R.shadowMap.needsUpdate = true; }
  function proyectar(v, cam, rect) { const p = v.clone().project(cam); return { x: rect[0] + (p.x + 1) / 2 * rect[2], y: rect[1] + (1 - p.y) / 2 * rect[3], vis: p.z < 1 && p.z > -1 && p.x > -1.05 && p.x < 1.05 && p.y > -1.05 && p.y < 1.05 }; }
  return { init, setPatio, setEtiquetas, setGrua, setBoom, cargar, luces, vista, sombras, proyectar, S, V3 };
})();
