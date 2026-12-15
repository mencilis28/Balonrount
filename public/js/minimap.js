/* =====================================================================
   minimap.js — Dönen mini harita (oyuncu hep yukarı bakar)
   Statik katman (Ascent GLB'den: yükseklik bantları, duvarlar, site'lar) bir kez çizilir; her karede yalnızca
   döndürülüp kırpılarak çizilir. Dışa açık API: await Minimap.init(canvas, ilerlemeFn?), Minimap.draw(state)
   state = { x, z, yaw, allies:[{x,z}], enemies:[{x,z}], spike:{x,z}|null, drop:{x,z}|null }
   ===================================================================== */
const Minimap = {
  size: 170, range: 34, cv: null, cx: null, bg: null, S: 3, b: null,

  /* Statik katmanı bir kez üretir. Eskiden her yatay üçgen tek bir dev canvas yoluna ekleniyordu
     (yüz binlerce alt yol → saniyelerce donma). Şimdi üçgenler doğrudan bir piksel dizisine (yükseklik bandı,
     en yüksek bant kazanır) çizilir, duvarlar çizgi olarak aynı diziye işlenir ve tek seferde canvas'a basılır.
     Zaman dilimlere bölündüğü için sayfa donmaz. st(metin): isteğe bağlı ilerleme bildirimi. */
  async init(canvas, st) {
    this.cv = canvas; canvas.width = canvas.height = this.size; this.cx = canvas.getContext('2d');
    const b = this.b = MapGen.bounds, S = this.S, T = MapGen.tris, n = MapGen.nTris | 0, B = 16, LO = -10, HI = 22;
    const w = Math.ceil((b.x1 - b.x0) * S), h = Math.ceil((b.z1 - b.z0) * S);
    const bg = document.createElement('canvas'); bg.width = w; bg.height = h;
    const g = bg.getContext('2d'), X = x => (x - b.x0) * S, Z = z => (z - b.z0) * S;
    g.fillStyle = '#0c141c'; g.fillRect(0, 0, w, h);
    const wait = () => new Promise(r => setTimeout(r, 0));
    let last = performance.now();
    const slice = async (msg) => { if (performance.now() - last > 40) { if (st) st(msg); await wait(); last = performance.now(); } };   // ~40 ms'de bir nefes aldır

    if (T && n) {
      const px = new Uint8Array(w * h), WALL = 255, x0 = b.x0, z0 = b.z0, walls = [];
      // 1) yatay yüzeyler: piksel başına en yüksek bant (değer = bant + 1)
      for (let i = 0; i < n; i++) {
        const o = i * 9;
        const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2], e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2];
        const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, up = Math.abs(ny) / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        if (up < .6) {                                            // yatay değil: dikey yüzeyse duvar adayı (en az 1.2 m yüksek)
          if (up < .25 && Math.max(T[o + 1], T[o + 4], T[o + 7]) - Math.min(T[o + 1], T[o + 4], T[o + 7]) >= 1.2) walls.push(i);
          if ((i & 8191) === 0) await slice('Mini harita çiziliyor… %' + Math.round(i / n * 80));
          continue;
        }
        const k = Math.max(0, Math.min(B - 1, Math.floor(((T[o + 1] + T[o + 4] + T[o + 7]) / 3 - LO) / (HI - LO) * B)));
        const v = k + 1;
        const ax = (T[o] - x0) * S, az = (T[o + 2] - z0) * S, bx = (T[o + 3] - x0) * S, bz = (T[o + 5] - z0) * S, cx = (T[o + 6] - x0) * S, cz = (T[o + 8] - z0) * S;
        const ix0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), ix1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
        const iz0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), iz1 = Math.min(h - 1, Math.floor(Math.max(az, bz, cz)));
        if (ix1 < ix0 || iz1 < iz0) continue;
        if (ix1 === ix0 && iz1 === iz0) { const q = iz0 * w + ix0; if (px[q] < v) px[q] = v; continue; }   // piksel altı üçgen
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (den > -1e-9 && den < 1e-9) continue;
        const id = 1 / den, A1 = (bz - cz) * id, B1 = (cx - bx) * id, A2 = (cz - az) * id, B2 = (ax - cx) * id;
        for (let zz = iz0; zz <= iz1; zz++) {
          const dz = zz + .5 - cz, row = zz * w;
          for (let xx = ix0; xx <= ix1; xx++) {
            const dx = xx + .5 - cx, l1 = A1 * dx + B1 * dz, l2 = A2 * dx + B2 * dz, l3 = 1 - l1 - l2;
            if (l1 >= -1e-4 && l2 >= -1e-4 && l3 >= -1e-4 && px[row + xx] < v) px[row + xx] = v;
          }
        }
        if ((i & 8191) === 0) await slice('Mini harita çiziliyor… %' + Math.round(i / n * 80));
      }
      // 2) dikey yüzeyler: en uzun XZ kenarı ~1 piksellik çizgi (üstte)
      const wl = walls;
      for (let q = 0; q < wl.length; q++) {
        const o = wl[q] * 9; let bi = 0, bl = -1;
        for (let e = 0; e < 3; e++) {
          const i0 = o + e * 3, i1 = o + ((e + 1) % 3) * 3, l = Math.hypot(T[i1] - T[i0], T[i1 + 2] - T[i0 + 2]);
          if (l > bl) { bl = l; bi = e; }
        }
        if (bl > .3) {
          const i0 = o + bi * 3, i1 = o + ((bi + 1) % 3) * 3;
          const ax = X(T[i0]), az = Z(T[i0 + 2]), bx = X(T[i1]), bz = Z(T[i1 + 2]);
          const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(bz - az))));
          for (let s = 0; s <= steps; s++) {
            const xx = Math.floor(ax + (bx - ax) * s / steps), zz = Math.floor(az + (bz - az) * s / steps);
            if (xx >= 0 && xx < w && zz >= 0 && zz < h) px[zz * w + xx] = WALL;
          }
        }
        if ((q & 8191) === 0) await slice('Mini harita çiziliyor… %' + (80 + Math.round(q / wl.length * 20)));
      }
      // 3) piksel dizisi -> canvas (tek seferde)
      const lut = new Uint8Array(256 * 3);
      lut[0] = 12; lut[1] = 20; lut[2] = 28;
      for (let k = 0; k < B; k++) { const v = Math.round(34 + k / (B - 1) * 96); lut[(k + 1) * 3] = v - 6; lut[(k + 1) * 3 + 1] = v; lut[(k + 1) * 3 + 2] = v + 8; }
      lut[WALL * 3] = 0xc9; lut[WALL * 3 + 1] = 0xd4; lut[WALL * 3 + 2] = 0xdf;
      const img = g.createImageData(w, h), d = img.data;
      for (let q = 0, o = 0; q < px.length; q++, o += 4) { const c = px[q] * 3; d[o] = lut[c]; d[o + 1] = lut[c + 1]; d[o + 2] = lut[c + 2]; d[o + 3] = 255; }
      g.putImageData(img, 0, 0);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 28px Arial';
    for (const k of ['A', 'B']) {                                // site'lar: renkli çerçeve + harf
      const s = ECON.SITES[k], col = k === 'A' ? '#ff4655' : '#46aaff';
      g.fillStyle = col + '30'; g.fillRect(X(s.x - s.hw), Z(s.z - s.hd), s.hw * 2 * S, s.hd * 2 * S);
      g.strokeStyle = col; g.lineWidth = 2; g.strokeRect(X(s.x - s.hw), Z(s.z - s.hd), s.hw * 2 * S, s.hd * 2 * S);
      g.fillStyle = col; g.fillText(k, X(s.x), Z(s.z));
    }
    this.bg = bg;
  },

  draw(st) {
    const c = this.cx; if (!c || !this.bg) return;
    const N = this.size, h = N / 2, k = h / this.range, S = this.S, b = this.b;
    const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
    c.clearRect(0, 0, N, N);
    c.save(); c.beginPath(); c.arc(h, h, h - 1, 0, 7); c.clip();
    c.fillStyle = '#0c141c'; c.fillRect(0, 0, N, N);
    // harita: dünya -> ekran (merkez oyuncu, yaw kadar saat yönünde döndür)
    c.translate(h, h); c.rotate(st.yaw); c.scale(k, k); c.translate(-st.x, -st.z);
    c.drawImage(this.bg, b.x0, b.z0, this.bg.width / S, this.bg.height / S);
    c.restore();

    const toScreen = p => { const dx = p.x - st.x, dz = p.z - st.z; return [h + (dx * cy - dz * sy) * k, h + (dx * sy + dz * cy) * k]; };
    c.save(); c.beginPath(); c.arc(h, h, h - 1, 0, 7); c.clip();
    const dot = (p, col, r) => { const [x, y] = toScreen(p); c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
    (st.allies || []).forEach(p => dot(p, '#4fe08a', 4));
    (st.enemies || []).forEach(p => dot(p, '#ff4655', 4));
    if (st.spike) { const [x, y] = toScreen(st.spike); c.fillStyle = '#ffd23f'; c.fillRect(x - 4, y - 4, 8, 8); }
    if (st.drop) { const [x, y] = toScreen(st.drop); c.save(); c.translate(x, y); c.rotate(Math.PI / 4); c.fillStyle = '#ffd23f'; c.fillRect(-4, -4, 8, 8); c.strokeStyle = '#000'; c.lineWidth = 1; c.strokeRect(-4, -4, 8, 8); c.restore(); }   // yere düşen Spike (yalnızca saldıran takım)
    // oyuncu oku (merkez, hep yukarı) + görüş konisi
    c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.moveTo(h, h); c.arc(h, h, h - 4, -Math.PI / 2 - .6, -Math.PI / 2 + .6); c.closePath(); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(h, h - 7); c.lineTo(h + 5, h + 5); c.lineTo(h, h + 2); c.lineTo(h - 5, h + 5); c.closePath(); c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.beginPath(); c.arc(h, h, h - 1, 0, 7); c.stroke();
  }
};
