const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const srv = http.createServer(app);
const io = new Server(srv);
app.use(express.static('public'));

const rooms = {};
const WD = {
  classic: [26, .17], shorty: [12, .75], frenzy: [26, .11], ghost: [30, .2], sheriff: [55, .4],
  stinger: [27, .07], spectre: [26, .075],
  bucky: [20, .7], judge: [15, .2],
  bulldog: [36, .1], guardian: [65, .35], phantom: [39, .09], vandal: [40, .1],
  marshal: [101, .5], outlaw: [130, .35], operator: [150, 1.2],
  ares: [30, .1], odin: [38, .08],
  knife: [50, .55]
};
const MULT = { head: 3, body: 1, leg: .8 };
const ROUNDS = 11;

const PRICES = {
  classic: 0, shorty: 300, frenzy: 450, ghost: 500, sheriff: 800,
  stinger: 1100, spectre: 1600,
  bucky: 850, judge: 1850,
  bulldog: 2050, guardian: 2250, phantom: 2900, vandal: 2900,
  marshal: 950, outlaw: 2400, operator: 4700,
  ares: 1600, odin: 3200,
  knife: 0
};

const list = r => Object.values(r.players).map(p => ({
  id: p.id, name: p.name, team: p.team, ready: p.ready, hp: p.hp, k: p.k, d: p.d,
  agent: p.agent || 'jett', credits: p.credits ?? 800, alive: p.alive !== false
}));
const alive = (r, t) => Object.values(r.players).filter(p => p.team === t && p.hp > 0).length;
const teams = r => new Set(Object.values(r.players).map(p => p.team)).size;

function resetRound(r) {
  Object.values(r.players).forEach(p => {
    p.hp = 100 + (p.shield || 0);
    p.alive = true;
    p.defusing = 0;
    p.planting = 0;
  });
  r.spike = { planted: false, timer: 45, x: 0, y: 0, z: 0, site: null, defuse: 0, defuser: null, planter: null };
  r.buyTime = 12;
  r.phase = 'buy';
  r.t = 12;
}

function startRound(r) {
  if (!r || r.over) return;
  r.round++;
  if (r.round > ROUNDS) return endMatch(r);
  resetRound(r);
  io.to(r.code).emit('round', {
    round: r.round, scores: r.scores, players: list(r), phase: 'buy', t: r.t
  });
}

function endMatch(r) {
  clearInterval(r.iv);
  r.phase = 'end';
  const winner = r.scores.A > r.scores.B ? 'A' : (r.scores.B > r.scores.A ? 'B' : '-');
  io.to(r.code).emit('matchEnd', { winner, scores: r.scores, players: list(r) });
}

function endRound(r, winner, reason) {
  if (!r || r.phase === 'end' || r.phase === 'matchEnd') return;
  r.phase = 'end';
  if (winner === 'A' || winner === 'B') r.scores[winner]++;

  Object.values(r.players).forEach(p => {
    if (p.team === winner) p.credits = Math.min(9000, (p.credits ?? 800) + 3000);
    else p.credits = Math.min(9000, (p.credits ?? 800) + 1900 + (r.round < 3 ? 400 : 0));
  });

  io.to(r.code).emit('roundEnd', {
    winner, scores: r.scores, players: list(r), reason: reason || 'elimination'
  });

  const matchDone = r.scores.A >= 6 || r.scores.B >= 6 || r.round >= ROUNDS;
  if (matchDone) setTimeout(() => endMatch(r), 3000);
  else setTimeout(() => { if (rooms[r.code] && !r.over) startRound(r); }, 5000);
}

function begin(r) {
  r.round = 0;
  r.scores = { A: 0, B: 0 };
  r.started = true;
  r.over = false;
  Object.values(r.players).forEach(p => { p.credits = 800; p.k = 0; p.d = 0; p.shield = 0; });
  io.to(r.code).emit('start');
  startRound(r);

  clearInterval(r.iv);
  r.iv = setInterval(() => {
    if (!r || r.over || r.phase === 'end' || r.phase === 'matchEnd') return;
    r.t--;
    io.to(r.code).emit('tick', { phase: r.phase, t: r.t, spike: r.spike });

    if (r.spike && r.spike.planted && r.phase === 'live') {
      r.spike.timer--;
      if (r.spike.timer <= 0) {
        io.to(r.code).emit('spikeExploded', { x: r.spike.x, y: r.spike.y, z: r.spike.z });
        endRound(r, 'A', 'spike');
        return;
      }
    }

    if (r.t <= 0) {
      if (r.phase === 'buy') {
        r.phase = 'live';
        r.t = 105;
      } else if (r.phase === 'live') {
        if (r.spike && r.spike.planted) {
          io.to(r.code).emit('spikeExploded', { x: r.spike.x, y: r.spike.y, z: r.spike.z });
          endRound(r, 'A', 'spike');
        } else {
          endRound(r, 'B', 'time');
        }
      }
    }
  }, 1000);
}

