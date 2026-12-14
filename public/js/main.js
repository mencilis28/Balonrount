(() => {
const $ = id => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hide', !v);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const animSt = (st, pitch) => ({ speed: st === 'walk' ? 4.5 : 0, dead: st === 'dead', pitch: pitch || 0 });

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
MapGen.setupEnvironment(scene);                                // gökyüzü rengi + uzaklık sisi (harita dışı boşluğu gizler)
const cam = new THREE.PerspectiveCamera(75, 1, .05, 300);
cam.rotation.order = 'YXZ';
scene.add(cam);
const muzzleLight = new THREE.PointLight(0xffc266, 0, 14);   // sabit tek ışık: şarj/derleme maliyeti yok
muzzleLight.position.set(.25, -.1, -.9); cam.add(muzzleLight);
let muzzleT = 0, recoilAcc = 0, fovT = 75, fovBase = 75, dmgPool = 0;
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

MapGen.build(scene);
SPIKE.init(scene);

// Ascent GLB (Draco) haritasını yükle; bitene kadar yükleme ekranı. Hata olursa düz zeminli yedek harita.
function onMapReady() {
  Minimap.init($('mm'));
  const el = $('mapLoad'); if (el) el.classList.add('hide');
  if (MapGen.failed) { const e = $('err'); if (e) e.textContent = 'Harita yüklenemedi (' + MapGen.failed + ') — düz zeminli yedek harita kullanılıyor.'; }
}
MapGen.load(t => { const m = $('mapMsg'); if (m) m.textContent = t; })
  .then(onMapReady)
  .catch(err => { console.error('[Ascent] yükleme hatası:', err); MapGen.buildFallback(err && err.message ? err.message : String(err)); onMapReady(); });

// Gökyüzü kubbesi: tek çizim çağrısı; güneş diski gerçek yönlü ışıkla aynı yönde
const sky = (() => {
  const W = 1024, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#2c74cc'); gr.addColorStop(.30, '#5aa7ec'); gr.addColorStop(.46, '#a9d8ff'); gr.addColorStop(.5, '#bfe6ff'); gr.addColorStop(.52, '#a8dcff'); gr.addColorStop(1, '#a8dcff');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;   // sabit tohum: her açılışta aynı bulutlar
  for (let i = 0; i < 26; i++) {                                                      // yumuşak bulut kümeleri (üst yarıda)
    const cx = rnd() * W, cy = 70 + rnd() * 140, n = 5 + (rnd() * 5 | 0);
    for (let j = 0; j < n; j++) {
      const x = cx + (rnd() - .5) * 90, y = cy + (rnd() - .5) * 14, rad = 18 + rnd() * 30, b = g.createRadialGradient(x, y, 0, x, y, rad);
      b.addColorStop(0, 'rgba(255,255,255,.55)'); b.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = b; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
  const d = MapGen.sunDir.clone();
  const sx = ((Math.atan2(d.z, -d.x) / (Math.PI * 2)) + 1) % 1 * W, sy = Math.acos(d.y) / Math.PI * H;
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 90);
  glow.addColorStop(0, 'rgba(255,255,235,1)'); glow.addColorStop(.12, 'rgba(255,248,210,.9)'); glow.addColorStop(.3, 'rgba(255,240,190,.28)'); glow.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = glow; g.fillRect(sx - 90, sy - 90, 180, 180);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.BackSide, fog: false, depthWrite: false }));
  mesh.renderOrder = -10; mesh.frustumCulled = false; mesh.raycast = () => {};
  scene.add(mesh); return mesh;
})();

/* =====================================================================
   GRAFİK AYARLARI — CFG.gfx tek kaynak. Her değişiklik anında sahneye uygulanır ve localStorage'a yazılır.
   res: çözünürlük ölçeği (% cihaz piksel oranı) · dist: render mesafesi (kamera far + sis) · shadow: 0/1/2
   lights: dinamik ışıklar (namlu ateşi, Spike) · fx: kıvılcım/kurşun izi/iz çizgisi · fov / fpsCap: bağımsız
   ===================================================================== */
const GFX_PRESETS = {
  low:  { res: 70,  dist: 140, shadow: 0, lights: false, fx: false },
  med:  { res: 100, dist: 220, shadow: 1, lights: true,  fx: true  },
  high: { res: 125, dist: 300, shadow: 2, lights: true,  fx: true  }
};
const GFX_KEYS = ['res', 'dist', 'shadow', 'lights', 'fx'];          // preset'in kapsadığı alanlar
const SHADOW_MAP = [0, 1024, 2048];
const gfxDefaults = q => Object.assign({}, GFX_PRESETS[GFX_PRESETS[q] ? q : 'med'], { fov: 75, fpsCap: 0 });
const matchPreset = g => Object.keys(GFX_PRESETS).find(k => GFX_KEYS.every(f => GFX_PRESETS[k][f] === g[f])) || 'custom';
let gfxApplied = { shadow: null, lights: null, fx: null };

function sanitizeGfx() {                                              // eski kayıtlar ({quality}) ve bozuk değerler için
  const g = Object.assign(gfxDefaults(CFG.quality), CFG.gfx && typeof CFG.gfx === 'object' ? CFG.gfx : {});
  const n = (v, lo, hi, d) => Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d;
  g.res = n(g.res, 50, 150, 100); g.dist = n(g.dist, 100, 300, 300); g.fov = n(g.fov, 60, 110, 75);
  g.shadow = [0, 1, 2].includes(+g.shadow) ? +g.shadow : 1;
  g.lights = !!g.lights; g.fx = !!g.fx;
  g.fpsCap = [0, 30, 60, 144].includes(+g.fpsCap) ? +g.fpsCap : 0;
  CFG.gfx = g; CFG.quality = matchPreset(g);
}

function syncGfxUI() {
  const g = CFG.gfx;
  $('rRes').value = g.res; $('vRes').textContent = g.res + '%';
  $('rDist').value = g.dist; $('vDist').textContent = g.dist + ' m';
  $('rFov').value = g.fov; $('vFov').textContent = g.fov + '°';
  $('cLights').checked = g.lights; $('cFx').checked = g.fx;
  document.querySelectorAll('.qbtn').forEach(b => b.classList.toggle('on', b.dataset.q === CFG.quality));
  document.querySelectorAll('.sbtn').forEach(b => b.classList.toggle('on', +b.dataset.s === g.shadow));
  document.querySelectorAll('.fbtn').forEach(b => b.classList.toggle('on', +b.dataset.f === g.fpsCap));
}

function applyGfx() {
  const g = CFG.gfx;
  CFG.quality = matchPreset(g);
  // 1) çözünürlük ölçeği: piksel oranı = cihaz oranı × ölçek (0.5–2 aralığına kırpılır)
  renderer.setPixelRatio(Math.max(.5, Math.min(2, (window.devicePixelRatio || 1) * g.res / 100)));
  resize();
  // 2) gölgeler (kapalı / düşük: 1024 sert / yüksek: 2048 yumuşak)
  const sun = MapGen.sun;
  renderer.shadowMap.enabled = g.shadow > 0;
  renderer.shadowMap.type = g.shadow === 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  if (sun) {
    sun.castShadow = g.shadow > 0;
    const ms = SHADOW_MAP[g.shadow] || 1024;
    if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  }
  // 3) dinamik ışıklar: görünmez ışık sahnenin ışık sayısından düşer (shader daha ucuz derlenir)
  muzzleLight.visible = g.lights;
  SPIKE.setLights(g.lights);
  // 4) render mesafesi: kamera far + sis + gökyüzü kubbesi birlikte ölçeklenir (kubbe far'ın içinde kalmalı)
  cam.far = g.dist; cam.updateProjectionMatrix();
  scene.fog.near = g.dist * .15; scene.fog.far = g.dist * .52;
  sky.scale.setScalar(Math.min(1, g.dist * .92 / 250));
  // 5) FOV (nişan almıyorken hedef FOV'u değiştir)
  if (fovT === fovBase) fovT = g.fov;
  fovBase = g.fov;
  // 6) efektler kapanınca mevcut kurşun izi / kıvılcımlar temizlenir
  if (gfxApplied.fx === true && !g.fx) clearFx();
  // 7) materyaller yalnızca gölge/ışık durumu gerçekten değiştiyse yeniden derlenir (her tıklamada değil)
  if (gfxApplied.shadow !== g.shadow || gfxApplied.lights !== g.lights) {
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  gfxApplied = { shadow: g.shadow, lights: g.lights, fx: g.fx };
  syncGfxUI();
}

let mode = 'off';
let playing = false, locked = false, buyOpen = false, escOpen = false, skipLockEsc = false;
let phase = 'live', timer = 105, round = 1, scores = { A: 0, B: 0 };
let myTeam = 'A', myId = null, gameOver = false;

let errCount = 0;
function reportErr(e) {                                           // hata ekranda görünür; konsola da yazılır
  console.error(e);
  if (errCount++ > 4) return;
  const b = document.getElementById('errBanner') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'errBanner' });
  b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99;background:#7a0010;color:#fff;font:12px monospace;padding:6px 10px;white-space:pre-wrap;max-height:30vh;overflow:auto;pointer-events:none';
  b.textContent += (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : String(e)) + '\n';
}

const CFG = {
  sens: .0022,
  chLen: 8,
  chThick: 2,
  chGap: 6,
  chColor: '#00ff00',
  chDot: false,
  chDyn: true,
  quality: 'med', gfx: null, fps: false, vol: .75, mute: false, botsShoot: true, botLvl: 1
};
const BOT_LVL = [{ n: 'KOLAY', dmg: .6, acc: .65, cd: 1.4, react: 1.5 }, { n: 'NORMAL', dmg: 1, acc: 1, cd: 1, react: 1 }, { n: 'ZOR', dmg: 1.4, acc: 1.35, cd: .7, react: .5 }];
const botLvl = () => BOT_LVL[CFG.botLvl] || BOT_LVL[1];
try { Object.assign(CFG, JSON.parse(localStorage.getItem('br_cfg') || '{}')); } catch (e) { /* depolama kapalı olabilir */ }
sanitizeGfx();
PA.audio.setVolume(CFG.vol); PA.audio.setMuted(CFG.mute);
function saveCFG() { try { CFG.vol = PA.audio.getVolume(); localStorage.setItem('br_cfg', JSON.stringify(CFG)); } catch (e) {} }
let saveT = 0;
const saveSoon = () => { clearTimeout(saveT); saveT = setTimeout(saveCFG, 250); };      // kaydırıcı sürüklenirken yazmayı seyrelt
addEventListener('pagehide', saveCFG);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveCFG(); });

function applyCrosshair() {
  const ch = $('ch');
  if (!ch) return;
  ch.style.setProperty('--ch-len', CFG.chLen + 'px');
  ch.style.setProperty('--ch-thick', CFG.chThick + 'px');
  ch.style.setProperty('--ch-col', CFG.chColor);
  ch.classList.toggle('dot', !!CFG.chDot);
}

/* ---------------- FPS sayacı ----------------
   Oyun durumundan bağımsız: her karede (menü/lobi dahil) render'dan SONRA sayılır, 500 ms'de bir ortalama alınır.
   Kapalıyken de ölçülür; açıldığı an güncel değeri gösterir (eski ortalama/bayat sayı yok). F3 ile aç/kapa. */
const FPS = {
  n: 0, t0: performance.now(), last: 0, worst: 0, val: 0, ms: 0, low: 0, slow: 0,
  tick(now) {
    this.n++;
    if (this.last) this.worst = Math.max(this.worst, now - this.last);
    this.last = now;
    const span = now - this.t0;
    if (span < 500) return;
    this.val = this.n * 1000 / span; this.ms = span / this.n; this.low = this.worst ? 1000 / this.worst : this.val;
    this.n = 0; this.t0 = now; this.worst = 0;
    if (typeof playing !== 'undefined' && playing && this.val < 28) {                 // otomatik kalite düşürme (3 sn üst üste)
      if (++this.slow >= 6 && CFG.quality !== 'low') {
        Object.assign(CFG.gfx, GFX_PRESETS[CFG.quality === 'high' ? 'med' : 'low']); applyGfx(); saveCFG(); this.slow = 0;
        if (typeof feed === 'function') feed('FPS düşük: grafik kalitesi düşürüldü');
      }
    } else this.slow = 0;
    if (CFG.fps) this.draw();
  },
  draw() {
    const el = $('fps'), i = renderer.info, v = this.val;
    el.style.setProperty('--fc', v >= 55 ? '#4fe08a' : v >= 30 ? '#ffd23f' : '#ff4655');
    el.innerHTML = `<b>${Math.round(v)}</b> FPS <small>${this.ms.toFixed(1)} ms · min ${Math.round(this.low)}</small>\n` +
      `<small>${i.render.calls} çizim · ${(i.render.triangles / 1000).toFixed(0)}k üçgen · ${i.memory.geometries} geo` +
      `${mode !== 'off' && pingMs != null ? ' · ' + pingMs + ' ms ping' : ''}</small>`;
  }
};
function setFps(on) {
  CFG.fps = !!on; show('fps', CFG.fps);
  const c = $('cFps'); if (c) c.checked = CFG.fps;
  if (CFG.fps) FPS.draw();
  saveCFG();
}
addEventListener('keydown', e => { if (e.code === 'F3') { e.preventDefault(); setFps(!CFG.fps); } });

