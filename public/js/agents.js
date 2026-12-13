/* =====================================================================
   agents.js  —  ORTAK VERİ (tarayıcı + Node)
   5 ajan, 4'er yetenek, yük / bekleme / yenilenme kuralları ve
   sunucu ile pratik modunun AYNI olay biçimini üretmesini sağlayan ABIL.
   Görsel efektler abilityFx.js içindedir.
   ===================================================================== */
(function (root, factory) {
  const m = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = m;
  else Object.assign(root, m);
})(typeof self !== 'undefined' ? self : globalThis, function () {

  /* kind: self | proj (fırlatılır, çarpınca/fitil bitince çözülür) | wall | place | target
     max/start: yük sayısı. cd: iki kullanım arası bekleme (sn).
     regen: {kills:n} n kill'de +1 yük  |  {sec:n} n sn'de +1 yük  |  yoksa sadece raunt başında start'a tamamlanır.
     needs: 'orb' -> ruh küresi gerekir (yük yok). */
  const AGENTS = {
    jett: {
      name: 'Jett', role: 'Düellocu', color: 0x4fc3f7, ultCost: 7,
      abilities: {
        Q: { name: 'Updraft', kind: 'self', max: 2, start: 2, cd: .8, power: 12 },
        E: { name: 'Tailwind', kind: 'self', max: 1, start: 1, cd: .5, regen: { kills: 2 }, dash: { speed: 32, dur: .22 } },
        C: { name: 'Cloudburst', kind: 'proj', max: 3, start: 2, cd: 1.2, proj: { speed: 26, grav: 9, fuse: 2.2, delay: 0 }, zone: { type: 'smoke', r: 4.2, dur: 6.5 } },
        X: { name: 'Blade Storm', kind: 'self', ult: true, cd: .5, dur: 15, blades: 5 }
      }
    },
    phoenix: {
      name: 'Phoenix', role: 'Düellocu', color: 0xff8a33, ultCost: 6,
      abilities: {
        Q: { name: 'Curveball', kind: 'proj', max: 2, start: 2, cd: 1.2, proj: { speed: 18, grav: 6, curve: 8, fuse: .85, delay: 0 }, zone: { type: 'flash', r: 40, dur: .4 } },
        E: { name: 'Hot Hands', kind: 'proj', max: 1, start: 1, cd: 1.2, proj: { speed: 22, grav: 12, fuse: 2.2, delay: 0 }, zone: { type: 'fire', r: 4.2, dur: 7, dps: 30, heal: 15 } },
        C: { name: 'Blaze', kind: 'wall', max: 1, start: 1, cd: 1, zone: { type: 'firewall', len: 11, w: 1.4, h: 2.6, dur: 7, dps: 40, heal: 20 } },
        X: { name: 'Run It Back', kind: 'self', ult: true, cd: .5, dur: 20 }
      }
    },
    reyna: {
      name: 'Reyna', role: 'Düellocu', color: 0xc04bff, ultCost: 6,
      orb: { type: 'soul', dur: 6, range: 12 },
      abilities: {
        Q: { name: 'Devour', kind: 'self', needs: 'orb', cd: .8, heal: { rate: 50, dur: 2.2 } },
        E: { name: 'Dismiss', kind: 'self', needs: 'orb', cd: .8, dur: 1.8, speed: 1.5 },
        C: { name: 'Leer', kind: 'proj', max: 2, start: 1, cd: 1.5, proj: { speed: 20, grav: 2, fuse: 1.6, delay: .5 }, zone: { type: 'leer', r: 45, dur: 2.5 } },
        X: { name: 'Empress', kind: 'self', ult: true, cd: .5, dur: 15 }
      }
    },
    sage: {
      name: 'Sage', role: 'Gözcü', color: 0x3ddca0, ultCost: 8,
      abilities: {
        Q: { name: 'Slow Orb', kind: 'proj', max: 1, start: 1, cd: 1.5, proj: { speed: 20, grav: 12, fuse: 2, delay: 0 }, zone: { type: 'slow', r: 5.5, dur: 6, slow: .5 } },
        E: { name: 'Healing Orb', kind: 'target', max: 1, start: 1, cd: 1, regen: { sec: 45 }, heal: { rate: 20, dur: 5 } },
        C: { name: 'Barrier Orb', kind: 'wall', max: 1, start: 1, cd: 1.5, zone: { type: 'barrier', len: 8, h: 4, thick: .8, dur: 20 } },
        X: { name: 'Resurrection', kind: 'target', ult: true, cd: .5, delay: 3 }
      }
    },
    clove: {
      name: 'Clove', role: 'Kontrolcü', color: 0xff6fb5, ultCost: 8,
      orb: { type: 'pick', dur: 6, range: 12 },
      abilities: {
        Q: { name: 'Meddle', kind: 'proj', max: 1, start: 1, cd: 1.4, proj: { speed: 22, grav: 10, fuse: 1.6, delay: .5 }, zone: { type: 'meddle', r: 6, dur: .9, decay: { rate: 20, dur: 3 } } },
        E: { name: 'Ruse', kind: 'place', max: 2, start: 1, cd: 1, range: 35, zone: { type: 'ruse', r: 4.4, dur: 12 } },
        C: { name: 'Pick-Me-Up', kind: 'self', needs: 'orb', cd: 1, buff: { hp: 40, armor: 20, speed: 1.25, dur: 7 } },
        X: { name: 'Not Dead Yet', kind: 'self', ult: true, cd: .5, dur: 10 }
      }
    }
  };
  const AGENT_IDS = Object.keys(AGENTS);
  /* ---- Ajan kayıt defteri (AGENT_ROSTER): görsel + model + hitbox verisi tek yerde ----
     modelPath: GLB dosyası; fallbackStyle: GLB yoksa prosedürel görünüm anahtarı (PA.LOOK).
     scale/yOffset/yawOffset/eyeHeight: GLB normalizasyonu için; hitboxRadius/Height: kapsül ölçüsü. */
  const ROSTER_META = {
    jett:    { accentColor: 0x4fc3f7, secondaryColor: 0x2b3f66, emissiveColor: 0x7fd4ff, modelPath: 'models/jett__valorant-guided.glb',    fallbackStyle: 'jett',    desc: 'Atik ve havadan vuran düellocu: süzül, atıl, bıçak fırtınası.' },
    phoenix: { accentColor: 0xff8a33, secondaryColor: 0xe8661c, emissiveColor: 0xffc24a, modelPath: 'models/phoenix__valorant-guided.glb', fallbackStyle: 'phoenix', desc: 'Ateşle öne çık: kendini iyileştiren alev, kör eden eğri el bombası.' },
    reyna:   { accentColor: 0xc04bff, secondaryColor: 0x2d1b3f, emissiveColor: 0xc04bff, modelPath: 'models/reyna_valorant-guided.glb',    fallbackStyle: 'reyna',   desc: 'Her öldürmeyle güçlen: ruh küresi ye, iyileş, görünmez ol.' },
    sage:    { accentColor: 0x3ddca0, secondaryColor: 0xe9f3ee, emissiveColor: 0x3ddca0, modelPath: 'models/sage__valorant-guided.glb',    fallbackStyle: 'sage',    desc: 'Takımını ayakta tut: duvar, yavaşlatma, iyileştirme, diriltme.' },
    clove:   { accentColor: 0xff6fb5, secondaryColor: 0x4a2a63, emissiveColor: 0xff6fb5, modelPath: 'models/clove__valorant-guided.glb',   fallbackStyle: 'clove',   desc: 'Ölümden sonra da savaşan kontrolcü: sis, aldatma, geri dönüş.' }
  };
  const ROSTER_DEFAULT = { scale: 1, yOffset: 0, yawOffset: Math.PI, eyeHeight: 1.6, hitboxRadius: .35, hitboxHeight: 1.8 };
  Object.keys(AGENTS).forEach(id => Object.assign(AGENTS[id], ROSTER_DEFAULT, ROSTER_META[id] || {}, { id }));
  const AGENT_ROSTER = AGENTS;                        // ajan kayıt defteri = AGENTS (geriye dönük uyumlu)

  /* Yük / bekleme / ulti puanı durumu — sunucu, online istemci (HUD) ve pratik modu aynı sınıfı kullanır. */
  class AbilityState {
    constructor(agent) { this.setAgent(agent); }
    setAgent(agent) {
      this.agent = AGENTS[agent] ? agent : 'jett';
      const A = AGENTS[this.agent];
      this.slots = {};
      ['Q', 'E', 'C'].forEach(k => {
        const d = A.abilities[k];
        this.slots[k] = { c: d.needs ? null : d.start, cd: 0, reg: 0, kills: 0 };
      });
      this.pts = 0; this.cost = A.ultCost; this.xcd = 0;
    }
    def(k) { return AGENTS[this.agent].abilities[k]; }
    resetRound() {                       // raunt başı: yük en az 'start' olur, bekleme sıfırlanır
      ['Q', 'E', 'C'].forEach(k => {
        const d = this.def(k), s = this.slots[k];
        if (!d.needs) s.c = Math.max(s.c, d.start);
        s.cd = 0; s.reg = 0;
      });
      this.xcd = 0;
    }
    can(k) {
      if (k === 'X') return this.pts >= this.cost && this.xcd <= 0;
      const s = this.slots[k], d = this.def(k);
      if (!s || !d) return false;
      if (s.cd > 0) return false;
      return d.needs ? true : s.c > 0;     // needs:'orb' için orb kontrolünü çağıran yapar
    }
    use(k) {
      if (k === 'X') { this.pts = 0; this.xcd = this.def('X').cd; return; }
      const s = this.slots[k], d = this.def(k);
      if (!d.needs) s.c--;
      s.cd = d.cd;
    }
    addKill() {
      this.pts = Math.min(this.cost, this.pts + 1);
      ['Q', 'E', 'C'].forEach(k => {
        const d = this.def(k), s = this.slots[k];
        if (d.regen && d.regen.kills && s.c < d.max) {
          if (++s.kills >= d.regen.kills) { s.kills = 0; s.c++; }
        }
      });
    }
    addPoint() { this.pts = Math.min(this.cost, this.pts + 1); }
    tick(dt) {
      this.xcd = Math.max(0, this.xcd - dt);
      ['Q', 'E', 'C'].forEach(k => {
        const d = this.def(k), s = this.slots[k];
        s.cd = Math.max(0, s.cd - dt);
        if (d.regen && d.regen.sec && s.c < d.max) { s.reg += dt; if (s.reg >= d.regen.sec) { s.reg = 0; s.c++; } }
      });
    }
    snap() {
      const o = { agent: this.agent, pts: this.pts, cost: this.cost, xcd: this.xcd };
      ['Q', 'E', 'C'].forEach(k => { const s = this.slots[k]; o[k] = { c: s.c, cd: s.cd, reg: s.reg }; });
      return o;
    }
    load(o) {
      if (!o) return;
      if (o.agent !== this.agent) this.setAgent(o.agent);
      this.pts = o.pts; this.cost = o.cost; this.xcd = o.xcd || 0;
      ['Q', 'E', 'C'].forEach(k => { Object.assign(this.slots[k], { c: o[k].c, cd: o[k].cd, reg: o[k].reg || 0 }); });
    }
  }

  const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
  let seq = 1;

  /* Olay üreticiler: sunucu da, pratik modu da bunu çağırır => iki mod birebir aynı veriyi görür. */
  const ABIL = {
    newId(prefix) { return (prefix || 'a') + (seq++); },
    // Yatay duvarlar (Blaze: ileri uzanan çizgi, Barrier: eksene hizalı kalın duvar)
    wallGeom(def, ox, oy, oz, dx, dz, pt) {   // pt: ox/oy/oz nişan noktası (zemin)
      const z = def.zone; let h = norm(dx, 0, dz);
      if (!isFinite(h[0]) || (Math.abs(dx) + Math.abs(dz) < 1e-6)) h = [0, 0, -1];
      if (z.type === 'firewall') {
        const off = pt ? 0 : 1.8, x0 = ox + h[0] * off, z0 = oz + h[2] * off;
        return { x0, z0, x1: x0 + h[0] * z.len, z1: z0 + h[2] * z.len, y: oy, w: z.w, h: z.h };
      }
      // barrier: baskın eksene hizala
      const alongX = Math.abs(h[2]) >= Math.abs(h[0]);          // oyuncu z yönüne bakıyorsa duvar x boyunca uzanır
      const cx = ox + (pt ? 0 : alongX ? 0 : Math.sign(h[0]) * 4.5), cz = oz + (pt ? 0 : alongX ? Math.sign(h[2]) * 4.5 : 0);
      const hx = alongX ? z.len / 2 : z.thick / 2, hz = alongX ? z.thick / 2 : z.len / 2;
      return { x0: cx - hx, z0: cz - hz, x1: cx + hx, z1: cz + hz, y: oy, h: z.h };
    },
    // Yetenek kullanım olayı (sunucu doğruladıktan sonra herkese yayınlanır)
    castEvent(agent, slot, caster, team, o, d, extra) {
      const def = AGENTS[agent].abilities[slot];
      const ev = Object.assign({
        id: ABIL.newId('i'), caster, team, agent, slot, aid: agent + '_' + slot, kind: def.kind,
        ox: o[0], oy: o[1], oz: o[2], dx: d[0], dy: d[1], dz: d[2]
      }, extra || {});
      if (def.kind === 'wall') {
        const pt = extra && extra.tx != null;
        ev.geo = pt ? ABIL.wallGeom(def, extra.tx, extra.ty, extra.tz, d[0], d[2], true) : ABIL.wallGeom(def, o[0], o[1], o[2], d[0], d[2]);
      }
      return ev;
    },
    // Fırlatma çözülünce (patlama/yapışma) herkese gönderilen alan olayı
    resolveEvent(ev, x, y, z, nx, ny, nz) {
      const def = AGENTS[ev.agent].abilities[ev.slot], z0 = def.zone;
      return Object.assign({ id: ev.id, aid: ev.aid, caster: ev.caster, team: ev.team, x, y, z, nx: nx || 0, ny: ny == null ? 1 : ny, nz: nz || 0, type: z0.type }, z0);
    }
  };

  return { AGENTS, AGENT_IDS, AGENT_ROSTER, AbilityState, ABIL };
});