io.on('connection', s => {
  let r = null;

  const join = (code, name) => {
    r = rooms[code];
    if (!r) return s.emit('err', 'Oda bulunamadı');
    if (r.started) return s.emit('err', 'Maç başlamış');
    if (Object.keys(r.players).length >= 10) return s.emit('err', 'Oda dolu');
    s.join(code);
    r.players[s.id] = {
      id: s.id, name: String(name || 'Oyuncu').slice(0, 14), team: 'A', ready: false,
      hp: 100, k: 0, d: 0, shield: 0, agent: 'jett', credits: 800,
      x: 0, y: 0, z: 0, last: {}, alive: true
    };
    s.emit('joined', { code, id: s.id });
    io.to(code).emit('lobby', list(r));
  };

  s.on('create', n => {
    let c;
    do c = String(Math.floor(10000 + Math.random() * 90000));
    while (rooms[c]);
    rooms[c] = {
      code: c, players: {}, started: false, scores: { A: 0, B: 0 }, round: 0,
      phase: 'buy', t: 12, spike: null, over: false
    };
    join(c, n);
  });

  s.on('join', (c, n) => join(String(c), n));

  s.on('team', t => {
    if (r && !r.started && r.players[s.id] && (t === 'A' || t === 'B')) {
      r.players[s.id].team = t;
      r.players[s.id].ready = false;
      io.to(r.code).emit('lobby', list(r));
    }
  });

  s.on('agent', a => {
    if (r && !r.started && r.players[s.id] && ['jett', 'phoenix', 'reyna', 'sage'].includes(a)) {
      r.players[s.id].agent = a;
      io.to(r.code).emit('lobby', list(r));
    }
  });

  s.on('ready', () => {
    if (!r || r.started) return;
    r.players[s.id].ready = true;
    io.to(r.code).emit('lobby', list(r));
    const ps = Object.values(r.players);
    if (!ps.every(p => p.ready)) return;
    if (ps.length < 2 || teams(r) < 2) {
      ps.forEach(p => p.ready = false);
      io.to(r.code).emit('lobby', list(r));
      return io.to(r.code).emit('err', 'Her takımda en az 1 oyuncu olmalı');
    }
    begin(r);
  });

  s.on('buy', (w) => {
    if (!r || !r.players[s.id]) return;
    const p = r.players[s.id];
    if (r.phase !== 'buy') return;
    const price = PRICES[w];
    if (price === undefined) return;
    if ((p.credits ?? 0) < price) return;
    p.credits -= price;
    s.emit('bought', { w, credits: p.credits });
  });

  s.on('shield', v => {
    if (r && r.players[s.id] && r.phase === 'buy' && (v === 25 || v === 50)) {
      const cost = v === 25 ? 400 : 1000;
      const p = r.players[s.id];
      if ((p.credits ?? 0) < cost) return;
      p.credits -= cost;
      p.shield = v;
      p.hp = 100 + v;
      s.emit('bought', { w: 'shield', shield: v, hp: p.hp, credits: p.credits });
    }
  });

  s.on('pos', d => {
    if (!r || !r.players[s.id]) return;
    const p = r.players[s.id];
    p.x = +d.x || 0; p.y = +d.y || 0; p.z = +d.z || 0;
    s.to(r.code).emit('pos', { id: s.id, ...d });
  });

  s.on('shot', d => {
    if (r && r.phase === 'live' && r.players[s.id] && r.players[s.id].hp > 0)
      s.to(r.code).emit('shot', { id: s.id, ...d });
  });

  s.on('hit', ({ id, w, part, dist }) => {
    if (!r || r.phase !== 'live') return;
    const t = r.players[id], k = r.players[s.id], wd = WD[w], m = MULT[part];
    if (!t || !k || !wd || !m || t.hp <= 0 || k.hp <= 0 || t.team === k.team) return;
    const now = Date.now();
    if (now - (k.last[w] || 0) < wd[1] * 1000 * 0.85) return;
    k.last[w] = now;
    if (w === 'knife' && Math.hypot(t.x - k.x, t.z - k.z) > 4) return;
    let dmg = wd[0] * m;
    if (dist && dist > 30) dmg *= Math.max(.5, 1 - (dist - 30) / 80);
    t.hp = Math.max(0, t.hp - dmg);
    if (t.hp <= 0) {
      t.d++;
      k.k++;
      t.alive = false;
      k.credits = Math.min(9000, (k.credits ?? 800) + 200);
    }
    io.to(r.code).emit('hp', {
      id, hp: t.hp, killer: t.hp <= 0 ? s.id : null, players: list(r)
    });
    if (alive(r, 'A') === 0 && !(r.spike && r.spike.planted)) endRound(r, 'B', 'elimination');
    else if (alive(r, 'B') === 0) endRound(r, 'A', 'elimination');
  });

  // Spike olayları (istemciyle uyumlu)
  s.on('plantStart', () => {
    if (!r || r.phase !== 'live' || !r.spike || r.spike.planted) return;
    const p = r.players[s.id];
    if (!p || p.team !== 'A' || p.hp <= 0) return;
    r.spike.planter = s.id;
  });

  s.on('plantTick', ({ progress, site }) => {
    if (!r || r.phase !== 'live' || !r.spike || r.spike.planted) return;
    const p = r.players[s.id];
    if (!p || p.team !== 'A' || p.hp <= 0) return;
    if (progress >= 3) {
      r.spike = {
        planted: true, timer: 45,
        x: p.x, y: p.y, z: p.z, site: site || 'A',
        defuse: 0, defuser: null, planter: s.id
      };
      io.to(r.code).emit('spikePlanted', r.spike);
    }
  });

  s.on('defuseStart', () => {
    if (!r || r.phase !== 'live' || !r.spike || !r.spike.planted) return;
    const p = r.players[s.id];
    if (!p || p.team !== 'B' || p.hp <= 0) return;
    r.spike.defuser = s.id;
    r.spike.defuse = 0;
  });

  s.on('defuseTick', ({ progress }) => {
    if (!r || r.phase !== 'live' || !r.spike || !r.spike.planted) return;
    const p = r.players[s.id];
    if (!p || p.team !== 'B' || p.hp <= 0) return;
    r.spike.defuse = progress;
    if (progress >= 7) {
      r.spike.planted = false;
      io.to(r.code).emit('spikeDefused');
      endRound(r, 'B', 'defuse');
    }
  });

  s.on('defuseCancel', () => {
    if (!r || !r.spike) return;
    r.spike.defuse = 0;
    r.spike.defuser = null;
  });

  s.on('ability', ({ agent, slot, x, y, z, yaw }) => {
    if (!r || r.phase !== 'live') return;
    s.to(r.code).emit('ability', { id: s.id, agent, slot, x, y, z, yaw });
  });

  s.on('ult', () => {
    if (!r || !r.players[s.id]) return;
    r.players[s.id].ultReady = true;
    s.emit('ultReady', {});
  });

  s.on('disconnect', () => {
    if (!r) return;
    delete r.players[s.id];
    const n = Object.keys(r.players).length;
    if (!n) { clearInterval(r.iv); r.over = true; delete rooms[r.code]; return; }
    io.to(r.code).emit('left', s.id);
    io.to(r.code).emit('lobby', list(r));
    if (r.started && r.phase !== 'end') {
      if (teams(r) < 2) { r.over = true; endMatch(r); }
      else if (r.phase === 'live') {
        if (alive(r, 'A') === 0) endRound(r, 'B', 'disconnect');
        else if (alive(r, 'B') === 0) endRound(r, 'A', 'disconnect');
      }
    }
  });
});