function syncSettings() {
  $('rSens').value = (CFG.sens * 1000).toFixed(2);
  $('vSens').textContent = (CFG.sens * 1000).toFixed(2);
  $('rLen').value = CFG.chLen;
  $('vLen').textContent = CFG.chLen + 'px';
  $('rThick').value = CFG.chThick;
  $('vThick').textContent = CFG.chThick + 'px';
  $('rGap').value = CFG.chGap;
  $('vGap').textContent = CFG.chGap + 'px';
  $('cColor').value = CFG.chColor;
  $('cDot').checked = !!CFG.chDot;
  $('cDyn').checked = !!CFG.chDyn;
  $('cBots').checked = !!CFG.botsShoot; $('cMute').checked = !!CFG.mute; $('cFps').checked = !!CFG.fps; show('fps', !!CFG.fps);
  syncGfxUI();
  $('rVol').value = Math.round(PA.audio.getVolume() * 100);
  $('vVol').textContent = Math.round(PA.audio.getVolume() * 100) + '%';
  applyCrosshair();
}

function syncBotLvl() { document.querySelectorAll('.bbtn').forEach(b => b.classList.toggle('on', +b.dataset.l === CFG.botLvl)); }
function initEscMenu() {
  const setG = (k, v) => { CFG.gfx[k] = v; applyGfx(); saveCFG(); };           // anında uygula + kalıcı yaz
  document.querySelectorAll('.qbtn').forEach(b => { b.onclick = () => { Object.assign(CFG.gfx, GFX_PRESETS[b.dataset.q]); applyGfx(); saveCFG(); }; });
  document.querySelectorAll('.sbtn').forEach(b => { b.onclick = () => setG('shadow', +b.dataset.s); });
  document.querySelectorAll('.fbtn').forEach(b => { b.onclick = () => setG('fpsCap', +b.dataset.f); });
  $('rRes').oninput = e => { CFG.gfx.res = +e.target.value; applyGfx(); saveSoon(); };
  $('rDist').oninput = e => { CFG.gfx.dist = +e.target.value; applyGfx(); saveSoon(); };
  $('rFov').oninput = e => { CFG.gfx.fov = +e.target.value; applyGfx(); saveSoon(); };
  document.querySelectorAll('.bbtn').forEach(b => { b.onclick = () => { CFG.botLvl = +b.dataset.l; syncBotLvl(); saveCFG(); }; });
  syncBotLvl();
  $('cBots').onchange = e => { CFG.botsShoot = e.target.checked; saveCFG(); };
  $('cLights').onchange = e => setG('lights', e.target.checked);
  $('cFx').onchange = e => setG('fx', e.target.checked);
  $('cFps').onchange = e => setFps(e.target.checked);
  $('rVol').oninput = e => { PA.audio.setVolume(+e.target.value / 100); CFG.vol = +e.target.value / 100; $('vVol').textContent = e.target.value + '%'; saveSoon(); };
  $('cMute').onchange = e => { CFG.mute = e.target.checked; PA.audio.setMuted(CFG.mute); saveCFG(); };
  $('rSens').oninput = e => {
    const v = +e.target.value;
    CFG.sens = v / 1000;
    $('vSens').textContent = v.toFixed(2);
    saveSoon();
  };
  $('rLen').oninput = e => {
    CFG.chLen = +e.target.value;
    $('vLen').textContent = CFG.chLen + 'px';
    applyCrosshair(); saveSoon();
  };
  $('rThick').oninput = e => {
    CFG.chThick = +e.target.value;
    $('vThick').textContent = CFG.chThick + 'px';
    applyCrosshair(); saveSoon();
  };
  $('rGap').oninput = e => {
    CFG.chGap = +e.target.value;
    $('vGap').textContent = CFG.chGap + 'px';
    saveSoon();
  };
  $('cColor').oninput = e => {
    CFG.chColor = e.target.value;
    applyCrosshair(); saveSoon();
  };
  $('cDot').onchange = e => {
    CFG.chDot = e.target.checked;
    applyCrosshair(); saveCFG();
  };
  $('cDyn').onchange = e => {
    CFG.chDyn = e.target.checked;
    saveCFG();
  };
  $('bResetSet').onclick = () => {
    CFG.sens = .0022; CFG.chLen = 8; CFG.chThick = 2; CFG.chGap = 6;
    CFG.chColor = '#00ff00'; CFG.chDot = false; CFG.chDyn = true;
    PA.audio.setVolume(.75); PA.audio.setMuted(false); CFG.mute = false; CFG.fps = false;
    CFG.gfx = gfxDefaults('med'); applyGfx();
    syncSettings(); saveCFG();
  };
  $('bSettings').onclick = () => {
    show('escMain', false);
    show('escSettings', true);
  };
  $('bBackEsc').onclick = () => {
    show('escSettings', false);
    show('escMain', true);
  };
  $('bResume').onclick = () => closeEsc(true);
  $('bExit').onclick = () => exitToMenu();
}
initEscMenu();
syncSettings();
applyGfx();
cam.fov = fovT; cam.updateProjectionMatrix();

function openEsc() {
  if (!playing || buyOpen || gameOver || escOpen) return;
  escOpen = true;
  mouseDown = false;
  cancelPlantOrDefuse();
  show('escSettings', false);
  show('escMain', true);
  show('escMenu', true);
  if (document.pointerLockElement === $('c')) {
    skipLockEsc = true;
    document.exitPointerLock();
  }
}

function closeEsc(lock = true) {
  if (!escOpen) return;
  escOpen = false;
  show('escMenu', false);
  if (lock && playing && !buyOpen && !gameOver) {
    $('c').requestPointerLock();
  }
}

function resetOnlineState() {                                  // çevrimiçi oturum bilgisini sıfırla (menüye dönüş)
  mode = 'off'; myId = null; window._pl = null;
  round = 1; scores = { A: 0, B: 0 }; phase = 'live';
  spikeSt.carrier = null; spikeSt.drop = null; P.hasSpike = false;
  SPIKE.reset(); remoteProg = null; plantState.active = false;
  $('lerr').textContent = ''; $('err').textContent = '';
}

function exitToMenu() {
  const wasOnline = mode === 'on';
  escOpen = false;
  playing = false;
  buyOpen = false;
  gameOver = false;
  mouseDown = false;
  reloading = 0;
  cancelPlantOrDefuse();
  clearAbilityFx();
  Object.keys(remotes).forEach(removeRemote);
  bots.forEach(b => {
    b.g.userData.hitboxes.forEach(o => {
      const i = targets.indexOf(o);
      if (i >= 0) targets.splice(i, 1);
    });
    scene.remove(b.g);
  });
  bots.length = 0;
  if (document.pointerLockElement === $('c')) {
    skipLockEsc = true;
    document.exitPointerLock();
  }
  show('escMenu', false);
  show('buy', false);
  show('board', false);
  show('hud', false);
  show('end', false);
  show('lobby', false);
  show('pwModal', false);
  if (wasOnline) Net.emit('leave');                           // sunucuda odadan çık: liste/oda sayısı doğru kalsın
  resetOnlineState();
  show('menu', true);
}

const P = {
  pos: new THREE.Vector3(0, 0, 18),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, hp: 100, alive: true, ground: true,
  credits: 800, primary: null, side: 'classic', cur: 'side', ammo: {},
  k: 0, d: 0, scoped: false, armor: 0, idx: 0, nde: false, speedT: 0, speedMult: 1, dash: null, bladeT: 0, ribT: 0, empT: 0,
  agent: 'jett', ultCharge: 0, hasSpike: false
};
const spikeSt = { carrier: null, drop: null };          // sunucudan gelen (yalnızca takım A): taşıyıcı id / yere düşen konum

const keys = {};
let mouseDown = false, lastShot = 0, reloading = 0, stepT = 0, kick = 0;
const targets = [], bots = [], remotes = {}, fx = [];

const ammoFor = id => P.ammo[id] || (P.ammo[id] = { mag: WEAPONS[id].mag, res: WEAPONS[id].res });

function give(id) {
  const w = WEAPONS[id];
  if (w.cat === 'Tabancalar') P.side = id;
  else if (!w.melee) P.primary = id;
  P.ammo[id] = { mag: w.mag, res: w.res };
  equip(id);
}

let vm = null;
function equip(id) {
  const slot = id === 'blade' ? 'blade' : id === 'spike' ? 'spike' : WEAPONS[id].melee ? 'knife' : (id === P.side ? 'side' : 'primary');
  P.cur = slot;
  if (id !== 'spike') cancelPlant();                         // Spike'tan başka eşyaya geçmek kurulumu iptal eder
  if (vm) { if (vm.userData.dispose) vm.userData.dispose(); cam.remove(vm); }
  vm = PA.buildWeaponModel(id);
  vm.position.set(.25, -.22, -.5);
  if (id === 'spike' && vm.userData.dev) {                   // Spike: dik tutulan cihaz, çekirdek görünsün diye hafif eğik
    const d = vm.userData.dev; d.rotation.set(.45, .55, 0); d.position.set(-.04, -.16, -.12);
  }
  cam.add(vm);
  P.wid = id;
  reloading = 0;
  scope(false);
}
const curId = () => P.cur === 'blade' ? 'blade' : P.cur === 'spike' ? 'spike' : P.cur === 'knife' ? 'knife' : (P.cur === 'side' ? P.side : P.primary);

function scope(on) {
  const w = WEAPONS[P.wid];
  P.scoped = on;
  show('scope', on && w.scope);
  vm.visible = !(on && w.scope);
  fovT = on ? (w.scope ? 20 : 55) : fovBase;                      // döngüde yumuşak geçiş
}

function addRemote(p) {
  const g = PA.buildAgent(p.agent || 'jett', p.team);
  g.userData.hitboxes = [];
  g.traverse(o => {
    if (o.isMesh) {
      o.userData.mult = o.userData.part === 'head' ? 3 : o.userData.part === 'leg' ? .8 : 1;
      o.userData.root = g;
      o.userData.owner = p.id;
      g.userData.hitboxes.push(o);
      targets.push(o);
    }
  });
  PA.setCharWeapon(g, 'classic');      // silah hitbox'a dahil edilmez (traverse'den sonra eklenir)
  g.position.set(p.x || 0, 0, p.z || 0);
  scene.add(g);
  remotes[p.id] = { g, team: p.team, tp: new THREE.Vector3(), yaw: 0, pitch: 0, alive: true, init: false, hp: 100 };
}

function removeRemote(id) {
  const r = remotes[id];
  if (!r) return;
  r.g.userData.hitboxes.forEach(o => {
    const i = targets.indexOf(o);
    if (i >= 0) targets.splice(i, 1);
  });
  scene.remove(r.g);
  delete remotes[id];
}

function makeBots() {
  MapGen.botSpots().forEach(({ x, y, z, m }, i) => {
    const g = PA.buildAgent('bot', 'bot');
    g.userData.hitboxes = [];
    g.traverse(o => {
      if (o.isMesh) {
        o.userData.mult = o.userData.part === 'head' ? 3 : o.userData.part === 'leg' ? .8 : 1;
        o.userData.root = g;
        o.userData.owner = { bot: true, ref: null };
        g.userData.hitboxes.push(o);
        targets.push(o);
      }
    });
    PA.setCharWeapon(g, 'vandal');
    const b = { bot: true, g, hp: 100, x, y, z, moves: m, ph: i * 2, dead: 0 };
    g.userData.hitboxes.forEach(o => o.userData.owner.ref = b);
    g.position.set(x, y, z);
    scene.add(g);
    bots.push(b);
  });
}

