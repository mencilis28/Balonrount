/* =====================================================================
   map.js — "Ascent / Haven / Bind esintili" büyük taktiksel harita (100 x 92 m)
   Saldıran spawn (güney, +z)  ->  3 rota: A Main / Mid / B Main  ->  Plaza  ->  A & B siteleri
   Savunan spawn (kuzey, -z).  Rampalar, balkonlar, atlanabilir kasalar, spawn bariyerleri.
   Çarpışma: AABB kutular + rampa yüksekliği fonksiyonu + dinamik (yetenek) kutular.
   ===================================================================== */
const MAP_LAYOUT = (() => {
  const W = [];   // duvarlar/bloklar [x0,z0,x1,z1,h,mat,y0]
  const B = (x0, z0, x1, z1, h, mat = 'crate', y0 = 0) => W.push([x0, z0, x1, z1, h, mat, y0]);
  const wall = (x0, z0, x1, z1, h = 6) => B(x0, z0, x1, z1, h, 'wall');
  const mirrorX = fn => { fn(1); fn(-1); };

  // ---- Çevre duvarları + katı dolgular ----
  wall(-52, -48, 52, -46, 9); wall(-52, 46, 52, 48, 9); wall(-52, -48, -50, 48, 9); wall(50, -48, 52, 48, 9);
  mirrorX(s => {
    const b = (x0, z0, x1, z1, h = 6) => s > 0 ? wall(x0, z0, x1, z1, h) : wall(-x1, z0, -x0, z1, h);
    b(36, -4, 50, 46, 8);                 // doğu katı blok (saldıran tarafı)
    b(36, -46, 50, -34, 8);               // doğu katı blok (savunan tarafı)
    // Rota arası odaların duvarları (kapı boşlukları bırakılmış)
    b(20, -4, 22, 10); b(20, 16, 22, 28);                     // B Main <-> Garage (kapı z 10..16)
    b(6, -4, 8, 2); b(6, 8, 8, 28);                           // Garage <-> Mid (kapı z 2..8)
    b(22, 28, 6 + 0, 30);                                     // ön duvar (garaj önü)
    b(22, -36, 6, -34);                                       // savunan ön duvarı
    // Site <-> Plaza bölme duvarları (A-Mid kapısı z -24..-16, küçük kapı z -8..-4)
    b(22, -34, 24, -24); b(22, -16, 24, -8);
  });

  // ---- Platformlar ve siperler: [x0,z0,x1,z1,h,mat] ----
  // Mid balkonu
  B(-6, -24, 6, -16, 2.6, 'wall');
  B(-6, -24, -5.4, -16, 1, 'wall', 2.6); B(5.4, -24, 6, -16, 1, 'wall', 2.6);
  // Mid plaza siperleri
  [[-16, -12, -12, -8, 1.2], [12, -12, 16, -8, 1.2], [-14, -26, -10, -22, 2], [10, -26, 14, -22, 2], [-10, -31, -7, -28, 1.2], [7, -31, 10, -28, 1.2], [-3, -10, 3, -8.5, 1.2]]
    .forEach(a => B(...a));
  // Saldıran / savunan spawn siperleri
  [[-30, 36, -26, 40, 1.2], [26, 36, 30, 40, 1.2], [-4, 36, 4, 39, 2], [-20, 42, -16, 45, 1.2], [16, 42, 20, 45, 1.2],
   [-30, -43, -26, -39, 1.2], [26, -43, 30, -39, 1.2]].forEach(a => B(...a));
  // Mid koridoru ve odalar
  [[-4, 12, -1, 15, 1.2], [1, 18, 4, 21, 2], [-3, 23, 0, 26, 1.2]].forEach(a => B(...a));
  mirrorX(s => {
    const c = (x0, z0, x1, z1, h) => s > 0 ? B(x0, z0, x1, z1, h) : B(-x1, z0, -x0, z1, h);
    // Market / Garage
    c(14, 0, 18, 4, 2); c(10, 10, 14, 14, 1.2); c(14, 18, 18, 22, 3); c(9, 22, 12, 25, 1.2);
    // A/B Main koridoru
    c(30, 4, 34, 8, 2); c(24, 12, 28, 16, 1.2); c(31, 18, 35, 22, 3); c(24, 22, 27, 25, 1.2); c(26, -2, 30, 1, 1.2);
    // Site (B) siperleri
    c(33, -30, 37, -26, 2); c(38, -14, 42, -10, 1.2); c(30, -14, 32, -8, 2.6); c(44, -12, 46, -8, 1.2); c(26, -20, 28, -17, 1.2);
    c(26, -32, 29, -29, 3);
    // Heaven balkonu (site üst platformu)
    c(42, -34, 50, -26, 2.4); c(42, -34.0, 42.6, -26, 1, 2.4);
  });

  // ---- Rampalar: yükseklik (z ekseni boyunca z0 -> z1) ----
  const RAMPS = [
    { x0: -4, x1: 4, z0: -6, z1: -16, h0: 0, h1: 2.6 },       // Mid balkonu güney rampası
    { x0: -4, x1: 4, z0: -32, z1: -24, h0: 0, h1: 2.6 },      // Mid balkonu kuzey rampası
    { x0: -50, x1: -44, z0: -18, z1: -26, h0: 0, h1: 2.4 },   // A Heaven rampası
    { x0: 44, x1: 50, z0: -18, z1: -26, h0: 0, h1: 2.4 }      // B Heaven rampası
  ];

  // ---- Spawn bariyer kapıları (buy phase) ----
  const BARRIERS = [
    [-36, 29, -22, 29], [-6, 29, 6, 29], [22, 29, 36, 29],
    [-36, -35, -22, -35], [-6, -35, 6, -35], [22, -35, 36, -35]
  ];
  return { W, RAMPS, BARRIERS, bounds: { x0: -50, x1: 50, z0: -46, z1: 46 } };
})();