srv.listen(process.env.PORT || 3000, () => console.log('VALO3D → http://localhost:3000'));
```[cite: 3]

---

### Düzeltilmiş `public/js/main.js`

```javascript
(() => {
const $ = id => document.getElementById(id);
const show = (id, v = true) => $(id).classList.toggle('hide', !v);

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true });
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2733);
scene.fog = new THREE.Fog(0x1b2733, 30, 120);
const cam = new THREE.PerspectiveCamera(75, 1, .05, 300);
cam.rotation.order = 'YXZ';
scene.add(cam);
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  cam.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

MapGen.build(scene);
SPIKE.init(scene);

let mode = 'off';
let playing = false, locked = false, buyOpen = false;
let phase = 'live', timer = 105, round = 1, scores = { A: 0, B: 0 };
let myTeam = 'A', myId = null, gameOver = false;

const P = {
  pos: new THREE.Vector3(0, 0, 18),
  vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, hp: 100, alive: true, ground: true,
  credits: 800, primary: null, side: 'classic', cur: 'side', ammo: {},
  k: 0, d: 0, scoped: false, shield: 0, idx: 0,
  agent: 'jett', ultCharge: 0, cooldowns: { Q: 0, E: 0, C: 0, X: 0 }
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
  const slot = WEAPONS[id].melee ? 'knife' : (id === P.side ? 'side' : 'primary');
  P.cur = slot;
  if (vm) cam.remove(vm);
  vm = PA.buildWeaponModel(id);
  vm.position.set(.25, -.22, -.5);
  cam.add(vm);
  P.wid = id;
  reloading = 0;
  scope(false);
}
const curId = () => P.cur === 'knife' ? 'knife' : (P.cur === 'side' ? P.side : P.primary);

