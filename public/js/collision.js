/* =====================================================================
   collision.js — Statik üçgen çarpışma ızgarası (THREE'den bağımsız, node ile test edilebilir)
   Dünya uzayındaki üçgenler (Float32Array, üçgen başına 9 sayı) XZ düzleminde düzgün ızgaraya
   bölünür. Sorgular yalnızca ilgili hücrelerdeki üçgenleri test eder:
     ray(...)      : ışın - üçgen (Möller–Trumbore) + 2B DDA hücre gezintisi  (mermi, zemin, tavan)
     groundY(...)  : yukarıdan aşağıya ışınla basılabilir zemin yüksekliği (|ny| > .5)
     blocked(...)  : oyuncu AABB'si - üçgen kesişimi (Akenine-Möller SAT)      (duvar çarpışması)
   ===================================================================== */
class TriGrid {
  constructor(tris, count, cell, deferBuild) {
    this.t = tris; this.n = count;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < count; i++) {
      const o = i * 9;
      for (let k = 0; k < 9; k += 3) {
        const x = tris[o + k], y = tris[o + k + 1], z = tris[o + k + 2];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (!count) { x0 = z0 = y0 = 0; x1 = z1 = y1 = 1; }
    this.minX = x0; this.maxX = x1; this.minZ = z0; this.maxZ = z1; this.minY = y0; this.maxY = y1;
    let c = cell || 4;
    while (((x1 - x0) / c + 2) * ((z1 - z0) / c + 2) > 1.2e6) c *= 1.5;   // hücre sayısı sınırı
    this.cell = c; this.inv = 1 / c;
    this.x0 = x0; this.z0 = z0;
    this.nx = Math.max(1, Math.floor((x1 - x0) * this.inv) + 1);
    this.nz = Math.max(1, Math.floor((z1 - z0) * this.inv) + 1);
    const nc = this.nx * this.nz;
    this.start = new Uint32Array(nc + 1); this._r = new Int32Array(4);
    this.list = null; this.hitTri = -1;
    if (!deferBuild) { this._count(0, count); this._prefix(); this._fill(0, count); this._done(); }
  }

  /* Kurulum üç parçalı geçiştir; buildAsync bunları tarayıcıya nefes aldırarak çalıştırır (düşük PC'de "sayfa yanıt vermiyor" olmasın) */
  _count(a, b) {                                                 // 1. geçiş: hücre başına üçgen sayısı
    const rng = this._r, start = this.start, nx = this.nx;
    for (let i = a; i < b; i++) {
      this._range(i);
      for (let cz = rng[2]; cz <= rng[3]; cz++) for (let cx = rng[0]; cx <= rng[1]; cx++) start[cz * nx + cx + 1]++;
    }
  }
  _prefix() {
    const nc = this.nx * this.nz, start = this.start;
    for (let i = 0; i < nc; i++) start[i + 1] += start[i];
    this.list = new Uint32Array(start[nc]); this._cur = start.slice(0, nc);
  }
  _fill(a, b) {                                                  // 2. geçiş: doldur
    const rng = this._r, cur = this._cur, list = this.list, nx = this.nx;
    for (let i = a; i < b; i++) {
      this._range(i);
      for (let cz = rng[2]; cz <= rng[3]; cz++) for (let cx = rng[0]; cx <= rng[1]; cx++) list[cur[cz * nx + cx]++] = i;
    }
  }
  _done() { this._cur = null; this.hitTri = -1; }
  static async buildAsync(tris, count, cell, wait) {
    const g = new TriGrid(tris, count, cell, true), S = 150000;
    for (let i = 0; i < count; i += S) { g._count(i, Math.min(count, i + S)); await wait(); }
    g._prefix(); await wait();
    for (let i = 0; i < count; i += S) { g._fill(i, Math.min(count, i + S)); await wait(); }
    g._done(); return g;
  }

  _range(i) {
    const t = this.t, o = i * 9, r = this._r, inv = this.inv;
    const ax = t[o], bx = t[o + 3], cx = t[o + 6], az = t[o + 2], bz = t[o + 5], cz = t[o + 8];
    const mnx = Math.min(ax, bx, cx), mxx = Math.max(ax, bx, cx), mnz = Math.min(az, bz, cz), mxz = Math.max(az, bz, cz);
    r[0] = Math.max(0, Math.floor((mnx - this.x0) * inv)); r[1] = Math.min(this.nx - 1, Math.floor((mxx - this.x0) * inv));
    r[2] = Math.max(0, Math.floor((mnz - this.z0) * inv)); r[3] = Math.min(this.nz - 1, Math.floor((mxz - this.z0) * inv));
  }

  /* Işın: en yakın isabetin t değerini döndürür (yoksa -1); this.hitTri = üçgen indeksi.
     mode 0: her yüzey, mode 1: yalnızca zemin benzeri (|ny| > .5). (dx,dy,dz) birim vektör olmalı. */
  ray(ox, oy, oz, dx, dy, dz, maxT, mode) {
    const t = this.t, nx = this.nx, nz = this.nz, cell = this.cell, start = this.start, list = this.list;
    let cx = Math.floor((ox - this.x0) * this.inv), cz = Math.floor((oz - this.z0) * this.inv);
    // ızgara dışında başlayan ışınlar (nadir): ızgara kutusuna kadar ilerlet
    let t0 = 0;
    if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) {
      const bx0 = this.x0, bx1 = this.x0 + nx * cell, bz0 = this.z0, bz1 = this.z0 + nz * cell;
      let tn = 0, tf = maxT;
      if (Math.abs(dx) < 1e-12) { if (ox < bx0 || ox > bx1) { this.hitTri = -1; return -1; } }
      else { let a = (bx0 - ox) / dx, b = (bx1 - ox) / dx; if (a > b) { const s = a; a = b; b = s; } tn = Math.max(tn, a); tf = Math.min(tf, b); }
      if (Math.abs(dz) < 1e-12) { if (oz < bz0 || oz > bz1) { this.hitTri = -1; return -1; } }
      else { let a = (bz0 - oz) / dz, b = (bz1 - oz) / dz; if (a > b) { const s = a; a = b; b = s; } tn = Math.max(tn, a); tf = Math.min(tf, b); }
      if (tn > tf) { this.hitTri = -1; return -1; }
      t0 = tn + 1e-6;
      cx = Math.floor((ox + dx * t0 - this.x0) * this.inv); cz = Math.floor((oz + dz * t0 - this.z0) * this.inv);
      cx = Math.min(nx - 1, Math.max(0, cx)); cz = Math.min(nz - 1, Math.max(0, cz));
    }
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = dx !== 0 ? cell / Math.abs(dx) : Infinity, tdz = dz !== 0 ? cell / Math.abs(dz) : Infinity;
    let tmx = dx > 0 ? (this.x0 + (cx + 1) * cell - ox) / dx : dx < 0 ? (this.x0 + cx * cell - ox) / dx : Infinity;
    let tmz = dz > 0 ? (this.z0 + (cz + 1) * cell - oz) / dz : dz < 0 ? (this.z0 + cz * cell - oz) / dz : Infinity;
    let best = maxT, bi = -1;
    for (;;) {
      const ci = cz * nx + cx;
      for (let k = start[ci], e = start[ci + 1]; k < e; k++) {
        const i = list[k], o = i * 9;
        const v0x = t[o], v0y = t[o + 1], v0z = t[o + 2];
        const e1x = t[o + 3] - v0x, e1y = t[o + 4] - v0y, e1z = t[o + 5] - v0z;
        const e2x = t[o + 6] - v0x, e2y = t[o + 7] - v0y, e2z = t[o + 8] - v0z;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-12 && det < 1e-12) continue;
        const inv = 1 / det, tx = ox - v0x, ty = oy - v0y, tz = oz - v0z;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < -1e-6 || u > 1 + 1e-6) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-6 || u + v > 1 + 1e-6) continue;
        const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (tt < 0 || tt >= best) continue;
        if (mode === 1) {                                        // yalnızca zemin benzeri yüzeyler
          const nxx = e1y * e2z - e1z * e2y, nyy = e1z * e2x - e1x * e2z, nzz = e1x * e2y - e1y * e2x;
          const len = Math.sqrt(nxx * nxx + nyy * nyy + nzz * nzz);
          if (len < 1e-12 || Math.abs(nyy) / len <= .5) continue;
        }
        best = tt; bi = i;
      }
      const tn = tmx < tmz ? tmx : tmz;
      if (bi >= 0 && best <= tn) break;
      if (tn > maxT) break;
      if (tmx < tmz) { cx += sx; tmx += tdx; } else { cz += sz; tmz += tdz; }
      if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) break;
    }
    this.hitTri = bi;
    return bi >= 0 ? best : -1;
  }

  /* i. üçgenin birim normali (out: [x,y,z]) */
  normal(i, out) {
    const t = this.t, o = i * 9;
    const e1x = t[o + 3] - t[o], e1y = t[o + 4] - t[o + 1], e1z = t[o + 5] - t[o + 2];
    const e2x = t[o + 6] - t[o], e2y = t[o + 7] - t[o + 1], e2z = t[o + 8] - t[o + 2];
    let x = e1y * e2z - e1z * e2y, y = e1z * e2x - e1x * e2z, z = e1x * e2y - e1y * e2x;
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    out[0] = x / l; out[1] = y / l; out[2] = z / l; return out;
  }

  /* (x,z) noktasında yFrom'dan aşağı doğru ilk basılabilir yüzeyin yüksekliği; yoksa null */
  groundY(x, yFrom, z, maxDrop) {
    const tt = this.ray(x, yFrom, z, 0, -1, 0, maxDrop || 80, 1);
    return tt < 0 ? null : yFrom - tt;
  }

  /* (x,y,z) noktasından dist kadar yukarıda herhangi bir yüzey var mı? (tavan) */
  ceilingHit(x, y, z, dist) { return this.ray(x, y, z, 0, 1, 0, dist, 0) >= 0; }

  /* Merkezi (x,z), yarıçapı r, yüksekliği [y0,y1] olan kutu herhangi bir üçgenle kesişiyor mu? */
  blocked(x, y0, z, r, y1) {
    const t = this.t, cell = this.inv;
    const cx0 = Math.max(0, Math.floor((x - r - this.x0) * cell)), cx1 = Math.min(this.nx - 1, Math.floor((x + r - this.x0) * cell));
    const cz0 = Math.max(0, Math.floor((z - r - this.z0) * cell)), cz1 = Math.min(this.nz - 1, Math.floor((z + r - this.z0) * cell));
    if (cx1 < cx0 || cz1 < cz0) return false;
    const hx = r, hy = (y1 - y0) / 2, hz = r, bx = x, by = (y0 + y1) / 2, bz = z;
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const ci = cz * this.nx + cx;
      for (let k = this.start[ci], e = this.start[ci + 1]; k < e; k++) {
        const o = this.list[k] * 9;
        const ax = t[o] - bx, ay = t[o + 1] - by, az = t[o + 2] - bz;
        const bxx = t[o + 3] - bx, byy = t[o + 4] - by, bzz = t[o + 5] - bz;
        const cxx = t[o + 6] - bx, cyy = t[o + 7] - by, czz = t[o + 8] - bz;
        // 1) üçgen AABB'si kutuya karşı
        if (Math.min(ax, bxx, cxx) > hx || Math.max(ax, bxx, cxx) < -hx) continue;
        if (Math.min(ay, byy, cyy) > hy || Math.max(ay, byy, cyy) < -hy) continue;
        if (Math.min(az, bzz, czz) > hz || Math.max(az, bzz, czz) < -hz) continue;
        if (TriGrid._triBox(ax, ay, az, bxx, byy, bzz, cxx, cyy, czz, hx, hy, hz)) return true;
      }
    }
    return false;
  }

  /* Akenine-Möller üçgen/kutu SAT testi (kutu merkezi orijinde; AABB eksenleri 1. aşamada test edildi) */
  static _triBox(v0x, v0y, v0z, v1x, v1y, v1z, v2x, v2y, v2z, hx, hy, hz) {
    const e0x = v1x - v0x, e0y = v1y - v0y, e0z = v1z - v0z;
    const e1x = v2x - v1x, e1y = v2y - v1y, e1z = v2z - v1z;
    const e2x = v0x - v2x, e2y = v0y - v2y, e2z = v0z - v2z;
    let p0, p1, p2, mn, mx, rad, fx, fy, fz;
    // e0
    fx = Math.abs(e0x); fy = Math.abs(e0y); fz = Math.abs(e0z);
    p0 = e0z * v0y - e0y * v0z; p2 = e0z * v2y - e0y * v2z; mn = Math.min(p0, p2); mx = Math.max(p0, p2); rad = fz * hy + fy * hz; if (mn > rad || mx < -rad) return false;
    p0 = -e0z * v0x + e0x * v0z; p2 = -e0z * v2x + e0x * v2z; mn = Math.min(p0, p2); mx = Math.max(p0, p2); rad = fz * hx + fx * hz; if (mn > rad || mx < -rad) return false;
    p1 = e0y * v1x - e0x * v1y; p2 = e0y * v2x - e0x * v2y; mn = Math.min(p1, p2); mx = Math.max(p1, p2); rad = fy * hx + fx * hy; if (mn > rad || mx < -rad) return false;
    // e1
    fx = Math.abs(e1x); fy = Math.abs(e1y); fz = Math.abs(e1z);
    p0 = e1z * v0y - e1y * v0z; p2 = e1z * v2y - e1y * v2z; mn = Math.min(p0, p2); mx = Math.max(p0, p2); rad = fz * hy + fy * hz; if (mn > rad || mx < -rad) return false;
    p0 = -e1z * v0x + e1x * v0z; p2 = -e1z * v2x + e1x * v2z; mn = Math.min(p0, p2); mx = Math.max(p0, p2); rad = fz * hx + fx * hz; if (mn > rad || mx < -rad) return false;
    p0 = e1y * v0x - e1x * v0y; p1 = e1y * v1x - e1x * v1y; mn = Math.min(p0, p1); mx = Math.max(p0, p1); rad = fy * hx + fx * hy; if (mn > rad || mx < -rad) return false;
    // e2
    fx = Math.abs(e2x); fy = Math.abs(e2y); fz = Math.abs(e2z);
    p0 = e2z * v0y - e2y * v0z; p1 = e2z * v1y - e2y * v1z; mn = Math.min(p0, p1); mx = Math.max(p0, p1); rad = fz * hy + fy * hz; if (mn > rad || mx < -rad) return false;
    p0 = -e2z * v0x + e2x * v0z; p1 = -e2z * v1x + e2x * v1z; mn = Math.min(p0, p1); mx = Math.max(p0, p1); rad = fz * hx + fx * hz; if (mn > rad || mx < -rad) return false;
    p1 = e2y * v1x - e2x * v1y; p2 = e2y * v2x - e2x * v2y; mn = Math.min(p1, p2); mx = Math.max(p1, p2); rad = fy * hx + fx * hy; if (mn > rad || mx < -rad) return false;
    // üçgen düzlemi - kutu
    const nx = e0y * e1z - e0z * e1y, ny = e0z * e1x - e0x * e1z, nz = e0x * e1y - e0y * e1x;
    const d = -(nx * v0x + ny * v0y + nz * v0z);
    rad = hx * Math.abs(nx) + hy * Math.abs(ny) + hz * Math.abs(nz);
    return Math.abs(d) <= rad;
  }
}
if (typeof module !== 'undefined' && module.exports) module.exports = { TriGrid };