function updBots(t, dt) {
  bots.forEach(b => {
    if (b.dead && performance.now() > b.dead) {
      b.dead = 0; b.hp = 100;
      b.g.visible = true;
      b.g.rotation.z = 0;
      b.g.position.y = b.y;
    }
    const dx = b.moves ? Math.sin(t + b.ph) * 4 : 0;
    let sx = 0, sz = 0;                                            // oyuncuyu görünce yanal kaçınma (strafe)
    if (b.alert && !b.dead && b.moves) { const k = Math.sin(t * 2.2 + b.ph * 3) * 1.6; sx = Math.cos(b.g.rotation.y) * k; sz = -Math.sin(b.g.rotation.y) * k; }
    b.g.position.set(b.x + dx + sx, b.g.position.y, b.z + sz);
    const dist = Math.hypot(b.g.position.x - P.pos.x, b.g.position.z - P.pos.z);
    if (!b.dead && dist < 60) {                                    // oyuncuya doğru yumuşakça dön (uzaktakilerle aynı yaw kuralı)
      let da = Math.atan2(-(P.pos.x - b.g.position.x), -(P.pos.z - b.g.position.z)) - b.g.rotation.y;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      b.g.rotation.y += da * Math.min(1, dt * 6);
    }
    if (!b.dead && P.alive && dist < 45) { if (!b.alert) { b.alert = 1; b.react = performance.now() + (350 + Math.random() * 350) * botLvl().react; } } else b.alert = 0;   // reaksiyon süresi
    if (b.alert && performance.now() < b.react) { PA.animateAgent(b.g, dt, animSt('idle')); return; }
    if (CFG.botsShoot && !b.dead && P.alive && dist < 45 && (b.cd = (b.cd === undefined ? 1 + Math.random() * 1.5 : b.cd) - dt) <= 0) botShoot(b, dist);
    PA.animateAgent(b.g, dt, animSt(b.dead ? 'dead' : (b.moves && dist > 3 ? 'walk' : 'idle')));
  });
}

const botRay = new THREE.Raycaster(), _bf = new THREE.Vector3(), _bt = new THREE.Vector3();
function botShoot(b, dist) {                                       // pratik botu: görüş hattı varsa mesafeye bağlı isabetle ateş eder
  b.cd = (.7 + Math.random() * .8) * botLvl().cd;
  _bf.set(b.g.position.x, b.g.position.y + 1.5, b.g.position.z); _bt.set(P.pos.x, P.pos.y + 1.2, P.pos.z);
  const dir = _bt.clone().sub(_bf), len = dir.length(); dir.normalize();
  botRay.set(_bf, dir); botRay.far = len;
  const wall = MapGen.cast(botRay);                                // Ascent: TriGrid + dinamik mesh'ler
  if (wall && wall.distance < len - .3) { b.cd = .25; return; }    // duvar arkası: ateş yok
  PA.audio.shot('vandal', Math.max(.15, 1 - dist / 45));
  tracer(_bf.clone(), _bt.clone());
  if (Math.random() > Math.min(.95, Math.max(.12, .62 - dist / 80) * botLvl().acc)) return;      // ıskaladı
  let dmg = 11 * botLvl().dmg;
  if (P.armor > 0) { const ab = Math.min(P.armor, dmg * .66); P.armor -= ab; dmg -= ab; }
  P.hp -= dmg; PA.audio.hurt(); flash(); hurtDirPos(b.g.position.x, b.g.position.z);
  if (P.hp <= 0) {
    P.hp = 0; P.alive = false; P.d++; mouseDown = false; $('msg').textContent = 'ÖLDÜN — 3 sn içinde yeniden doğuyorsun';
    setTimeout(() => { if (mode !== 'off') return; P.hp = 100; P.armor = 0; P.alive = true; spawn(); $('msg').textContent = ''; }, 3000);
  }
}

const feedEl = document.createElement('div');
feedEl.style.cssText = 'position:absolute;top:50px;right:15px;text-align:right;font-size:16px;text-shadow:0 0 4px #000';
$('hud').appendChild(feedEl);
function feed(t) {
  const d = document.createElement('div');
  d.textContent = t;
  feedEl.appendChild(d);
  setTimeout(() => d.remove(), 5000);
}

let dirT = 0;
function hurtDir(id) { const rr = remotes[id]; if (rr && rr.init) hurtDirPos(rr.g.position.x, rr.g.position.z); }
function hurtDirPos(x, z) {                                       // saldıranın dünyadaki yönü -> ekran dönüşü
  const rel = Math.atan2(-(x - P.pos.x), -(z - P.pos.z)) - P.yaw;
  const el = $('dirInd'); el.style.transition = 'none'; el.style.transform = `rotate(${-rel}rad)`; el.style.opacity = 1;
  clearTimeout(dirT); dirT = setTimeout(() => { el.style.transition = 'opacity .6s ease-out'; el.style.opacity = 0; }, 350);
}
function flash() {
  document.body.style.boxShadow = 'inset 0 0 90px #f00';
  setTimeout(() => document.body.style.boxShadow = '', 150);
}

function tracer(a, b) {
  if (!CFG.gfx.fx) return;
  const l = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([a, b]),
    new THREE.LineBasicMaterial({ color: 0xffdd88 })
  );
  scene.add(l);
  fx.push({ m: l, t: .06 });
}

function clearFx() {                                              // kurşun izi / kıvılcım / iz çizgilerini hemen kaldır
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    scene.remove(f.m);
    if (!f.shared) { if (f.m.geometry) f.m.geometry.dispose(); if (f.m.material) f.m.material.dispose(); }
    if (f.decal) decalCount--;
  }
  fx.length = 0;
}

// Yatay hareket: büyük adımlar tünellemeyi önlemek için bölünür; duvar çarpışması MapGen.wallBlocked (TriGrid)
function moveAxis(ax, d) {
  const n = Math.max(1, Math.ceil(Math.abs(d) / .2)), sd = d / n;
  for (let i = 0; i < n; i++) {
    const old = P.pos[ax]; P.pos[ax] += sd;
    if (MapGen.wallBlocked(P.pos)) { P.pos[ax] = old; break; }   // eksen ayrımı → duvar boyunca kayma
  }
}

function physics(dt) {
  let f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  let s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const w = WEAPONS[P.wid];
  const buyLock = (mode === 'on' && phase === 'buy');
  const sp = 6 * w.spd * (keys.ShiftLeft ? .45 : 1) * (P.speedT > 0 ? P.speedMult : 1) * (buyOpen || escOpen || !(P.alive || P.nde) || buyLock ? 0 : 1);
  const l = Math.hypot(f, s) || 1;
  f /= l; s /= l;
  const dx = (-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s) * sp * dt;
  const dz = (-Math.cos(P.yaw) * f - Math.sin(P.yaw) * s) * sp * dt;
  if (MapGen.ready && locked && !escOpen && (P.alive || P.nde)) { moveAxis('x', dx); moveAxis('z', dz); }
  P.moving = (f || s) && locked && !escOpen && P.alive;

  if (keys.Space && P.ground && locked && !escOpen && P.alive) { P.vel.y = 7; P.ground = false; }
  if (MapGen.ready) {
    // Dikey hareket: ayak+STEP'ten aşağı ışın → basılabilir zemin (merdiven/rampa/kasa/çatı)
    const g = MapGen.groundY(P.pos.x, P.pos.y + MapGen.STEP, P.pos.z, 90);
    if (P.vel.y <= 0 && P.ground && g != null && P.pos.y - g <= .6) { P.pos.y = g; P.vel.y = 0; }   // yere yapış (iniş eğimi/merdiven)
    else {
      P.vel.y -= 22 * dt;
      let ny = P.pos.y + P.vel.y * dt;
      if (P.vel.y > 0 && MapGen.ceilingHit(P.pos, P.vel.y * dt + .05)) { P.vel.y = 0; ny = P.pos.y; }   // tavana çarptı
      if (g != null && P.vel.y <= 0 && ny <= g) { P.pos.y = g; P.vel.y = 0; P.ground = true; }
      else { P.pos.y = ny; P.ground = false; }
    }
    MapGen.clampXZ(P.pos);
    if (P.pos.y < MapGen.killY) { spawn(); }                      // boşluğa düştü → spawn'a dön
  }

  if (P.moving && P.ground && !keys.ShiftLeft) {
    stepT -= dt;
    if (stepT <= 0) { PA.audio.step(); stepT = .4; }
  }

  if (P.dash && P.dash.t > 0) {
    P.dash.t -= dt;
    if (locked && !escOpen && P.alive) { moveAxis('x', P.dash.vx * dt); moveAxis('z', P.dash.vz * dt); }
  }
  if (P.speedT > 0) P.speedT -= dt;

  cam.position.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
  cam.rotation.set(P.pitch, P.yaw, 0);
}

const ray = new THREE.Raycaster();
const tmpV = new THREE.Vector3();

function spreadNow() {
  const w = WEAPONS[P.wid];
  let s = w.spread;
  if (P.moving && !keys.ShiftLeft) s += w.scope ? .12 : .025;
  if (keys.ShiftLeft) s *= .5;
  if (!P.ground) s += w.scope ? .2 : .05;
  if (P.scoped && !P.moving) s *= .3;
  return s;
}

function fire() {
  const id = curId(), w = WEAPONS[id], now = performance.now() / 1000;
  if (id === 'spike' || !P.alive || reloading || now - lastShot < w.rate / (P.empT > 0 ? 1.3 : 1) || buyOpen || escOpen) return;   // Spike ateş etmez
  if (mode === 'on' && phase !== 'live') return;
  const a = w.melee ? null : ammoFor(id);
  if (a && a.mag <= 0) { PA.audio.click(); lastShot = now; return; }
  lastShot = now;
  if (a && !(P.empT > 0)) a.mag--;            // Empress: sınırsız mermi
  PA.audio.shot(id);
  kick = w.melee ? .15 : .06 + w.rec * 2;
  const mf = vm.userData.mf;
  if (mf) { mf.visible = true; setTimeout(() => { mf.visible = false; }, 50); }
  if (!w.melee && !w.silenced) { muzzleLight.intensity = 2.6; muzzleT = .05; }

  if (mode === 'on') {
    cam.getWorldDirection(tmpV);
    Net.emit('shot', { w: id, x: cam.position.x, y: cam.position.y, z: cam.position.z, dx: tmpV.x, dy: tmpV.y, dz: tmpV.z });
  }
  const perTarget = Object.create(null);
  const sp = spreadNow();
  const live = targets.filter(o => o.userData.root && o.userData.root.visible);   // atış başına bir kez
  const muzzleW = w.melee ? null : cam.localToWorld(new THREE.Vector3(.25, -.14, -.9));
  let totDmg = 0, dmgPt = null, anyHead = false;
  for (let i = 0; i < (w.pellets || 1); i++) {
    ray.setFromCamera({ x: (Math.random() - .5) * sp * 2, y: (Math.random() - .5) * sp * 2 }, cam);
    ray.far = w.melee ? 2.2 : 200;
    const th = ray.intersectObjects(live, false)[0];
    const wh = MapGen.cast(ray);
    if (muzzleW && i < 3) {                                        // kendi mermi izimiz (namludan isabet noktasına)
      const hitPt = th && (!wh || th.distance < wh.distance) ? th.point : wh ? wh.point : ray.ray.at(80, new THREE.Vector3());
      tracer(muzzleW, hitPt);
    }

    if (th && (!wh || th.distance < wh.distance)) {
      const mult = th.object.userData.mult;
      const owner = th.object.userData.owner;
      const part = mult === 3 ? 'head' : mult === 1 ? 'body' : 'leg';
      if (mult === 3) PA.audio.head(); else PA.audio.hit();
      $('hit').style.opacity = 1; $('hit').style.borderColor = mult === 3 ? '#ff4655' : '#fff';
      setTimeout(() => $('hit').style.opacity = 0, 80);

      if (owner.ref) {
        if (!owner.ref.dead) {
          const dm = ECON.partDamage(id, part, th.distance);
          owner.ref.hp -= dm; totDmg += dm; dmgPt = th.point.clone(); anyHead = anyHead || part === 'head';
          if (owner.ref.hp <= 0) {
            owner.ref.dead = performance.now() + 3000;
            feed('Hedef indirildi!'); PA.audio.kill();
          }
        }
      } else if (remotes[owner] && remotes[owner].team !== myTeam && remotes[owner].alive) {
        (perTarget[owner] = perTarget[owner] || []).push([part, th.distance]);
        totDmg += ECON.partDamage(id, part, th.distance); dmgPt = th.point.clone(); anyHead = anyHead || part === 'head';
      }
    } else if (wh) {
      decal(wh);
    }
  }
  if (totDmg > 0 && dmgPt) dmgNum(dmgPt, totDmg, anyHead);
  if (mode === 'on') {
    const list = Object.keys(perTarget).map(k => ({ id: k, hits: perTarget[k] }));
    if (list.length) Net.emit('hits', { w: id, list });
  }

  if (w.rec) {
    const rp = w.rec * (P.scoped ? .6 : 1) * (keys.ShiftLeft ? .6 : 1);
    P.pitch += rp; recoilAcc += rp;                              // toparlanma için biriktir
    P.yaw += (Math.random() - .5) * w.rec * 1.2;
  }
  if (a && a.mag === 0 && a.res > 0) reload();
}

