/* =====================================================================
   map.js — VALORANT Ascent (public/models/ascent_map.glb, Draco sıkıştırmalı)
   - GLTFLoader + DRACOLoader ile yükler; tüm opak mesh'ler tek bir köşe-renkli malzemede
     bölgesel parçalara (chunk) birleştirilir (binlerce çizim çağrısı yerine ~15-30).
   - Çarpışma: statik üçgenler TriGrid'e (collision.js) konur; oyuncu duvarı/zemini, mermi ve
     projektil sorguları bu ızgaradan yapılır (traverse ile yalnızca statik mesh'ler toplanır).
   - Koordinatlar GLB'nin kendi XZ koordinatlarıdır (1 birim = 1 m). Yalnızca Y ekseni,
     saldıran spawn zemini y = 0 olacak şekilde kaydırılır (ASCENT.A.y ipucu + ışın ile bulunur).
   - Dışa açık API (eski MapGen ile uyumlu): build, spawn, inSite, setBarriers, addDyn, removeDyn,
     pushOut, hits, meshes (yalnızca dinamik), + yeni: load, groundY, wallBlocked, cast, segHit, ...
   ===================================================================== */
const ASCENT = {
  url: 'models/ascent_map.glb',
  // Draco çözücü: three r128 ile aynı sürüm. Yerel kullanım için klasörü kopyalayıp yolu 'libs/draco/gltf/' yapın.
  dracoPath: 'vendor/draco/',
  scale: 1,                    // GLB metre cinsinden; farklıysa burada ayarlanır (yalnızca bilgi: XZ ölçeklenmez, bkz. README)
  chunk: 32,                   // birleştirilmiş çizim parçası boyutu (m)
  gridCell: 2,                 // çarpışma ızgarası hücre boyutu (m): küçük = sorgular (mermi/duvar) daha hızlı, kurulum biraz uzun
  minCollideSize: .8,          // bundan küçük (en büyük kenar) süs nesneleri çarpışmaya girmez
  mapCastsShadow: false,       // harita gölge atmasın (performans); karakterler haritaya gölge düşürür
  // Çarpışmaya girmeyen süs/ince nesneler (mesh/düğüm/malzeme adı)
  noCollide: /Foliage|Grass|Plant|Wires|Papers?|Decal|Puddle|Candle|Flag|Cloth|Rope|Rainpipe|Plushie|Pot_|Rubble|Gravel|Trash|Painting|Spoon|Bottle|Fruit|Sconce|Lamp|Camera|Antenna|Satellite|Hanging|Tree|Glass|Blocker|Collision|Light_|LightFixture|Fish/i,
  // Basılan yüzeyler (mesh/düğüm adı): noCollide'dan muaf
  floor: /^(?!.*(Papers|Plant_|TrashGround)).*(Ground|Floor(?!er)|Shell_|Stair|Ramp|TreeRoom_)/i,
  // Hiç çizilmeyen/çarpışmayan yardımcı malzemeler
  skip: /EnvCollision|LightBlocker/i,
  // Oyuncu zemin yüksekliği ipuçları (GLB düğüm konumlarından) ve spawn noktaları [x,z] (ham GLB koordinatı)
  // Not: noktalar çalışma anında zemine oturtulur ve boşluk kontrolü yapılır; uygun değilse çevresinde aranır.
  A: { y: 4.0, yaw: 0,       pts: [[34, -9], [37, -9], [40, -9], [35.5, -6], [38.5, -6]] },       // saldıran (güneyde, -z'ye bakar)
  B: { y: 3.0, yaw: Math.PI, pts: [[25, -91], [28, -91], [31, -91], [26.5, -87.5], [29.5, -87.5]] }, // savunan (kuzeyde, +z'ye bakar)
  // Pratik modu botları: [x, z, hareket(0/1)] — site/orta civarı
  bots: [[62, -70, 0], [-31.5, -78, 0], [19, -47, 1], [41, -50, 1], [-20, -61, 1]],
  // Alım fazı bariyerleri [x0,z0,x1,z1] — çevrimiçi modda alım fazında hareket zaten kilitli, bu yüzden boş
  barriers: [],
  env: { sky: 0x6ec6ff, fog: 0xa8dcff, fogNear: 45, fogFar: 155 }
};

