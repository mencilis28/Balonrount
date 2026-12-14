/* =====================================================================
   server.js — VALO3D otoriter sunucu
   Tek otorite: kredi, envanter, can/kalkan, raunt durumu, Spike, yetenekler.
   Faz makinesi:  lobby -> buy -> live -> roundEnd -> (buy ...) -> matchEnd
   ===================================================================== */
const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { WEAPONS, ECON, hasOwn } = require('./public/js/weapons.js');
const { AGENTS, AGENT_IDS, AbilityState, ABIL } = require('./public/js/agents.js');

const app = express();
const srv = http.createServer(app);
const io = new Server(srv);
app.use(express.static(path.join(__dirname, 'public')));

const rooms = Object.create(null);          // 'constructor' gibi anahtarlar oda sayılmasın
const dict = () => Object.create(null);
const rt = r => Math.max(0, Math.round(r.t * 10) / 10);   // 18.999999 gibi kayan nokta artıklarını istemciye gönderme
const cleanName = n => String(n == null ? '' : n).replace(/[<>&"'`\\]/g, '').trim().slice(0, 14) || 'Oyuncu';
const cleanText = (n, max, def = '') => String(n == null ? '' : n).replace(/[\u0000-\u001f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) || def;
const SCRYPT = { N: 4096, r: 8, p: 1 };
const makePw = pw => { const salt = crypto.randomBytes(16); return { salt, hash: crypto.scryptSync(pw, salt, 32, SCRYPT) }; };
const okPw = (room, pw) => !room.pw || crypto.timingSafeEqual(crypto.scryptSync(String(pw == null ? '' : pw).slice(0, 24), room.pw.salt, 32, SCRYPT), room.pw.hash);
const MAX_PLAYERS = 10, MAX_ROOMS = 100;
const DT = .1;
const now = () => Date.now() / 1000;
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const emit = (r, ev, data) => io.to(r.code).emit(ev, data);
const toTeam = (r, team, ev, data) => Object.values(r.players).forEach(p => { if (p.team === team) io.to(p.id).emit(ev, data); });
const toP = (p, ev, data) => io.to(p.id).emit(ev, data);
const players = r => Object.values(r.players);
const aliveCount = (r, t) => players(r).filter(p => p.team === t && (p.hp > 0 || (p.nde && p.nde.until > now()))).length;
const teamsIn = r => new Set(players(r).map(p => p.team)).size;

const list = r => players(r).map(p => ({
  id: p.id, name: p.name, team: p.team, ready: p.ready, agent: p.agent, hp: Math.round(p.hp), armor: Math.round(p.armor),
  k: p.k, d: p.d, credits: p.credits, alive: p.hp > 0 || !!(p.nde && p.nde.until > now())
}));

/* ------------------- Sunucu tarayıcısı (aktif oda listesi) ------------------- */
// Şifre / hash asla istemciye gönderilmez; yalnızca 'locked' bilgisi gider.
function publicRooms() {
  return Object.values(rooms).filter(r => !r.over && r.phase !== 'matchEnd').sort((a, b) => a.created - b.created).map(r => ({
    code: r.code, name: r.name, locked: !!r.pw, count: Object.keys(r.players).length, max: MAX_PLAYERS,
    state: r.started ? 'playing' : 'lobby', round: r.round, rounds: ECON.ROUNDS, scores: r.scores
  }));
}
let roomsTimer = null;
function scheduleRooms() {                       // değişiklikleri 150 ms'de bir toplu yayınla
  if (roomsTimer) return;
  roomsTimer = setTimeout(() => { roomsTimer = null; io.to('browser').emit('rooms', publicRooms()); }, 150);
}
function removeRoom(r) {
  r.over = true; clearInterval(r.iv);
  if (rooms[r.code] === r) delete rooms[r.code];
  scheduleRooms();
}

/* ------------------- Ekonomi: tek otorite ------------------- */
const inv = p => ({ credits: p.credits, primary: p.primary, side: p.side, armor: Math.round(p.armor) });
const sendInv = p => toP(p, 'inv', inv(p));
const sendAb = p => toP(p, 'ab', p.ab.snap());

// Test hileleri (yayınlamadan önce sil)
const CHEATS = process.env.ALLOW_CHEATS === '1';   // yalnızca geliştirme: ALLOW_CHEATS=1 node server.js
function refill(p) {
  if (!CHEATS || !p.cheat) return false;
  const a = p.ab; let changed = false;
  if (p.cheat.ult && (a.pts < a.cost || a.xcd > 0)) { a.pts = a.cost; a.xcd = 0; changed = true; }
  if (p.cheat.ab) for (const k of ['Q', 'E', 'C']) {
    const s = a.slots[k], d = a.def(k);
    if (s.cd > 0 || (!d.needs && s.c < d.max)) { s.cd = 0; if (!d.needs) s.c = d.max; changed = true; }
  }
  return changed;
}
function credit(p, amt) {
  p.credits = Math.max(0, Math.min(ECON.MAX_CREDITS, p.credits + amt));
  sendInv(p);
}

/* ------------------- Raunt akışı ------------------- */
function newSpike() { return { planted: false, timer: 0, x: 0, y: 0, z: 0, site: null, planter: null, carrier: null, drop: null }; }

// Spike yalnızca saldıran takımda (A) TEK oyuncuda bulunur; taşıyıcı ölürse/ayrılırsa yere düşer, takım arkadaşı alır.
function assignSpike(r, exceptId) {
  const c = players(r).filter(p => p.team === 'A' && p.hp > 0 && p.id !== exceptId);
  const p = c.length ? c[Math.floor(Math.random() * c.length)] : null;
  r.spike.carrier = p ? p.id : null; r.spike.drop = null;
  return p;
}
function dropSpike(r, p) {
  const sp = r.spike;
  if (!sp || sp.planted || sp.carrier !== p.id) return;
  sp.carrier = null; sp.drop = { x: p.x, y: p.y, z: p.z };
  toTeam(r, 'A', 'spikeDrop', { id: p.id, x: p.x, y: p.y, z: p.z });        // taşıyıcı/konum bilgisi yalnızca saldıran takıma gider
}
function pickupSpike(r, p) {
  r.spike.carrier = p.id; r.spike.drop = null;
  toTeam(r, 'A', 'spikeCarrier', { id: p.id });
}
// Herkese giden Spike görünümü: taşıyıcı/düşme bilgisi YOK (düşman takıma sızmasın)
const spikePub = r => { const s = r.spike; return { planted: s.planted, timer: s.timer, x: s.x, y: s.y, z: s.z, site: s.site, planter: s.planter }; };
const sendSpikeState = r => toTeam(r, 'A', 'spikeState', { carrier: r.spike.carrier, drop: r.spike.drop });

function startRound(r) {
  if (r.over) return;
  r.round++;
  if (r.round > ECON.ROUNDS) return endMatch(r);
  r.phase = 'buy'; r.t = ECON.BUY_TIME; r.roundRewardApplied = false;
  r.zones = []; r.orbs = []; r.pending = []; r.flights = dict(); r.plant = null; r.defuse = null; r.defCheck = 0;
  r.spike = newSpike(); r.dirty = new Set(); r.n = 0;
  players(r).forEach(p => {
    if (!p.survived) { p.primary = null; p.side = 'classic'; p.armor = 0; }   // ölenler silah/kalkan kaybeder, hayatta kalanlar korur
    p.survived = false; p.hp = 100; p.nde = null; p.st = {}; p.planting = false; p.defusing = false; p.free = true;
    p.ab.resetRound();
  });
  assignSpike(r);
  emit(r, 'round', { round: r.round, scores: r.scores, phase: 'buy', t: r.t, players: list(r) });
  sendSpikeState(r);
  scheduleRooms();
  players(r).forEach(p => { sendInv(p); sendAb(p); });
}

function endMatch(r) {
  if (r.phase === 'matchEnd') return;
  clearInterval(r.iv);
  r.phase = 'matchEnd';
  const winner = r.scores.A > r.scores.B ? 'A' : r.scores.B > r.scores.A ? 'B' : '-';
  emit(r, 'matchEnd', { winner, scores: r.scores, players: list(r) });
  scheduleRooms();
  setTimeout(() => removeRoom(r), 60000);
}

function endRound(r, winner, reason) {
  if (r.phase !== 'live' || r.roundRewardApplied) return;     // çift tetiklenmeyi engeller
  r.phase = 'roundEnd'; r.roundRewardApplied = true;
  r.plant = null; r.defuse = null;
  r.scores[winner]++;
  const loser = winner === 'A' ? 'B' : 'A';
  r.loss[winner] = 0; r.loss[loser]++;
  players(r).forEach(p => {
    p.survived = p.hp > 0;
    p.ab.addPoint();
    p.credits = Math.min(ECON.MAX_CREDITS, p.credits + (p.team === winner ? ECON.WIN : ECON.lossReward(r.loss[p.team])));
  });
  emit(r, 'roundEnd', { winner, reason, scores: r.scores, round: r.round, players: list(r) });
  scheduleRooms();
  players(r).forEach(p => { sendInv(p); sendAb(p); });
  const done = r.round >= ECON.ROUNDS || (ECON.EARLY_CLINCH && (r.scores.A > ECON.ROUNDS / 2 || r.scores.B > ECON.ROUNDS / 2));
  if (done) setTimeout(() => endMatch(r), ECON.ROUND_END_TIME * 800);
  else setTimeout(() => startRound(r), ECON.ROUND_END_TIME * 1000);
}

function checkElimination(r) {
  if (r.phase !== 'live') return;
  const a = aliveCount(r, 'A'), b = aliveCount(r, 'B');
  if (b === 0) endRound(r, 'A', 'elimination');
  else if (a === 0 && !r.spike.planted) endRound(r, 'B', 'elimination');
}

/* ------------------- Hasar / ölüm ------------------- */
function damage(r, t, amount, killer, meta) {
  meta = meta || {};
  if (!t || t.hp <= 0 || amount <= 0) return false;
  if ((t.st.invuln || 0) > now()) return false;
  let rem = amount;
  if (t.armor > 0) { const a = Math.min(t.armor, rem); t.armor -= a; rem -= a; }
  t.hp -= rem;
  if (meta.nonLethal && t.hp < 1) t.hp = 1;
  if (killer && killer.id && killer.id !== t.id && !meta.nonLethal) t.lastAtk = killer.id;   // saldırı yönü göstergesi için
  r.dirty.add(t.id);
  if (t.hp <= 0) { t.hp = 0; onDeath(r, t, killer, meta); return true; }
  return false;
}

function onDeath(r, t, killer, meta) {
  // Phoenix — Run It Back: ölüm yerine işarete dön
  const rib = t.st.rib;
  if (rib && rib.until > now()) {
    t.st.rib = null; t.hp = rib.hp; t.x = rib.x; t.y = rib.y; t.z = rib.z; t.free = true; t.ignorePos = now() + .6;
    emit(r, 'rib', { id: t.id, x: rib.x, y: rib.y, z: rib.z, hp: t.hp });
    r.dirty.add(t.id);
    return;
  }
  t.d++; t.survived = false;
  t.deathPos = { x: t.x, y: t.y, z: t.z };
  let k = killer && killer.id !== t.id ? killer : null;
  if (k && k.team !== t.team) {
    k.k++; credit(k, ECON.KILL); k.ab.addKill(); sendAb(k);
    if (k.nde && k.nde.until > now()) {                      // Clove: Not Dead Yet -> kill ile dirilir
      k.nde = null; k.hp = 100; k.free = true; r.dirty.add(k.id);
      emit(r, 'revive', { id: k.id, x: k.x, y: k.y, z: k.z, hp: 100 });
    }
    // ruh / yaşam küreleri (Reyna - Clove)
    players(r).filter(q => q.team === k.team && q.hp > 0 && AGENTS[q.agent].orb).forEach(q => {
      const o = { id: ABIL.newId('o'), owner: q.id, type: AGENTS[q.agent].orb.type, x: t.x, y: t.y, z: t.z, until: now() + AGENTS[q.agent].orb.dur };
      r.orbs.push(o);
      toP(q, 'orb', { id: o.id, type: o.type, x: o.x, y: o.y, z: o.z, dur: AGENTS[q.agent].orb.dur });
    });
  } else k = null;
  t.hp = 0;
  dropSpike(r, t);                                   // taşıyıcı öldü: Spike ölüm noktasına düşer
  emit(r, 'kill', { id: t.id, killer: k ? k.id : null, w: meta.w || null, head: !!meta.head, players: list(r) });
  // Clove — Not Dead Yet
  if (t.agent === 'clove' && t.st.ndeArmed) {
    t.st.ndeArmed = false;
    t.nde = { until: now() + AGENTS.clove.abilities.X.dur };
    emit(r, 'nde', { id: t.id, dur: AGENTS.clove.abilities.X.dur });
  }
  checkElimination(r);
}

function heal(r, p, amt, cap) {
  if (p.hp <= 0) return;
  const n = Math.min(cap || 100, p.hp + amt);
  if (n !== p.hp) { p.hp = n; r.dirty.add(p.id); }
}

/* ------------------- Ana sunucu döngüsü (10 Hz) ------------------- */
function tick(r) {
  if (r.over || r.phase === 'matchEnd') return;
  const t = now();
  if (r.phase === 'buy') {
    r.t -= DT;
    if (r.t <= 0) { r.phase = 'live'; r.t = ECON.LIVE_TIME; emit(r, 'tick', { phase: 'live', t: rt(r), spike: spikePub(r) }); }
  } else if (r.phase === 'live') {
    liveTick(r, t);
  }
  players(r).forEach(p => { p.ab.tick(DT); if (refill(p)) sendAb(p); });
  if (++r.n % 10 === 0 && r.phase !== 'roundEnd') { emit(r, 'tick', { phase: r.phase, t: rt(r), spike: spikePub(r) }); sendSpikeState(r); }
  flush(r);
}

function flush(r) {
  r.dirty.forEach(id => { const p = r.players[id]; if (p) { emit(r, 'hp', { id, hp: Math.round(p.hp * 10) / 10, armor: Math.round(p.armor), by: p.lastAtk || null }); p.lastAtk = null; } });
  r.dirty.clear();
  if (r.n % 5 === 0) players(r).forEach(sendAb);
}

function liveTick(r, t) {
  const sp = r.spike;
  if (sp.planted) {
    sp.timer -= DT;
    if (sp.timer <= 0) { explode(r); return; }
  } else {
    r.t -= DT;
    if (r.t <= 0) { endRound(r, 'B', 'time'); return; }
  }

  // --- Düşen Spike'ı takım arkadaşı alır (yürüyerek) ---
  if (!sp.planted && sp.drop) {
    const d = sp.drop;
    const pk = players(r).find(p => p.team === 'A' && p.hp > 0 && Math.hypot(p.x - d.x, p.z - d.z) <= 1.6 && Math.abs(p.y - d.y) < 2.2);
    if (pk) pickupSpike(r, pk);
  }

  // --- Spike kurma ---
  if (r.plant) {
    const p = r.players[r.plant.id];
    if (!p || p.hp <= 0 || !p.planting || sp.carrier !== p.id || Math.hypot(p.x - r.plant.x, p.z - r.plant.z) > 1.8) {
      emit(r, 'plantCancel', { id: r.plant.id }); if (p) p.planting = false; r.plant = null;
    } else {
      r.plant.prog += DT;
      emit(r, 'plantProgress', { id: p.id, p: Math.min(1, r.plant.prog / ECON.PLANT_TIME) });
      if (r.plant.prog >= ECON.PLANT_TIME) {
        p.planting = false;
        r.spike = { planted: true, timer: ECON.SPIKE_TIME, x: r.plant.x, y: r.plant.y, z: r.plant.z, site: r.plant.site, planter: p.id, carrier: null, drop: null };
        r.plant = null;
        credit(p, ECON.PLANT);
        emit(r, 'spikePlanted', r.spike);
      }
    }
  }
  // --- Spike çözme ---
  if (r.defuse) {
    const p = r.players[r.defuse.id];
    if (!p || p.hp <= 0 || !p.defusing || !r.spike.planted || Math.hypot(p.x - r.spike.x, p.z - r.spike.z) > 3.2) {
      r.defCheck = r.defuse.prog >= ECON.DEFUSE_TIME / 2 ? ECON.DEFUSE_TIME / 2 : 0;      // yarım çözme noktası korunur
      emit(r, 'defuseCancel', { id: r.defuse.id, p: r.defCheck / ECON.DEFUSE_TIME });
      if (p) p.defusing = false; r.defuse = null;
    } else {
      r.defuse.prog += DT;
      emit(r, 'defuseProgress', { id: p.id, p: Math.min(1, r.defuse.prog / ECON.DEFUSE_TIME) });
      if (r.defuse.prog >= ECON.DEFUSE_TIME) {
        p.defusing = false; r.defuse = null;
        credit(p, ECON.DEFUSE);
        emit(r, 'spikeDefused', {});
        r.spike.planted = false;
        endRound(r, 'B', 'defuse');
        return;
      }
    }
  }

  // --- Durum etkileri (iyileşme, çürüme, rib süresi) ---
  players(r).forEach(p => {
    const st = p.st;
    if (st.heal) { if (st.heal.until < t) st.heal = null; else heal(r, p, st.heal.rate * DT); }
    if (st.decay) { if (st.decay.until < t) st.decay = null; else damage(r, p, st.decay.rate * DT, r.players[st.decay.by], { nonLethal: true, w: 'ability' }); }
    if (st.rib && st.rib.until < t && p.hp > 0) {                 // süre bitti: işarete dön
      const rb = st.rib; st.rib = null; p.x = rb.x; p.y = rb.y; p.z = rb.z; p.free = true; p.ignorePos = now() + .6;
      emit(r, 'rib', { id: p.id, x: rb.x, y: rb.y, z: rb.z, hp: p.hp });
    }
    if (p.nde && p.nde.until < t) { p.nde = null; emit(r, 'ndeEnd', { id: p.id }); checkElimination(r); }
  });

  // --- Alan hasarı (Hot Hands / Blaze) ---
  r.zones = r.zones.filter(z => z.until > t);
  r.zones.forEach(z => {
    const owner = r.players[z.owner];
    players(r).forEach(p => {
      if (p.hp <= 0) return;
      let inside;
      if (z.type === 'fire') inside = Math.hypot(p.x - z.x, p.z - z.z) <= z.r && Math.abs(p.y - z.y) < 3;
      else inside = distSeg(p.x, p.z, z.x0, z.z0, z.x1, z.z1) <= z.w / 2 + .5 && p.y >= z.y - .5 && p.y <= z.y + 3;
      if (!inside) return;
      if (p.team !== z.team) damage(r, p, z.dps * DT, owner, { w: 'ability' });
      else if (p.id === z.owner && z.heal) heal(r, p, z.heal * DT);
    });
  });

  // --- Küreler, bekleyen diriltmeler ---
  r.orbs = r.orbs.filter(o => { if (o.until > t) return true; const q = r.players[o.owner]; if (q) toP(q, 'orbGone', { id: o.id }); return false; });
  r.pending = r.pending.filter(j => {
    if (j.at > t) return true;
    const tg = r.players[j.target];
    if (tg && tg.hp <= 0 && !tg.nde) {
      tg.hp = 100; tg.armor = 0; tg.survived = false; tg.x = j.x; tg.y = j.y; tg.z = j.z; tg.free = true; r.dirty.add(tg.id);
      emit(r, 'revive', { id: tg.id, x: j.x, y: j.y, z: j.z, hp: 100 });
    }
    return false;
  });
}

function distSeg(px, pz, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (pz - z0) * dz) / l2));
  return Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t));
}

