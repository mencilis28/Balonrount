js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const app = express();
const srv = http.createServer(app);
const io = new Server(srv);
app.use(express.static('public'));

const rooms = {};
const WD = {
  classic:[26,.17], shorty:[12,.75], frenzy:[26,.11], ghost:[30,.2], sheriff:[55,.4],
  stinger:[27,.07], spectre:[26,.075],
  bucky:[20,.7], judge:[15,.2],
  bulldog:[36,.1], guardian:[65,.35], phantom:[39,.09], vandal:[40,.1],
  marshal:[101,.5], outlaw:[130,.35], operator:[150,1.2],
  ares:[30,.1], odin:[38,.08],
  knife:[50,.55]
};
const MULT = { head:3, body:1, leg:.8 };
const ROUNDS = 11;

const list = r => Object.values(r.players).map(p => ({
  id:p.id, name:p.name, team:p.team, ready:p.ready, hp:p.hp, k:p.k, d:p.d,
  agent:p.agent||'jett', credits:p.credits||800, alive:p.alive!==false
}));
const alive = (r, t) => Object.values(r.players).filter(p => p.team===t && p.hp>0).length;
const teams = r => new Set(Object.values(r.players).map(p => p.team)).size;

function resetRound(r) {
  Object.values(r.players).forEach(p => {
    p.hp = 100 + (p.shield||0);
    p.alive = true;
    p.defusing = 0;
    p.planting = 0;
  });
  r.spike = { planted:false, timer:0, x:0, y:0, z:0, site:null, defuse:0, defuser:null, planter:null };
  r.buyTime = 12;
  r.phase = 'buy';
  r.t = 12;
}

function startRound(r) {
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
  io.to(r.code).emit('matchEnd', { scores: r.scores, players: list(r) });
}

function endRound(r, winner, reason) {
  if (r.phase === 'end' || r.phase === 'matchEnd') return;
  r.phase = 'end';
  r.scores[winner]++;
  // Ekonomi
  Object.values(r.players).forEach(p => {
    if (p.team === winner) p.credits = Math.min(9000, (p.credits||800) + 3000);
    else p.credits = Math.min(9000, (p.credits||800) + 1900 + (r.round<3?400:0));
  });
  io.to(r.code).emit('roundEnd', {
    winner, scores: r.scores, players: list(r), reason: reason||'elimination'
  });
  const matchDone = r.scores.A >= 6 || r.scores.B >= 6 || r.round >= ROUNDS;
  if (matchDone) setTimeout(() => endMatch(r), 3000);
  else setTimeout(() => { if (rooms[r.code] && !r.over) startRound(r); }, 5000);
}