const MapGen = {
  boxes: [], dyn: [], meshes: [], barrierBoxes: [], barrierMeshes: [], active: false, sites: ECON.SITES,
  ready: false, failed: null, grid: null, chunks: [], offY: 0, killY: -80,
  bounds: { x0: -60, x1: 90, z0: -115, z1: 50 }, spawns: { A: [], B: [] }, botList: [],
  H: 1.8, R: .35, STEP: .55, _built: false,
  _n3: [0, 0, 0], _ro: new THREE.Vector3(), _rd: new THREE.Vector3(),

  /* ---------- Sahne / ortam ---------- */
  setupEnvironment(scene) {
    const e = ASCENT.env;
    scene.background = new THREE.Color(e.sky);
    scene.fog = new THREE.Fog(e.fog, e.fogNear, e.fogFar);      // harita dışı boşluğu gizler; applyGfx render mesafesine göre ölçekler
  },

  build(scene) {
    if (this._built) return; this._built = true; this.scene = scene;
    this.setupEnvironment(scene);
    scene.add(new THREE.HemisphereLight(0xdff3ff, 0x6c6252, .95));
    const sun = new THREE.DirectionalLight(0xfff5d6, 1.2);
    this.sunOff = new THREE.Vector3(35, 70, 30); this.sunDir = this.sunOff.clone().normalize();
    sun.position.copy(this.sunOff);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006;
    Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 170 });
    scene.add(sun); scene.add(sun.target); this.sun = sun;
    const fill = new THREE.DirectionalLight(0xbfd8ff, .3);
    fill.position.set(-30, 25, -20); scene.add(fill);
    // Spawn bariyerleri (varsa)
    for (const [x0, z0, x1, z1] of ASCENT.barriers) {
      const w = Math.max(Math.abs(x1 - x0), .3), d = Math.max(Math.abs(z1 - z0), .3);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(w, 5, d), new THREE.MeshBasicMaterial({ color: 0x46aaff, transparent: true, opacity: .25, side: THREE.DoubleSide, depthWrite: false }));
      bm.position.set((x0 + x1) / 2, 2.5, (z0 + z1) / 2); bm.visible = false; scene.add(bm); bm.updateMatrixWorld();
      this.barrierMeshes.push(bm); this.barrierBoxes.push(new THREE.Box3().setFromObject(bm));
    }
  },

  // Güneş oyuncuyu izler (gölge kutusu hep oyuncu çevresinde kalır); 2 m'ye yuvarlanır → titreme azalır
  follow(p) {
    const s = this.sun; if (!s) return;
    const x = Math.round(p.x / 2) * 2, y = Math.round(p.y / 2) * 2, z = Math.round(p.z / 2) * 2;
    s.target.position.set(x, y, z); s.position.set(x + this.sunOff.x, y + this.sunOff.y, z + this.sunOff.z);
  },

  /* ---------- Yükleme ---------- */
  load(onStatus) {
    const st = t => { if (onStatus) onStatus(t); };
    return new Promise((resolve, reject) => {
      if (!THREE.GLTFLoader || !THREE.DRACOLoader) return reject(new Error('GLTFLoader/DRACOLoader betikleri yüklenemedi (CDN erişimi?)'));
      const draco = new THREE.DRACOLoader(); draco.setDecoderPath(ASCENT.dracoPath);
      const loader = new THREE.GLTFLoader(); loader.setDRACOLoader(draco);
      st('Harita indiriliyor…');
      this.timings = {}; const T0 = performance.now();
      loader.load(ASCENT.url, g => { this.timings.draco_ve_ayrıştırma = Math.round(performance.now() - (this._tDl || T0)); this.timings.indirme_ve_çözme_toplam = Math.round(performance.now() - T0); if (draco.dispose) draco.dispose(); resolve(g); },
        xhr => { if (xhr && xhr.total) { st('Harita indiriliyor… %' + Math.round(xhr.loaded / xhr.total * 100)); if (xhr.loaded >= xhr.total && !this._tDl) { this._tDl = performance.now(); this.timings.indirme = Math.round(this._tDl - T0); st('Harita çözülüyor (Draco)…'); } } },
        err => { if (draco.dispose) draco.dispose(); reject(err && err.message ? err : new Error('GLB yüklenemedi: ' + ASCENT.url)); });
    }).then(gltf => this._process(gltf.scene, st)).then(() => { this.ready = true; this.failed = null; });
  },

  // GLB yüklenemezse düz zeminli yedek harita (oyun yine çalışır)
  buildFallback(msg) {
    this.failed = msg || 'bilinmeyen hata';
    const X0 = -80, X1 = 120, Z0 = -130, Z1 = 60, y = ASCENT.A.y;
    const T = new Float32Array([X0, y, Z0, X0, y, Z1, X1, y, Z1, X0, y, Z0, X1, y, Z1, X1, y, Z0]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(T.slice(), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(18).fill(.45), 3));
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    m.receiveShadow = true; this.scene.add(m); this.chunks.push(m);
    this._finish(T, 2, null);
    this.ready = true;
  },

  async _process(root, st) {
    const wait = () => new Promise(r => setTimeout(r, 0));
    const TM = this.timings || (this.timings = {}); let tk = performance.now();
    const lap = k => { const n = performance.now(); TM[k] = Math.round(n - tk); tk = n; };
    st('Harita işleniyor…'); await wait(); tk = performance.now();
    root.updateMatrixWorld(true);
    const items = [], bb = new THREE.Box3(), size = new THREE.Vector3(), ctr = new THREE.Vector3();
    const CH = ASCENT.chunk, chunks = new Map();
    const fullName = o => { let s = '', p = o; for (let i = 0; p && i < 4; i++, p = p.parent) s += (p.name || '') + ' '; return s; };
    let skipped = 0;
    const meshes = []; root.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) meshes.push(o); });   // yalnızca statik mesh'ler (animasyon/skin yok)
    for (let mi = 0; mi < meshes.length; mi++) {
      if ((mi & 511) === 511) await wait();                      // her ~500 mesh'te bir tarayıcıya nefes aldır
      const o = meshes[mi];
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.transparent || m.opacity < 1 || ASCENT.skip.test(m.name || '')) { skipped++; continue; }
      const geo = o.geometry, pc = geo.attributes.position.count, ic = geo.index ? geo.index.count : pc;
      if (!ic) continue;
      bb.setFromObject(o); bb.getSize(size); bb.getCenter(ctr);
      const fn = fullName(o), nm = fn + (m.name || '');
      const floor = ASCENT.floor.test(fn);                       // zemin parçaları her zaman çarpışır (malzeme adı 'Grass' vb. olsa da)
      const collide = floor || (Math.max(size.x, size.y, size.z) >= ASCENT.minCollideSize && !ASCENT.noCollide.test(nm));
      const key = Math.floor(ctr.x / CH) + ',' + Math.floor(ctr.z / CH);
      let c = chunks.get(key); if (!c) chunks.set(key, c = { vc: 0, ic: 0, items: [] });
      const it = { o, m, pc, ic, collide, vo: c.vc, io: c.ic };
      c.vc += pc; c.ic += ic; c.items.push(it); items.push(it);
    }
    lap('mesh_tarama');
    if (!items.length) throw new Error('GLB içinde çizilebilir mesh bulunamadı');
    st('Geometri birleştiriliyor… (' + items.length + ' mesh)'); await wait();

    // 1) Chunk geometrileri (dünya uzayı, köşe rengi = malzeme rengi)
    let collTris = 0; const chunkList = [];
    for (const c of chunks.values()) {
      c.pos = new Float32Array(c.vc * 3); c.nor = new Float32Array(c.vc * 3); c.col = new Float32Array(c.vc * 3); c.idx = new Uint32Array(c.ic);
      for (const it of c.items) {
        const o = it.o, geo = o.geometry, pa = geo.attributes.position, na = geo.attributes.normal;
        const pA = !pa.isInterleavedBufferAttribute && !pa.normalized && pa.itemSize === 3 ? pa.array : null;     // ham dizi hızlı yolu (getX çağrısı yok)
        const nA = na && !na.isInterleavedBufferAttribute && !na.normalized && na.itemSize === 3 ? na.array : null;
        const e = o.matrixWorld.elements, det = o.matrixWorld.determinant();
        const col = it.m.color; let r = col.r, g = col.g, b = col.b;
        if (r > .98 && g > .98 && b > .98 && !it.m.map) r = g = b = .55;      // paletli beyaz malzemeler gri
        for (let v = 0; v < it.pc; v++) {
          const x = pA ? pA[v * 3] : pa.getX(v), y = pA ? pA[v * 3 + 1] : pa.getY(v), z = pA ? pA[v * 3 + 2] : pa.getZ(v), k = (it.vo + v) * 3;
          c.pos[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
          c.pos[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
          c.pos[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
          if (na) {                                               // normal: ters devrik matrisin 3x3'ü yerine ölçek-güvenli yaklaşım
            const nx = nA ? nA[v * 3] : na.getX(v), ny = nA ? nA[v * 3 + 1] : na.getY(v), nz = nA ? nA[v * 3 + 2] : na.getZ(v);
            let X = e[0] * nx + e[4] * ny + e[8] * nz, Y = e[1] * nx + e[5] * ny + e[9] * nz, Z = e[2] * nx + e[6] * ny + e[10] * nz;
            const l = Math.sqrt(X * X + Y * Y + Z * Z) || 1; if (det < 0) { X = -X; Y = -Y; Z = -Z; }
            c.nor[k] = X / l; c.nor[k + 1] = Y / l; c.nor[k + 2] = Z / l;
          } else { c.nor[k + 1] = 1; }
          c.col[k] = r; c.col[k + 1] = g; c.col[k + 2] = b;
        }
        const ia = geo.index ? geo.index.array : null;
        for (let i = 0; i < it.ic; i += 3) {
          let a = ia ? ia[i] : i, bI = ia ? ia[i + 1] : i + 1, cI = ia ? ia[i + 2] : i + 2;
          if (det < 0) { const t = bI; bI = cI; cI = t; }          // negatif ölçek: sargı yönünü düzelt
          const q = it.io + i; c.idx[q] = it.vo + a; c.idx[q + 1] = it.vo + bI; c.idx[q + 2] = it.vo + cI;
        }
        if (it.collide) collTris += it.ic / 3;
      }
      chunkList.push(c);
      st('Geometri birleştiriliyor… %' + Math.round(chunkList.length / chunks.size * 100)); await wait();   // sayfa donmasın
    }
    lap('geometri_birleştirme');
    st('Çarpışma üçgenleri hazırlanıyor…'); await wait(); tk = performance.now();

    // 2) Çarpışma üçgenleri (dünya uzayı)
    const T = new Float32Array(collTris * 9); let tn = 0, sinceYield = 0;
    for (const c of chunkList) for (const it of c.items) {
      if (!it.collide) continue;
      for (let i = 0; i < it.ic; i += 3) {
        const a = c.idx[it.io + i] * 3, b = c.idx[it.io + i + 1] * 3, d = c.idx[it.io + i + 2] * 3, o = tn * 9;
        const p = c.pos;
        const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2], e2x = p[d] - p[a], e2y = p[d + 1] - p[a + 1], e2z = p[d + 2] - p[a + 2];
        const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
        if (cx * cx + cy * cy + cz * cz < 1e-10) continue;        // dejenere üçgen
        T[o] = p[a]; T[o + 1] = p[a + 1]; T[o + 2] = p[a + 2]; T[o + 3] = p[b]; T[o + 4] = p[b + 1]; T[o + 5] = p[b + 2]; T[o + 6] = p[d]; T[o + 7] = p[d + 1]; T[o + 8] = p[d + 2];
        tn++;
      }
      sinceYield += it.ic / 3;                                   // ~150 bin üçgende bir tarayıcıya nefes aldır ("sayfa yanıt vermiyor" önlemi)
      if (sinceYield > 150000) { sinceYield = 0; st('Çarpışma üçgenleri hazırlanıyor… %' + Math.round(tn / Math.max(1, collTris) * 100)); await wait(); }
    }

    lap('çarpışma_üçgenleri');
    // 3) Three mesh'leri
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.chunkMat = mat;
    const group = new THREE.Group(); group.name = 'AscentMap';
    for (const c of chunkList) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(c.nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(c.col, 3)); g.setIndex(new THREE.BufferAttribute(c.idx, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = ASCENT.mapCastsShadow; m.raycast = () => {};   // mermiler TriGrid ile
      group.add(m); this.chunks.push(m);
    }
    this.scene.add(group); this.group = group;
    root.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); });     // kaynak geometriler artık gerekmiyor
    lap('three_mesh_oluşturma');
    st('Çarpışma ızgarası kuruluyor…'); await wait(); tk = performance.now();
    const grid = await TriGrid.buildAsync(T, tn, ASCENT.gridCell, wait);   // parçalı kurulum: sayfa donmaz
    lap('çarpışma_ızgarası');
    this._finish(T, tn, grid);
    lap('spawn_ve_hizalama');
    console.log('[Ascent] süreler (ms):', JSON.stringify(TM));
    console.log('[Ascent] mesh:', items.length, 'atlanan:', skipped, 'chunk:', chunkList.length, 'çarpışma üçgeni:', tn,
      'sınır X', this.bounds.x0.toFixed(1), this.bounds.x1.toFixed(1), 'Z', this.bounds.z0.toFixed(1), this.bounds.z1.toFixed(1), 'Y-kayması', this.offY.toFixed(2));
  },

  // Izgara + hizalama + spawn/site/minimap hazırlığı
  _finish(T, n, grid) {
    this.tris = T; this.nTris = n;
    this.grid = grid || new TriGrid(T, n, ASCENT.gridCell);
    const gr = this.grid;
    // Y hizalama: saldıran spawn merkezinde zemin y = 0 olsun
    const A = ASCENT.A, pa = A.pts[Math.floor(A.pts.length / 2)];
    const g0 = gr.groundY(pa[0], A.y + 2.5, pa[1], 15);
    this.offY = g0 != null ? g0 : A.y;
    if (g0 == null) console.warn('[Ascent] saldıran spawn zemini bulunamadı; ASCENT.A.y ipucu kullanıldı');
    for (let i = 1; i < n * 9; i += 3) T[i] -= this.offY;
    gr.minY -= this.offY; gr.maxY -= this.offY;
    for (const m of this.chunks) { m.position.y = -this.offY; m.updateMatrix(); m.matrixAutoUpdate = false; m.updateMatrixWorld(true); }
    this.bounds = { x0: gr.minX - 1, x1: gr.maxX + 1, z0: gr.minZ - 1, z1: gr.maxZ + 1 };
    this.killY = gr.minY - 25;
    this._resolveSpawns();
    this._addBeacons();
  },

  /* ---------- Spawn / bot / site ---------- */
  _free(x, y, z) { return !this.grid.blocked(x, y + this.STEP, z, this.R + .15, y + this.H) && !this.grid.ceilingHit(x, y + this.H, z, .25); },
  // (x,z) çevresinde zemine oturan, boşluğu olan en yakın nokta
  _snap(x, z, hintY) {
    const top = hintY - this.offY + 2.5;
    const tryAt = (px, pz) => { const g = this.grid.groundY(px, top, pz, 12); return g != null && this._free(px, g, pz) ? { x: px, y: g, z: pz } : null; };
    let p = tryAt(x, z); if (p) return p;
    for (let r = 1; r <= 8; r += 1) for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2; p = tryAt(x + Math.cos(a) * r, z + Math.sin(a) * r); if (p) return p;
    }
    return null;
  },
  _resolveSpawns() {
    for (const t of ['A', 'B']) {
      const cfg = ASCENT[t]; this.spawns[t] = [];
      for (const [x, z] of cfg.pts) {
        const p = this._snap(x, z, cfg.y);
        if (p) this.spawns[t].push(p); else console.warn('[Ascent] spawn', t, x, z, 'yerleştirilemedi (ASCENT.' + t + '.pts düzenleyin)');
      }
      if (!this.spawns[t].length) {                              // son çare: hint noktasını olduğu gibi kullan
        const c = cfg.pts[0]; this.spawns[t].push({ x: c[0], y: cfg.y - this.offY, z: c[1] });
        console.warn('[Ascent] takım', t, 'için geçerli spawn bulunamadı; ham ipucu kullanıldı');
      }
    }
    this.botList = [];
    for (const [x, z, m] of ASCENT.bots) {
      const p = this._snap(x, z, ASCENT.A.y + 1);
      if (p) this.botList.push({ x: p.x, y: p.y, z: p.z, m });
    }
  },
  _addBeacons() {
    this.beacons = [];
    for (const k of ['A', 'B']) {
      const s = this.sites[k], col = k === 'A' ? 0xff4655 : 0x46aaff;
      const gy = this._siteGround(s);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 7, 20, 1, true),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      beam.position.set(s.x, gy + 3.5, s.z); beam.raycast = () => {}; this.scene.add(beam); this.beacons.push(beam);
    }
  },
  _siteGround(s) {                                               // site merkezinde oyuncu seviyesi zemini (çatı değil)
    const hint = (s === this.sites.A ? 5 : 1) - this.offY;       // ham GLB'de site zemin ipuçları (A≈5, B≈1)
    const p = this._snap(s.x, s.z, hint + this.offY);
    return p ? p.y : hint;
  },
  botSpots() { return this.botList; },
  spawn(team, idx) {
    const list = this.spawns[team === 'A' ? 'A' : 'B'], p = list[Math.max(0, idx | 0) % list.length];
    return { x: p.x, y: p.y, z: p.z, yaw: ASCENT[team === 'A' ? 'A' : 'B'].yaw };
  },
  inSite(pos) { return ECON.siteAt(pos.x, pos.z); },

  /* ---------- Sorgular ---------- */
  clampXZ(p) {
    const b = this.bounds;
    if (p.x < b.x0) p.x = b.x0; else if (p.x > b.x1) p.x = b.x1;
    if (p.z < b.z0) p.z = b.z0; else if (p.z > b.z1) p.z = b.z1;
  },
  // (x,z)'de yFrom'dan aşağı en yüksek basılabilir yüzey (statik + Sage duvarı üstü)
  groundY(x, yFrom, z, maxDrop) {
    let g = this.grid ? this.grid.groundY(x, yFrom, z, maxDrop || 80) : null;
    for (let i = 0; i < this.dyn.length; i++) {
      const b = this.dyn[i].box;
      if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y <= yFrom && (g == null || b.max.y > g)) g = b.max.y;
    }
    return g;
  },
  _boxHit(b, x, y, z, r, h) { return x + r > b.min.x && x - r < b.max.x && y + h > b.min.y && y < b.max.y && z + r > b.min.z && z - r < b.max.z; },
  // Oyuncu (ayak konumu p) bir duvara/engele çarpıyor mu? Statik üçgenler için kutu ayak+STEP'ten başlar (merdiven/rampa tırmanılır)
  wallBlocked(p) {
    const r = this.R, h = this.H;
    if (this.grid && this.grid.blocked(p.x, p.y + this.STEP, p.z, r, p.y + h)) return true;
    for (let i = 0; i < this.dyn.length; i++) if (this._boxHit(this.dyn[i].box, p.x, p.y, p.z, r, h)) return true;
    if (this.active) for (let i = 0; i < this.barrierBoxes.length; i++) if (this._boxHit(this.barrierBoxes[i], p.x, p.y, p.z, r, h)) return true;
    return false;
  },
  hits(p) { return this.wallBlocked(p) ? { max: { y: p.y } } : null; },   // eski API uyumu
  ceilingHit(p, dist) { return this.grid ? this.grid.ceilingHit(p.x, p.y + this.H, p.z, dist) : false; },

  // THREE.Raycaster ile aynı arayüz: statik harita (TriGrid) + dinamik mesh'ler; Three benzeri isabet döndürür
  cast(rc) {
    const o = rc.ray.origin, d = rc.ray.direction, far = Math.min(rc.far || 400, 400);
    let best = null;
    if (this.grid) {
      const t = this.grid.ray(o.x, o.y, o.z, d.x, d.y, d.z, far, 0);
      if (t >= 0) {
        const n = this.grid.normal(this.grid.hitTri, this._n3);
        if (n[0] * d.x + n[1] * d.y + n[2] * d.z > 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }   // normal ışına karşı baksın
        best = { distance: t, point: new THREE.Vector3(o.x + d.x * t, o.y + d.y * t, o.z + d.z * t), face: { normal: new THREE.Vector3(n[0], n[1], n[2]) }, object: MapGen._ident };
      }
    }
    if (this.meshes.length) {
      const h = rc.intersectObjects(this.meshes, false)[0];
      if (h && (!best || h.distance < best.distance)) best = h;
    }
    return best;
  },
  _ident: { matrixWorld: new THREE.Matrix4() },
  // a->b doğru parçası engele çarpıyor mu? {point, normal} veya null (projektiller için)
  segHit(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
    if (L < 1e-6) return null;
    let res = null;
    if (this.grid) {
      const t = this.grid.ray(a.x, a.y, a.z, dx / L, dy / L, dz / L, L, 0);
      if (t >= 0) {
        const n = this.grid.normal(this.grid.hitTri, [0, 0, 0]);
        if (n[0] * dx + n[1] * dy + n[2] * dz > 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
        res = { point: new THREE.Vector3(a.x + dx / L * t, a.y + dy / L * t, a.z + dz / L * t), normal: new THREE.Vector3(n[0], n[1], n[2]) };
      }
    }
    if (!res) for (const d of this.dyn) if (d.box.containsPoint(b)) { res = { point: a.clone(), normal: new THREE.Vector3(0, 1, 0) }; break; }
    return res;
  },

  /* ---------- Dinamik kutular (Sage duvarı vb.) ve bariyerler ---------- */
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
  setBarriers(on) { this.barrierMeshes.forEach(b => b.visible = on); this.active = on; }

};
