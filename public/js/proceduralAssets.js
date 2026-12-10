/* =====================================================================
   proceduralAssets.js — Harici dosya YOK. Her şey Canvas / Three.js / Web Audio ile üretilir.
   Geometri + materyal önbelleği, CanvasTexture'lar, sprite'lar ve ses motoru.
   ===================================================================== */
const PA = {};
PA.rng = seed => { let s = (seed >>> 0) || 1; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };
PA.cache = { geo: {}, mat: {}, spr: {} };

PA.geo = {
  box(w, h, d) { const k = 'b' + w + ',' + h + ',' + d; return PA.cache.geo[k] || (PA.cache.geo[k] = new THREE.BoxGeometry(w, h, d)); },
  cylZ(r, l, seg = 10, r2 = r) { const k = 'cz' + r + ',' + l + ',' + seg + ',' + r2; return PA.cache.geo[k] || (PA.cache.geo[k] = new THREE.CylinderGeometry(r2, r, l, seg).rotateX(Math.PI / 2)); },
  cylY(r, l, seg = 10, r2 = r) { const k = 'cy' + r + ',' + l + ',' + seg + ',' + r2; return PA.cache.geo[k] || (PA.cache.geo[k] = new THREE.CylinderGeometry(r2, r, l, seg)); },
  sph(r, ws = 12, hs = 10) { const k = 's' + r + ',' + ws + ',' + hs; return PA.cache.geo[k] || (PA.cache.geo[k] = new THREE.SphereGeometry(r, ws, hs)); }
};
PA.mat = (color, metal = .35, rough = .6, emissive = 0, ei = 1) => {
  const k = color + '|' + metal + '|' + rough + '|' + emissive + '|' + ei;
  return PA.cache.mat[k] || (PA.cache.mat[k] = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive, emissiveIntensity: emissive ? ei : 0 }));
};

/* ---------------- Dokular ---------------- */
const cvTex = (w, h, fn, repeat = true) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); fn(x, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
};
const speckle = (x, w, h, n, a, seed) => {
  const r = PA.rng(seed);
  for (let i = 0; i < n; i++) { x.fillStyle = `rgba(0,0,0,${r() * a})`; x.fillRect(r() * w, r() * h, 2, 2); }
  for (let i = 0; i < n / 3; i++) { x.fillStyle = `rgba(255,255,255,${r() * a * .5})`; x.fillRect(r() * w, r() * h, 1, 1); }
};

PA.siteTex = (letter, rgb) => cvTex(512, 512, (x, w, h) => {
  const c = `rgb(${rgb})`, ca = a => `rgba(${rgb},${a})`;
  x.clearRect(0, 0, w, h);
  x.fillStyle = ca(.07); x.beginPath(); x.arc(256, 256, 245, 0, 7); x.fill();
  x.strokeStyle = ca(.85); x.lineWidth = 8; x.beginPath(); x.arc(256, 256, 238, 0, 7); x.stroke();
  x.lineWidth = 3; x.setLineDash([18, 12]); x.beginPath(); x.arc(256, 256, 210, 0, 7); x.stroke(); x.setLineDash([]);
  x.lineWidth = 5; x.beginPath(); x.arc(256, 256, 150, 0, 7); x.stroke();
  for (let i = 0; i < 4; i++) {                      // köşe işaretleri
    x.save(); x.translate(256, 256); x.rotate(i * Math.PI / 2);
    x.fillStyle = ca(.9); x.fillRect(-18, -250, 36, 40);
    x.fillStyle = '#111'; for (let k = 0; k < 3; k++) x.fillRect(-18 + k * 12, -250, 6, 40);
    x.restore();
  }
  x.font = 'bold 230px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = 'rgba(0,0,0,.6)'; x.strokeText(letter, 256, 270);
  x.fillStyle = c; x.fillText(letter, 256, 270);
}, false);

