/* =====================================================================
   map.js — "Ascent / Haven / Bind esintili" büyük taktiksel harita (100 x 92 m)
   Saldıran spawn (güney, +z)  ->  3 rota: A Main / Mid / B Main  ->  Plaza  ->  A & B siteleri
   Savunan spawn (kuzey, -z).  Rampalar, balkonlar, atlanabilir kasalar, spawn bariyerleri.
   Çarpışma: AABB kutular + rampa yüksekliği fonksiyonu + dinamik (yetenek) kutular.
   ===================================================================== */
/* ------------------------------------------------------------------
   HARİTA — Pearl benzeri yerleşim (2D çizimden 1 m'lik ızgaraya çevrildi)
   Ölçek: 1 birim = 1 m. +x = doğu (saldıran spawn), -x = batı (savunan spawn),
   -z = kuzey (A site), +z = güney (B site).
   W: [x0, z0, x1, z1, yükseklik, malzeme, y0]
   RAMPS: ax:'z' -> yükseklik z boyunca h0->h1 (x genişlik)
          ax:'x' -> yükseklik x boyunca h0->h1 (z genişlik)
   ------------------------------------------------------------------ */
const MAP_LAYOUT = (() => {
  const W = [
    [-32,-46,-4,-43,7,"wall",0],
    [-8,-43,-4,-37,7,"wall",0],
    [-32,-43,-29,-30,7,"wall",0],
    [0,-46,3,-30,7,"wall",0],
    [-41,-30,-29,-27,7,"wall",0],
    [0,-30,24,-27,7,"wall",0],
    [-8,-32,-4,-26,7,"wall",0],
    [-25,-28,-15,-23,7,"wall",0],
    [21,-27,24,-22,7,"wall",0],
    [-8,-26,-7,-20,7,"wall",0],
    [-41,-27,-38,-19,7,"wall",0],
    [-34,-23,-29,-19,7,"wall",0],
    [-8,-20,0,-19,7,"wall",0],
    [21,-22,37,-19,7,"wall",0],
    [-8,-19,-7,-17,7,"wall",0],
    [-44,-19,-38,-16,7,"wall",0],
    [-34,-19,-25,-16,7,"wall",0],
    [0,-19,15,-16,7,"wall",0],
    [-44,-16,-41,-14,7,"wall",0],
    [-50,-14,-41,-12,7,"wall",0],
    [-20,-17,-15,-12,7,"wall",0],
    [-8,-13,-7,-12,7,"wall",0],
    [0,-16,3,-12,7,"wall",0],
    [12,-16,15,-12,7,"wall",0],
    [-50,-12,-38,-11,7,"wall",0],
    [-20,-12,-7,-11,7,"wall",0],
    [0,-12,15,-9,7,"wall",0],
    [-32,-11,-7,-8,7,"wall",0],
    [-32,-8,-6,-6,7,"wall",0],
    [19,-14,25,-6,7,"wall",0],
    [23,-6,25,-2,7,"wall",0],
    [-32,-6,-27,-1,7,"wall",0],
    [8,-3,14,-1,7,"wall",0],
    [34,-19,37,0,7,"wall",0],
    [-50,-11,-48,2,7,"wall",0],
    [8,-1,20,2,7,"wall",0],
    [34,0,50,3,7,"wall",0],
    [-50,2,-38,5,7,"wall",0],
    [-34,3,-27,6,7,"wall",0],
    [8,2,11,6,7,"wall",0],
    [17,2,20,6,7,"wall",0],
    [-16,3,-15,7,7,"wall",0],
    [-8,6,-1,7,7,"wall",0],
    [6,6,11,9,7,"wall",0],
    [17,6,23,9,7,"wall",0],
    [-16,7,-2,10,7,"wall",0],
    [-16,10,-13,11,7,"wall",0],
    [-5,10,-2,11,7,"wall",0],
    [-30,6,-27,13,7,"wall",0],
    [-16,11,-2,13,7,"wall",0],
    [6,9,9,13,7,"wall",0],
    [20,9,23,13,7,"wall",0],
    [47,3,50,13,7,"wall",0],
    [-34,6,-31,14,7,"wall",0],
    [-30,13,-25,14,7,"wall",0],
    [-18,13,-2,14,7,"wall",0],
    [-7,14,-2,16,7,"wall",0],
    [6,13,23,16,7,"wall",0],
    [34,13,50,16,7,"wall",0],
    [-34,14,-25,17,7,"wall",0],
    [-18,14,-14,17,7,"wall",0],
    [-7,16,0,20,7,"wall",0],
    [34,16,37,20,7,"wall",0],
    [-41,5,-38,22,7,"wall",0],
    [12,20,37,23,7,"wall",0],
    [-41,22,-33,25,7,"wall",0],
    [-36,25,-33,26,7,"wall",0],
    [-7,20,-2,26,7,"wall",0],
    [-36,26,-31,29,7,"wall",0],
    [-14,31,-2,32,7,"wall",0],
    [12,23,15,32,7,"wall",0],
    [-14,32,15,34,7,"wall",0],
    [-5,34,15,35,7,"wall",0],
    [-34,29,-31,39,7,"wall",0],
    [-18,26,-17,39,7,"wall",0],
    [-14,34,-11,39,7,"wall",0],
    [-34,39,-30,42,7,"wall",0],
    [-19,39,-11,42,7,"wall",0],
    [-33,42,-30,46,7,"wall",0],
    [-19,42,-16,46,7,"wall",0],
    [-52,-48,52,-46,9,"wall",0],
    [-52,46,52,48,9,"wall",0],
    [-52,-48,-50,48,9,"wall",0],
    [50,-48,52,48,9,"wall",0],
    [-25,-43,-24.4,-38,6,"wall",0],
    [-25,-32,-24.4,-28,6,"wall",0],
    [-15.5,-43,-15,-37,6,"wall",0],
    [-15.5,-31,-15,-28,6,"wall",0],
    [-3,-1,3,4,1.8,"wall",0],
    [5,-27,11,-23,2.0,"wall",0],
    [8,27,12,31,1.8,"wall",0],
    [-23,-34,-21,-32,1.2,"crate",0],
    [-19,-40,-16.5,-37.5,2,"crate",0],
    [-19,-31,-17,-29,1.2,"crate",0],
    [-29,29,-27,31,1.2,"crate",0],
    [-24,34,-21,37,2,"crate",0],
    [-22,28,-20,30,1.2,"crate",0],
    [26,10,28,12,1.2,"crate",0],
    [30,15,32,17,2,"crate",0],
    [-24,19,-21,21,1.2,"crate",0],
    [-30,-24,-28,-22,1.2,"crate",0],
    [-18,-4,-15,-2,1.2,"crate",0],
    [2,25,4,27,1.2,"crate",0],
    [-11,18,-9,20,1.2,"crate",0],
    [-20,10,-18,12,1.2,"crate",0],
    [12,-9,14,-7,1.2,"crate",0],
  ];
  const RAMPS = [
    {"x0":-7,"x1":-3,"z0":0,"z1":3,"h0":0,"h1":1.8,"ax":"x"},
    {"x0":-2,"x1":2,"z0":-5.5,"z1":-1,"h0":0,"h1":1.8,"ax":"z"},
    {"x0":17,"x1":11,"z0":-27,"z1":-23,"h0":0,"h1":2.0,"ax":"x"},
    {"x0":8.5,"x1":11.5,"z0":21,"z1":27,"h0":0,"h1":1.8,"ax":"z"},
  ];
  // Spawn bariyerleri (buy phase): [x0, z0, x1, z1]
  const BARRIERS = [[33.5,3,33.5,13],[-38,-11,-38,3]];
  // Spawn noktaları: A = saldıran (doğuda, batıya bakar), B = savunan (batıda, doğuya bakar)
  const SPAWNS = { A: [[36,5],[36,8],[36,11],[40,6.5],[40,9.5]], B: [[-41,-8],[-41,-4.5],[-41,-1],[-45,-6.5],[-45,-2.5]] };
  return { W, RAMPS, BARRIERS, SPAWNS, bounds: { x0: -50, x1: 50, z0: -46, z1: 46 } };
})();

