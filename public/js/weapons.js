/* =====================================================================
   weapons.js  —  ORTAK VERİ (hem tarayıcı hem Node/server.js kullanır)
   Silahlar, kalkanlar, ekonomi kuralları ve hasar hesabı TEK yerde.
   ===================================================================== */
(function (root, factory) {
  const m = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = m;
  else Object.assign(root, m);
})(typeof self !== 'undefined' ? self : globalThis, function () {

  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

  const mk = (n, price, cat, cls, o) => Object.assign({
    n, price, cat, cls, pellets: 1, auto: false, spd: 1, spread: .008, rec: .015, recH: .008,
    reload: 2, silenced: false, scope: false, zoom: 0, falloff: null, hd: 0
  }, o);

  const WEAPONS = {
    // ---- Yan silahlar ----
    classic:  mk('Classic', 0, 'Tabancalar', 'pistol', { dmg: 26, hd: 78, rate: .17, mag: 12, res: 36, spread: .006, rec: .02, reload: 1.4 }),
    shorty:   mk('Shorty', 300, 'Tabancalar', 'pistol', { dmg: 12, hd: 24, rate: .75, mag: 2, res: 6, pellets: 12, spread: .07, rec: .06, reload: 1.8, falloff: { start: 5, end: 14, min: .2 } }),
    frenzy:   mk('Frenzy', 450, 'Tabancalar', 'pistol', { dmg: 26, hd: 78, rate: .11, mag: 15, res: 45, auto: true, spread: .018, rec: .022, recH: .014, reload: 1.5 }),
    ghost:    mk('Ghost', 500, 'Tabancalar', 'pistol', { dmg: 30, hd: 105, rate: .15, mag: 15, res: 45, spread: .005, rec: .018, silenced: true, reload: 1.5 }),
    sheriff:  mk('Sheriff', 800, 'Tabancalar', 'pistol', { dmg: 55, hd: 159, rate: .35, mag: 6, res: 18, spread: .004, rec: .075, recH: .012, reload: 2.2 }),
    // ---- SMG ----
    stinger:  mk('Stinger', 1100, 'SMG', 'smg', { dmg: 27, hd: 67, rate: .067, mag: 20, res: 60, auto: true, spread: .02, rec: .016, recH: .015, spd: .99, reload: 2.25 }),
    spectre:  mk('Spectre', 1600, 'SMG', 'smg', { dmg: 26, hd: 78, rate: .075, mag: 30, res: 90, auto: true, spread: .012, rec: .011, recH: .009, spd: .98, silenced: true, reload: 2.25 }),
    // ---- Pompalı ----
    bucky:    mk('Bucky', 850, 'Pompalı', 'shotgun', { dmg: 20, hd: 40, rate: .75, mag: 5, res: 15, pellets: 15, spread: .05, rec: .05, spd: .96, reload: 2.5, falloff: { start: 8, end: 22, min: .3 } }),
    judge:    mk('Judge', 1850, 'Pompalı', 'shotgun', { dmg: 17, hd: 34, rate: .29, mag: 5, res: 20, auto: true, pellets: 12, spread: .06, rec: .04, spd: .96, reload: 2.2, falloff: { start: 8, end: 22, min: .3 } }),
    // ---- Tüfekler ----
    bulldog:  mk('Bulldog', 2050, 'Tüfekler', 'rifle', { dmg: 35, hd: 116, rate: .1, mag: 24, res: 72, auto: true, spread: .011, rec: .017, recH: .01, spd: .96, reload: 2.5, zoom: 55 }),
    guardian: mk('Guardian', 2250, 'Tüfekler', 'rifle', { dmg: 65, hd: 195, rate: .26, mag: 12, res: 36, spread: .004, rec: .03, spd: .96, reload: 2.5, zoom: 38 }),
    phantom:  mk('Phantom', 2900, 'Tüfekler', 'rifle', { dmg: 39, hd: 156, rate: .09, mag: 30, res: 90, auto: true, spread: .008, rec: .013, recH: .008, spd: .96, silenced: true, reload: 2.5, zoom: 55, falloff: { start: 15, end: 50, min: .9 } }),
    vandal:   mk('Vandal', 2900, 'Tüfekler', 'rifle', { dmg: 40, hd: 160, rate: .105, mag: 25, res: 75, auto: true, spread: .009, rec: .019, recH: .011, spd: .96, reload: 2.5, zoom: 55 }),
    // ---- Keskin nişancı ----
    marshal:  mk('Marshal', 950, 'Keskin Nişancı', 'sniper', { dmg: 101, hd: 202, rate: .75, mag: 5, res: 15, spread: .003, rec: .045, spd: .95, scope: true, zoom: 24, reload: 2.5 }),
    outlaw:   mk('Outlaw', 2400, 'Keskin Nişancı', 'sniper', { dmg: 140, hd: 238, rate: .9, mag: 2, res: 6, spread: .003, rec: .05, spd: .92, scope: true, zoom: 22, reload: 2.8 }),
    operator: mk('Operator', 4700, 'Keskin Nişancı', 'sniper', { dmg: 150, hd: 255, rate: 1.5, mag: 5, res: 10, spread: .002, rec: .06, spd: .88, scope: true, zoom: 12, reload: 3.7 }),
    // ---- Ağır makineli ----
    ares:     mk('Ares', 1600, 'Ağır Makineli', 'mg', { dmg: 30, hd: 72, rate: .078, mag: 50, res: 100, auto: true, spread: .018, rec: .01, recH: .008, spd: .93, reload: 3.25 }),
    odin:     mk('Odin', 3200, 'Ağır Makineli', 'mg', { dmg: 38, hd: 95, rate: .06, mag: 100, res: 200, auto: true, spread: .02, rec: .011, recH: .01, spd: .92, reload: 5 }),
    // ---- Yakın dövüş / gizli ----
    knife:    mk('Bıçak', 0, '', 'melee', { dmg: 50, hd: 50, rate: .5, mag: 0, res: 0, spread: 0, rec: 0, spd: 1.18, melee: true, range: 2.4 }),
    blade:    mk('Blade Storm', 0, '', 'blade', { dmg: 50, hd: 150, rate: .12, mag: 5, res: 0, spread: .0005, rec: .004, spd: 1, hidden: true }),
    // Spike: ateş etmeyen "eşya" — 4 tuşuyla ele alınır; sunucuda yalnızca konum paketindeki silah kimliği olarak geçerlidir
    spike:    mk('Spike', 0, '', 'spike', { dmg: 0, hd: 0, rate: .5, mag: 0, res: 0, spread: 0, rec: 0, spd: .98, hidden: true, noFire: true })
  };

  const SHIELDS = {
    light: { n: 'Hafif Kalkan (+25)', price: 400, v: 25 },
    heavy: { n: 'Ağır Kalkan (+50)', price: 1000, v: 50 }
  };

  const ECON = {
    START_CREDITS: 800, MAX_CREDITS: 9000, KILL: 200, WIN: 3000, LOSS: 1900, LOSS_BONUS: 500,
    PLANT: 300, DEFUSE: 300,
    ROUNDS: 11, EARLY_CLINCH: false,
    BUY_TIME: 20, LIVE_TIME: 100, SPIKE_TIME: 45, PLANT_TIME: 4, DEFUSE_TIME: 7, ROUND_END_TIME: 5,
    // Site'lar dikdörtgen: merkez (x,z) + yarım genişlik hw (x ekseni) / yarım derinlik hd (z ekseni)
    // Ascent (GLB ham XZ koordinatları): A ≈ Bomb_Site_Outline_4, B ≈ Bomb_Site_Outline8 düğümleri. Gerekirse ince ayar yapın.
    SITES: { A: { x: 62, z: -70, hw: 9, hd: 9 }, B: { x: -31.5, z: -78, hw: 8, hd: 8 } },

    siteAt(x, z) {
      for (const k in this.SITES) { const s = this.SITES[k]; if (Math.abs(x - s.x) <= s.hw && Math.abs(z - s.z) <= s.hd) return k; }
      return null;
    },
    // kayıp serisi (bu kayıp dahil) -> raunt kaybı ödülü: 1900 / 2400 / 2900
    lossReward(streak) { return this.LOSS + this.LOSS_BONUS * Math.min(Math.max(streak - 1, 0), 2); },

    item(id) {
      if (has(SHIELDS, id)) return { type: 'shield', price: SHIELDS[id].price, v: SHIELDS[id].v };
      const w = has(WEAPONS, id) ? WEAPONS[id] : null;
      if (w && w.cat && w.price > 0) return { type: 'weapon', price: w.price, side: w.cat === 'Tabancalar' };
      return null;
    },
    // st = { credits, primary, side, armor }  (tek kural kaynağı: sunucu + pratik modu)
    canBuy(st, id) {
      const it = this.item(id);
      if (!it) return { ok: false, reason: 'unknown' };
      if (st.credits < it.price) return { ok: false, reason: 'credits' };
      if (it.type === 'weapon' && (st.primary === id || st.side === id)) return { ok: false, reason: 'owned' };
      if (it.type === 'shield' && st.armor >= it.v) return { ok: false, reason: 'owned' };
      return { ok: true };
    },
    applyBuy(st, id) {
      const r = this.canBuy(st, id);
      if (!r.ok) return r;
      const it = this.item(id);
      st.credits -= it.price;
      if (it.type === 'shield') st.armor = it.v;
      else if (it.side) st.side = id;
      else st.primary = id;
      return { ok: true, item: it };
    },
    // Tek yerden hasar: kafa/gövde/bacak + menzil düşüşü
    partDamage(wid, part, dist) {
      const w = has(WEAPONS, wid) ? WEAPONS[wid] : null; if (!w) return 0;
      let d = part === 'head' ? (w.hd || w.dmg * 3) : part === 'leg' ? Math.round(w.dmg * .85) : w.dmg;
      const f = w.falloff;
      if (f && dist > f.start) d *= Math.max(f.min, 1 - (dist - f.start) / (f.end - f.start) * (1 - f.min));
      return d;
    }
  };

  return { WEAPONS, SHIELDS, ECON, hasOwn: has };
});