function dmgNum(pt, dmg, head) {                                     // dünyadaki isabet noktasında yükselen sayı
  const v = pt.clone().project(cam);
  if (v.z > 1 || dmgPool > 8) return;
  const el = document.createElement('div'); dmgPool++;
  el.textContent = Math.round(dmg);
  el.style.cssText = `position:absolute;left:${(v.x * .5 + .5) * innerWidth}px;top:${(-v.y * .5 + .5) * innerHeight}px;` +
    `color:${head ? '#ff4655' : '#fff'};font-size:${head ? 26 : 20}px;font-weight:800;text-shadow:0 0 4px #000;` +
    'transition:transform .7s ease-out,opacity .7s ease-in;transform:translate(-50%,-50%);pointer-events:none';
  $('hud').appendChild(el);
  requestAnimationFrame(() => { el.style.transform = `translate(${(Math.random() - .5) * 40}px,-70px)`; el.style.opacity = 0; });
  setTimeout(() => { el.remove(); dmgPool--; }, 720);
}
const DECAL_GEO = new THREE.CircleGeometry(.05, 8), DECAL_MAT = new THREE.MeshBasicMaterial({ color: 0x000000 });
const SPARK_GEO = new THREE.BoxGeometry(.02, .02, .02), SPARK_MAT = new THREE.MeshBasicMaterial({ color: 0xffcc44 });
let decalCount = 0;
function decal(h) {
  if (!CFG.gfx.fx) return;
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  if (decalCount < 80) {                                            // sınırsız kurşun izi birikmesin
    const d = new THREE.Mesh(DECAL_GEO, DECAL_MAT);
    d.position.copy(h.point).addScaledVector(n, .01);
    d.lookAt(h.point.clone().add(n));
    scene.add(d); decalCount++;
    fx.push({ m: d, t: 20, shared: true, decal: true });
  }
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(SPARK_GEO, SPARK_MAT);
    s.position.copy(h.point);
    s.userData.v = n.clone().add(
      new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5)
    ).multiplyScalar(3);
    scene.add(s);
    fx.push({ m: s, t: .4, spark: true, shared: true });
  }
}

function reload() {
  const id = curId(), w = WEAPONS[id];
  if (w.melee || id === 'spike' || reloading) return;
  const a = ammoFor(id);
  if (a.mag >= w.mag || a.res <= 0) return;
  PA.audio.reload(w.cls);
  reloading = w.reload;
  setTimeout(() => {
    if (!reloading) return;
    const n = Math.min(w.mag - a.mag, a.res);
    a.mag += n; a.res -= n;
    reloading = 0;
  }, w.reload * 1000);
}

// ================= Yetenekler =================
const abSnap = { t0: 0, d: null };
let castId = 0;
const projs = Object.create(null), zonesFx = [], orbsFx = Object.create(null);
const ZCOL = { smoke: 0xcfd8dc, fire: 0xff6a00, firewall: 0xff5a00, slow: 0x66ccff, ruse: 0xff6fb5, meddle: 0xb066ff, barrier: 0x3ddca0 };
const fxMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
const disposeObj = m => {
  scene.remove(m);
  m.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) { if (o.material.userData && o.material.userData.ownMap && o.material.map) o.material.map.dispose(); o.material.dispose(); }
  });
};

/* ---- Yetenek görselleri: opak smoke / duvarlar, ulti efektleri ---- */
const SMOKE_COL = { smoke: 0xdfe8ee, ruse: 0xf2a6d0 };
let _smokeTex = null;
function smokeTex() {                       // bulut dokusu (paylaşımlı, dispose edilmez)
  if (_smokeTex) return _smokeTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 128, y = Math.random() * 64, r = 6 + Math.random() * 16, v = 150 + Math.random() * 105 | 0;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${v},${v},${v},.85)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  _smokeTex = new THREE.CanvasTexture(c); _smokeTex.wrapS = THREE.RepeatWrapping;
  return _smokeTex;
}
function makeFlameTex() {
  const w = 128, h = 256, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), bg = g.createLinearGradient(0, h, 0, 0);
  bg.addColorStop(0, '#ffe27a'); bg.addColorStop(.3, '#ff9a1f'); bg.addColorStop(.75, '#e8420c'); bg.addColorStop(1, '#a01e05');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 30; i++) {
    const x = Math.random() * w, bw = 8 + Math.random() * 20, bh = h * (.35 + Math.random() * .6);
    const lg = g.createLinearGradient(0, h, 0, h - bh);
    lg.addColorStop(0, 'rgba(255,245,160,.95)'); lg.addColorStop(1, 'rgba(255,130,20,0)');
    g.fillStyle = lg; g.beginPath(); g.moveTo(x - bw, h);
    g.quadraticCurveTo(x - bw * .2, h - bh * .5, x, h - bh); g.quadraticCurveTo(x + bw * .2, h - bh * .5, x + bw, h); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function makeCrystalTex() {
  const w = 128, h = 128, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#1d9c78'); bg.addColorStop(.5, '#6fe9bf'); bg.addColorStop(1, '#1d9c78');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 22; i++) {
    g.fillStyle = `rgba(255,255,255,${.05 + Math.random() * .16})`; g.beginPath();
    const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y);
    g.lineTo(x + (Math.random() - .5) * 60, y + (Math.random() - .5) * 60); g.lineTo(x + (Math.random() - .5) * 60, y + (Math.random() - .5) * 60); g.fill();
  }
  g.strokeStyle = 'rgba(220,255,240,.7)'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function addSmoke(rs) {                      // tamamen opak: içi ve arkası görünmez
  const r = rs.r || 4, g = new THREE.Group(), base = new THREE.Color(SMOKE_COL[rs.type] || 0xdddddd), tex = smokeTex();
  const mk = (rad, k, x, y, z) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 14, 10), new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(k), map: tex, side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.rotation.set(Math.random() * 6, Math.random() * 6, 0); g.add(m); return m;
  };
  mk(r * .95, .92, 0, 0, 0);                 // dolu çekirdek
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, b = Math.acos(2 * Math.random() - 1), d = r * (.4 + Math.random() * .35);
    mk(r * (.22 + Math.random() * .2), .8 + Math.random() * .3, Math.sin(b) * Math.cos(a) * d, Math.cos(b) * d * .8, Math.sin(b) * Math.sin(a) * d);
  }
  g.position.set(rs.x, rs.y + r * .55, rs.z); scene.add(g);
  zonesFx.push({ m: g, left: rs.dur || 6, upd(z, dt) { g.rotation.y += dt * .15; if (z.left < .9) g.scale.setScalar(Math.max(.01, z.left / .9)); } });
}
function fxBurst(x, y, z, col, r, dur) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), fxMat(col, .6));
  m.position.set(x, y, z); m.scale.setScalar(.2); scene.add(m);
  zonesFx.push({ m, left: dur, tot: dur, upd(z) { const k = 1 - z.left / z.tot; m.scale.setScalar(.2 + r * k); m.material.opacity = .6 * (1 - k); } });
}
function fxMark(key, x, y, z, col, dur) {    // yere sabit işaret (Run It Back)
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, 5, 12, 1, true), fxMat(col, .4)); beam.position.y = 2.5; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(.9, 1.1, 32), fxMat(col, .8)); ring.rotation.x = -Math.PI / 2; ring.position.y = .06; g.add(ring);
  g.position.set(x, y, z); scene.add(g);
  zonesFx.push({ m: g, key, left: dur, upd(zz, dt) { ring.rotation.z += dt * 2; beam.scale.x = beam.scale.z = .85 + .15 * Math.sin(performance.now() / 120); } });
}
function dropMark(key) { zonesFx.forEach(z => { if (z.key === key) z.left = 0; }); }
function fxAura(id, col, dur, rad) {         // oyuncunun ayağında dönen halka
  const m = new THREE.Mesh(new THREE.RingGeometry(rad * .8, rad, 32), fxMat(col, .6));
  m.rotation.x = -Math.PI / 2; scene.add(m);
  zonesFx.push({ m, left: dur, upd() {
    const p = id === myId ? P.pos : (remotes[id] && remotes[id].g.position);
    if (p) m.position.set(p.x, p.y + .06, p.z); m.rotation.z += .06;
  } });
}
function fxRevive(ev) {                      // Sage ulti: yükselen ışık sütunu + daralan halka
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, 7, 16, 1, true), fxMat(0x3ddca0, .4)); beam.position.y = 3.5; g.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.6, 32), fxMat(0x9dffd8, .8)); ring.rotation.x = -Math.PI / 2; ring.position.y = .06; g.add(ring);
  g.position.set(ev.tx, ev.ty, ev.tz); scene.add(g);
  zonesFx.push({ m: g, left: ev.dur, tot: ev.dur, upd(z) { const k = Math.max(0, z.left / z.tot); ring.scale.setScalar(.4 + 1.6 * k); beam.scale.set(2 - k, 1, 2 - k); } });
}
function screenTint(color, op, dur) {
  const el = $('abFlash'); if (!el) return;
  el.style.transition = 'none'; el.style.background = color; el.style.opacity = op;
  setTimeout(() => { el.style.transition = 'opacity ' + dur + 's'; el.style.opacity = 0; }, 40);
}
function abilityFx(ev, def, mine) {
  switch (ev.aid) {
    case 'phoenix_X':
      fxMark('rib' + ev.caster, ev.ox, ev.oy, ev.oz, 0xff8a33, ev.dur); fxBurst(ev.ox, ev.oy + 1, ev.oz, 0xffc24a, 2.5, .5);
      if (mine) { P.ribT = ev.dur; screenTint('#ff8a33', .35, .6); }
      break;
    case 'reyna_X':
      fxAura(ev.caster, 0xc04bff, ev.dur, 1.2);
      if (mine) { P.empT = ev.dur; screenTint('#7a2bd1', .4, .8); }
      break;
    case 'reyna_E': {
      const r = remotes[ev.caster];
      if (r && r.team !== myTeam) { r.g.visible = false; r.hideT = ev.dur; }
      if (mine) screenTint('#2d1b3f', .35, .5);
      break;
    }
    case 'sage_E': fxAura(ev.targetId || ev.caster, 0x3ddca0, ev.dur, 1.0); break;
    case 'sage_X': fxRevive(ev); break;
    case 'clove_X': fxAura(ev.caster, 0xff6fb5, ev.dur, 1.3); if (mine) screenTint('#ff6fb5', .3, .6); break;
    case 'jett_X': fxAura(ev.caster, 0x7fd4ff, ev.dur, 1.0); break;
  }
}
function updUltTimers(dt) {
  if (P.ribT > 0) {
    P.ribT -= dt;
    if (P.ribT > 0) setTxt($('msg'), 'RUN IT BACK  ' + Math.ceil(P.ribT) + 's');
    else if ($('msg').textContent.indexOf('RUN IT BACK') === 0) setTxt($('msg'), '');
  }
  if (P.empT > 0) P.empT -= dt;
}
const abLeft = k => { const d = abSnap.d; return d && d[k] ? Math.max(0, d[k].cd - (performance.now() - abSnap.t0) / 1000) : 0; };