function scope(on) {
  const w = WEAPONS[P.wid];
  P.scoped = on;
  show('scope', on && w.scope);
  if (vm) vm.visible = !(on && w.scope);
  cam.fov = on ? (w.scope ? 20 : 55) : 75;
  cam.updateProjectionMatrix();
}

function addRemote(p) {
  const color = p.team === 'A' ? 0xff4655 : 0x33aaff;
  const g = PA.buildAgent(color, p.team);
  g.userData.hitboxes = [];
  g.traverse(o => {
    if (o.isMesh) {
      const py = o.position.y;
      o.userData.mult = py > 1.5 ? 3 : py < 1.0 ? .8 : 1;
      o.userData.owner = p.id;
      g.userData.hitboxes.push(o);
      targets.push(o);
    }
  });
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
  const positions = [[-8, -8, 0], [8, -12, 1], [0, -18, 0], [-20, 8, 1], [15, 6, 0]];
  positions.forEach(([x, z, m], i) => {
    const g = PA.buildAgent(0xcc3344, 'bot');
    g.userData.hitboxes = [];
    g.traverse(o => {
      if (o.isMesh) {
        const py = o.position.y;
        o.userData.mult = py > 1.5 ? 3 : py < 1.0 ? .8 : 1;
        o.userData.owner = { bot: true, ref: null };
        g.userData.hitboxes.push(o);
        targets.push(o);
      }
    });
    const b = { bot: true, g, hp: 100, x, z, moves: m, ph: i * 2, dead: 0 };
    g.userData.hitboxes.forEach(o => o.userData.owner.ref = b);
    g.position.set(x, 0, z);
    scene.add(g);
    bots.push(b);
  });
}

function updBots(t) {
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
    PA.animateAgent(b.g, 1 / 60, b.dead ? 'dead' : (dist < 3 ? 'idle' : 'walk'));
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

const hits = (p) => {
  const mn = [p.x - .35, p.y, p.z - .35];
  const mx = [p.x + .35, p.y + 1.8, p.z + .35];
  const L = MapGen.active ? MapGen.boxes.concat(MapGen.barrierBoxes) : MapGen.boxes;
  for (const b of L) {
    if (mx[0] > b.min.x && mn[0] < b.max.x &&
        mx[1] > b.min.y && mn[1] < b.max.y &&
        mx[2] > b.min.z && mn[2] < b.max.z) return b;
  }
  return null;
};

function moveAxis(ax, d) {
  P.pos[ax] += d;
  let b = hits(P.pos);
  if (b) {
    if (b.max.y - P.pos.y <= .6 && b.max.y - P.pos.y > 0) {
      const y = P.pos.y;
      P.pos.y = b.max.y + .01;
      if (hits(P.pos)) { P.pos.y = y; P.pos[ax] -= d; }
    } else P.pos[ax] -= d;
  }
}

function physics(dt) {
  let f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  let s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const w = WEAPONS[P.wid];
  const buyLock = (mode === 'on' && phase === 'buy');
  const sp = 6 * w.spd * (keys.ShiftLeft ? .45 : 1) * (buyOpen || !P.alive || buyLock ? 0 : 1);
  const l = Math.hypot(f, s) || 1;
  f /= l; s /= l;
  const dx = (-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s) * sp * dt;
  const dz = (-Math.cos(P.yaw) * f - Math.sin(P.yaw) * s) * sp * dt;
  if (locked && P.alive) { moveAxis('x', dx); moveAxis('z', dz); }
  P.moving = (f || s) && locked && P.alive;

  if (keys.Space && P.ground && locked && P.alive) { P.vel.y = 7; P.ground = false; }
  P.vel.y -= 22 * dt;
  const oy = P.pos.y;
  P.pos.y += P.vel.y * dt;
  P.ground = false;
  if (P.pos.y <= 0) { P.pos.y = 0; P.vel.y = 0; P.ground = true; }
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

  if (P.dashTimer > 0) P.dashTimer -= dt;
  if (P.ghostTimer > 0) P.ghostTimer -= dt;
  if (P.empressTimer > 0) P.empressTimer -= dt;
  if (P.returnTimer > 0) {
    P.returnTimer -= dt;
    if (P.returnTimer <= 0 && P.returnPos) { P.pos.copy(P.returnPos); P.returnPos = null; }
  }
  if (P.healTimer > 0) {
    P.healTimer -= dt;
    P.hp = Math.min(100 + P.shield, P.hp + 20 * dt);
  }

  cam.position.set(P.pos.x, P.pos.y + 1.6, P.pos.z);
  cam.rotation.set(P.pitch, P.yaw, 0);
}

const ray = new THREE.Raycaster();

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
  if (!P.alive || reloading || now - lastShot < w.rate || buyOpen) return;
  if (mode === 'on' && phase === 'buy') return;
  const a = w.melee ? null : ammoFor(id);
  if (a && a.mag <= 0) { PA.audio.click(); lastShot = now; return; }
  lastShot = now;
  if (a) a.mag--;
  PA.audio.shot(id);
  kick = w.melee ? .15 : .06 + w.rec * 2;
  if (vm && vm.userData.mf) {
    vm.userData.mf.visible = true;
    vm.userData.lt.intensity = 2;
    setTimeout(() => {
      if (vm && vm.userData.mf) {
        vm.userData.mf.visible = false;
        vm.userData.lt.intensity = 0;
      }
    }, 50);
  }

  if (mode === 'on' && !w.melee) {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(cam.rotation).normalize();
    Net.emit('shot', { w: id, x: cam.position.x, y: cam.position.y, z: cam.position.z, dx: dir.x, dy: dir.y, dz: dir.z });
  }

  const sp = spreadNow();
  for (let i = 0; i < (w.pellets || 1); i++) {
    ray.setFromCamera({ x: (Math.random() - .5) * sp * 2, y: (Math.random() - .5) * sp * 2 }, cam);
    ray.far = w.melee ? 2.2 : 200;
    const th = ray.intersectObjects(targets.filter(o => o.parent && o.parent.visible), false)[0];
    const wh = ray.intersectObjects(MapGen.meshes, false)[0];

    if (th && (!wh || th.distance < wh.distance)) {
      const mult = th.object.userData.mult;
      const owner = th.object.userData.owner;
      let dmg = w.dmg * mult;
      if (w.falloff && th.distance > w.falloff) {
        dmg *= Math.max(.3, 1 - (th.distance - w.falloff) / 30);
      }
      if (mult === 3) PA.audio.head(); else PA.audio.hit();
      $('hit').style.opacity = 1;
      setTimeout(() => $('hit').style.opacity = 0, 80);

      if (owner && owner.ref) {
        owner.ref.hp -= dmg;
        if (owner.ref.hp <= 0 && !owner.ref.dead) {
          owner.ref.dead = performance.now() + 3000;
          feed('Hedef indirildi!');
        }
      } else if (remotes[owner] && remotes[owner].team !== myTeam && remotes[owner].alive) {
        Net.emit('hit', {
          id: owner, w: id,
          part: mult === 3 ? 'head' : mult === 1 ? 'body' : 'leg',
          dist: th.distance
        });
      }
    } else if (wh) {
      decal(wh);
    }
  }

  if (w.rec) {
    P.pitch += w.rec * (P.scoped ? .6 : 1) * (keys.ShiftLeft ? .6 : 1);
    P.yaw += (Math.random() - .5) * w.rec * 1.2;
  }
  if (a && a.mag === 0 && a.res > 0) reload();
}