function explode(r) {
  const sp = r.spike;
  emit(r, 'spikeExploded', { x: sp.x, y: sp.y, z: sp.z });
  players(r).forEach(p => {
    const d = Math.hypot(p.x - sp.x, p.z - sp.z);
    if (p.hp > 0 && d < 14) damage(r, p, d < 6 ? 999 : 150 * (1 - (d - 6) / 8), null, { w: 'spike', nonLethal: false });
  });
  sp.planted = false;
  endRound(r, 'A', 'spike');
}

/* ------------------- Yetenekler ------------------- */
function castAbility(r, p, d) {
  if (r.phase !== 'live') return;
  const slot = d.slot;
  if (!['Q', 'E', 'C', 'X'].includes(slot)) return;
  const def = AGENTS[p.agent].abilities[slot];
  const dead = p.hp <= 0 && !(p.nde && p.nde.until > now());
  if (dead && !(p.agent === 'clove' && slot === 'E')) return;     // Clove ölüyken de Ruse kullanabilir
  if (!p.ab.can(slot)) return deny(p, slot, 'cooldown');
  const t = now();
  const empress = p.agent === 'reyna' && (p.st.empress || 0) > t;

  // Köken: istemcinin bildirdiği konum sunucu konumundan fazla sapmışsa sunucu konumunu kullan
  let o = [num(d.ox, p.x), num(d.oy, p.y), num(d.oz, p.z)];
  if (Math.hypot(o[0] - p.x, o[2] - p.z) > 8) o = [p.x, p.y, p.z];
  const dir = (() => { const v = [num(d.dx), num(d.dy), num(d.dz, -1)]; const l = Math.hypot(...v) || 1; return v.map(c => c / l); })();

  // Orb gerektirenler
  let orb = null;
  if (def.needs && !empress && !(CHEATS && p.cheat && p.cheat.ab)) {
    const rg = AGENTS[p.agent].orb.range;
    orb = r.orbs.find(q => q.owner === p.id && q.until > t && Math.hypot(q.x - p.x, q.z - p.z) <= rg);
    if (!orb) return deny(p, slot, 'noorb');
  }
  // Hedef gerektirenler
  let target = null, extra = {};
  if (slot === 'E' && p.agent === 'sage') {
    const c = r.players[d.target];
    target = c && c.team === p.team && c.hp > 0 && Math.hypot(c.x - p.x, c.z - p.z) < 35 ? c : p;
    extra.targetId = target.id;
  }
  if (slot === 'X' && p.agent === 'sage') {
    const dead2 = players(r).filter(q => q.team === p.team && q.hp <= 0 && !q.nde && q.deathPos && !r.pending.find(j => j.target === q.id));
    if (!dead2.length) return deny(p, slot, 'notarget');
    dead2.sort((a, b) => Math.hypot(a.deathPos.x - p.x, a.deathPos.z - p.z) - Math.hypot(b.deathPos.x - p.x, b.deathPos.z - p.z));
    target = dead2[0]; extra.targetId = target.id; extra.tx = target.deathPos.x; extra.ty = target.deathPos.y; extra.tz = target.deathPos.z;
  }
  if (def.kind === 'place') {
    let tp = [num(d.tx, o[0] + dir[0] * 10), num(d.ty, o[1]), num(d.tz, o[2] + dir[2] * 10)];
    const dd = Math.hypot(tp[0] - o[0], tp[2] - o[2]);
    if (dd > def.range) { const k = def.range / dd; tp = [o[0] + (tp[0] - o[0]) * k, tp[1], o[2] + (tp[2] - o[2]) * k]; }
    extra.tx = tp[0]; extra.ty = tp[1]; extra.tz = tp[2];
  }

  if (def.kind === 'wall') {                                      // duvar: nişan noktasına (zemine) kurulur
    let tp = [num(d.tx, o[0] + dir[0] * 6), num(d.ty, o[1]), num(d.tz, o[2] + dir[2] * 6)];
    const dd = Math.hypot(tp[0] - o[0], tp[2] - o[2]);
    if (dd > 30) { const k = 30 / dd; tp = [o[0] + (tp[0] - o[0]) * k, tp[1], o[2] + (tp[2] - o[2]) * k]; }
    if (Math.abs(tp[1] - o[1]) > 8) tp[1] = o[1];
    extra.tx = tp[0]; extra.ty = tp[1]; extra.tz = tp[2];
  }
  p.ab.use(slot); refill(p); sendAb(p);
  if (orb) { r.orbs = r.orbs.filter(q => q !== orb); toP(p, 'orbGone', { id: orb.id }); }

  const ev = ABIL.castEvent(p.agent, slot, p.id, p.team, o, dir, extra);
  ev.client = d.cid;                                              // istemci kimliği (yerel tahmin eşlemesi için)

  // ---- Sunucu tarafı etkiler ----
  switch (p.agent + '_' + slot) {
    case 'jett_X': p.st.blade = t + def.dur; ev.dur = def.dur; break;
    case 'phoenix_C': {
      const g = ev.geo;
      r.zones.push({ id: ev.id, type: 'firewall', owner: p.id, team: p.team, x0: g.x0, z0: g.z0, x1: g.x1, z1: g.z1, y: g.y, w: g.w, dps: def.zone.dps, heal: def.zone.heal, until: t + def.zone.dur });
      break;
    }
    case 'phoenix_X': p.st.rib = { x: p.x, y: p.y, z: p.z, hp: Math.max(1, p.hp), until: t + def.dur }; ev.dur = def.dur; break;
    case 'reyna_Q': p.st.heal = { rate: def.heal.rate, until: t + def.heal.dur }; break;
    case 'reyna_E': p.st.invuln = t + def.dur; ev.dur = def.dur; toP(p, 'status', { type: 'speed', mult: def.speed, dur: def.dur }); break;
    case 'reyna_X': p.st.empress = t + def.dur; ev.dur = def.dur; break;
    case 'sage_E': target.st.heal = { rate: def.heal.rate, until: t + def.heal.dur }; ev.dur = def.heal.dur; break;
    case 'sage_X': r.pending.push({ at: t + def.delay, target: target.id, x: ev.tx, y: ev.ty, z: ev.tz }); ev.dur = def.delay; break;
    case 'clove_C': {
      const b = def.buff; heal(r, p, b.hp); p.armor = Math.min(50, p.armor + b.armor); r.dirty.add(p.id);
      toP(p, 'status', { type: 'speed', mult: b.speed, dur: b.dur }); break;
    }
    case 'clove_X': p.st.ndeArmed = true; ev.dur = def.dur; break;
    default: break;
  }
  if (def.kind === 'proj') r.flights[ev.id] = { ev, t0: t, maxT: def.proj.fuse + def.proj.delay + 1.5 };
  if (def.kind === 'place') {
    const rs = ABIL.resolveEvent(ev, ev.tx, ev.ty, ev.tz); emit(r, 'ability', ev); emit(r, 'abilityResolve', rs); return;
  }
  emit(r, 'ability', ev);
}
function deny(p, slot, reason) { toP(p, 'abilityDeny', { slot, reason }); }