// Nişangâhın baktığı nokta (en fazla range metre)
function aimPoint(range) {
  ray.setFromCamera({ x: 0, y: 0 }, cam); ray.far = range;
  const h = MapGen.cast(ray);
  return h ? h.point.clone() : cam.position.clone().addScaledVector(tmpV, range);
}
// Sabit hızlı, yerçekimli atış için hedefi vuran fırlatma açısı: {dir, t}
function ballistic(o, T, v, g) {
  const hx = T.x - o.x, hz = T.z - o.z, H = T.y - o.y, D = Math.hypot(hx, hz);
  if (D < .05) { const l = Math.hypot(H, D) || 1; return { dir: [hx / l, H / l, hz / l], t: l / v }; }
  const v2 = v * v, disc = v2 * v2 - g * (g * D * D + 2 * H * v2);
  const th = disc >= 0 ? Math.atan((v2 - Math.sqrt(disc)) / (g * D)) : Math.atan(v2 / (g * D));
  const c = Math.cos(th);
  return { dir: [hx / D * c, Math.sin(th), hz / D * c], t: D / (v * c) };
}
const aimT = Object.create(null);

function useAbility(slot) {
  if (!playing || buyOpen || escOpen) return;
  if (mode !== 'on') { feed('Yetenekler yalnızca çevrimiçi modda'); return; }
  if (phase !== 'live') return;
  const def = AGENTS[P.agent] && AGENTS[P.agent].abilities[slot];
  if (!def) return;
  if (!P.alive && !(P.agent === 'clove' && slot === 'E')) return;
  cam.getWorldDirection(tmpV);
  const d = { slot, cid: ++castId, ox: P.pos.x, oy: def.kind === 'proj' ? P.pos.y + 1.6 : P.pos.y, oz: P.pos.z, dx: tmpV.x, dy: tmpV.y, dz: tmpV.z };
  if (def.kind === 'proj') {                     // atılan yetenek nişan noktasına gider
    const o = { x: d.ox, y: d.oy, z: d.oz }, T = aimPoint(def.proj.speed * def.proj.fuse);
    const b = ballistic(o, T, def.proj.speed, def.proj.grav);
    d.dx = b.dir[0]; d.dy = b.dir[1]; d.dz = b.dir[2]; aimT[d.cid] = b.t;
  }
  if (def.kind === 'wall') {                     // duvar nişan noktasındaki zemine kurulur
    const T = aimPoint(30);
    ray.set(new THREE.Vector3(T.x, T.y + .6, T.z), new THREE.Vector3(0, -1, 0)); ray.far = 20;
    const g = MapGen.cast(ray);
    d.tx = T.x; d.ty = g ? g.point.y : T.y; d.tz = T.z;
  }
  if (def.kind === 'place') {
    ray.setFromCamera({ x: 0, y: 0 }, cam); ray.far = def.range;
    const h = MapGen.cast(ray);
    const pt = h ? h.point : cam.position.clone().addScaledVector(tmpV, def.range);
    d.tx = pt.x; d.ty = pt.y; d.tz = pt.z;
  }
  if (slot === 'E' && P.agent === 'sage') {
    ray.setFromCamera({ x: 0, y: 0 }, cam); ray.far = 35;
    const h = ray.intersectObjects(targets.filter(o => o.userData.root && o.userData.root.visible), false)[0];
    const o = h && remotes[h.object.userData.owner];
    if (o && o.team === myTeam) d.target = h.object.userData.owner;
  }
  Net.emit('ability', d);
}

function applySelf(ev, def) {
  if (ev.aid === 'jett_Q') { P.vel.y = def.power; P.ground = false; }
  else if (ev.aid === 'jett_E') {
    const l = Math.hypot(ev.dx, ev.dz) || 1;
    P.dash = { t: def.dash.dur, vx: ev.dx / l * def.dash.speed, vz: ev.dz / l * def.dash.speed };
  } else if (ev.aid === 'jett_X') {
    P.bladeT = ev.dur; P.ammo.blade = { mag: WEAPONS.blade.mag, res: 0 }; equip('blade');
  }
}

function onAbility(ev) {
  const def = AGENTS[ev.agent].abilities[ev.slot];
  const mine = ev.caster === myId;
  PA.audio.ability(ev.aid, mine ? 1 : Math.max(.1, 1 - Math.hypot(ev.ox - P.pos.x, ev.oz - P.pos.z) / 45));
  if (mine) applySelf(ev, def);
  abilityFx(ev, def, mine);
  if (ev.kind === 'proj') {
    const pr = def.proj;
    const m = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), new THREE.MeshBasicMaterial({ color: AGENTS[ev.agent].color }));
    m.position.set(ev.ox, ev.oy, ev.oz); scene.add(m);
    projs[ev.id] = { m, pr, mine, age: 0, sent: false, tt: mine && aimT[ev.client] ? aimT[ev.client] : 0, vx: ev.dx * pr.speed, vy: ev.dy * pr.speed, vz: ev.dz * pr.speed };
  } else if (ev.kind === 'wall') {
    const g = ev.geo, z = def.zone;
    let m;
    if (z.type === 'firewall') {               // opak alev duvarı
      const dx = g.x1 - g.x0, dz = g.z1 - g.z0, len = Math.hypot(dx, dz);
      const tex = makeFlameTex(); tex.repeat.set(Math.max(1, len / 2.2), 1);
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }); mat.userData.ownMap = true;
      m = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, len), mat);
      m.position.set((g.x0 + g.x1) / 2, g.y + g.h / 2, (g.z0 + g.z1) / 2);
      m.rotation.y = Math.atan2(dx, dz);
      scene.add(m);
      zonesFx.push({ m, left: z.dur, upd(zz, dt) { tex.offset.x += dt * .7; const v = .86 + .14 * Math.sin(performance.now() / 70); mat.color.setRGB(v, v, v); } });
    } else {                                   // opak Sage duvarı (çarpışmalı)
      const tex = makeCrystalTex(); tex.repeat.set(Math.max(1, ((g.x1 - g.x0) + (g.z1 - g.z0)) / 2.5), 1.5);
      const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }); mat.userData.ownMap = true;
      m = new THREE.Mesh(new THREE.BoxGeometry(g.x1 - g.x0, g.h, g.z1 - g.z0), mat);
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xbfffe6 })));
      m.position.set((g.x0 + g.x1) / 2, g.y + g.h / 2, (g.z0 + g.z1) / 2);
      scene.add(m); m.updateMatrixWorld();
      const box = new THREE.Box3().setFromObject(m);
      MapGen.addDyn(ev.id, box, m); zonesFx.push({ m, left: z.dur, dyn: ev.id });
      MapGen.pushOut(P.pos, box);
    }
  }
}

function onResolve(rs) {
  const pj = projs[rs.id];
  if (pj) { disposeObj(pj.m); delete projs[rs.id]; }
  if (rs.type === 'flash' || rs.type === 'leer') {
    if (rs.team === myTeam && rs.caster !== myId) return;
    const to = new THREE.Vector3(rs.x, rs.y, rs.z).sub(cam.position), dist = to.length();
    cam.getWorldDirection(tmpV);
    if (dist > rs.r || tmpV.dot(to.normalize()) < .35) return;
    const el = $('abFlash'); el.style.transition = 'none'; el.style.background = rs.type === 'flash' ? '#fff' : '#1a0d2e'; el.style.opacity = .95;
    setTimeout(() => { el.style.transition = 'opacity ' + (rs.dur || .5) + 's'; el.style.opacity = 0; }, 40);
    return;
  }
  const col = ZCOL[rs.type] || 0xffffff, r = rs.r || 3;
  if (rs.type === 'smoke' || rs.type === 'ruse') { addSmoke(rs); return; }
  const geo = rs.type === 'fire' ? new THREE.CylinderGeometry(r, r, .3, 24) : new THREE.SphereGeometry(r, 18, 12);
  const m = new THREE.Mesh(geo, fxMat(col, rs.type === 'fire' ? .6 : .28));
  m.position.set(rs.x, rs.y + (rs.type === 'fire' ? .15 : rs.type === 'smoke' ? r * .6 : r * .4), rs.z);
  scene.add(m); zonesFx.push({ m, left: rs.dur || 3 });
}

function updProjs(dt) {
  for (const id of Object.keys(projs)) {
    const p = projs[id], pos = p.m.position;
    p.age += dt;
    if (p.vx !== 0 || p.vy !== 0 || p.vz !== 0) {
      const prev = pos.clone();
      p.vy -= p.pr.grav * dt;
      pos.x += p.vx * dt; pos.y += p.vy * dt; pos.z += p.vz * dt;
      let hit = p.age >= (p.tt > 0 ? Math.min(p.pr.fuse, p.tt) : p.pr.fuse);
      const sh = MapGen.segHit(prev, pos);
      if (sh) { pos.copy(sh.point).addScaledVector(sh.normal, .12); hit = true; }
      else if (pos.y < MapGen.killY) { pos.copy(prev); hit = true; }
      if (hit) {
        p.vx = p.vy = p.vz = 0;
        if (p.mine && !p.sent) { p.sent = true; Net.emit('abilityDetonate', { id, x: pos.x, y: pos.y, z: pos.z, nx: 0, ny: 1, nz: 0 }); }
      }
    }
    if (p.age > p.pr.fuse + p.pr.delay + 4) { disposeObj(p.m); delete projs[id]; }
  }
}

function updAbFx(dt) {
  for (let i = zonesFx.length - 1; i >= 0; i--) {
    const z = zonesFx[i];
    if (z.upd) z.upd(z, dt);
    if ((z.left -= dt) > 0) continue;
    if (z.dyn) MapGen.removeDyn(z.dyn);
    disposeObj(z.m); zonesFx.splice(i, 1);
  }
  for (const id of Object.keys(orbsFx)) { if ((orbsFx[id].left -= dt) <= 0) removeOrb(id); }
}
function removeOrb(id) { const o = orbsFx[id]; if (o) { disposeObj(o.m); delete orbsFx[id]; } }
function clearAbilityFx() {
  Object.keys(projs).forEach(id => { disposeObj(projs[id].m); delete projs[id]; });
  zonesFx.splice(0).forEach(z => { if (z.dyn) MapGen.removeDyn(z.dyn); disposeObj(z.m); });
  Object.keys(orbsFx).forEach(removeOrb);
}

const setTxt = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function updateAbilityHUD() {
  const agent = AGENTS[P.agent];
  if (!agent) return;
  const sn = abSnap.d;
  ['Q', 'E', 'C', 'X'].forEach(slot => {
    const el = document.querySelector(`.ab[data-k="${slot}"]`);
    if (!el) return;
    const def = agent.abilities[slot];
    let name = def.name, cd = '', busy = false;
    if (slot === 'X') { if (sn) { cd = sn.pts + '/' + sn.cost; busy = sn.pts < sn.cost; } }
    else if (sn && sn[slot]) {
      const c = sn[slot].c, left = abLeft(slot);
      if (c != null) name += ' ×' + c;
      busy = left > 0 || (c != null && c <= 0);
      cd = left > 0 ? String(Math.ceil(left)) : '';
    }
    el.classList.toggle('ready', slot === 'X' && !!sn && sn.pts >= sn.cost);
    setTxt(el.querySelector('.ab-name'), name);
    setTxt(el.querySelector('.ab-cd'), cd);
    el.classList.toggle('on-cd', busy);
  });
  setTxt($('an'), agent.name);
  const hex = '#' + agent.accentColor.toString(16).padStart(6, '0');
  if ($('abilities').dataset.ac !== hex) { $('abilities').dataset.ac = hex; $('abilities').style.setProperty('--ac', hex); }
}

function buildBuy() {
  const cats = {};
  Object.keys(WEAPONS).forEach(k => {
    const w = WEAPONS[k];
    if (w.cat && w.price > 0) (cats[w.cat] = cats[w.cat] || []).push([k, w.n, w.price]);
  });
  $('bg').innerHTML = '';
  Object.keys(cats).forEach(c => {
    const d = document.createElement('div');
    const h = document.createElement('b');
    h.textContent = c;
    d.appendChild(h);
    cats[c].forEach(([k, n, p]) => {
      const b = document.createElement('button');
      b.dataset.p = p;
      b.dataset.k = k;
      b.textContent = `${n} — ${p}₡`;
      b.onclick = () => {
        if (mode === 'on') { Net.emit('buy', k); return; }
        give(k); PA.audio.buy();
      };
      d.appendChild(b);
    });
    $('bg').appendChild(d);
  });
  const sd = document.createElement('div');
  const sh = document.createElement('b');
  sh.textContent = 'Kalkanlar';
  sd.appendChild(sh);
  Object.keys(SHIELDS).forEach(k => {
    const s = SHIELDS[k];
    const b = document.createElement('button');
    b.dataset.p = s.price;
    b.dataset.k = k;
    b.textContent = `${s.n} — ${s.price}₡`;
    b.onclick = () => {
      if (mode === 'on') { Net.emit('buy', k); return; }
      P.armor = s.v; PA.audio.buy();
    };
    sd.appendChild(b);
  });
  $('bg').appendChild(sd);
}