function decal(h) {
  const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
  const d = new THREE.Mesh(
    new THREE.CircleGeometry(.05, 8),
    new THREE.MeshBasicMaterial({ color: 0x000000 })
  );
  d.position.copy(h.point).addScaledVector(n, .01);
  d.lookAt(h.point.clone().add(n));
  scene.add(d);
  fx.push({ m: d, t: 20 });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(
      new THREE.BoxGeometry(.02, .02, .02),
      new THREE.MeshBasicMaterial({ color: 0xffcc44 })
    );
    s.position.copy(h.point);
    s.userData.v = n.clone().add(
      new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5)
    ).multiplyScalar(3);
    scene.add(s);
    fx.push({ m: s, t: .4, spark: true });
  }
}

function reload() {
  const id = curId(), w = WEAPONS[id];
  if (w.melee || reloading) return;
  const a = ammoFor(id);
  if (a.mag >= w.mag || a.res <= 0) return;
  PA.audio.reload();
  reloading = 1.4;
  setTimeout(() => {
    if (!reloading) return;
    const n = Math.min(w.mag - a.mag, a.res);
    a.mag += n; a.res -= n;
    reloading = 0;
  }, 1400);
}

function useAbility(slot) {
  if (!playing || !P.alive || buyOpen) return;
  const agent = AGENTS[P.agent];
  if (!agent) return;
  const ab = agent[slot];
  if (!ab) return;
  if (ab.ult) {
    if (P.ultCharge < agent.ultCost) return;
    P.ultCharge = 0;
  } else {
    if (P.cooldowns[slot] > 0) return;
    P.cooldowns[slot] = ab.cd;
  }
  ab.use(P, scene, cam);
  if (mode === 'on') {
    Net.emit('ability', {
      agent: P.agent, slot, x: P.pos.x, y: P.pos.y, z: P.pos.z, yaw: P.yaw
    });
  }
  updateAbilityHUD();
}