// Fırlatma çözümü: atan istemci patlama noktasını bildirir; bildirmezse sunucu yedek çözer
function resolveFlight(r, id, x, y, z, nx, ny, nz) {
  const f = r.flights[id]; if (!f) return;
  delete r.flights[id];
  const ev = f.ev, def = AGENTS[ev.agent].abilities[ev.slot], zn = def.zone, t = now();
  const rs = ABIL.resolveEvent(ev, x, y, z, nx, ny, nz);
  emit(r, 'abilityResolve', rs);
  const caster = r.players[ev.caster];
  if (zn.type === 'fire') r.zones.push({ id, type: 'fire', owner: ev.caster, team: ev.team, x, y, z, r: zn.r, dps: zn.dps, heal: zn.heal, until: t + zn.dur });
  if (zn.type === 'meddle') {
    players(r).forEach(q => {
      if (q.team !== ev.team && q.hp > 0 && Math.hypot(q.x - x, q.z - z) <= zn.r && Math.abs(q.y - y) < 4) {
        q.st.decay = { rate: zn.decay.rate, until: t + zn.decay.dur, by: ev.caster };
        toP(q, 'status', { type: 'decay', dur: zn.decay.dur });
      }
    });
  }
  void caster;
}
function flightSweep(r) {
  const t = now();
  Object.keys(r.flights).forEach(id => {
    const f = r.flights[id];
    if (t - f.t0 > f.maxT) {                                     // atan istemci bildirmedi: yerde düz bir tahmin
      const e = f.ev, def = AGENTS[e.agent].abilities[e.slot].proj, ft = Math.min(def.fuse, .9);
      resolveFlight(r, id, e.ox + e.dx * def.speed * ft, Math.max(0, e.oy), e.oz + e.dz * def.speed * ft, 0, 1, 0);
    }
  });
}

