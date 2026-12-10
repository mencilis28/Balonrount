(() => {
const $ = id => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hide', !v);
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const animSt = (st, pitch) => ({ speed: st === 'walk' ? 4.5 : 0, dead: st === 'dead', pitch: pitch || 0 });

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6ec6ff);
scene.fog = new THREE.Fog(0xa8dcff, 45, 155);
const cam = new THREE.PerspectiveCamera(75, 1, .05, 300);
cam.rotation.order = 'YXZ';
scene.add(cam);
const muzzleLight = new THREE.PointLight(0xffc266, 0, 14);   // sabit tek ışık: şarj/derleme maliyeti yok
muzzleLight.position.set(.25, -.1, -.9); cam.add(muzzleLight);
let muzzleT = 0, recoilAcc = 0, fovT = 75, dmgPool = 0;
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

MapGen.build(scene);
SPIKE.init(scene);
Minimap.init($('mm'));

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
  const d = MapGen.sun.position.clone().normalize();
  const sx = ((Math.atan2(d.z, -d.x) / (Math.PI * 2)) + 1) % 1 * W, sy = Math.acos(d.y) / Math.PI * H;
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, 90);
  glow.addColorStop(0, 'rgba(255,255,235,1)'); glow.addColorStop(.12, 'rgba(255,248,210,.9)'); glow.addColorStop(.3, 'rgba(255,240,190,.28)'); glow.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = glow; g.fillRect(sx - 90, sy - 90, 180, 180);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.BackSide, fog: false, depthWrite: false }));
  mesh.renderOrder = -10; mesh.frustumCulled = false; mesh.raycast = () => {};
  scene.add(mesh); return mesh;
})();

const QUALITY = { low: [1, false, 1024], med: [1.5, true, 1024], high: [2, true, 2048] };   // [pikselOranı, gölge, gölge haritası]
function applyQuality(q) {
  const Q = QUALITY[q] || QUALITY.med; CFG.quality = QUALITY[q] ? q : 'med';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q[0]));
  resize();
  renderer.shadowMap.enabled = Q[1];
  const sun = MapGen.sun;
  if (sun) {
    sun.castShadow = Q[1];
    if (sun.shadow.mapSize.x !== Q[2]) { sun.shadow.mapSize.set(Q[2], Q[2]); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  }
  scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  document.querySelectorAll('.qbtn').forEach(b => b.classList.toggle('on', b.dataset.q === CFG.quality));
}

let mode = 'off';
let playing = false, locked = false, buyOpen = false, escOpen = false, skipLockEsc = false;
let phase = 'live', timer = 105, round = 1, scores = { A: 0, B: 0 };
let myTeam = 'A', myId = null, gameOver = false;

const CFG = {
  sens: .0022,
  chLen: 8,
  chThick: 2,
  chGap: 6,
  chColor: '#00ff00',
  chDot: false,
  chDyn: true,
  quality: 'med', fps: false, vol: .75, mute: false
};
try { Object.assign(CFG, JSON.parse(localStorage.getItem('br_cfg') || '{}')); } catch (e) { /* depolama kapalı olabilir */ }
PA.audio.setVolume(CFG.vol); PA.audio.setMuted(CFG.mute);
function saveCFG() { try { CFG.vol = PA.audio.getVolume(); localStorage.setItem('br_cfg', JSON.stringify(CFG)); } catch (e) {} }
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
  $('cMute').checked = !!CFG.mute; $('cFps').checked = !!CFG.fps; show('fps', !!CFG.fps);
  $('rVol').value = Math.round(PA.audio.getVolume() * 100);
  $('vVol').textContent = Math.round(PA.audio.getVolume() * 100) + '%';
  applyCrosshair();
}