function refreshBuy() {
  $('bg').querySelectorAll('button').forEach(b => {
    b.disabled = mode === 'on' && P.credits < +b.dataset.p;
  });
}

function toggleBuy() {
  if (!playing || escOpen) return;
  if (mode === 'on' && phase !== 'buy' && !buyOpen) return;
  buyOpen = !buyOpen;
  show('buy', buyOpen);
  refreshBuy();
  if (buyOpen) { skipLockEsc = true; document.exitPointerLock(); }
  else $('c').requestPointerLock();
}

function board() {
  const rows = mode === 'on' && window._pl ? window._pl : [{ name: 'Sen', team: myTeam, k: P.k, d: P.d }];
  $('bt').innerHTML = '<tr><th>Oyuncu</th><th>Takım</th><th>K</th><th>D</th></tr>' +
    rows.map(p => `<tr><td>${esc(p.name)}${p.id === myId ? ' (sen)' : ''}</td><td>${esc(p.team)}</td><td>${p.k | 0}</td><td>${p.d | 0}</td></tr>`).join('');
}

function hud() {
  const id = curId(), w = WEAPONS[id];
  const a = w.melee || id === 'spike' ? null : ammoFor(id);
  $('hp').textContent = Math.max(0, Math.min(100, Math.round(P.hp)));
  $('ar').textContent = Math.max(0, Math.round(P.armor));
  $('cr').textContent = mode === 'off' ? '∞' : P.credits;
  $('hpb').style.width = Math.max(0, Math.min(100, P.hp)) + '%';
  $('arb').style.width = Math.max(0, Math.min(100, P.armor * 2)) + '%';
  $('vig').style.opacity = P.alive && P.hp < 35 ? ((1 - P.hp / 35) * .85).toFixed(2) : 0;
  $('wn').textContent = w.n + (reloading ? ' (yenileniyor)' : '');
  $('am').textContent = a ? `${a.mag} / ${a.res}` : '';
  $('rn').textContent = `${round} / ${ECON.ROUNDS}`;
  $('sc').textContent = `${scores.A} - ${scores.B}`;
  const tt = Math.max(0, Math.ceil(timer));
  $('tm').textContent = mode === 'off' ? 'PRATİK' : (phase === 'buy' ? 'SATIN ' : '') + Math.floor(tt / 60) + ':' + String(tt % 60).padStart(2, '0');

  const dyn = CFG.chDyn ? spreadNow() * 400 : 0;
  $('ch').style.setProperty('--g', (CFG.chGap + dyn) + 'px');
  $('ch').style.display = P.scoped && w.scope ? 'none' : 'block';

  if (SPIKE.planted) {
    $('spikeHud').classList.remove('hide');
    $('spikeHud').textContent = `◈ SPIKE ${Math.ceil(SPIKE.timer)}s`;
  } else {
    $('spikeHud').classList.add('hide');
  }

  updateSpikeInfo();
  updateAbilityHUD();
}

// Spike bilgi şeridi: yalnızca saldıran takım görür
function updateSpikeInfo() {
  const el = $('spikeInfo');
  let txt = '', mine = false;
  if (myTeam === 'A' && !SPIKE.planted && !(mode === 'on' && phase === 'end')) {
    if (P.hasSpike) {
      mine = true;
      if (P.cur !== 'spike') txt = '◈ SPIKE SENDE — [4] ile eline al';
      else if (plantState.active && plantState.type === 'plant') txt = '◈ KURULUYOR — [4] basılı tut';
      else if (MapGen.inSite(P.pos)) txt = '◈ [4] BASILI TUT: SPIKE KUR (' + MapGen.inSite(P.pos) + ')';
      else txt = '◈ Kurulum alanına git (A / B)';
    } else if (mode === 'on' && spikeSt.drop) txt = '◈ SPIKE YERDE — üstünden geçerek al';
    else if (mode === 'on' && spikeSt.carrier) {
      const c = (window._pl || []).find(p => p.id === spikeSt.carrier);
      txt = '◈ SPIKE: ' + (c ? c.name : 'takım arkadaşı');
    }
  }
  setTxt(el, txt);
  el.classList.toggle('hide', !txt);
  el.classList.toggle('mine', mine);
}

function explodeFx() {
  PA.audio.explode();
  const fl = document.createElement('div');
  fl.style.cssText = 'position:fixed;inset:0;background:#ff4400;z-index:99;opacity:.8;transition:opacity 1s;pointer-events:none';
  document.body.appendChild(fl);
  setTimeout(() => fl.style.opacity = 0, 100);
  setTimeout(() => fl.remove(), 1200);
}

function start() {
  playing = true;
  escOpen = false;
  show('escMenu', false);
  PA.audio.init();
  if (!$('abFlash')) {
    const fe = document.createElement('div');
    fe.id = 'abFlash'; fe.style.cssText = 'position:fixed;inset:0;z-index:98;opacity:0;pointer-events:none';
    document.body.appendChild(fe);
  }
  ['menu', 'lobby'].forEach(i => show(i, false));
  show('hud');
  buildBuy();
  give('classic');
  equip('classic');
  updateAbilityHUD();
  $('c').requestPointerLock();
}

function spawn() {
  reloading = 0; recoilAcc = 0;
  const sp = MapGen.spawn(myTeam, P.idx || 0);
  P.pos.set(sp.x, sp.y, sp.z);
  P.yaw = sp.yaw;
  P.pitch = 0;
  P.vel.set(0, 0, 0);
}

$('bPractice').onclick = () => {
  mode = 'off';
  myTeam = 'A'; P.hasSpike = true;                              // pratikte Spike sende: 4 ile ele al, siteye git, 4'e basılı tut
  makeBots();
  MapGen.setBarriers(false);
  spawn();
  start();
};