/* ------------------- Soket olayları ------------------- */
io.on('connection', s => {
  let r = null;
  // Her olay işleyicisi try/catch içinde: bozuk bir paket süreci çökertmez
  const on = (ev, fn) => s.on(ev, (...a) => { try { fn(...a); } catch (e) { console.error('[' + ev + '] hata:', e); } });
  const pwTry = { n: 0, until: 0 };                       // yanlış şifre denemelerini sınırla (kaba kuvvet engeli)

  // Sunucu tarayıcısı: menüdeki herkes aktif oda listesini canlı alır
  s.join('browser');
  s.emit('rooms', publicRooms());
  on('rooms:list', () => s.emit('rooms', publicRooms()));

  const enter = (room, name) => {
    r = room;
    s.leave('browser'); s.join(room.code);
    r.players[s.id] = {
      id: s.id, name: cleanName(name), team: 'A', ready: false, agent: 'jett',
      hp: 100, armor: 0, credits: ECON.START_CREDITS, primary: null, side: 'classic', k: 0, d: 0,
      x: 0, y: 0, z: 0, yaw: 0, free: true, lastT: 0, survived: false, nde: null, st: {}, last: {}, planting: false, defusing: false,
      ab: new AbilityState('jett'), deathPos: null
    };
    s.emit('joined', { code: room.code, id: s.id, name: room.name, locked: !!room.pw });
    emit(r, 'lobby', list(r));
    scheduleRooms();
  };

  const fail = (reason, code, msg) => { s.emit('joinFail', { reason, code }); if (msg) s.emit('err', msg); };

  const join = (code, name, pw) => {
    if (r) return s.emit('err', 'Zaten bir odadasın');
    code = String(code);
    if (!/^\d{5}$/.test(code)) return s.emit('err', 'Oda kodu 5 haneli olmalı');
    const room = rooms[code];
    if (!room || room.over) return fail('notfound', code, 'Oda bulunamadı');
    if (room.started) return fail('started', code, 'Maç başlamış');
    if (Object.keys(room.players).length >= MAX_PLAYERS) return fail('full', code, 'Oda dolu');
    if (room.pw) {
      const t = Date.now();
      if (t < pwTry.until) return fail('throttle', code, 'Çok fazla yanlış deneme, biraz bekle');
      if (typeof pw !== 'string' || pw === '') return s.emit('joinFail', { reason: 'password', code, wrong: false });
      if (!okPw(room, pw)) {
        if (++pwTry.n >= 5) { pwTry.n = 0; pwTry.until = t + 30000; }
        return s.emit('joinFail', { reason: 'password', code, wrong: true });
      }
      pwTry.n = 0;
    }
    enter(room, name);
  };

  on('create', d => {
    if (r) return s.emit('err', 'Zaten bir odadasın');
    if (Object.keys(rooms).length >= MAX_ROOMS) return s.emit('err', 'Sunucu şu an dolu, biraz sonra tekrar dene');
    const o = d && typeof d === 'object' ? d : { name: d };          // eski istemci: yalnızca ad dizgesi
    const pname = cleanName(o.name);
    const pw = typeof o.pw === 'string' ? o.pw.slice(0, 24) : '';
    let c;
    do c = String(Math.floor(10000 + Math.random() * 90000)); while (rooms[c]);
    const room = rooms[c] = {
      code: c, name: cleanText(o.room, 24, pname + ' odası'), pw: pw ? makePw(pw) : null, created: Date.now(),
      players: dict(), started: false, scores: { A: 0, B: 0 }, loss: { A: 0, B: 0 }, round: 0, phase: 'lobby', t: 0,
      spike: newSpike(), zones: [], orbs: [], pending: [], flights: dict(), dirty: new Set(), n: 0, roundRewardApplied: false
    };
    enter(room, pname);
  });
  on('join', (c, n, pw) => join(c, n, pw));

  // Odadan çık (menüye dön) — disconnect ile aynı temizlik
  const leave = () => {
    if (!r) return;
    const room = r, me = room.players[s.id];
    r = null;
    if (me && room.spike.carrier === s.id && !room.spike.planted) {
      if (room.phase === 'live') dropSpike(room, me);                  // canlı raunt: bulunduğu yere düşer
      else { const np = assignSpike(room, s.id); if (np) toTeam(room, 'A', 'spikeCarrier', { id: np.id }); }
    }
    delete room.players[s.id];
    s.leave(room.code);
    if (s.connected) { s.join('browser'); s.emit('rooms', publicRooms()); }
    if (!Object.keys(room.players).length) return removeRoom(room);
    emit(room, 'left', s.id);
    emit(room, 'lobby', list(room));
    if (room.started && room.phase !== 'matchEnd') {
      if (teamsIn(room) < 2) { room.over = true; endMatch(room); }
      else if (room.phase === 'live') checkElimination(room);
    }
    scheduleRooms();
  };
  on('leave', leave);

  on('team', t => {
    const p = r && r.players[s.id];
    if (p && !r.started && (t === 'A' || t === 'B')) {
      if (players(r).filter(q => q.team === t && q.id !== s.id).length >= 5) return s.emit('err', 'Takım dolu');
      p.team = t; p.ready = false; emit(r, 'lobby', list(r));
    }
  });
  on('agent', a => {
    const p = r && r.players[s.id];
    if (p && !r.started && AGENT_IDS.includes(a)) { p.agent = a; p.ab.setAgent(a); p.ready = false; emit(r, 'lobby', list(r)); }
  });
  on('ready', () => {
    const p = r && r.players[s.id];
    if (!p || r.started) return;
    p.ready = true; emit(r, 'lobby', list(r));
    const ps = players(r);
    if (!ps.every(q => q.ready)) return;
    if (ps.length < 2 || teamsIn(r) < 2) {
      ps.forEach(q => q.ready = false); emit(r, 'lobby', list(r));
      return emit(r, 'err', 'Her takımda en az 1 oyuncu olmalı');
    }
    r.started = true; r.round = 0; r.scores = { A: 0, B: 0 }; r.loss = { A: 0, B: 0 };
    ps.forEach(q => { q.credits = ECON.START_CREDITS; q.k = 0; q.d = 0; q.primary = null; q.side = 'classic'; q.armor = 0; q.survived = false; q.ab.setAgent(q.agent); });
    emit(r, 'start', { players: list(r) });
    scheduleRooms();
    startRound(r);
    r.iv = setInterval(() => { try { tick(r); flightSweep(r); } catch (e) { console.error('tick hata:', e); } }, DT * 1000);
  });

  // ---- Satın alma: istemci sadece ister, sunucu karar verir ----
  on('buy', id => {
    const p = r && r.players[s.id];
    if (!p || r.phase !== 'buy' || p.hp <= 0) return;
    const st = { credits: p.credits, primary: p.primary, side: p.side, armor: p.armor };
    const res = ECON.applyBuy(st, String(id));
    if (!res.ok) { s.emit('buyDenied', { id, reason: res.reason }); return sendInv(p); }
    p.credits = st.credits; p.primary = st.primary; p.side = st.side; p.armor = st.armor;
    sendInv(p); s.emit('bought', { id });
  });

  on('ping2', (_, cb) => { if (typeof cb === 'function') cb(); });   // gecikme ölçümü

  on('pos', d => {
    const p = r && r.players[s.id];
    if (!p || !d || (p.hp <= 0 && !p.nde)) return;
    if ((p.ignorePos || 0) > now()) return;      // ışınlanma sonrası eski konum paketlerini yoksay
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const t = now(), nx = cl(num(d.x), -200, 200), ny = cl(num(d.y), -60, 80), nz = cl(num(d.z), -200, 200);   // harita dışı/aşırı değerler kırpılır
    // Canlı raundda makul hızı aşan konum reddedilir (ışınlanma / hız hilesi); buy/roundEnd serbest
    const dt = Math.min(2, Math.max(.05, t - (p.lastT || t)));
    const moved = Math.hypot(nx - p.x, nz - p.z);
    if (r.phase === 'live' && !p.free && moved > 45 * dt + 4) {
      p.lastT = t;
      return s.emit('posFix', { x: p.x, y: p.y, z: p.z });
    }
    p.x = nx; p.y = ny; p.z = nz; p.yaw = num(d.yaw); p.lastT = t;
    if (r.phase !== 'live') p.free = true; else if (p.free && moved < 8) p.free = false;
    s.to(r.code).emit('pos', { id: s.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: cl(num(d.pitch), -1.6, 1.6), w: hasOwn(WEAPONS, d.w) ? d.w : null, st: d.st | 0 });
  });

  on('shot', d => {
    const p = r && r.players[s.id];
    if (r && r.phase === 'live' && p && (p.hp > 0 || p.nde) && hasOwn(WEAPONS, d && d.w) && d.w !== 'spike')
      s.to(r.code).emit('shot', { id: s.id, w: d.w, x: num(d.x), y: num(d.y), z: num(d.z), dx: num(d.dx), dy: num(d.dy), dz: num(d.dz) });
  });

  // Tek atışın tüm isabetleri tek pakette: { w, list:[{id, hits:[[part,dist],...]}] }
  on('hits', d => {
    const k = r && r.players[s.id];
    if (!r || r.phase !== 'live' || !k || !d || !Array.isArray(d.list)) return;
    if (k.hp <= 0 && !(k.nde && k.nde.until > now())) return;
    const wid = String(d.w);
    if (!hasOwn(WEAPONS, wid)) return;
    const wd = WEAPONS[wid];
    const t = now(), st = k.st;
    const owns = wid === 'knife' || k.side === wid || k.primary === wid || (wid === 'blade' && (st.blade || 0) > t);
    if (!owns) return;
    const empress = k.agent === 'reyna' && (st.empress || 0) > t;
    const minGap = wd.rate * .75 / (empress ? 1.3 : 1);
    if (wid !== 'blade' && t - (k.last[wid] || 0) < minGap) return;
    if (wid === 'blade' && t - (k.last[wid] || 0) < .05) return;
    k.last[wid] = t;
    let budget = wid === 'blade' ? 5 : wd.pellets;
    d.list.slice(0, 5).forEach(e => {
      const tg = r.players[e && e.id];
      if (!tg || tg.team === k.team || tg.hp <= 0 || !Array.isArray(e.hits)) return;
      if (wid === 'knife' && Math.hypot(tg.x - k.x, tg.z - k.z) > 4) return;
      let dmg = 0, head = false;
      const dist = Math.hypot(tg.x - k.x, tg.y - k.y, tg.z - k.z);
      for (const h of e.hits) {
        if (budget-- <= 0) break;
        if (!Array.isArray(h)) continue;
        const part = h[0] === 'head' ? 'head' : h[0] === 'leg' ? 'leg' : 'body';
        if (part === 'head') head = true;
        dmg += ECON.partDamage(wid, part, dist);          // mesafeyi istemci değil sunucu hesaplar
      }
      if (dmg > 0) damage(r, tg, dmg, k, { w: wid, head });
    });
  });

  // ---- Spike ----
  on('plantStart', () => {
    const p = r && r.players[s.id];
    if (!p || r.phase !== 'live' || p.team !== 'A' || p.hp <= 0 || r.spike.planted || r.plant) return;
    if (r.spike.carrier !== p.id) { s.emit('msg', 'Spike sende değil'); return s.emit('plantCancel', { id: s.id }); }
    const site = ECON.siteAt(p.x, p.z);
    if (!site) { s.emit('msg', 'Kurulum alanında değilsin'); return s.emit('plantCancel', { id: s.id }); }
    p.planting = true; r.plant = { id: p.id, prog: 0, x: p.x, y: p.y, z: p.z, site };
    emit(r, 'plantStart', { id: p.id });
  });
  on('plantCancel', () => {
    const p = r && r.players[s.id];
    if (p) p.planting = false;
  });
  on('defuseStart', () => {
    const p = r && r.players[s.id];
    if (!p || r.phase !== 'live' || p.team !== 'B' || p.hp <= 0 || !r.spike.planted || r.defuse) return;
    if (Math.hypot(p.x - r.spike.x, p.z - r.spike.z) > 3.2) return;
    p.defusing = true; r.defuse = { id: p.id, prog: r.defCheck || 0 };
    emit(r, 'defuseStart', { id: p.id, p: r.defuse.prog / ECON.DEFUSE_TIME });
  });
  on('defuseCancel', () => {
    const p = r && r.players[s.id];
    if (p) p.defusing = false;
  });

  // ---- Yetenekler ----
  on('ability', d => {
    const p = r && r.players[s.id];
    if (p && d) castAbility(r, p, d);
  });
  on('cheat', d => {
    const p = r && r.players[s.id];
    if (CHEATS && p && d) { p.cheat = { ult: !!d.ult, ab: !!d.ab }; s.emit('cheatOk'); }
  });
  on('abilityDetonate', d => {
    const p = r && r.players[s.id];
    if (!p || !d || typeof d.id !== 'string' || !r.flights[d.id] || r.flights[d.id].ev.caster !== s.id) return;
    const ev = r.flights[d.id].ev;
    let x = num(d.x, ev.ox), y = num(d.y, ev.oy), z = num(d.z, ev.oz);
    const ddx = x - ev.ox, ddz = z - ev.oz, L = Math.hypot(ddx, ddz), MAXR = 80;     // fırlatma menzili sınırı
    if (L > MAXR) { x = ev.ox + ddx * MAXR / L; z = ev.oz + ddz * MAXR / L; }
    y = Math.max(0, Math.min(40, y));
    resolveFlight(r, d.id, x, y, z, num(d.nx), num(d.ny, 1), num(d.nz));
  });

  s.on('disconnect', () => { try { leave(); } catch (e) { console.error('[disconnect] hata:', e); } });
});

srv.listen(process.env.PORT || 3000, () => console.log('VALO3D → http://localhost:' + (process.env.PORT || 3000)));