PA.textures = () => PA._t || (PA._t = {
  floor: cvTex(512, 512, (x, w, h) => {
    const r = PA.rng(11);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const s = 44 + r() * 14 | 0; x.fillStyle = `rgb(${s},${s + 6},${s + 16})`; x.fillRect(i * 128, j * 128, 128, 128);
    }
    x.strokeStyle = '#10141a'; x.lineWidth = 4;
    for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.07)'; x.lineWidth = 1;
    for (let i = 3; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    x.fillStyle = '#1b2028';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const [dx, dy] of [[12, 12], [116, 12], [12, 116], [116, 116]]) { x.beginPath(); x.arc(i * 128 + dx, j * 128 + dy, 3.5, 0, 7); x.fill(); }
    x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 1;
    for (let i = 0; i < 26; i++) { x.beginPath(); const a = r() * 512, b = r() * 512; x.moveTo(a, b); x.lineTo(a + r() * 60 - 30, b + r() * 60 - 30); x.stroke(); }
    speckle(x, w, h, 4000, .3, 3);
  }),
  wall: cvTex(256, 256, (x, w, h) => {
    x.fillStyle = '#7b8086'; x.fillRect(0, 0, w, h);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,.08)'); g.addColorStop(.8, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { x.fillStyle = '#4c5056'; x.fillRect(0, i * 64, w, 2); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, i * 64 + 2, w, 1); }
    x.fillStyle = '#4c5056'; x.fillRect(0, 0, 2, h); x.fillRect(127, 0, 2, h);
    x.fillStyle = '#34383d'; for (let i = 0; i < 4; i++) for (const bx of [8, 120, 136, 248]) { x.beginPath(); x.arc(bx, i * 64 + 10, 2, 0, 7); x.fill(); }
    x.fillStyle = '#c9a227'; x.fillRect(0, 236, w, 6); x.fillStyle = '#222'; for (let i = 0; i < 256; i += 32) x.fillRect(i, 236, 16, 6);
    speckle(x, w, h, 1800, .5, 5);
  }),
  crate: cvTex(256, 256, (x, w, h) => {
    x.fillStyle = '#5a6a47'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#2b351f'; x.lineWidth = 10; x.strokeRect(5, 5, 246, 246);
    x.lineWidth = 6; x.beginPath(); x.moveTo(10, 10); x.lineTo(246, 246); x.moveTo(246, 10); x.lineTo(10, 246); x.stroke();
    x.fillStyle = '#e0b92f'; for (const [px, py] of [[0, 0], [206, 0], [0, 206], [206, 206]]) { x.fillRect(px, py, 50, 12); x.fillRect(px, py, 12, 50); }
    x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(80, 112, 96, 30); x.fillStyle = '#d8d2b0'; x.font = 'bold 22px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('CARGO', 128, 128);
    x.fillStyle = '#1d2415'; for (const [px, py] of [[22, 22], [234, 22], [22, 234], [234, 234]]) { x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill(); }
    speckle(x, w, h, 2200, .35, 7);
  }),
  ramp: cvTex(256, 256, (x, w, h) => {
    x.fillStyle = '#3d4450'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#2a3038'; for (let i = 0; i < 256; i += 16) x.fillRect(0, i, w, 6);
    x.fillStyle = '#d4a017'; for (let i = -256; i < 256; i += 48) { x.save(); x.translate(i, 0); x.beginPath(); x.moveTo(0, 0); x.lineTo(24, 0); x.lineTo(24 + 24, 24); x.lineTo(24, 24); x.fill(); x.restore(); }
    x.fillStyle = '#d4a017'; x.fillRect(0, 0, 6, h); x.fillRect(250, 0, 6, h);
    speckle(x, w, h, 2200, .35, 9);
  }),
  barrier: cvTex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(60,200,255,.55)'); g.addColorStop(1, 'rgba(20,100,200,.25)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.strokeStyle = 'rgba(160,240,255,.9)'; x.lineWidth = 2;
    for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) {          // petek
      const cx = i * 48 + (j % 2 ? 24 : 0), cy = j * 32 + 16;
      x.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; x.lineTo(cx + Math.cos(a) * 20, cy + Math.sin(a) * 20); } x.closePath(); x.stroke();
    }
  }),
  ice: cvTex(256, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#c9f1ff'); g.addColorStop(.5, '#7fd0ff'); g.addColorStop(1, '#b6e8ff');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    const r = PA.rng(21);
    for (let i = 0; i < 22; i++) { x.fillStyle = `rgba(${r() > .5 ? '255,255,255' : '80,170,230'},${.12 + r() * .2})`; x.beginPath(); x.moveTo(r() * w, r() * h); x.lineTo(r() * w, r() * h); x.lineTo(r() * w, r() * h); x.fill(); }
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 3; x.strokeRect(2, 2, w - 4, h - 4);
  }),
  vent: cvTex(128, 128, (x, w, h) => {
    x.fillStyle = '#252a31'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#68717d'; x.lineWidth = 6; x.strokeRect(4, 4, w - 8, h - 8);
    x.fillStyle = '#111418';
    for (let y = 18; y < h - 14; y += 14) x.fillRect(14, y, w - 28, 6);
    speckle(x, w, h, 600, .35, 31);
  }),
  canopy: cvTex(256, 256, (x, w, h) => {
    x.fillStyle = '#2c343f'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#15191f'; x.lineWidth = 4;
    for (let i = 0; i <= w; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
    for (let j = 0; j <= h; j += 64) { x.beginPath(); x.moveTo(0, j); x.lineTo(w, j); x.stroke(); }
    x.fillStyle = 'rgba(212,160,23,.45)'; x.fillRect(0, h - 10, w, 10);
    speckle(x, w, h, 1400, .3, 37);
  }),
  // --- PBR yardımcıları: gri tonlu bump / roughness haritaları (zemin derzleri, perçinler, aşınma) ---
  floorBump: cvTex(512, 512, (x, w, h) => {
    x.fillStyle = '#b4b4b4'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#3c3c3c'; x.lineWidth = 6;
    for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    x.fillStyle = '#e6e6e6';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const [dx, dy] of [[12, 12], [116, 12], [12, 116], [116, 116]]) { x.beginPath(); x.arc(i * 128 + dx, j * 128 + dy, 4, 0, 7); x.fill(); }
    speckle(x, w, h, 5000, .35, 41);
  }),
  floorRough: cvTex(512, 512, (x, w, h) => {
    x.fillStyle = '#8c8c8c'; x.fillRect(0, 0, w, h);                         // ~0.55 pürüzlülük
    const r = PA.rng(51);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 120 + (r() * 60 | 0); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i * 128 + 4, j * 128 + 4, 120, 120); }
    x.strokeStyle = '#f0f0f0'; x.lineWidth = 6;                               // derzler mat
    for (let i = 0; i <= 512; i += 128) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.moveTo(0, i); x.lineTo(512, i); x.stroke(); }
    speckle(x, w, h, 3000, .5, 43);
  }),
  wallBump: cvTex(256, 256, (x, w, h) => {
    x.fillStyle = '#a8a8a8'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#404040'; for (let i = 0; i < 4; i++) x.fillRect(0, i * 64, w, 3);
    x.fillRect(0, 0, 3, h); x.fillRect(127, 0, 3, h);
    x.fillStyle = '#e8e8e8'; for (let i = 0; i < 4; i++) for (const bx of [8, 120, 136, 248]) { x.beginPath(); x.arc(bx, i * 64 + 10, 3, 0, 7); x.fill(); }
    speckle(x, w, h, 2500, .4, 47);
  }),
  // Silah rayı (picatinny) dişleri — ince şeritli doku
  rail: cvTex(128, 16, (x, w, h) => {
    x.fillStyle = '#2b2f36'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#0d0f12'; for (let i = 0; i < w; i += 8) x.fillRect(i, 0, 4, h);
    x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 0, w, 2);
  }),
  siteA: PA.siteTex('A', '255,70,85'),
  siteB: PA.siteTex('B', '70,170,255')
});