const MapGen = {
  boxes: [], dyn: [], meshes: [], ramps: MAP_LAYOUT.RAMPS, barrierBoxes: [], barrierMeshes: [], active: false, sites: ECON.SITES, _built: false,

  build(scene) {
    if (this._built) return; this._built = true;
    const T = PA.textures(), TILE = 4;
    const M = {
      floor: new THREE.MeshStandardMaterial({ map: T.floor, bumpMap: T.floorBump, bumpScale: .7, roughnessMap: T.floorRough, roughness: 1, metalness: .4 }),
      wall: new THREE.MeshStandardMaterial({ map: T.wall, bumpMap: T.wallBump, bumpScale: .8, roughness: .88 }),
      crate: new THREE.MeshStandardMaterial({ map: T.crate, roughness: .8 }),
      ramp: new THREE.MeshStandardMaterial({ map: T.ramp, roughness: .7, metalness: .3 }),
      bar: new THREE.MeshBasicMaterial({ map: T.barrier, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false }),
      mark: l => new THREE.MeshStandardMaterial({ map: T['site' + l], transparent: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false })
    };
    this.M = M;

    // Zemin — doku, yüzey boyutuna orantılı tekrar eder (4 m'de bir karo)
    const b = MAP_LAYOUT.bounds, fw = b.x1 - b.x0, fd = b.z1 - b.z0;
    [T.floor, T.floorBump, T.floorRough].forEach(t => t.repeat.set(fw / TILE, fd / TILE));   // üç harita aynı karoda hizalı
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), M.floor);
    fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl); this.meshes.push(fl);

    // Site işaretleri (zemin üstü prosedürel çizimler)
    for (const k of ['A', 'B']) {
      const s = this.sites[k];
      const sz = s.hw ? Math.min(s.hw, s.hd) * 2.2 : s.r * 2.2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz), M.mark(k));
      m.rotation.x = -Math.PI / 2; m.position.set(s.x, .03, s.z); m.renderOrder = 1; scene.add(m);
    }

    // Site işaret sütunları: uzaktan okunabilir, düşük maliyetli (additive, depthWrite kapalı)
    this.beacons = [];
    for (const k of ['A', 'B']) {
      const s = this.sites[k], col = k === 'A' ? 0xff4655 : 0x46aaff;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.1, 6.5, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
      );
      beam.position.set(s.x, 3.25, s.z); beam.raycast = () => {}; scene.add(beam); this.beacons.push(beam);
    }

    // Kutu UV'leri: dünya boyutuna göre karo (gerilme olmaz)
    const boxGeo = (w, h, d) => {
      const key = 'mb' + w + ',' + h + ',' + d;
      if (PA.cache.geo[key]) return PA.cache.geo[key];
      const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, nm = g.attributes.normal, ps = g.attributes.position;
      for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(nm.getX(i)), ny = Math.abs(nm.getY(i)), x = ps.getX(i) + w / 2, y = ps.getY(i) + h / 2, z = ps.getZ(i) + d / 2;
        if (ny > .5) uv.setXY(i, x / TILE, z / TILE); else if (nx > .5) uv.setXY(i, z / TILE, y / TILE); else uv.setXY(i, x / TILE, y / TILE);
      }
      return PA.cache.geo[key] = g;
    };
    this._boxGeo = boxGeo;

    for (const [x0, z0, x1, z1, h, mat, y0] of MAP_LAYOUT.W) {
      const w = x1 - x0, d = z1 - z0;
      const m = new THREE.Mesh(boxGeo(w, h, d), M[mat]);
      m.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2);
      m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(); m.matrixAutoUpdate = false;
      scene.add(m); this.meshes.push(m);
      this.boxes.push(new THREE.Box3().setFromObject(m));
    }

    // Rampalar (kama geometri — düz normaller, dünya UV'li)
    for (const r of this.ramps) {
      const m = new THREE.Mesh(this.rampGeo(r, TILE), M.ramp);
      m.castShadow = m.receiveShadow = true; scene.add(m); this.meshes.push(m);
    }

    // Spawn bariyerleri (buy phase boyunca): [x0, z0, x1, z1] — yatay ya da dikey çizgi
    for (const [x0, z0, x1, z1] of MAP_LAYOUT.BARRIERS) {
      const w = Math.max(Math.abs(x1 - x0), .3), d = Math.max(Math.abs(z1 - z0), .3);
      const T2 = PA.textures().barrier.clone(); T2.needsUpdate = true; T2.repeat.set(Math.max(w, d) / 3, 1);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d), new THREE.MeshBasicMaterial({ map: T2, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false }));
      bm.position.set((x0 + x1) / 2, 2.5, (z0 + z1) / 2); bm.visible = false; scene.add(bm); bm.updateMatrixWorld();
      this.barrierMeshes.push(bm); this.barrierBoxes.push(new THREE.Box3().setFromObject(bm));
    }

    // Güneşli ışık: açık gökyüzü ve sıcak güneş ışığı
    scene.add(new THREE.HemisphereLight(0xdff3ff, 0x6c6252, 1.15));
    const sun = new THREE.DirectionalLight(0xfff5d6, 1.45);
    sun.position.set(35, 70, 30);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006;
    Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 150 });
    scene.add(sun); this.sun = sun;
    const fill = new THREE.DirectionalLight(0xbfd8ff, .35);        // gölgesiz soğuk dolgu: karanlık yüzleri okunur tutar
    fill.position.set(-30, 25, -20); scene.add(fill);

    this.decorate(scene, T, boxGeo);
  },

  decorate(scene, T, boxGeo) {
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x343b46, roughness: .65, metalness: .35 });
    const ventMat = new THREE.MeshStandardMaterial({ map: T.vent, roughness: .7, metalness: .3 });
    const roofMat = new THREE.MeshStandardMaterial({ map: T.canopy, roughness: .7, metalness: .3, side: THREE.DoubleSide });

    const addProp = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, cast = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = cast;
      m.receiveShadow = true;
      m.updateMatrixWorld();
      m.matrixAutoUpdate = false;
      scene.add(m);
      this.meshes.push(m);
      return m;
    };

    // 1. Sadece büyük duvarlarda korniş ve ara sıra menfez (çubuk/boru kalabalığı yok)
    let idx = 0;
    for (const [x0, z0, x1, z1, h, mat, y0] of MAP_LAYOUT.W) {
      if (mat !== 'wall' || h < 7) continue;
      const w = x1 - x0, d = z1 - z0;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      idx++;

      if (w >= 10 && d < 4) {
        addProp(boxGeo(w + .12, .22, d + .16), trimMat, cx, y0 + h - .11, cz);
        if (idx % 3 === 0) addProp(boxGeo(1.4, .8, d + .12), ventMat, cx, y0 + 3.6, cz);
      } else if (d >= 10 && w < 4) {
        addProp(boxGeo(w + .16, .22, d + .12), trimMat, cx, y0 + h - .11, cz);
        if (idx % 3 === 0) addProp(boxGeo(w + .12, .8, 1.4), ventMat, cx, y0 + 3.6, cz);
      }
    }

    // 2. Kanopiler: yalnızca iki köşede ince destek, ortaları ferah
    const canopies = [
      { x: -12.5, z: -14.5, w: 7.5, d: 5.5, h: 4.8 },
      { x: 10.5, z: 4.0, w: 6.5, d: 6.0, h: 4.9 },
      { x: -11.0, z: 15.5, w: 7.0, d: 5.5, h: 4.8 },
      { x: 26.5, z: -20.5, w: 8.0, d: 5.0, h: 5.0 }
    ];

    for (const c of canopies) {
      addProp(boxGeo(c.w, .26, c.d), roofMat, c.x, c.h, c.z, 0, 0, 0, true);
      addProp(PA.geo.cylY(.09, c.h, 8), trimMat, c.x - c.w / 2 + .3, c.h / 2, c.z - c.d / 2 + .3);
      addProp(PA.geo.cylY(.09, c.h, 8), trimMat, c.x + c.w / 2 - .3, c.h / 2, c.z + c.d / 2 - .3);
    }
  },

  // Rampa (kama) geometrisi. ax:'z' ise z boyunca, ax:'x' ise x boyunca yükselir.
  rampGeo(r, TILE) {
    const ax = r.ax === 'x';
    const u0 = ax ? r.x0 : r.z0, u1 = ax ? r.x1 : r.z1;          // eğim ekseni
    const v0 = ax ? r.z0 : r.x0, v1 = ax ? r.z1 : r.x1;          // genişlik ekseni
    const a = r.h0, b = r.h1;
    const W3 = (u, v, y) => ax ? [u, y, v] : [v, y, u];
    const ctr = W3((u0 + u1) / 2, (v0 + v1) / 2, (a + b) / 4);   // kama merkezi (yüz yönünü doğrulamak için)
    const P = [];
    const tri = (p, q, s) => {
      const e1 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], e2 = [s[0] - p[0], s[1] - p[1], s[2] - p[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const g = [(p[0] + q[0] + s[0]) / 3 - ctr[0], (p[1] + q[1] + s[1]) / 3 - ctr[1], (p[2] + q[2] + s[2]) / 3 - ctr[2]];
      if (n[0] * g[0] + n[1] * g[1] + n[2] * g[2] < 0) { const t = q; q = s; s = t; }   // normal dışa baksın
      [p, q, s].forEach(v => P.push(v[0], v[1], v[2]));
    };
    const V = {
      a0: W3(u0, v0, 0), a1: W3(u0, v1, 0), b0: W3(u1, v0, 0), b1: W3(u1, v1, 0),      // taban
      at0: W3(u0, v0, a), at1: W3(u0, v1, a), bt0: W3(u1, v0, b), bt1: W3(u1, v1, b)   // üst
    };
    const quad = (p, q, s, t) => { tri(p, q, s); tri(p, s, t); };
    quad(V.at0, V.bt0, V.bt1, V.at1);        // üst (eğim)
    quad(V.a0, V.a1, V.b1, V.b0);            // alt
    quad(V.a0, V.at0, V.bt0, V.b0);          // yan 1
    quad(V.a1, V.b1, V.bt1, V.at1);          // yan 2
    quad(V.a0, V.a1, V.at1, V.at0);          // u0 ucu
    quad(V.b0, V.bt0, V.bt1, V.b1);          // u1 ucu
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.computeVertexNormals();
    const n = g.attributes.normal, ps = g.attributes.position, uv = [];
    for (let i = 0; i < ps.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), x = ps.getX(i), y = ps.getY(i), z = ps.getZ(i);
      if (ny > .3) uv.push(x / TILE, z / TILE); else if (nx > .5) uv.push(z / TILE, y / TILE); else uv.push(x / TILE, y / TILE);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  },

  /* ---------- Çarpışma ---------- */
  rampH(x, z) {                                    // rampa üzerindeyse yüksekliği, değilse null
    for (const r of this.ramps) {
      if (r.ax === 'x') {                            // x boyunca yükselen rampa
        if (z >= Math.min(r.z0, r.z1) && z <= Math.max(r.z0, r.z1) && x >= Math.min(r.x0, r.x1) && x <= Math.max(r.x0, r.x1))
          return r.h0 + (x - r.x0) / (r.x1 - r.x0) * (r.h1 - r.h0);
      } else {                                       // z boyunca yükselen rampa
        if (x >= Math.min(r.x0, r.x1) && x <= Math.max(r.x0, r.x1) && z >= Math.min(r.z0, r.z1) && z <= Math.max(r.z0, r.z1))
          return r.h0 + (z - r.z0) / (r.z1 - r.z0) * (r.h1 - r.h0);
      }
    }
    return null;
  },
  hits(p, ry = 1.8, rr = .35) {                    // oyuncu AABB'si ile kutular
    const mnx = p.x - rr, mxx = p.x + rr, mny = p.y, mxy = p.y + ry, mnz = p.z - rr, mxz = p.z + rr;
    const test = b => mxx > b.min.x && mnx < b.max.x && mxy > b.min.y && mny < b.max.y && mxz > b.min.z && mnz < b.max.z;
    for (let i = 0; i < this.boxes.length; i++) if (test(this.boxes[i])) return this.boxes[i];
    for (let i = 0; i < this.dyn.length; i++) if (test(this.dyn[i].box)) return this.dyn[i].box;
    if (this.active) for (let i = 0; i < this.barrierBoxes.length; i++) if (test(this.barrierBoxes[i])) return this.barrierBoxes[i];
    return null;
  },
  // Dinamik kutu (Sage duvarı): görünür mesh + çarpışma + mermi engeli
  addDyn(id, box, mesh) { this.dyn.push({ id, box, mesh }); if (mesh) this.meshes.push(mesh); },
  removeDyn(id) {
    const i = this.dyn.findIndex(d => d.id === id); if (i < 0) return;
    const d = this.dyn[i]; this.dyn.splice(i, 1);
    const j = this.meshes.indexOf(d.mesh); if (j >= 0) this.meshes.splice(j, 1);
  },
  pushOut(p, box) {                                // yeni kutu içinde kalan oyuncuyu dışarı it
    const rr = .4;
    if (p.x > box.min.x - rr && p.x < box.max.x + rr && p.z > box.min.z - rr && p.z < box.max.z + rr && p.y < box.max.y && p.y + 1.8 > box.min.y) {
      const dl = p.x - (box.min.x - rr), dr = (box.max.x + rr) - p.x, dt = p.z - (box.min.z - rr), db = (box.max.z + rr) - p.z, m = Math.min(dl, dr, dt, db);
      if (m === dl) p.x = box.min.x - rr - .02; else if (m === dr) p.x = box.max.x + rr + .02; else if (m === dt) p.z = box.min.z - rr - .02; else p.z = box.max.z + rr + .02;
    }
  },

  setBarriers(on) { this.barrierMeshes.forEach(b => b.visible = on); this.active = on; },
  inSite(pos) { return ECON.siteAt(pos.x, pos.z); },
  // Spawn noktası: A (saldıran) doğuda ve batıya bakar, B (savunan) batıda ve doğuya bakar
  spawn(team, idx) {
    const list = MAP_LAYOUT.SPAWNS[team === 'A' ? 'A' : 'B'];
    const p = list[Math.max(0, idx | 0) % list.length];
    return { x: p[0], z: p[1], yaw: team === 'A' ? Math.PI / 2 : -Math.PI / 2 };
  }
};