function begin(r) {
  r.round = 0;
  r.scores = { A:0, B:0 };
  r.started = true;
  Object.values(r.players).forEach(p => { p.credits = 800; p.k=0; p.d=0; });
  io.to(r.code).emit('start');
  startRound(r);
  r.iv = setInterval(() => {
    if (r.phase === 'end' || r.phase === 'matchEnd') return;
    r.t--;
    io.to(r.code).emit('tick', { phase: r.phase, t: r.t, spike: r.spike });
    // Spike tick
    if (r.spike && r.spike.planted && r.phase === 'live') {
      r.spike.timer--;
      if (r.spike.timer <= 0) {
        // Patladı → saldıranlar kazanır
        io.to(r.code).emit('spikeExploded', { x:r.spike.x, y:r.spike.y, z:r.spike.z });
        endRound(r, 'A', 'spike');
        return;
      }
    }
    if (r.t <= 0) {
      if (r.phase === 'buy') { r.phase = 'live'; r.t = 105; }
      else if (r.phase === 'live') {
        if (r.spike && r.spike.planted) {
          // Savunanlar çözemediyse spike patlar
          io.to(r.code).emit('spikeExploded', { x:r.spike.x, y:r.spike.y, z:r.spike.z });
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
      id:s.id, name:String(name||'Oyuncu').slice(0,14), team:'A', ready:false,
      hp:100, k:0, d:0, shield:0, agent:'jett', credits:800,
      x:0, y:0, z:0, last:{}, alive:true
    };
    s.emit('joined', { code, id: s.id });
    io.to(code).emit('lobby', list(r));
  };

  s.on('create', n => {
    let c;
    do c = String(Math.floor(10000 + Math.random()*90000));
    while (rooms[c]);
    rooms[c] = { code:c, players:{}, started:false, scores:{A:0,B:0}, round:0,
                 phase:'buy', t:12, spike:null };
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
    if (r && !r.started && r.players[s.id] && ['jett','phoenix','reyna','sage'].includes(a)) {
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
    if (!price) return;
    if ((p.credits||0) < price) return;
    p.credits -= price;
    s.emit('bought', { w, credits: p.credits });
  });

  s.on('shield', v => {
    if (r && r.players[s.id] && r.phase === 'buy' && (v === 25 || v === 50)) {
      const cost = v === 25 ? 400 : 1000;
      const p = r.players[s.id];
      if ((p.credits||0) < cost) return;
      p.credits -= cost;
      p.shield = v;
      p.hp = 100 + v;
      s.emit('bought', { w:'shield', credits: p.credits });
    }
  });

  s.on('pos', d => {
    if (!r || !r.players[s.id]) return;
    const p = r.players[s.id];
    p.x = +d.x||0; p.y = +d.y||0; p.z = +d.z||0;
    s.to(r.code).emit('pos', { id:s.id, ...d });
  });

  s.on('shot', d => {
    if (r && r.phase === 'live' && r.players[s.id] && r.players[s.id].hp > 0)
      s.to(r.code).emit('shot', { id:s.id, ...d });
  });

  s.on('hit', ({ id, w, part, dist }) => {
    if (!r || r.phase !== 'live') return;
    const t = r.players[id], k = r.players[s.id], wd = WD[w], m = MULT[part];
    if (!t || !k || !wd || !m || t.hp <= 0 || k.hp <= 0 || t.team === k.team) return;
    const now = Date.now();
    if (now - (k.last[w]||0) < wd[1]*1000*0.85) return;
    k.last[w] = now;
    if (w === 'knife' && Math.hypot(t.x-k.x, t.z-k.z) > 4) return;
    let dmg = wd[0] * m;
    if (dist && dist > 30) dmg *= Math.max(.5, 1 - (dist-30)/80);
    t.hp = Math.max(0, t.hp - dmg);
    if (t.hp <= 0) { t.d++; k.k++; t.alive = false; }
    io.to(r.code).emit('hp', {
      id, hp:t.hp, killer: t.hp<=0 ? s.id : null, players: list(r)
    });
    // Round end kontrolü
    if (alive(r,'A') === 0 && !(r.spike && r.spike.planted)) endRound(r, 'B', 'elimination');
    else if (alive(r,'B') === 0) endRound(r, 'A', 'elimination');
  });

  // Spike
  s.on('spikePlant', ({ x, y, z, site }) => {
    if (!r || r.phase !== 'live' || !r.spike || r.spike.planted) return;
    const p = r.players[s.id];
    if (!p || p.team !== 'A' || p.hp <= 0) return;
    r.spike = { planted:true, timer:45, x, y, z, site, defuse:0, defuser:null, planter:s.id };
    io.to(r.code).emit('spikePlanted', r.spike);
    // Savunanlar çözemezse otomatik patlama 45s sonra (interval zaten sayıyor)
  });

  s.on('spikeDefuseStart', () => {
    if (!r || !r.spike || !r.spike.planted) return;
    const p = r.players[s.id];
    if (!p || p.team !== 'B') return;
    r.spike.defuser = s.id;
    r.spike.defuse = 0;
    io.to(r.code).emit('spikeDefuse', { defuser:s.id, progress:0 });
  });

  s.on('spikeDefuseTick', ({ progress }) => {
    if (!r || !r.spike || !r.spike.planted) return;
    r.spike.defuse = progress;
    io.to(r.code).emit('spikeDefuse', { defuser:s.id, progress });
    if (progress >= 1) {
      io.to(r.code).emit('spikeDefused');
      endRound(r, 'B', 'defuse');
    }
  });

  s.on('spikeDefuseCancel', () => {
    if (!r || !r.spike) return;
    r.spike.defuse = 0;
    r.spike.defuser = null;
    io.to(r.code).emit('spikeDefuse', { defuser:null, progress:0 });
  });

  s.on('ability', ({ agent, slot, x, y, z, yaw }) => {
    if (!r || r.phase !== 'live') return;
    s.to(r.code).emit('ability', { id:s.id, agent, slot, x, y, z, yaw });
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
        if (alive(r,'A') === 0) endRound(r, 'B', 'disconnect');
        else if (alive(r,'B') === 0) endRound(r, 'A', 'disconnect');
      }
    }
  });
});

const PRICES = {
  classic:0, shorty:300, frenzy:450, ghost:500, sheriff:800,
  stinger:1100, spectre:1600,
  bucky:850, judge:1850,
  bulldog:2050, guardian:2250, phantom:2900, vandal:2900,
  marshal:950, outlaw:2400, operator:4700,
  ares:1600, odin:3200,
  knife:0
};

srv.listen(process.env.PORT || 3000, () => console.log('VALO3D → http://localhost:3000'));
message.txt
11 KB