function initEscMenu() {
  document.querySelectorAll('.qbtn').forEach(b => { b.onclick = () => applyQuality(b.dataset.q); });
  $('cFps').onchange = e => { CFG.fps = e.target.checked; show('fps', CFG.fps); };
  $('rVol').oninput = e => { PA.audio.setVolume(+e.target.value / 100); CFG.vol = +e.target.value / 100; $('vVol').textContent = e.target.value + '%'; };
  $('cMute').onchange = e => { CFG.mute = e.target.checked; PA.audio.setMuted(CFG.mute); saveCFG(); };
  $('rSens').oninput = e => {
    const v = +e.target.value;
    CFG.sens = v / 1000;
    $('vSens').textContent = v.toFixed(2);
  };
  $('rLen').oninput = e => {
    CFG.chLen = +e.target.value;
    $('vLen').textContent = CFG.chLen + 'px';
    applyCrosshair();
  };
  $('rThick').oninput = e => {
    CFG.chThick = +e.target.value;
    $('vThick').textContent = CFG.chThick + 'px';
    applyCrosshair();
  };
  $('rGap').oninput = e => {
    CFG.chGap = +e.target.value;
    $('vGap').textContent = CFG.chGap + 'px';
  };
  $('cColor').oninput = e => {
    CFG.chColor = e.target.value;
    applyCrosshair();
  };
  $('cDot').onchange = e => {
    CFG.chDot = e.target.checked;
    applyCrosshair();
  };
  $('cDyn').onchange = e => {
    CFG.chDyn = e.target.checked;
  };
  $('bResetSet').onclick = () => {
    CFG.sens = .0022; CFG.chLen = 8; CFG.chThick = 2; CFG.chGap = 6;
    CFG.chColor = '#00ff00'; CFG.chDot = false; CFG.chDyn = true;
    PA.audio.setVolume(.75); PA.audio.setMuted(false); CFG.mute = false; CFG.fps = false;
    syncSettings();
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
applyQuality(CFG.quality);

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

function exitToMenu() {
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
  show('menu', true);
}

const P = {
  pos: new THREE.Vector3(0, 0, 18),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, hp: 100, alive: true, ground: true,
  credits: 800, primary: null, side: 'classic', cur: 'side', ammo: {},
  k: 0, d: 0, scoped: false, armor: 0, idx: 0, nde: false, speedT: 0, speedMult: 1, dash: null, bladeT: 0,
  agent: 'jett', ultCharge: 0
};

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
  const slot = id === 'blade' ? 'blade' : WEAPONS[id].melee ? 'knife' : (id === P.side ? 'side' : 'primary');
  P.cur = slot;
  if (vm) cam.remove(vm);
  vm = PA.buildWeaponModel(id);
  vm.position.set(.25, -.22, -.5);
  cam.add(vm);
  P.wid = id;
  reloading = 0;
  scope(false);
}
const curId = () => P.cur === 'blade' ? 'blade' : P.cur === 'knife' ? 'knife' : (P.cur === 'side' ? P.side : P.primary);

function scope(on) {
  const w = WEAPONS[P.wid];
  P.scoped = on;
  show('scope', on && w.scope);
  vm.visible = !(on && w.scope);
  fovT = on ? (w.scope ? 20 : 55) : 75;                      // döngüde yumuşak geçiş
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
  const positions = [[9, -21, 1], [28, 18, 1], [-20, -35, 0], [-24, 32, 0], [0, -7, 0]];
  positions.forEach(([x, z, m], i) => {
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
    const b = { bot: true, g, hp: 100, x, z, moves: m, ph: i * 2, dead: 0 };
    g.userData.hitboxes.forEach(o => o.userData.owner.ref = b);
    g.position.set(x, 0, z);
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
      b.g.position.y = 0;
    }
    const dx = b.moves ? Math.sin(t + b.ph) * 4 : 0;
    b.g.position.set(b.x + dx, b.g.position.y, b.z);
    const dist = Math.hypot(b.g.position.x - P.pos.x, b.g.position.z - P.pos.z);
    PA.animateAgent(b.g, dt, animSt(b.dead ? 'dead' : (b.moves && dist > 3 ? 'walk' : 'idle')));
  });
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
function hurtDir(id) {                                           // saldıranın dünyadaki yönü -> ekran dönüşü
  const rr = remotes[id]; if (!rr || !rr.init) return;
  const rel = Math.atan2(-(rr.g.position.x - P.pos.x), -(rr.g.position.z - P.pos.z)) - P.yaw;
  const el = $('dirInd'); el.style.transition = 'none'; el.style.transform = `rotate(${-rel}rad)`; el.style.opacity = 1;
  clearTimeout(dirT); dirT = setTimeout(() => { el.style.transition = 'opacity .6s ease-out'; el.style.opacity = 0; }, 350);
}
function flash() {
  document.body.style.boxShadow = 'inset 0 0 90px #f00';
  setTimeout(() => document.body.style.boxShadow = '', 150);
}

function tracer(a, b) {
  const l = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([a, b]),
    new THREE.LineBasicMaterial({ color: 0xffdd88 })
  );
  scene.add(l);
  fx.push({ m: l, t: .06 });
}