const MapGen = {
  boxes: [], dyn: [], meshes: [], ramps: MAP_LAYOUT.RAMPS, barrierBoxes: [], barrierMeshes: [], active: false, sites: ECON.SITES, _built: false,

  build(scene) {
    if (this._built) return; this._built = true;
    const T = PA.textures(), TILE = 4;
    const M = {
      floor: new THREE.MeshStandardMaterial({ map: T.floor, roughness: .55, metalness: .45 }),
      wall: new THREE.MeshStandardMaterial({ map: T.wall, roughness: .9 }),
      crate: new THREE.MeshStandardMaterial({ map: T.crate, roughness: .8 }),
      ramp: new THREE.MeshStandardMaterial({ map: T.ramp, roughness: .7, metalness: .3 }),
      bar: new THREE.MeshBasicMaterial({ map: T.barrier, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false }),
      mark: l => new THREE.MeshStandardMaterial({ map: T['site' + l], transparent: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false })
    };
    this.M = M;

    // Zemin — doku, yüzey boyutuna orantılı tekrar eder (4 m'de bir karo)
    const b = MAP_LAYOUT.bounds, fw = b.x1 - b.x0, fd = b.z1 - b.z0;
    T.floor.repeat.set(fw / TILE, fd / TILE);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(fw, fd), M.floor);
    fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl); this.meshes.push(fl);

    // Site işaretleri (zemin üstü prosedürel çizimler)
    for (const k of ['A', 'B']) {
      const s = this.sites[k];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s.r * 2.2, s.r * 2.2), M.mark(k));
      m.rotation.x = -Math.PI / 2; m.position.set(s.x, .03, s.z); m.renderOrder = 1; scene.add(m);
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

    // Spawn bariyerleri (buy phase boyunca)
    for (const [x0, z, x1] of MAP_LAYOUT.BARRIERS) {
      const w = x1 - x0, T2 = PA.textures().barrier.clone(); T2.needsUpdate = true; T2.repeat.set(w / 3, 1);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(w, 5, .3), new THREE.MeshBasicMaterial({ map: T2, transparent: true, opacity: .6, side: THREE.DoubleSide, depthWrite: false }));
      bm.position.set((x0 + x1) / 2, 2.5, z); bm.visible = false; scene.add(bm); bm.updateMatrixWorld();
      this.barrierMeshes.push(bm); this.barrierBoxes.push(new THREE.Box3().setFromObject(bm));
    }

    // Işıklar: hemisfer + tek yönlü güneş (gölge). Işık sayısı sabit => shader yeniden derlenmez.
    scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x2a2733, .85));
    const sun = new THREE.DirectionalLight(0xfff1dd, .95);
    sun.position.set(30, 60, 25);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006;
    Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 140 });
    scene.add(sun);
  },

  rampGeo(r, TILE) {
    const x0 = r.x0, x1 = r.x1, z0 = r.z0, z1 = r.z1, a = r.h0, b = r.h1;
    const P = [], U = [];
    const tri = (p, q, s) => {
      [p, q, s].forEach(v => {
        P.push(v[0], v[1], v[2]);
        // dünya uvs: baskın yüz eksenine göre
        U.push(0, 0);
      });
    };
    const V = {
      a0: [x0, 0, z0], a1: [x1, 0, z0], b0: [x0, 0, z1], b1: [x1, 0, z1],      // taban
      at0: [x0, a, z0], at1: [x1, a, z0], bt0: [x0, b, z1], bt1: [x1, b, z1]    // üst
    };
    const quad = (p, q, s, t) => { tri(p, q, s); tri(p, s, t); };
    quad(V.at0, V.bt0, V.bt1, V.at1);        // üst (eğim)
    quad(V.a0, V.a1, V.b1, V.b0);            // alt
    quad(V.a0, V.at0, V.bt0, V.b0);          // sol yan
    quad(V.a1, V.b1, V.bt1, V.at1);          // sağ yan
    quad(V.a0, V.a1, V.at1, V.at0);          // z0 ucu
    quad(V.b0, V.bt0, V.bt1, V.b1);          // z1 ucu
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
      if (x >= r.x0 && x <= r.x1) {
        const lo = Math.min(r.z0, r.z1), hi = Math.max(r.z0, r.z1);
        if (z >= lo && z <= hi) return r.h0 + (z - r.z0) / (r.z1 - r.z0) * (r.h1 - r.h0);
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
  // Spawn noktası: A (saldıran) güneyde, B (savunan) kuzeyde
  spawn(team, idx) {
    const i = Math.max(0, idx | 0) % 5;
    return team === 'A' ? { x: -8 + i * 4, z: 42, yaw: 0 } : { x: -8 + i * 4, z: -41, yaw: Math.PI };
  }
};
