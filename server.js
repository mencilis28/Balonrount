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
    g.userData.hitboxes.forEach(o => o.userData.owner.ref =