/* Sprite dokuları (duman, ateş, parıltı, muzzle flaş) */
PA.sprite = name => {
  if (PA.cache.spr[name]) return PA.cache.spr[name];
  const t = cvTex(128, 128, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    if (name === 'flare') {                                      // 4 köşeli yıldız
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,220,1)'); g.addColorStop(.3, 'rgba(255,190,70,.9)'); g.addColorStop(1, 'rgba(255,120,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,230,150,.9)'; x.beginPath(); x.moveTo(64, 0); x.lineTo(72, 64); x.lineTo(64, 128); x.lineTo(56, 64); x.fill();
      x.beginPath(); x.moveTo(0, 64); x.lineTo(64, 56); x.lineTo(128, 64); x.lineTo(64, 72); x.fill();
    } else {
      const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      if (name === 'puff') { g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.55, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
      else { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    }
  }, false);
  return PA.cache.spr[name] = t;
};

/* ---------------- Ses motoru (Web Audio) ---------------- */
PA.audio = (() => {
  let ctx = null, master = null, nbuf = null, vol = .75, muted = false;
  const init = () => {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = muted ? 0 : vol;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    nbuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  const noise = (dur, f0, g, type = 'lowpass', q = 1, f1 = f0, d = 0, attack = 0) => {
    init(); const t = ctx.currentTime + d;
    const s = ctx.createBufferSource(); s.buffer = nbuf;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t); if (f1 !== f0) fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const ga = ctx.createGain(); g = Math.max(.0004, g);
    if (attack) { ga.gain.setValueAtTime(.0004, t); ga.gain.exponentialRampToValueAtTime(g, t + attack); } else ga.gain.setValueAtTime(g, t);
    ga.gain.exponentialRampToValueAtTime(.0004, t + dur);
    s.connect(fl); fl.connect(ga); ga.connect(master);
    s.start(t, Math.random() * .5); s.stop(t + dur + .05);
  };
  const tone = (f0, f1, dur, g, type = 'sine', d = 0, attack = .004) => {
    init(); const t = ctx.currentTime + d;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const ga = ctx.createGain(); g = Math.max(.0004, g);
    ga.gain.setValueAtTime(.0004, t); ga.gain.exponentialRampToValueAtTime(g, t + attack); ga.gain.exponentialRampToValueAtTime(.0004, t + dur);
    o.connect(ga); ga.connect(master); o.start(t); o.stop(t + dur + .05);
  };
  const arp = (notes, step, dur, g, type = 'triangle') => notes.forEach((f, i) => tone(f, f, dur, g, type, i * step));

  // [gövde süresi, alçak geçiren frekans, kazanç]  sınıfa göre
  const CLS = { pistol: [.12, 2800, .4], smg: [.09, 3200, .3], shotgun: [.3, 1300, .85], rifle: [.16, 2000, .55], sniper: [.5, 800, .95], mg: [.12, 2200, .5] };
  const TUNE = { shorty: 1.1, vandal: 1.12, sheriff: 1.25, bulldog: .95, judge: 1.05, odin: 1.15, ghost: .9 };

  const SFX = {
    jett_Q: v => { noise(.45, 400, .35 * v, 'bandpass', 1.5, 2600); tone(300, 900, .35, .15 * v, 'sine'); },
    jett_E: v => { noise(.28, 2400, .4 * v, 'bandpass', 1, 600); },
    jett_C: v => { tone(160, 70, .25, .35 * v, 'sine'); },
    jett_X: v => { tone(3000, 4600, .25, .25 * v, 'triangle'); noise(.3, 5000, .3 * v, 'highpass'); tone(1800, 2600, .4, .15 * v, 'sine', .08); },
    phoenix_Q: v => { tone(1900, 900, .5, .2 * v, 'sine'); },
    phoenix_E: v => { tone(200, 90, .2, .3 * v, 'square'); },
    phoenix_C: v => { noise(.9, 500, .5 * v, 'lowpass', 1, 1600, 0, .25); noise(.9, 3000, .18 * v, 'highpass', 1, 1500, .05); },
    phoenix_X: v => arp([523, 659, 784, 1047], .08, .35, .18 * v, 'triangle'),
    reyna_Q: v => { tone(180, 360, .6, .3 * v, 'sine'); tone(540, 720, .5, .12 * v, 'triangle', .1); },
    reyna_E: v => { noise(.5, 3000, .3 * v, 'bandpass', 2, 500); tone(900, 200, .5, .15 * v, 'sawtooth'); },
    reyna_C: v => { tone(1400, 2200, .3, .18 * v, 'sawtooth'); },
    reyna_X: v => { tone(110, 110, 1, .3 * v, 'sawtooth'); tone(165, 165, 1, .18 * v, 'sawtooth'); noise(1, 300, .3 * v, 'lowpass', 1, 1200, 0, .5); },
    sage_Q: v => { tone(500, 200, .3, .2 * v, 'sine'); noise(.3, 700, .2 * v, 'bandpass', 4, 300); },
    sage_E: v => arp([660, 880, 1320], .07, .4, .17 * v, 'sine'),
    sage_C: v => { arp([1568, 1976, 2349, 2637], .05, .5, .12 * v, 'triangle'); noise(.4, 5500, .15 * v, 'highpass'); },
    sage_X: v => arp([392, 494, 587, 784, 988], .15, .8, .15 * v, 'sine'),
    clove_Q: v => { tone(300, 120, .2, .2 * v, 'sine'); tone(500, 800, .15, .1 * v, 'triangle', .05); },
    clove_E: v => { noise(.4, 900, .3 * v, 'lowpass', 1, 400); },
    clove_C: v => { tone(300, 900, .3, .25 * v, 'sine'); },
    clove_X: v => { noise(.8, 200, .5 * v, 'lowpass', 1, 60); arp([262, 330, 392], .1, .6, .15 * v, 'triangle'); },
    r_smoke: v => { noise(.7, 700, .35 * v, 'lowpass', 1, 300); tone(120, 60, .3, .3 * v, 'sine'); },
    r_flash: v => { noise(.18, 4500, .55 * v, 'highpass'); tone(3200, 3200, .9, .18 * v, 'sine', .02); },
    r_fire: v => { tone(150, 60, .3, .35 * v, 'sine'); noise(1.2, 1400, .4 * v, 'lowpass', 1, 600, 0, .08); },
    r_slow: v => { tone(300, 60, .5, .25 * v, 'sine'); noise(.5, 500, .18 * v, 'bandpass', 3, 200); },
    r_leer: v => { tone(1800, 600, .3, .2 * v, 'square'); noise(.2, 3500, .15 * v, 'highpass'); },
    r_meddle: v => { tone(200, 40, .5, .45 * v, 'sine'); noise(.5, 900, .4 * v, 'lowpass', 1, 200); tone(700, 300, .35, .12 * v, 'triangle', .05); },
    r_ruse: v => { noise(.6, 700, .35 * v, 'lowpass', 1, 250); },
    r_barrier: v => { arp([1319, 1760, 2093], .04, .45, .12 * v, 'triangle'); },
  };

  const api = {
    init,
    setVolume(v) { vol = Math.max(0, Math.min(1, +v || 0)); if (master) master.gain.value = muted ? 0 : vol; },
    setMuted(m) { muted = !!m; if (master) master.gain.value = muted ? 0 : vol; },
    getVolume() { return vol; },
    kill() { tone(1200, 1900, .12, .3, 'triangle'); tone(1800, 2600, .16, .22, 'triangle', .07); },
    shot(id, v = 1) {
      const w = WEAPONS[id] || WEAPONS.classic, c = CLS[w.cls];
      if (w.cls === 'melee') return noise(.14, 1500, .28 * v, 'bandpass', 1, 3200);
      if (w.cls === 'blade') { noise(.18, 2500, .25 * v, 'bandpass', 2, 6000); return tone(4200, 5200, .12, .15 * v, 'triangle'); }
      const k = (TUNE[id] || 1) * v, sil = w.silenced ? .45 : 1;
      noise(c[0], c[1] * (w.silenced ? .5 : 1), c[2] * k * sil);
      tone(w.cls === 'sniper' ? 120 : 190, 40, c[0], c[2] * .6 * k * sil, 'square');
      if (!w.silenced) noise(.04, 6500, c[2] * .5 * k, 'highpass');
      if (w.cls === 'shotgun') { noise(.35, 600, .5 * k, 'lowpass', 1, 200, .02); tone(90, 30, .3, .4 * k, 'sine'); }
      if (w.cls === 'sniper') noise(.9, 500, .35 * k, 'lowpass', 1, 150, .12);
      if (w.cls === 'mg') tone(80, 40, .1, .3 * k, 'sine');
    },
    click() { tone(900, 500, .04, .2, 'square'); },
    deny() { tone(180, 120, .18, .25, 'sawtooth'); },
    equip(cls) { noise(.06, 2500, .2, 'highpass'); tone(cls === 'melee' ? 1400 : 500, 300, .06, .12, 'square', .04); },
    reload(cls) {
      noise(.08, 4000, .3, 'highpass'); tone(300, 150, .1, .25, 'square', .35);
      noise(.1, 3000, .4, 'highpass', 1, 3000, .7); if (cls === 'shotgun') tone(200, 100, .08, .3, 'square', 1.1);
    },
    step(v = 1) { noise(.06, 400, .14 * v); },
    land() { noise(.12, 300, .22); },
    head() { tone(2200, 1800, .35, .3, 'triangle'); tone(3300, 2900, .35, .2, 'triangle'); },
    hit() { tone(500, 300, .08, .25, 'square'); },
    hurt() { tone(220, 110, .15, .3, 'sawtooth'); noise(.1, 800, .3); },
    buy() { tone(600, 900, .1, .25, 'triangle'); tone(900, 1300, .12, .25, 'triangle', .09); },
    plantStart() { tone(700, 700, .08, .2, 'square'); },
    plant() { tone(400, 200, .3, .4, 'square'); tone(600, 300, .3, .4, 'square', .2); noise(.2, 2000, .3, 'highpass'); },
    beep(u = 0) { tone(1800 + u * 600, 1800 + u * 600, .07, .28, 'square'); },
    defuseTick() { tone(1200, 1500, .06, .15, 'square'); },
    defused() { arp([880, 1175, 1760], .08, .3, .25, 'triangle'); },
    explode() { noise(1.4, 500, 1.1, 'lowpass', 1, 80); tone(90, 20, 1, .9, 'sawtooth'); noise(.4, 3000, .6, 'highpass', 1, 800); },
    roundStart() { tone(220, 330, .4, .3, 'sawtooth'); tone(330, 440, .4, .3, 'sawtooth', .25); },
    win() { arp([523, 659, 784, 1047], .12, .5, .22, 'triangle'); },
    lose() { arp([392, 330, 262, 196], .15, .5, .22, 'triangle'); },
    ability(aid, v = 1) { (SFX[aid] || SFX.jett_C)(v); },
    resolve(type, v = 1) { (SFX['r_' + type] || SFX.r_smoke)(v); },
    heal() { arp([660, 880, 1100], .06, .3, .16, 'sine'); }
  };
  return api;
})();
