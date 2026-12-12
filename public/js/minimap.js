/* =====================================================================
   minimap.js — Dönen mini harita (oyuncu hep yukarı bakar)
   Statik katman (Ascent GLB'den: yükseklik bantları, duvarlar, site'lar) bir kez çizilir; her karede yalnızca
   döndürülüp kırpılarak çizilir. Dışa açık API: Minimap.init(canvas), Minimap.draw(state)
   state = { x, z, yaw, allies:[{x,z}], enemies:[{x,z}], spike:{x,z}|null, drop:{x,z}|null }
   ===================================================================== */
const Minimap = {
  size: 170, range: 34, cv: null, cx: null, bg: null, S: 3, b: null,

  init(canvas) {
    this.cv = canvas; canvas.width = canvas.height = this.size; this.cx = canvas.getContext('2d');
    const b = this.b = MapGen.bounds, S = this.S, mm = MapGen.mm, T = MapGen.tris;
    const w = Math.ceil((b.x1 - b.x0) * S), h = Math.ceil((b.z1 - b.z0) * S);
    const bg = document.createElement('canvas'); bg.width = w; bg.height = h;
    const g = bg.getContext('2d'), X = x => (x - b.x0) * S, Z = z => (z - b.z0) * S;
    g.fillStyle = '#0c141c'; g.fillRect(0, 0, w, h);
    if (mm && T) {
      // 1) yatay yüzeyler: alçaktan yükseğe bantlar (yüksek yüzey alttakini örter → binalar dolu blok görünür)
      for (let k = 0; k < mm.B; k++) {
        const list = mm.bands[k]; if (!list.length) continue;
        const f = k / (mm.B - 1), v = Math.round(34 + f * 96);
        g.fillStyle = 'rgb(' + (v - 6) + ',' + v + ',' + (v + 8) + ')';
        g.beginPath();
        for (let q = 0; q < list.length; q++) {
          const o = list[q] * 9;
          g.moveTo(X(T[o]), Z(T[o + 2])); g.lineTo(X(T[o + 3]), Z(T[o + 5])); g.lineTo(X(T[o + 6]), Z(T[o + 8])); g.closePath();
        }
        g.fill();
      }
      // 2) dikey yüzeyler: duvar çizgileri
      g.strokeStyle = '#c9d4df'; g.lineWidth = Math.max(1, S * .35); g.beginPath();
      for (let q = 0; q < mm.walls.length; q++) {
        const o = mm.walls[q] * 9; let bi = 0, bl = -1;
        for (let e = 0; e < 3; e++) {
          const i0 = o + e * 3, i1 = o + ((e + 1) % 3) * 3, l = Math.hypot(T[i1] - T[i0], T[i1 + 2] - T[i0 + 2]);
          if (l > bl) { bl = l; bi = e; }
        }
        const i0 = o + bi * 3, i1 = o + ((bi + 1) % 3) * 3;
        if (bl > .3) { g.moveTo(X(T[i0]), Z(T[i0 + 2])); g.lineTo(X(T[i1]), Z(T[i1 + 2])); }
      }
      g.stroke();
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
