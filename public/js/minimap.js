/* =====================================================================
   minimap.js — Dönen mini harita (oyuncu hep yukarı bakar)
   Statik katman (duvarlar, rampalar, site'lar) bir kez çizilir; her karede yalnızca
   döndürülüp kırpılarak çizilir. Dışa açık API: Minimap.init(canvas), Minimap.draw(state)
   state = { x, z, yaw, allies:[{x,z}], enemies:[{x,z}], spike:{x,z}|null, drop:{x,z}|null }
   ===================================================================== */
const Minimap = {
  size: 170, range: 34, cv: null, cx: null, bg: null, S: 4, b: null,

  init(canvas) {
    this.cv = canvas; canvas.width = canvas.height = this.size; this.cx = canvas.getContext('2d');
    const b = this.b = MAP_LAYOUT.bounds, S = this.S;
    const w = (b.x1 - b.x0) * S, h = (b.z1 - b.z0) * S;
    const bg = document.createElement('canvas'); bg.width = w; bg.height = h;
    const g = bg.getContext('2d'), X = x => (x - b.x0) * S, Z = z => (z - b.z0) * S;
    g.fillStyle = '#0c141c'; g.fillRect(0, 0, w, h);
    for (const [x0, z0, x1, z1, hgt] of MAP_LAYOUT.W) {          // yüksek duvar açık, alçak siper koyu
      g.fillStyle = hgt >= 7 ? '#6b7a8a' : '#3f4d5c';
      g.fillRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S);
    }
    g.fillStyle = '#566a45';
    for (const r of MAP_LAYOUT.RAMPS) {
      const xa = Math.min(r.x0, r.x1), xb = Math.max(r.x0, r.x1), za = Math.min(r.z0, r.z1), zb = Math.max(r.z0, r.z1);
      g.fillRect(X(xa), Z(za), (xb - xa) * S, (zb - za) * S);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 30px Arial';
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