const hits = p => MapGen.hits(p);

function moveAxis(ax, d) {
  P.pos[ax] += d;
  let b = hits(P.pos);
  if (b) {
    if (b.max.y - P.pos.y <= .6 && b.max.y - P.pos.y > 0) {
      const y = P.pos.y;
      P.pos.y = b.max.y + .01;
      if (hits(P.pos)) P.pos.y = y, P.pos[ax] -= d;
    } else P.pos[ax] -= d;
  } else {
    const rh = MapGen.rampH(P.pos.x, P.pos.z);
    if (rh != null && rh - P.pos.y > .6) P.pos[ax] -= d;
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
  if (locked && !escOpen && (P.alive || P.nde)) { moveAxis('x', dx); moveAxis('z', dz); }
  P.moving = (f || s) && locked && !escOpen && P.alive;

  if (keys.Space && P.ground && locked && !escOpen && P.alive) { P.vel.y = 7; P.ground = false; }
  const rf0 = MapGen.rampH(P.pos.x, P.pos.z);
  if (rf0 != null && P.ground && P.vel.y <= 0 && P.pos.y > rf0 && P.pos.y - rf0 < .6) P.pos.y = rf0;
  P.vel.y -= 22 * dt;
  const oy = P.pos.y;
  P.pos.y += P.vel.y * dt;
  P.ground = false;
  const fy = MapGen.rampH(P.pos.x, P.pos.z);
  const floorY = fy == null ? 0 : fy;
  if (P.pos.y <= floorY) { P.pos.y = floorY; P.vel.y = 0; P.ground = true; }
  const b = hits(P.pos);
  if (b) {
    if (P.vel.y <= 0 && oy >= b.max.y - .05) {
      P.pos.y = b.max.y; P.vel.y = 0; P.ground = true;
    } else {
      P.pos.y = oy;
      P.vel.y = Math.min(0, P.vel.y);
    }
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
  if (!P.alive || reloading || now - lastShot < w.rate || buyOpen || escOpen) return;
  if (mode === 'on' && phase !== 'live') return;
  const a = w.melee ? null : ammoFor(id);
  if (a && a.mag <= 0) { PA.audio.click(); lastShot = now; return; }
  lastShot = now;
  if (a) a.mag--;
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
    const wh = ray.intersectObjects(MapGen.meshes, false)[0];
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
  if (w.melee || reloading) return;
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
const disposeObj = m => { scene.remove(m); if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); };
const abLeft = k => { const d = abSnap.d; return d && d[k] ? Math.max(0, d[k].cd - (performance.now() - abSnap.t0) / 1000) : 0; };

function useAbility(slot) {
  if (!playing || buyOpen || escOpen) return;
  if (mode !== 'on') { feed('Yetenekler yalnızca çevrimiçi modda'); return; }
  if (phase !== 'live') return;
  const def = AGENTS[P.agent] && AGENTS[P.agent].abilities[slot];
  if (!def) return;
  if (!P.alive && !(P.agent === 'clove' && slot === 'E')) return;
  cam.getWorldDirection(tmpV);
  const d = { slot, cid: ++castId, ox: P.pos.x, oy: def.kind === 'proj' ? P.pos.y + 1.6 : P.pos.y, oz: P.pos.z, dx: tmpV.x, dy: tmpV.y, dz: tmpV.z };
  if (def.kind === 'place') {
    ray.setFromCamera({ x: 0, y: 0 }, cam); ray.far = def.range;
    const h = ray.intersectObjects(MapGen.meshes, false)[0];
    const pt = h ? h.point : cam.position.clone().addScaledVector(tmpV, def.range);
    d.tx = pt.x; d.ty = Math.max(0, pt.y); d.tz = pt.z;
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
  if (ev.kind === 'proj') {
    const pr = def.proj;
    const m = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), new THREE.MeshBasicMaterial({ color: AGENTS[ev.agent].color }));
    m.position.set(ev.ox, ev.oy, ev.oz); scene.add(m);
    projs[ev.id] = { m, pr, mine, age: 0, sent: false, vx: ev.dx * pr.speed, vy: ev.dy * pr.speed, vz: ev.dz * pr.speed };
  } else if (ev.kind === 'wall') {
    const g = ev.geo, z = def.zone;
    let m;
    if (z.type === 'firewall') {
      const dx = g.x1 - g.x0, dz = g.z1 - g.z0;
      m = new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, Math.hypot(dx, dz)), fxMat(ZCOL.firewall, .55));
      m.position.set((g.x0 + g.x1) / 2, g.y + g.h / 2, (g.z0 + g.z1) / 2);
      m.rotation.y = Math.atan2(dx, dz);
      scene.add(m); zonesFx.push({ m, left: z.dur });
    } else {
      m = new THREE.Mesh(new THREE.BoxGeometry(g.x1 - g.x0, g.h, g.z1 - g.z0), fxMat(ZCOL.barrier, .5));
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
  const geo = rs.type === 'fire' ? new THREE.CylinderGeometry(r, r, .3, 24) : new THREE.SphereGeometry(r, 18, 12);
  const m = new THREE.Mesh(geo, fxMat(col, rs.type === 'smoke' ? .85 : .28));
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
      let hit = p.age >= p.pr.fuse;
      if (pos.y <= .12) { pos.y = .12; hit = true; }
      else if (MapGen.boxes.some(b => b.containsPoint(pos)) || MapGen.dyn.some(d => d.box.containsPoint(pos))) { pos.copy(prev); hit = true; }
      else if (pos.y < (MapGen.rampH(pos.x, pos.z) ?? -1)) { pos.copy(prev); hit = true; }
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
  const a = w.melee ? null : ammoFor(id);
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

  updateAbilityHUD();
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
  P.pos.set(sp.x, 0, sp.z);
  P.yaw = sp.yaw;
  P.pitch = 0;
  P.vel.set(0, 0, 0);
}

$('bPractice').onclick = () => {
  mode = 'off';
  makeBots();
  MapGen.setBarriers(false);
  spawn();
  start();
};

const NET = () => {
  const s = Net.connect();
  if (!s) { $('err').textContent = 'Sunucu bulunamadı: npm start ile çalıştırın'; return null; }
  if (s._init) return s;
  s._init = true;
  mode = 'on';
  const nm = () => $('name').value || 'Ajan';

  s.on('err', e => {
    $('err').textContent = e;
    $('lerr').textContent = e;
    $('bReady').disabled = false;
  });
  s.on('joined', d => {
    myId = d.id;
    $('lc').textContent = d.code;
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
    P.speedT = 0; P.dash = null; P.bladeT = 0;
    if (P.cur === 'blade') equip(P.primary || P.side);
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
  s.on('rib', d => { if (d.id === myId) { P.pos.set(d.x, d.y, d.z); P.vel.set(0, 0, 0); } });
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
  });
  s.on('plantStart', d => { if (d.id !== myId) remoteProg = { id: d.id, type: 'plant', p: 0 }; });
  s.on('defuseStart', d => { if (d.id !== myId) remoteProg = { id: d.id, type: 'defuse', p: d.p || 0 }; });
  s.on('plantProgress', d => { if (remoteProg && d.id === remoteProg.id && remoteProg.type === 'plant') remoteProg.p = d.p; });
  s.on('defuseProgress', d => { if (remoteProg && d.id === remoteProg.id && remoteProg.type === 'defuse') remoteProg.p = d.p; });
  ['plantCancel', 'defuseCancel', 'spikePlanted', 'spikeDefused', 'spikeExploded', 'round'].forEach(ev => s.on(ev, () => { remoteProg = null; }));
  setInterval(() => { const t0 = performance.now(); s.emit('ping2', 0, () => { pingMs = Math.round(performance.now() - t0); }); }, 2000);
  s.on('connect_error', () => { $('err').textContent = 'Sunucuya ulaşılamıyor'; });
  s._nm = nm;
  return s;
};

function setRemoteWeapon(r, w) {
  r.w = w;
  PA.setCharWeapon(r.g, w);
}

$('bCreate').onclick = () => {
  const s = NET();
  if (s) s.emit('create', $('name').value || 'Ajan');
};
$('bJoin').onclick = () => {
  const s = NET();
  if (s) s.emit('join', $('code').value.trim(), $('name').value || 'Ajan');
};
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
  }
  if (e.code === 'KeyQ') useAbility('Q');
  if (e.code === 'KeyE') useAbility('E');
  if (e.code === 'KeyC') useAbility('C');
  if (e.code === 'KeyX') useAbility('X');
  if (e.code === 'KeyF') tryPlantOrDefuse();
  if (e.code === 'KeyP' && mode === 'off') P.credits = 9999;
});

addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Tab') show('board', false);
  if (e.code === 'KeyF') cancelPlantOrDefuse();
});

let plantState = { active: false, progress: 0, type: null };
let remoteProg = null;                                   // başka oyuncunun kurma/çözme ilerlemesi {id,type,p}
function tryPlantOrDefuse() {
  if (!P.alive || escOpen) return;
  if (mode === 'on' && phase !== 'live') return;
  const site = MapGen.inSite(P.pos);
  if (myTeam === 'A' && site && !SPIKE.planted) {
    plantState = { active: true, progress: 0, type: 'plant', site };
    if (mode === 'on') Net.emit('plantStart');
  } else if (myTeam === 'B' && SPIKE.planted && SPIKE.obj) {
    const dist = Math.hypot(P.pos.x - SPIKE.obj.position.x, P.pos.z - SPIKE.obj.position.z);
    if (dist < 3) {
      plantState = { active: true, progress: 0, type: 'defuse' };
      if (mode === 'on') Net.emit('defuseStart');
    }
  }
}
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
      if (mode === 'off') SPIKE.plant(P.pos.clone(), plantState.site);
      plantState.active = false;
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
  if (e.button === 2) scope(!P.scoped);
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

let last = performance.now(), netT = 0, mmT = 0, fpsN = 0, fpsT = performance.now();
let pingMs = null;
(function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;

  if (playing && !gameOver) {
    physics(dt);
    if (mouseDown && WEAPONS[curId()].auto) fire();
    updBots(now / 1000, dt);
    updatePlant(dt);
    if (SPIKE.planted) {
      const left = SPIKE.update(dt);
      if (mode === 'off' && left <= 0) { explodeFx(); SPIKE.reset(); }
    }
    updProjs(dt);
    updAbFx(dt);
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
      vm.position.y = -.22 - (P.moving ? Math.abs(Math.sin(now / 120)) * .01 : 0);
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
    mmT += dt;
    if (mmT > .05) {                                              // mini harita ~20 Hz
      mmT = 0;
      Minimap.draw({
        x: P.pos.x, z: P.pos.z, yaw: P.yaw,
        allies: Object.values(remotes).filter(r => r.team === myTeam && r.alive && r.init).map(r => ({ x: r.g.position.x, z: r.g.position.z })),
        enemies: mode === 'off' ? bots.filter(b => !b.dead).map(b => ({ x: b.g.position.x, z: b.g.position.z })) : [],
        spike: SPIKE.planted && SPIKE.obj ? { x: SPIKE.obj.position.x, z: SPIKE.obj.position.z } : null
      });
    }
    fpsN++;
    if (CFG.fps && now - fpsT > 500) {
      const i = renderer.info;
      $('fps').textContent = `${Math.round(fpsN * 1000 / (now - fpsT))} FPS · ${i.render.calls} çizim · ${(i.render.triangles / 1000).toFixed(0)}k üçgen · ${i.memory.geometries} geo${mode !== 'off' && pingMs != null ? ' · ' + pingMs + ' ms' : ''}`;
      fpsN = 0; fpsT = now;
    }
  }
  renderer.render(scene, cam);
})(performance.now());
})();