function updateAbilityHUD() {
  const agent = AGENTS[P.agent];
  if (!agent) return;
  ['Q', 'E', 'C', 'X'].forEach(slot => {
    const el = document.querySelector(`.ab[data-k="${slot}"]`);
    if (!el) return;
    const ab = agent[slot];
    el.querySelector('.ab-name').textContent = ab.name;
    el.classList.toggle('on-cd', !ab.ult && P.cooldowns[slot] > 0);
    el.querySelector('.ab-cd').textContent = !ab.ult && P.cooldowns[slot] > 0 ? Math.ceil(P.cooldowns[slot]) : '';
  });
  $('an').textContent = agent.name;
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
        if (mode === 'off' || P.credits >= p) {
          if (mode === 'on') Net.emit('buy', k);
          give(k);
          PA.audio.buy();
          refreshBuy();
        }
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
    b.textContent = `${s.n} — ${s.price}₡`;
    b.onclick = () => {
      if (mode === 'off' || P.credits >= s.price) {
        if (mode === 'on') Net.emit('shield', s.v);
        else { P.shield = s.v; P.hp = 100 + s.v; }
        PA.audio.buy();
        refreshBuy();
      }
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
  if (!playing) return;
  if (mode === 'on' && phase !== 'buy') return;
  buyOpen = !buyOpen;
  show('buy', buyOpen);
  refreshBuy();
  if (buyOpen) document.exitPointerLock();
  else $('c').requestPointerLock();
}

function board() {
  const rows = [{ name: $('name')?.value || 'Sen', team: myTeam, k: P.k, d: P.d }]
    .concat(mode === 'on' ? (window._pl || []).filter(p => p.id !== myId) : []);
  $('bt').innerHTML = '<tr><th>Oyuncu</th><th>Takım</th><th>K</th><th>D</th></tr>' +
    rows.map(p => `<tr><td>${p.name}</td><td>${p.team}</td><td>${p.k}</td><td>${p.d}</td></tr>`).join('');
}

function hud() {
  const id = curId(), w = WEAPONS[id];
  const a = w.melee ? null : ammoFor(id);
  $('hp').textContent = Math.max(0, Math.min(100, Math.round(P.hp)));
  $('ar').textContent = Math.max(0, Math.round(P.hp - 100));
  $('cr').textContent = mode === 'off' ? '∞' : P.credits;
  $('wn').textContent = w.n + (reloading ? ' (yenileniyor)' : '');
  $('am').textContent = a ? `${a.mag} / ${a.res}` : '';
  $('rn').textContent = `${round} / 11`;
  $('sc').textContent = `${scores.A} - ${scores.B}`;
  $('tm').textContent = mode === 'off' ? 'PRATİK' : (phase === 'buy' ? 'SATIN ' : '') + Math.floor(timer / 60) + ':' + String(timer % 60).padStart(2, '0');

  const g = 6 + spreadNow() * 400;
  $('ch').style.setProperty('--g', g + 'px');
  $('ch').style.display = P.scoped && w.scope ? 'none' : 'block';

  if (SPIKE.planted) {
    $('spikeHud').classList.remove('hide');
    $('spikeHud').textContent = `◈ SPIKE ${Math.ceil(SPIKE.timer)}s`;
  } else {
    $('spikeHud').classList.add('hide');
  }

  updateAbilityHUD();
  ['Q', 'E', 'C', 'X'].forEach(slot => {
    if (P.cooldowns[slot] > 0) P.cooldowns[slot] = Math.max(0, P.cooldowns[slot] - 1 / 60);
  });
}

function start() {
  playing = true;
  PA.audio.init();
  ['menu', 'lobby'].forEach(i => show(i, false));
  show('hud');
  buildBuy();
  give('classic');
  updateAbilityHUD();
  $('c').requestPointerLock();
}

function spawn() {
  reloading = 0;
  const i = P.idx || 0;
  P.pos.set(-6 + i * 3, 0, myTeam === 'A' ? 22 : -22);
  P.yaw = myTeam === 'A' ? 0 : Math.PI;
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
    if (me) myTeam = me.team;
    P.idx = Math.max(0, l.filter(p => p.team === myTeam).findIndex(p => p.id === myId));
    $('pl').innerHTML = l.map(p =>
      `<div>${p.name} — Takım ${p.team} — ${p.agent} ${p.ready ? '✔' : ''}</div>`
    ).join('');
  });
  s.on('bought', d => {
    if (typeof d.credits === 'number') P.credits = d.credits;
    if (typeof d.shield === 'number') P.shield = d.shield;
    if (typeof d.hp === 'number') P.hp = d.hp;
    refreshBuy();
  });
  s.on('start', () => {
    const me = (window._pl || []).find(p => p.id === myId);
    if (me) {
      myTeam = me.team;
      P.agent = me.agent || 'jett';
    }
    (window._pl || []).filter(p => p.team === myTeam).forEach((p, i) => {
      if (p.id === myId) P.idx = i;
    });
    (window._pl || []).forEach(p => {
      if (p.id !== myId) addRemote(p);
    });
    start();
  });
  s.on('round', d => {
    round = d.round;
    scores = d.scores;
    phase = 'buy';
    timer = d.t || 12;
    window._pl = d.players;
    const me = (d.players || []).find(p => p.id === myId);
    if (me && typeof me.credits === 'number') P.credits = me.credits;
    SPIKE.reset();
    if (!P.alive || round === 1) {
      P.primary = null;
      P.side = 'classic';
      P.shield = 0;
      give('classic');
    }
    P.alive = true;
    P.hp = 100 + P.shield;
    if (!P.ammo[P.side]) give(P.side);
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
  s.on('tick', d => {
    phase = d.phase;
    timer = d.t;
    if (d.spike && d.spike.planted) {
      SPIKE.planted = true;
      SPIKE.timer = d.spike.timer;
    }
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
    if (WEAPONS[d.w]) setRemoteWeapon(r, d.w);
  });
  s.on('hp', d => {
    window._pl = d.players;
    if (d.killer) {
      const nm2 = i => (d.players.find(p => p.id === i) || {}).name || '?';
      feed(nm2(d.killer) + '  ✕  ' + nm2(d.id));
    }
    if (d.id === myId) {
      P.hp = d.hp;
      PA.audio.hit();
      flash();
      if (d.hp <= 0) { P.alive = false; P.d++; $('msg').textContent = 'ÖLDÜN'; }
    } else if (d.hp <= 0 && remotes[d.id]) {
      remotes[d.id].g.visible = true;
      PA.animateAgent(remotes[d.id].g, 1 / 60, 'dead');
      remotes[d.id].alive = false;
    }
    if (d.killer === myId) {
      P.k++;
      P.ultCharge = Math.min(AGENTS[P.agent].ultCost, P.ultCharge + 1);
    }
  });
  s.on('roundEnd', d => {
    scores = d.scores;
    phase = 'end';
    $('msg').textContent = d.winner === myTeam ? 'RAUNT KAZANILDI' : 'RAUNT KAYBEDİLDİ';
    window._pl = d.players;
    const me = (d.players || []).find(p => p.id === myId);
    if (me && typeof me.credits === 'number') P.credits = me.credits;
  });
  s.on('matchEnd', d => {
    gameOver = true;
    const w = d.winner || (d.scores.A > d.scores.B ? 'A' : (d.scores.B > d.scores.A ? 'B' : '-'));
    $('et').textContent = w === myTeam ? 'ZAFER' : w === '-' ? 'BERABERE' : 'BOZGUN';
    $('es').textContent = `Skor A ${d.scores.A} - ${d.scores.B} B\n\n` +
      d.players.map(p => `${p.name} (${p.team})  K:${p.k} D:${p.d}`).join('\n');
    document.exitPointerLock();
    show('end');
  });
  s.on('shot', d => {
    const r = remotes[d.id];
    if (!r || !WEAPONS[d.w]) return;
    const dist = Math.hypot(d.x - P.pos.x, d.z - P.pos.z);
    PA.audio.shot(d.w, Math.max(.08, 1 - dist / 45));
    if (!WEAPONS[d.w].melee) {
      const a = new THREE.Vector3(d.x, d.y, d.z);
      const dir = new THREE.Vector3(d.dx, d.dy, d.dz);
      tracer(a.clone().addScaledVector(dir, .8), a.clone().addScaledVector(dir, 60));
    }
  });
  s.on('spikePlanted', d => {
    SPIKE.planted = true;
    SPIKE.site = d.site;
    SPIKE.timer = d.timer;
    $('msg').textContent = 'SPIKE KURULDU!';
  });
  s.on('spikeExploded', () => {
    PA.audio.spikeExplode();
    const fl = document.createElement('div');
    fl.style.cssText = 'position:fixed;inset:0;background:#ff4400;z-index:99;opacity:.8;transition:opacity 1s';
    document.body.appendChild(fl);
    setTimeout(() => fl.style.opacity = 0, 100);
    setTimeout(() => fl.remove(), 1200);
    SPIKE.reset();
  });
  s.on('spikeDefused', () => {
    $('msg').textContent = 'SPIKE ÇÖZÜLDÜ!';
    SPIKE.reset();
  });
  s.on('left', id => removeRemote(id));
  s._nm = nm;
  return s;
};

function setRemoteWeapon(r, w) {
  r.w = w;
}

$('bCreate').onclick = () => {
  const s = NET();
  if (s) s.emit('create', $('name').value || 'Ajan');
};
$('bJoin').onclick = () => {
  const s = NET();
  if (s) s.emit('join', $('code').value.trim(), $('name').value || 'Ajan');
};
$('tA').onclick = () => { myTeam = 'A'; Net.emit('team', 'A'); };
$('tB').onclick = () => { myTeam = 'B'; Net.emit('team', 'B'); };
$('bReady').onclick = () => { $('bReady').disabled = true; Net.emit('ready'); };

function bindAgentButtons() {
  document.querySelectorAll('.agents button').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('.agents button').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      P.agent = b.dataset.a;
      Net.emit('agent', b.dataset.a);
    };
  });
}
const lobbyAgents = document.getElementById('agentPick');
if (lobbyAgents) {
  ['jett', 'phoenix', 'reyna', 'sage'].forEach(a => {
    const b = document.createElement('button');
    b.dataset.a = a;
    b.textContent = AGENTS[a].name;
    if (a === 'jett') b.classList.add('active');
    lobbyAgents.appendChild(b);
  });
  bindAgentButtons();
}

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (!playing) return;

  if (e.code === 'Tab') { e.preventDefault(); board(); show('board'); }
  if (e.code === 'KeyB') toggleBuy();
  if (e.code === 'KeyR') reload();
  if (buyOpen) return;

  if (e.code === 'Digit1' && P.primary) equip(P.primary);
  if (e.code === 'Digit2') equip(P.side);
  if (e.code === 'Digit3') equip('knife');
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
function tryPlantOrDefuse() {
  if (!P.alive || plantState.active) return;
  const site = MapGen.inSite(P.pos);
  if (myTeam === 'A' && site && !SPIKE.planted) {
    plantState = { active: true, progress: 0, type: 'plant', site };
    if (mode === 'on') Net.emit('plantStart');
  } else if (myTeam === 'B' && SPIKE.planted) {
    const dist = Math.hypot(P.pos.x - (SPIKE.obj ? SPIKE.obj.position.x : 0),
                            P.pos.z - (SPIKE.obj ? SPIKE.obj.position.z : 0));
    if (dist < 3) {
      plantState = { active: true, progress: 0, type: 'defuse' };
      if (mode === 'on') Net.emit('defuseStart');
    }
  }
}
function cancelPlantOrDefuse() {
  if (plantState.active && plantState.type === 'defuse' && mode === 'on') {
    Net.emit('defuseCancel');
  }
  plantState.active = false;
  plantState.progress = 0;
}
function updatePlant(dt) {
  if (!plantState.active) return;
  plantState.progress += dt;
  if (plantState.type === 'plant') {
    $('msg').textContent = `SPIKE KURULUYOR ${Math.min(100, Math.floor(plantState.progress / 3 * 100))}%`;
    if (mode === 'on') Net.emit('plantTick', { progress: plantState.progress, site: plantState.site });
    if (plantState.progress >= 3) {
      if (mode === 'off') SPIKE.plant(P.pos.clone(), plantState.site);
      plantState.active = false;
    }
  } else if (plantState.type === 'defuse') {
    $('msg').textContent = `ÇÖZÜLÜYOR ${Math.min(100, Math.floor(plantState.progress / 7 * 100))}%`;
    if (mode === 'on') Net.emit('defuseTick', { progress: plantState.progress });
    if (plantState.progress >= 7) {
      if (mode === 'off') SPIKE.reset();
      plantState.active = false;
    }
  }
}