const NET = quiet => {
  const s = Net.connect();
  if (!s) { if (!quiet) $('err').textContent = 'Sunucu bulunamadı: npm start ile çalıştırın'; return null; }
  if (s._init) return s;
  s._init = true;
  const nm = () => $('name').value || 'Ajan';

  s.on('rooms', renderRooms);                                  // aktif oda listesi (sunucudan canlı)
  s.on('joinFail', d => {
    if (d.reason === 'password') openPw(d.code, d.wrong);
    else if (d.reason === 'throttle' && pwCode) $('pwErr').textContent = 'Çok fazla yanlış deneme, biraz bekle.';
    else closePw();
  });
  s.on('spikeState', applySpikeState);
  s.on('spikeCarrier', d => {
    spikeSt.carrier = d.id; spikeSt.drop = null; SPIKE.hideDrop();
    if (d.id === myId) { P.hasSpike = true; feed('Spike alındı — [4] ile eline al'); PA.audio.buy(); }
    else {
      if (P.hasSpike) loseSpike();
      const c = (window._pl || []).find(p => p.id === d.id); feed((c ? c.name : 'Takım arkadaşın') + ' Spike\'ı aldı');
    }
  });
  s.on('spikeDrop', d => {
    spikeSt.carrier = null; spikeSt.drop = { x: d.x, y: d.y, z: d.z };
    if (P.hasSpike) loseSpike();
    SPIKE.showDrop(spikeSt.drop);
    feed(d.id === myId ? 'Spike düştü' : 'Spike yere düştü!');
  });

  s.on('err', e => {
    $('err').textContent = e;
    $('lerr').textContent = e;
    $('bReady').disabled = false;
  });
  s.on('joined', d => {
    myId = d.id; mode = 'on';
    $('lc').textContent = d.code;
    $('lname').textContent = d.name || '';
    $('llock').textContent = d.locked ? '🔒 şifreli' : '';
    $('err').textContent = ''; $('lerr').textContent = ''; $('bReady').disabled = false;
    closePw();
    show('menu', false);
    show('lobby');
  });
  s.on('lobby', l => {
    window._pl = l;
    const me = l.find(p => p.id === myId);
    if (me) {
      myTeam = me.team; P.agent = me.agent;
      $('bReady').disabled = !!me.ready;
      document.querySelectorAll('.agents button').forEach(x => x.classList.toggle('active', x.dataset.a === me.agent));
    }
    P.idx = Math.max(0, l.filter(p => p.team === myTeam).findIndex(p => p.id === myId));
    $('pl').innerHTML = l.map(p =>
      `<div>${esc(p.name)} — Takım ${esc(p.team)} — ${esc(p.agent)} ${p.ready ? '✔' : ''}</div>`
    ).join('');
  });
  s.on('start', () => {
    const me = window._pl.find(p => p.id === myId);
    myTeam = me.team;
    P.agent = me.agent || 'jett';
    abSnap.d = null;
    window._pl.filter(p => p.team === myTeam).forEach((p, i) => {
      if (p.id === myId) P.idx = i;
    });
    window._pl.forEach(p => {
      if (p.id !== myId) addRemote(p);
    });
    start();
  });
  s.on('round', d => {
    round = d.round;
    scores = d.scores;
    phase = 'buy';
    timer = Math.ceil(d.t);
    window._pl = d.players;
    const me = d.players.find(p => p.id === myId);
    if (me) { P.k = me.k; P.d = me.d; }
    SPIKE.reset();
    clearAbilityFx();
    plantState.active = false;
    P.alive = true; P.nde = false; P.hp = 100;
    P.speedT = 0; P.dash = null; P.bladeT = 0; P.ribT = 0; P.empT = 0;
    if (P.cur === 'blade') equip(P.primary || P.side);
    if (P.cur === 'spike') equip(P.primary || P.side);
    P.hasSpike = false; spikeSt.carrier = null; spikeSt.drop = null;     // taşıyıcıyı sunucu yeniden belirler ('spikeState')
    Object.values(remotes).forEach(r => {
      r.g.visible = true;
      r.alive = true;
      r.init = false;
      r.g.rotation.z = 0;
      r.g.position.y = 0;
    });
    MapGen.setBarriers(true);
    spawn();
    $('msg').textContent = '';
  });
  s.on('inv', d => {
    P.credits = d.credits; P.armor = d.armor || 0;
    if (d.side && (d.side !== P.side || !P.ammo[d.side])) give(d.side);
    if (d.primary && d.primary !== P.primary) give(d.primary);
    else if (!d.primary && P.primary) { P.primary = null; if (P.cur === 'primary') equip(P.side); }
    refreshBuy();
  });
  s.on('bought', () => PA.audio.buy());
  s.on('buyDenied', d => { PA.audio.deny(); feed({ credits: 'Yetersiz kredi', owned: 'Zaten sende var', unknown: 'Geçersiz ürün' }[d.reason] || 'Satın alınamadı'); });
  s.on('ab', d => { abSnap.d = d; abSnap.t0 = performance.now(); P.ultCharge = d.pts; });
  s.on('abilityDeny', d => { PA.audio.deny(); feed({ cooldown: 'Yetenek hazır değil', noorb: 'Yakında küre yok', notarget: 'Hedef yok' }[d.reason] || 'Yetenek kullanılamıyor'); });
  s.on('ability', onAbility);
  s.on('abilityResolve', onResolve);
  s.on('status', d => { if (d.type === 'speed') { P.speedMult = d.mult; P.speedT = d.dur; } });
  s.on('orb', d => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), new THREE.MeshBasicMaterial({ color: d.type === 'soul' ? 0xc04bff : 0xff6fb5 }));
    m.position.set(d.x, d.y + 1, d.z); scene.add(m); orbsFx[d.id] = { m, left: d.dur };
  });
  s.on('orbGone', d => removeOrb(d.id));
  s.on('rib', d => {
    dropMark('rib' + d.id);
    if (d.id === myId) {
      fxBurst(P.pos.x, P.pos.y + 1, P.pos.z, 0xff8a33, 2, .45); P.ribT = 0;
      P.pos.set(d.x, d.y, d.z); P.vel.set(0, 0, 0); if (d.hp != null) P.hp = d.hp;
      fxBurst(d.x, d.y + 1, d.z, 0xffc24a, 2.5, .5); screenTint('#ff8a33', .4, .5);
    } else if (remotes[d.id]) {
      const r = remotes[d.id]; r.tp.set(d.x, d.y, d.z); r.g.position.copy(r.tp); r.init = true; r.hp = d.hp != null ? d.hp : r.hp;
      fxBurst(d.x, d.y + 1, d.z, 0xffc24a, 2.5, .5);
    }
  });
  s.on('posFix', d => { P.pos.set(d.x, d.y, d.z); P.vel.set(0, 0, 0); });
  s.on('msg', m => feed(m));
  s.on('tick', d => {
    phase = d.phase;
    timer = Math.ceil(d.t);
    if (d.spike && d.spike.planted && SPIKE.planted) SPIKE.timer = d.spike.timer;
    if (phase === 'live') {
      MapGen.setBarriers(false);
      if (buyOpen) toggleBuy();
    }
  });
  s.on('pos', d => {
    const r = remotes[d.id];
    if (!r) return;
    r.tp.set(d.x, d.y, d.z);
    r.yaw = d.yaw;
    r.pitch = d.pitch || 0;
    if (!r.init) { r.g.position.copy(r.tp); r.init = true; }
    if (d.w && WEAPONS[d.w]) setRemoteWeapon(r, d.w);
  });
  s.on('hp', d => {
    if (d.id === myId) {
      if (d.hp < P.hp || d.armor < P.armor) { PA.audio.hurt(); flash(); if (d.by) hurtDir(d.by); }
      P.hp = d.hp; P.armor = d.armor;
    } else if (remotes[d.id]) remotes[d.id].hp = d.hp;
  });
  s.on('kill', d => {
    window._pl = d.players;
    const nm2 = i => (d.players.find(p => p.id === i) || {}).name || '?';
    feed((d.killer ? nm2(d.killer) : 'Spike') + '  ✕  ' + nm2(d.id) + (d.head ? '  ☠' : ''));
    const me = d.players.find(p => p.id === myId);
    if (me) { P.k = me.k; P.d = me.d; }
    if (d.killer === myId && d.id !== myId) PA.audio.kill();
    if (d.id === myId) { P.hp = 0; if (!P.nde) P.alive = false; $('msg').textContent = 'ÖLDÜN'; }
    else if (remotes[d.id]) remotes[d.id].alive = false;
    if (d.killer === myId && P.bladeT > 0) P.ammo.blade = { mag: WEAPONS.blade.mag, res: 0 };
  });
  s.on('nde', d => { if (d.id === myId) { P.nde = true; P.alive = true; $('msg').textContent = 'ÖLÜ DEĞİLSİN — bir düşman öldür!'; } });
  s.on('ndeEnd', d => { if (d.id === myId) { P.nde = false; P.alive = false; $('msg').textContent = 'ÖLDÜN'; } });
  s.on('revive', d => {
    if (d.id === myId) { P.alive = true; P.nde = false; P.hp = d.hp; P.pos.set(d.x, d.y, d.z); P.vel.set(0, 0, 0); $('msg').textContent = ''; }
    else if (remotes[d.id]) { const r = remotes[d.id]; r.alive = true; r.hp = d.hp; r.tp.set(d.x, d.y, d.z); r.g.position.copy(r.tp); r.init = true; }
  });
  s.on('roundEnd', d => {
    scores = d.scores;
    phase = 'end';
    $('msg').textContent = d.winner === myTeam ? 'RAUNT KAZANILDI' : 'RAUNT KAYBEDİLDİ';
    window._pl = d.players;
    plantState.active = false;
    PA.audio[d.winner === myTeam ? 'win' : 'lose']();
  });
  s.on('matchEnd', d => {
    gameOver = true;
    const w = d.winner;
    $('et').textContent = w === myTeam ? 'ZAFER' : w === '-' ? 'BERABERE' : 'BOZGUN';
    $('es').textContent = `Skor A ${d.scores.A} - ${d.scores.B} B\n\n` +
      d.players.map(p => `${p.name} (${p.team})  K:${p.k} D:${p.d}`).join('\n');
    skipLockEsc = true;
    document.exitPointerLock();
    show('end');
  });
  s.on('shot', d => {
    const r = remotes[d.id];
    if (!r || !WEAPONS[d.w]) return;
    r.fireT = 1;
    const dist = Math.hypot(d.x - P.pos.x, d.z - P.pos.z);
    PA.audio.shot(d.w, Math.max(.08, 1 - dist / 45));
    if (!WEAPONS[d.w].melee) {
      const a = new THREE.Vector3(d.x, d.y, d.z);
      const dir = new THREE.Vector3(d.dx, d.dy, d.dz);
      tracer(a.clone().addScaledVector(dir, .8), a.clone().addScaledVector(dir, 60));
    }
  });
  s.on('spikePlanted', d => {
    SPIKE.reset();
    SPIKE.plant(new THREE.Vector3(d.x, d.y, d.z), d.site);
    SPIKE.timer = d.timer;
    spikeSt.carrier = null; spikeSt.drop = null;
    if (P.hasSpike) loseSpike();
    if (plantState.active && plantState.type === 'plant') plantState.active = false;
    $('msg').textContent = 'SPIKE KURULDU!';
  });
  s.on('spikeExploded', () => { explodeFx(); SPIKE.reset(); });
  s.on('spikeDefused', () => {
    $('msg').textContent = 'SPIKE ÇÖZÜLDÜ!';
    PA.audio.defused();
    SPIKE.reset();
  });
  s.on('plantProgress', d => { if (d.id === myId && plantState.type === 'plant') plantState.progress = d.p * ECON.PLANT_TIME; });
  s.on('defuseProgress', d => { if (d.id === myId && plantState.type === 'defuse') plantState.progress = d.p * ECON.DEFUSE_TIME; });
  s.on('plantCancel', d => { if (d.id === myId && plantState.type === 'plant') { plantState.active = false; $('msg').textContent = ''; } });
  s.on('defuseCancel', d => { if (d.id === myId && plantState.type === 'defuse') { plantState.active = false; $('msg').textContent = ''; } });
  s.on('left', id => removeRemote(id));
  s.on('disconnect', () => {                                   // oda kaybolur: donmak yerine anlaşılır bitiş ekranı
    if (playing && !gameOver) {
      gameOver = true; mouseDown = false; cancelPlantOrDefuse();
      $('et').textContent = 'BAĞLANTI KOPTU';
      $('es').textContent = 'Sunucuyla bağlantı kesildi.\nMenüye dönüp odaya tekrar katılabilirsin.';
      if (document.pointerLockElement) { skipLockEsc = true; document.exitPointerLock(); }
      show('end');
    } else { $('err').textContent = 'Bağlantı koptu'; $('lerr').textContent = 'Bağlantı koptu'; }
    renderRooms(null);
  });
  s.on('plantStart', d => { if (d.id !== myId) remoteProg = { id: d.id, type: 'plant', p: 0 }; });
  s.on('defuseStart', d => { if (d.id !== myId) remoteProg = { id: d.id, type: 'defuse', p: d.p || 0 }; });
  s.on('plantProgress', d => { if (remoteProg && d.id === remoteProg.id && remoteProg.type === 'plant') remoteProg.p = d.p; });
  s.on('defuseProgress', d => { if (remoteProg && d.id === remoteProg.id && remoteProg.type === 'defuse') remoteProg.p = d.p; });
  ['plantCancel', 'defuseCancel', 'spikePlanted', 'spikeDefused', 'spikeExploded', 'round'].forEach(ev => s.on(ev, () => { remoteProg = null; }));
  setInterval(() => { const t0 = performance.now(); s.emit('ping2', 0, () => { pingMs = Math.round(performance.now() - t0); }); }, 2000);
  s.on('connect_error', () => { $('err').textContent = 'Sunucuya ulaşılamıyor'; renderRooms(null); });
  s.on('connect', () => { $('err').textContent = ''; s.emit('rooms:list'); });
  s._nm = nm;
  return s;
};

if (window.io) NET(true);                                       // menüdeyken sunucu tarayıcısı canlı dolsun

function setRemoteWeapon(r, w) {
  r.w = w;
  PA.setCharWeapon(r.g, w);
}

/* ---------------- Sunucu tarayıcısı / şifreli oda ---------------- */
let lastRooms = [], modelsReady = false, pwCode = null;
function srvMsg(t) { $('srvList').innerHTML = `<div class="srv-empty">${esc(t)}</div>`; $('srvCount').textContent = ''; }
function renderRooms(list) {
  if (!list) return srvMsg('Sunucuya bağlanılamıyor');
  lastRooms = list;
  $('srvCount').textContent = list.length ? '(' + list.length + ')' : '';
  if (!list.length) return srvMsg('Aktif oda yok — ilk odayı sen kur!');
  $('srvList').innerHTML = list.map(r => {
    const playing = r.state === 'playing', full = r.count >= r.max;
    const st = playing ? `<span class="st pl">MAÇTA ${r.round | 0}/${r.rounds | 0}</span>` : '<span class="st">LOBİDE</span>';
    const label = playing ? 'MAÇTA' : full ? 'DOLU' : r.locked ? 'ŞİFRELİ' : 'KATIL';
    return `<div class="srv-row${r.locked ? ' lock' : ''}"><div class="sn">${r.locked ? '🔒 ' : ''}${esc(r.name)}<small>KOD ${esc(r.code)}</small></div>` +
      `<span class="pc">${r.count | 0}/${r.max | 0}</span>${st}<button data-join="${esc(r.code)}"${playing || full || !modelsReady ? ' disabled' : ''}>${label}</button></div>`;
  }).join('');
}
PA.modelsReady.then(() => { modelsReady = true; renderRooms(lastRooms); });
function joinRoom(code, pw) {
  const s = NET();
  if (s) s.emit('join', String(code).trim(), $('name').value || 'Ajan', pw || '');
}
function openPw(code, wrong) {
  pwCode = code;
  const r = lastRooms.find(x => x.code === code);
  $('pwTitle').textContent = (r ? r.name + ' — ' : '') + 'KOD ' + code;
  $('pwErr').textContent = wrong ? 'Şifre yanlış, tekrar dene.' : '';
  $('pwInput').value = '';
  show('pwModal');
  setTimeout(() => $('pwInput').focus(), 0);
}
function closePw() { pwCode = null; show('pwModal', false); }
const submitPw = () => { if (pwCode) joinRoom(pwCode, $('pwInput').value); };
$('pwOk').onclick = submitPw;
$('pwCancel').onclick = closePw;
$('pwInput').onkeydown = e => { if (e.key === 'Enter') submitPw(); else if (e.key === 'Escape') closePw(); };
$('srvList').onclick = e => { const b = e.target.closest('button[data-join]'); if (b && !b.disabled) joinRoom(b.dataset.join); };
$('bRefresh').onclick = () => { const s = NET(); if (s) s.emit('rooms:list'); };

$('bCreate').onclick = () => {
  const s = NET();
  if (s) s.emit('create', { name: $('name').value || 'Ajan', room: $('roomName').value, pw: $('roomPw').value });
};
$('bJoin').onclick = () => joinRoom($('code').value);
$('bLeave').onclick = () => {                                   // lobiden menüye: sunucuya haber ver (oda listesi güncellensin)
  Net.emit('leave');
  resetOnlineState();
  show('lobby', false); show('menu');
};
$('code').onkeydown = e => { if (e.key === 'Enter') $('bJoin').click(); };
$('tA').onclick = () => Net.emit('team', 'A');
$('tB').onclick = () => Net.emit('team', 'B');
$('bReady').onclick = () => { $('bReady').disabled = true; Net.emit('ready'); };

function bindAgentButtons() {
  document.querySelectorAll('.agents button').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('.agents button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      Net.emit('agent', b.dataset.a);
    };
  });
}
const lobbyAgents = document.getElementById('agentPick');
if (lobbyAgents) {
  AGENT_IDS.forEach(a => {
    const b = document.createElement('button');
    b.dataset.a = a;
    const A = AGENTS[a], hex = '#' + A.accentColor.toString(16).padStart(6, '0');
    b.innerHTML = `<b>${esc(A.name)}</b><small>${esc(A.role)}</small>`;
    b.title = A.desc; b.style.setProperty('--ac', hex);
    if (a === 'jett') b.classList.add('active');
    lobbyAgents.appendChild(b);
  });
  bindAgentButtons();
}

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!playing) return;

  if (e.code === 'Escape') {
    e.preventDefault();
    if (escOpen) closeEsc(true);
    else if (!buyOpen && !gameOver) openEsc();
    return;
  }

  if (escOpen) return;
  if (e.code === 'Tab') { e.preventDefault(); board(); show('board'); }
  if (e.code === 'KeyB') toggleBuy();
  if (e.code === 'KeyR') reload();
  if (buyOpen) return;

  if (P.bladeT <= 0) {
    if (e.code === 'Digit1' && P.primary) equip(P.primary);
    if (e.code === 'Digit2') equip(P.side);
    if (e.code === 'Digit3') equip('knife');
    if (isFour(e.code) && !e.repeat) onSpikeKey();
  }
  if (e.code === 'KeyQ') useAbility('Q');
  if (e.code === 'KeyE') useAbility('E');
  if (e.code === 'KeyC') useAbility('C');
  if (e.code === 'KeyX') useAbility('X');
  if (e.code === 'KeyF' && !e.repeat) tryDefuse();
  if (e.code === 'KeyP' && mode === 'off') P.credits = 9999;
});

addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Tab') show('board', false);
  if (e.code === 'KeyF' && plantState.type === 'defuse') cancelPlantOrDefuse();
  if (isFour(e.code)) cancelPlant();                       // 4'ü bırakmak kurulumu iptal eder
});

let plantState = { active: false, progress: 0, type: null };
let remoteProg = null;                                   // başka oyuncunun kurma/çözme ilerlemesi {id,type,p}

/* ---- Spike: taşıma / kurma (4 tuşu) ---- */
const isFour = c => c === 'Digit4' || c === 'Numpad4';
function loseSpike() {                                   // Spike artık bende değil (kuruldu / düştü / başkasına geçti)
  P.hasSpike = false;
  if (P.cur === 'spike') equip(P.primary || P.side);
}
function applySpikeState(st) {                           // sunucu -> istemci (yalnızca takım A alır)
  if (!st) return;
  spikeSt.carrier = st.carrier || null;
  if (spikeSt.carrier === myId) P.hasSpike = true;
  else if (P.hasSpike) loseSpike();
  if (st.drop && !SPIKE.planted) { spikeSt.drop = st.drop; if (!SPIKE.dropPos()) SPIKE.showDrop(st.drop); }
  else { spikeSt.drop = null; SPIKE.hideDrop(); }
}
function onSpikeKey() {                                  // 4 tuşu: önce eline al, elindeyken kurulum alanında kur
  if (!P.alive || escOpen) return;
  if (!P.hasSpike) { if (myTeam === 'A') feed('Spike sende değil'); return; }
  if (P.cur !== 'spike') { equip('spike'); PA.audio.equip && PA.audio.equip('melee'); return; }
  tryPlant();
}
function tryPlant() {
  if (!P.alive || escOpen || !P.hasSpike || P.cur !== 'spike') return;
  if (mode === 'on' && phase !== 'live') { feed('Raunt başlamadan kurulamaz'); return; }
  if (SPIKE.planted || plantState.active) return;
  const site = MapGen.inSite(P.pos);
  if (!site) { feed('Kurulum alanında değilsin (A / B)'); PA.audio.deny(); return; }
  plantState = { active: true, progress: 0, type: 'plant', site };
  PA.audio.plantStart();
  if (mode === 'on') Net.emit('plantStart');
}
function tryDefuse() {
  if (!P.alive || escOpen) return;
  if (mode === 'on' && phase !== 'live') return;
  if (myTeam === 'B' && SPIKE.planted && SPIKE.obj) {
    const dist = Math.hypot(P.pos.x - SPIKE.obj.position.x, P.pos.z - SPIKE.obj.position.z);
    if (dist < 3) {
      plantState = { active: true, progress: 0, type: 'defuse' };
      if (mode === 'on') Net.emit('defuseStart');
    }
  }
}
function cancelPlant() { if (plantState.active && plantState.type === 'plant') cancelPlantOrDefuse(); }
function cancelPlantOrDefuse() {
  if (plantState.active) {
    if (mode === 'on') Net.emit(plantState.type === 'defuse' ? 'defuseCancel' : 'plantCancel');
    $('msg').textContent = '';
  }
  plantState.active = false;
  plantState.progress = 0;
}
function updatePlant(dt) {
  if (!plantState.active) {
    const rr = remoteProg && remotes[remoteProg.id];
    if (rr) SPIKE.setProgress(remoteProg.type, remoteProg.p, remoteProg.type === 'defuse' && SPIKE.obj ? SPIKE.obj.position : rr.g.position);
    else SPIKE.clearProgress();
    return;
  }
  plantState.progress += dt;
  if (plantState.type === 'plant') {
    SPIKE.setProgress('plant', plantState.progress / ECON.PLANT_TIME, P.pos);
    $('msg').textContent = `SPIKE KURULUYOR ${Math.min(100, Math.floor(plantState.progress / ECON.PLANT_TIME * 100))}%`;
    if (plantState.progress >= ECON.PLANT_TIME) {
      if (mode === 'off') { SPIKE.plant(P.pos.clone(), plantState.site); loseSpike(); $('msg').textContent = 'SPIKE KURULDU!'; }
      plantState.active = false;                         // çevrimiçi: sunucunun 'spikePlanted' onayı bekler
    }
  } else if (plantState.type === 'defuse') {
    SPIKE.setProgress('defuse', plantState.progress / ECON.DEFUSE_TIME, SPIKE.obj ? SPIKE.obj.position : P.pos);
    $('msg').textContent = `ÇÖZÜLÜYOR ${Math.min(100, Math.floor(plantState.progress / ECON.DEFUSE_TIME * 100))}%`;
    if (plantState.progress >= ECON.DEFUSE_TIME) {
      if (mode === 'off') SPIKE.reset();
      plantState.active = false;
    }
  }
}

addEventListener('mousedown', e => {
  if (!playing || buyOpen || escOpen) return;
  if (!locked) return $('c').requestPointerLock();
  if (e.button === 0) {
    mouseDown = true;
    if (!WEAPONS[curId()].auto) fire();
  }
  if (e.button === 2 && curId() !== 'spike') scope(!P.scoped);
});
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (!locked || escOpen) return;
  const k = CFG.sens * (P.scoped ? (WEAPONS[P.wid].scope ? .25 : .6) : 1);
  P.yaw -= e.movementX * k;
  P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - e.movementY * k));
});

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === $('c');
  if (!locked && playing && !buyOpen && !gameOver && !escOpen) {
    if (skipLockEsc) skipLockEsc = false;
    else openEsc();
  }
});

function spectate(dt) {
  const k = Math.min(1, dt * 15);
  for (const r of Object.values(remotes)) {
    if (!r.init) continue;
    if (r.hideT > 0 && (r.hideT -= dt) <= 0) r.g.visible = true;     // Reyna Dismiss bitti
    r.g.position.lerp(r.tp, k);
    r.g.rotation.y = r.yaw;
    const walking = r.alive && r.g.position.distanceTo(r.tp) > .1;
    const ast = animSt(!r.alive ? 'dead' : walking ? 'walk' : 'idle', r.pitch);
    r.fireT = Math.max(0, (r.fireT || 0) - dt * 8); ast.fire = r.fireT;            // atış sonrası kısa namlu alevi
    if (walking && (r.stepT = (r.stepT || 0) - dt) <= 0) {                          // mesafeye göre kısılan adım sesi
      r.stepT = .42;
      const dd = Math.hypot(r.g.position.x - P.pos.x, r.g.position.z - P.pos.z);
      if (dd < 28) PA.audio.step(Math.max(.05, 1 - dd / 28) * .7);
    }
    PA.animateAgent(r.g, dt, ast);
  }
  if (vm) vm.visible = P.alive && !(P.scoped && WEAPONS[P.wid].scope);
}

let last = performance.now(), netT = 0, mmT = 0, lastFrame = 0;
let pingMs = null, hintOn = false, ctxLost = false;
renderer.domElement.addEventListener('webglcontextlost', e => {   // GPU sıfırlanırsa oyun donmasın, toparlansın
  e.preventDefault(); ctxLost = true; reportErr('GPU bağlamı kayboldu — otomatik toparlanıyor…');
}, false);
renderer.domElement.addEventListener('webglcontextrestored', () => {
  ctxLost = false; Object.assign(CFG.gfx, GFX_PRESETS.low); applyGfx(); saveCFG();   // güvenli tarafta kal: düşük kalite
  const b = document.getElementById('errBanner'); if (b) b.textContent = '';
  feed('Grafik toparlandı (kalite düşürüldü)');
}, false);
// cheats.js için: main.js kapalı bir kapsamda olduğu için gerekenleri dışarı açar
window.TestAPI = {
  P, scene, bots, remotes,
  get mode() { return mode; }, get playing() { return playing; }, get myTeam() { return myTeam; }
};

(function loop(now) {
  requestAnimationFrame(loop);
  const cap = CFG.gfx.fpsCap;                                    // FPS sınırı: fazla kareleri atla
  if (cap) {
    const step = 1000 / cap;
    if (now - lastFrame < step - 1.5) return;
    lastFrame = now - ((now - lastFrame) % step);
  }
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;
  if (ctxLost) return;
  const needClick = playing && !gameOver && !locked && !escOpen && !buyOpen;   // fare kilidi yoksa girdi çalışmaz: kullanıcıyı uyar
  if (needClick !== hintOn) { hintOn = needClick; show('clickHint', needClick); }

  if (playing && !gameOver) {
    physics(dt);
    if (mouseDown && WEAPONS[curId()].auto) fire();
    updBots(now / 1000, dt);
    updatePlant(dt);
    if (SPIKE.planted) {
      const left = SPIKE.update(dt);
      if (mode === 'off' && left <= 0) { explodeFx(); SPIKE.reset(); P.hasSpike = true; }
    }
    SPIKE.animate(dt);
    updProjs(dt);
    updAbFx(dt);
    updUltTimers(dt);
    if (P.bladeT > 0 && (P.bladeT -= dt) <= 0) equip(P.primary || P.side);

    if (muzzleT > 0 && (muzzleT -= dt) <= 0) muzzleLight.intensity = 0;
    if (recoilAcc > 0 && now / 1000 - lastShot > .14) {            // ateş kesilince nişan yumuşakça iner
      const rd = recoilAcc * (1 - Math.exp(-dt * 5)); P.pitch -= rd; recoilAcc -= rd;
    }
    if (cam.fov !== fovT) {
      cam.fov = Math.abs(cam.fov - fovT) < .1 ? fovT : cam.fov + (fovT - cam.fov) * (1 - Math.exp(-dt * 18));
      cam.updateProjectionMatrix();
    }
    kick *= Math.pow(.001, dt);
    if (vm) {
      vm.position.z = -.5 + kick;
      vm.position.y = -.22 - (P.moving ? Math.abs(Math.sin(now / 120)) * .01 : 0) - (plantState.active && plantState.type === 'plant' ? .07 : 0);
    }

    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.t -= dt;
      if (f.spark) f.m.position.addScaledVector(f.m.userData.v, dt);
      if (f.t <= 0) {
        scene.remove(f.m);
        if (!f.shared) { if (f.m.geometry) f.m.geometry.dispose(); if (f.m.material) f.m.material.dispose(); }
        if (f.decal) decalCount--;
        fx.splice(i, 1);
      }
    }

    if (mode === 'on') {
      netT += dt;
      if (netT > .066) {
        netT = 0;
        Net.emit('pos', { x: P.pos.x, y: P.pos.y, z: P.pos.z, yaw: P.yaw, pitch: P.pitch, w: P.wid });
      }
    }

    hud();
    spectate(dt);
    sky.position.copy(cam.position);
    MapGen.follow(P.pos);
    mmT += dt;
    if (mmT > .05) {                                              // mini harita ~20 Hz
      mmT = 0;
      Minimap.draw({
        x: P.pos.x, z: P.pos.z, yaw: P.yaw,
        allies: Object.values(remotes).filter(r => r.team === myTeam && r.alive && r.init).map(r => ({ x: r.g.position.x, z: r.g.position.z })),
        enemies: mode === 'off' ? bots.filter(b => !b.dead).map(b => ({ x: b.g.position.x, z: b.g.position.z })) : [],
        spike: SPIKE.planted && SPIKE.obj ? { x: SPIKE.obj.position.x, z: SPIKE.obj.position.z } : null,
        drop: myTeam === 'A' && spikeSt.drop && !SPIKE.planted ? { x: spikeSt.drop.x, z: spikeSt.drop.z } : null
      });
    }
  }
  renderer.render(scene, cam);
  FPS.tick(now);                                                 // render'dan sonra: bu karenin istatistikleri güncel
})(performance.now());
})();