addEventListener('mousedown', e => {
  if (!playing || buyOpen) return;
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
  if (!locked) return;
  const k = .0022 * (P.scoped ? (WEAPONS[P.wid].scope ? .25 : .6) : 1);
  P.yaw -= e.movementX * k;
  P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - e.movementY * k));
});

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === $('c');
});

function spectate(dt) {
  const k = Math.min(1, dt * 15);
  for (const r of Object.values(remotes)) {
    if (!r.init) continue;
    r.g.position.lerp(r.tp, k);
    r.g.rotation.y = r.yaw;
    if (r.alive) {
      const dist = Math.hypot(r.tp.x - P.pos.x, r.tp.z - P.pos.z);
      PA.animateAgent(r.g, dt, dist < 1 ? 'idle' : 'walk');
    }
  }
  if (vm) vm.visible = P.alive && !(P.scoped && WEAPONS[P.wid].scope);
}

let last = performance.now(), netT = 0;
(function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(.05, (now - last) / 1000);
  last = now;

  if (playing && !gameOver) {
    physics(dt);
    if (mouseDown && WEAPONS[curId()].auto) fire();
    updBots(now / 1000);
    updatePlant(dt);
    if (SPIKE.planted) SPIKE.update(dt);

    kick *= Math.pow(.001, dt);
    if (vm) {
      vm.position.z = -.5 + kick;
      vm.position.y = -.22 - (P.moving ? Math.abs(Math.sin(now / 120)) * .01 : 0);
    }

    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.t -= dt;
      if (f.spark) f.m.position.addScaledVector(f.m.userData.v, dt);
      if (f.t <= 0) { scene.remove(f.m); fx.splice(i, 1); }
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
  }
  renderer.render(scene, cam);
})(performance.now());
})();
