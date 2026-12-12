/* =====================================================================
   models.js — Hiyerarşik prosedürel modeller ve animasyon
   * Silahlar: receiver / namlu / susturucu / şarjör / kabza / dipçik / dürbün ayrı parçalar
   * Karakterler: head, torso, kollar (omuz+dirsek), bacaklar (kalça+diz) — pivotlar eklem merkezinde
   ===================================================================== */

/* ---------------- Silah modelleri ---------------- */
const WSPEC = {
  classic:  { L: .2,  H: .07,  W: .04, bar: .03, mag: 'box', ml: .1,  col: 0x30343b, acc: 0x8d949e, sight: 'iron' },
  shorty:   { L: .26, H: .085, W: .05, bar: .07, mag: 'none', col: 0x3a3228, acc: 0x9a8a6a, bore: .024, sight: 'iron' },
  frenzy:   { L: .2,  H: .075, W: .045, bar: .06, mag: 'box', ml: .15, col: 0x2d3a2a, acc: 0xb7c24a, sight: 'iron' },
  ghost:    { L: .22, H: .075, W: .04, bar: .12, mag: 'box', ml: .1,  col: 0x2a2d36, acc: 0x6fb1ff, sil: true, sight: 'iron' },
  sheriff:  { L: .24, H: .09,  W: .05, bar: .13, mag: 'cyl', col: 0x6a6f78, acc: 0xd4af37, sight: 'iron', big: true },
  stinger:  { L: .34, H: .085, W: .05, bar: .12, mag: 'box', ml: .17, col: 0x303844, acc: 0xff8a3d, sight: 'iron' },
  spectre:  { L: .4,  H: .09,  W: .055, bar: .16, mag: 'box', ml: .14, stock: .1, col: 0x2f3b3a, acc: 0x4ee0c8, sil: true, sight: 'dot' },
  bucky:    { L: .5,  H: .085, W: .055, bar: .4, tube: true, stock: .22, pump: true, col: 0x4a3a2a, acc: 0xc9a46a, sight: 'iron' },
  judge:    { L: .42, H: .1,   W: .06, bar: .26, mag: 'drumS', stock: .18, col: 0x35363d, acc: 0xe04b4b, sight: 'iron' },
  bulldog:  { L: .52, H: .1,   W: .06, bar: .26, mag: 'box', ml: .18, stock: .2, sight: 'dot', col: 0x3a4339, acc: 0xd3c14a, fore: true },
  guardian: { L: .56, H: .09,  W: .05, bar: .4,  mag: 'box', ml: .12, stock: .22, sight: 'mid', col: 0x4a4036, acc: 0xb08d57, fore: true },
  phantom:  { L: .54, H: .1,   W: .06, bar: .26, mag: 'box', ml: .2,  stock: .2, sight: 'dot', col: 0x2b3340, acc: 0x7ad0ff, sil: true, fore: true },
  vandal:   { L: .56, H: .1,   W: .06, bar: .32, mag: 'curve', ml: .22, stock: .22, sight: 'iron', col: 0x3b3f46, acc: 0xff6a4d, fore: true },
  marshal:  { L: .6,  H: .08,  W: .05, bar: .5,  mag: 'none', stock: .22, sight: 'mid', col: 0x41473a, acc: 0xd2b56b },
  outlaw:   { L: .62, H: .095, W: .06, bar: .5,  mag: 'box', ml: .12, stock: .24, sight: 'mid', col: 0x3d2f4a, acc: 0xd45bff },
  operator: { L: .8,  H: .11,  W: .065, bar: .6, mag: 'box', ml: .14, stock: .28, sight: 'big', col: 0x2e3a33, acc: 0x7bff9a, bipod: true },
  ares:     { L: .66, H: .12,  W: .075, bar: .3, mag: 'box+', ml: .22, stock: .22, sight: 'dot', col: 0x35383f, acc: 0xffb347, shroud: true },
  odin:     { L: .78, H: .14,  W: .085, bar: .4, mag: 'drum', stock: .2, sight: 'dot', col: 0x2f343a, acc: 0xff4d4d, shroud: true, belt: true },
  blade:    { L: .1,  H: .03,  W: .02, bar: .0, mag: 'none', col: 0xcfd8e0, acc: 0x4fc3f7 }
};

PA.buildWeaponModel = id => {
  const g = new THREE.Group();
  const M = (c, m = .6, r = .45, e = 0) => PA.mat(c, m, r, e);
  const add = (geo, mat, x, y, z, parent = g, rx = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = false; parent.add(m); return m;
  };
  const u = { cls: (WEAPONS[id] || {}).cls };
  let muzzleZ;

  if (id === 'spike' && typeof SPIKE !== 'undefined') return SPIKE.buildHeld();      // Spike (4 tuşu): spike.js modeli

  if (id === 'knife') {                                                          // Bıçak
    const blade = new THREE.Group(); g.add(blade);
    add(PA.geo.box(.012, .045, .21), M(0xd9dde2, .9, .25), 0, 0, -.16, blade);
    add(PA.geo.box(.008, .03, .07), M(0xd9dde2, .9, .25), 0, -.004, -.29, blade, -.25);
    add(PA.geo.box(.014, .008, .2), M(0x9aa2ab, .9, .3), 0, .026, -.16, blade);
    add(PA.geo.box(.05, .02, .02), M(0x23262b), 0, -.005, -.05);                   // siper
    add(PA.geo.box(.03, .035, .12), M(0x2b2420, .1, .8), 0, -.01, .02);           // sap
    add(PA.geo.box(.032, .036, .012), M(0xff4655, .3, .5, 0x551118), 0, -.01, .085);
    u.slide = blade; u.fore = [0, -.03, .02]; u.grip = [0, -.03, .02]; u.muzzleZ = -.3; g.userData = u; return g;
  }

  const s = WSPEC[id] || WSPEC.classic;
  const body = M(s.col, .7, .35), acc = M(s.acc, .8, .3, s.acc), dark = M(0x16181c, .5, .5), steel = M(0x8c939c, .9, .3);
  const L = s.L, H = s.H, W = s.W;
  const pistol = ['classic', 'shorty', 'frenzy', 'ghost', 'sheriff'].includes(id);

  if (id === 'blade') {                                                          // Jett bıçağı (ulti)
    add(PA.geo.box(.012, .035, .17), M(0xe8eef2, .95, .15, 0x335577), 0, 0, -.09);
    add(PA.geo.box(.01, .02, .05), M(0xe8eef2, .95, .15), 0, 0, -.2, g, -.2);
    add(PA.geo.box(.025, .025, .06), M(0x20303f), 0, 0, .03);
    u.muzzleZ = -.25; u.fore = [0, -.03, 0]; u.grip = [0, -.03, .03]; g.userData = u; return g;
  }

  // Receiver (alt gövde) + üst parça (slide / kapak)
  add(PA.geo.box(W, H * .55, L), body, 0, -H * .2, -L / 2 + .02);
  const slide = new THREE.Group(); slide.position.set(0, H * .15, -L / 2 + .02); g.add(slide);
  add(PA.geo.box(W * .96, H * .55, L), body, 0, H * .13, 0, slide);
  add(PA.geo.box(W * .3, H * .1, L * .9), acc, 0, H * .42, 0, slide);                // üst aksan şeridi
  if (!pistol) add(PA.geo.box(.012, .02, .05), steel, W * .5, H * .15, -L * .1, slide);   // şarj kolu
  // Namlu + namlu ucu / susturucu / flaş gizleyici
  const bz = -L + .02;
  const bore = s.bore || .011;
  add(PA.geo.cylZ(bore, s.bar, 10), steel, 0, H * .12, bz - s.bar / 2);
  muzzleZ = bz - s.bar;
  if (s.sil) { add(PA.geo.cylZ(.021, .16, 10), dark, 0, H * .12, muzzleZ - .06); add(PA.geo.cylZ(.023, .01, 10), acc, 0, H * .12, muzzleZ - .13); muzzleZ -= .14; }
  else if (!pistol || id === 'sheriff') { add(PA.geo.cylZ(bore * 1.6, .035, 8), dark, 0, H * .12, muzzleZ - .01); muzzleZ -= .03; }
  if (s.fore) add(PA.geo.box(W * 1.05, H * .7, s.bar * .75), M(s.col, .4, .6), 0, -H * .05, bz - s.bar * .38);   // el koruyucu
  if (s.shroud) add(PA.geo.cylZ(.035, s.bar * .8, 10), M(s.col, .5, .5), 0, H * .1, bz - s.bar * .4);
  if (s.tube) { add(PA.geo.cylZ(.016, s.bar * .9, 8), steel, 0, -H * .05, bz - s.bar * .45); }
  // Pompa (Bucky)
  let pump = null;
  if (s.pump) { pump = new THREE.Group(); pump.position.set(0, -H * .2, bz - s.bar * .4); g.add(pump); add(PA.geo.box(.06, .05, .13), M(0x2b2118, .1, .8), 0, 0, 0, pump); }
  // Kabza
  add(PA.geo.box(W * .9, .1, .05), M(0x1f2024, .2, .7), 0, -H * .55 - .04, .0, g, pistol ? .12 : .25);
  add(PA.geo.box(W * .6, .02, .06), dark, 0, -H * .45, -.06);                         // tetik muhafazası
  // Dipçik
  if (s.stock) {
    add(PA.geo.box(W * .85, H * 1.15, s.stock), M(s.col, .3, .7), 0, -H * .1, .02 + s.stock / 2);
    add(PA.geo.box(W * .9, H * .4, .03), acc, 0, -H * .35, .02 + s.stock);
  }
  // Şarjör (ayrı grup — yenileme animasyonunda hareket eder)
  const mag = new THREE.Group(); mag.position.set(0, -H * .45, pistol ? -.03 : -L * .55); g.add(mag);
  if (s.mag === 'box' || s.mag === 'box+') { add(PA.geo.box(W * .72, s.ml, .045 * (s.mag === 'box+' ? 1.8 : 1)), M(0x24262b, .5, .5), 0, -s.ml / 2, 0, mag); add(PA.geo.box(W * .75, .012, .05), acc, 0, -s.ml, 0, mag); }
  else if (s.mag === 'curve') { add(PA.geo.box(W * .7, s.ml * .6, .045), M(0x24262b, .5, .5), 0, -s.ml * .3, 0, mag); add(PA.geo.box(W * .7, s.ml * .5, .045), M(0x24262b, .5, .5), 0, -s.ml * .75, -.03, mag, .3); }
  else if (s.mag === 'drum' || s.mag === 'drumS') { const r = s.mag === 'drum' ? .07 : .045; const d = add(PA.geo.cylY(r, .08, 14), M(0x23262b, .6, .4), 0, -.05, 0, mag); d.rotation.z = Math.PI / 2; add(PA.geo.cylY(r * .6, .085, 12), acc, 0, -.05, 0, mag).rotation.z = Math.PI / 2; }
  else if (s.mag === 'cyl') { mag.position.set(0, 0, -L * .45); add(PA.geo.cylZ(.036, .06, 12), M(0x555a62, .85, .3), 0, 0, 0, mag); }
  if (s.belt) add(PA.geo.box(.025, .09, .02), M(0xc9a227, .9, .3), .06, -.08, -.18);
  // Nişangah / dürbün
  if (s.sight === 'iron') { add(PA.geo.box(.008, .015, .012), dark, 0, H * .45, -.04, slide); add(PA.geo.box(.008, .018, .008), acc, 0, H * .45, -L + .03, slide); }
  else if (s.sight === 'dot') { add(PA.geo.box(.03, .035, .05), dark, 0, H * .55, -L * .35, slide); add(PA.geo.box(.012, .012, .004), M(0xff2233, 0, .3, 0xff2233), 0, H * .56, -L * .35 + .026, slide); }
  else if (s.sight === 'mid' || s.sight === 'big') {
    const big = s.sight === 'big', r = big ? .03 : .021, l = big ? .3 : .17;
    const sc = add(PA.geo.cylZ(r, l, 14), dark, 0, H * .62 + r, -L * .35, slide);
    add(PA.geo.cylZ(r * 1.25, .03, 14), acc, 0, H * .62 + r, -L * .35 - l / 2, slide);
    add(PA.geo.cylZ(r * 1.25, .03, 14), acc, 0, H * .62 + r, -L * .35 + l / 2, slide);
    add(PA.geo.cylZ(r * .85, .006, 14), M(0x2266ff, .9, .1, 0x112266), 0, H * .62 + r, -L * .35 - l / 2 - .02, slide);
    add(PA.geo.box(.015, .03, .03), dark, 0, H * .62, -L * .35 + .05, slide); void sc;
  }
  if (s.bipod) { add(PA.geo.box(.006, .09, .006), steel, .025, -H * .1, bz - .15, g, .6); add(PA.geo.box(.006, .09, .006), steel, -.025, -H * .1, bz - .15, g, .6); }
  // Üçüncül detay: picatinny rayı (dişli doku), ejeksiyon penceresi, el koruyucu havalandırma
  if (!pistol) {
    const rail = PA.cache.mat.rail || (PA.cache.mat.rail = new THREE.MeshStandardMaterial({ map: PA.textures().rail, metalness: .7, roughness: .5 }));
    add(PA.geo.box(W * .5, .008, L * .7), rail, 0, H * .46, -L * .5, slide);
  }
  add(PA.geo.box(.004, H * .2, L * .16), dark, W * .5, H * .2, -L * .3, slide);
  if (s.fore) { add(PA.geo.box(W * 1.07, .008, s.bar * .5), dark, 0, -H * .02, bz - s.bar * .38); add(PA.geo.box(W * 1.07, .008, s.bar * .5), dark, 0, -H * .14, bz - s.bar * .38); }
  // Aksan çizgisi (silahı ayırt etmek için)
  add(PA.geo.box(W * 1.02, H * .08, L * .25), acc, 0, -H * .22, -L * .7 + .02);

  // Muzzle flash (ışık YOK — ışık sayısı sabit kalsın diye tek ışık kamerada durur)
  const mf = new THREE.Group(); mf.position.set(0, H * .12, muzzleZ - .02); mf.visible = false; g.add(mf);
  const fm = new THREE.MeshBasicMaterial({ map: PA.sprite('flare'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const pl = new THREE.PlaneGeometry(.26, .26);
  const f1 = new THREE.Mesh(pl, fm); const f2 = new THREE.Mesh(pl, fm); f2.rotation.z = Math.PI / 2;
  const f3 = new THREE.Mesh(pl, fm); f3.rotation.y = Math.PI / 2; mf.add(f1, f2, f3);
  const core = new THREE.Mesh(PA.geo.sph(.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })); mf.add(core);

  Object.assign(u, { mf, slide, mag, pump, muzzleZ, fore: [0, -H * .45, -L * .85 - (s.fore ? s.bar * .3 : 0)], grip: [0, -H * .6 - .03, .0], cls: u.cls });
  g.userData = u;
  return g;
};

// Birinci şahıs kolları (ajan renginde)
PA.buildViewArms = color => {
  const g = new THREE.Group();
  const sleeve = PA.mat(color, .2, .7), skin = PA.mat(0xe0b894, 0, .8);
  const mk = (x, y, z, rx, rz) => {
    const a = new THREE.Group(); a.position.set(x, y, z); a.rotation.set(rx, 0, rz); g.add(a);
    const f = new THREE.Mesh(PA.geo.box(.075, .075, .42), sleeve); f.position.z = .21; a.add(f);
    const h = new THREE.Mesh(PA.geo.box(.065, .065, .09), skin); h.position.z = -.02; a.add(h);
    return a;
  };
  g.userData = { right: mk(0, 0, 0, 0, 0), left: mk(0, 0, 0, 0, 0) };
  return g;
};

/* ---------------- Karakter modeli ---------------- */
PA.LOOK = {
  jett:    { main: 0x2b3f66, accent: 0x7fd4ff, skin: 0xe8c4a8, hair: 0xeff2f7, style: 'ponytail', pants: 0x1f2a44 },
  phoenix: { main: 0xe8661c, accent: 0xffc24a, skin: 0xb98b6a, hair: 0x1b1410, style: 'short', pants: 0x2b2b33 },
  reyna:   { main: 0x2d1b3f, accent: 0xc04bff, skin: 0xd9b08c, hair: 0x6b2e8f, style: 'long', pants: 0x1c1226 },
  sage:    { main: 0xe9f3ee, accent: 0x3ddca0, skin: 0xe7c9a9, hair: 0x16171c, style: 'bun', pants: 0x2f6f5c },
  clove:   { main: 0x4a2a63, accent: 0xff6fb5, skin: 0xe0b894, hair: 0x2a1a33, style: 'bob', pants: 0x2a1a3a },
  bot:     { main: 0x8a2a35, accent: 0xff4655, skin: 0xcfa985, hair: 0x222222, style: 'short', pants: 0x2b2b33 }
};

PA.buildAgent = (agentId, team) => {
  const L = PA.LOOK[agentId] || PA.LOOK.bot;
  const teamCol = team === 'A' ? 0xff4655 : team === 'B' ? 0x33aaff : 0xff4655;
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const hit = [];
  const mesh = (geo, c, x, y, z, parent, part, m = .1, r = .7, em = 0) => {
    const o = new THREE.Mesh(geo, PA.mat(c, m, r, em)); o.position.set(x, y, z); o.castShadow = true; o.userData.part = part; parent.add(o); hit.push(o); return o;
  };
  const grp = (x, y, z, parent) => { const q = new THREE.Group(); q.position.set(x, y, z); parent.add(q); return q; };
  const B = PA.geo.box;

  const hips = grp(0, .95, 0, body);
  mesh(B(.4, .2, .24), L.pants, 0, 0, 0, hips, 'body');
  const torso = grp(0, .08, 0, hips);
  mesh(B(.46, .5, .26), L.main, 0, .27, 0, torso, 'body');
  mesh(B(.48, .16, .29), L.accent, 0, .42, 0, torso, 'body', .3, .5, L.accent === 0 ? 0 : 0);  // göğüs plakası
  mesh(B(.2, .22, .1), 0x20232a, 0, .3, .17, torso, 'body');                                    // sırt çantası/plaka
  mesh(B(.2, .03, .03), teamCol, 0, .5, .15, torso, 'body', .2, .4, teamCol);                    // takım şeridi
  mesh(B(.44, .06, .28), 0x24272e, 0, .02, 0, torso, 'body');                                    // kemer

  const neck = grp(0, .56, 0, torso);
  const head = grp(0, .09, 0, neck);
  mesh(PA.geo.cylY(.045, .08, 8), L.skin, 0, -.03, 0, neck, 'head');
  mesh(PA.geo.sph(.125, 14, 12), L.skin, 0, .12, 0, head, 'head', 0, .8);
  mesh(B(.2, .035, .03), 0x15171b, 0, .14, -.115, head, 'head', .5, .3, 0);                      // gözlük/maske çizgisi
  const hr = (geo, x, y, z) => mesh(geo, L.hair, x, y, z, head, 'head', 0, .85);
  hr(PA.geo.sph(.135, 12, 10), 0, .17, .015);                                                    // saç kapağı
  if (L.style === 'ponytail') { hr(PA.geo.cylY(.04, .26, 8), 0, .08, .15).rotation.x = -.5; }
  if (L.style === 'long') { hr(B(.26, .3, .06), 0, .03, .12); }
  if (L.style === 'bun') { hr(PA.geo.sph(.06, 8, 8), 0, .31, .05); }
  if (L.style === 'bob') { hr(B(.28, .14, .16), 0, .1, .04); mesh(B(.04, .14, .14), L.accent, .13, .1, 0, head, 'head', 0, .6, L.accent); }
  if (agentId === 'phoenix') mesh(B(.26, .04, .26), L.accent, 0, .2, 0, head, 'head');

  const arm = side => {
    const x = side * .3;
    const sh = grp(x, .45, 0, torso);
    mesh(PA.geo.sph(.085, 8, 8), L.accent, 0, 0, 0, sh, 'body', .4, .4);                         // omuz zırhı
    mesh(B(.11, .28, .11), L.main, 0, -.15, 0, sh, 'body');
    mesh(B(.115, .035, .115), teamCol, 0, -.07, 0, sh, 'body', .2, .5, teamCol);                 // takım kolluğu
    const el = grp(0, -.29, 0, sh);
    mesh(B(.1, .26, .1), L.main, 0, -.13, 0, el, 'body');
    mesh(B(.105, .09, .105), 0x23262b, 0, -.2, 0, el, 'body');
    const hand = grp(0, -.28, 0, el);
    mesh(PA.geo.sph(.05, 8, 8), L.skin, 0, 0, 0, hand, 'body', 0, .8);
    return { sh, el, hand };
  };
  const R = arm(1), Lf = arm(-1);

  const leg = side => {
    const hp = grp(side * .11, -.08, 0, hips);
    mesh(B(.16, .4, .17), L.pants, 0, -.2, 0, hp, 'leg');
    const kn = grp(0, -.4, 0, hp);
    mesh(B(.14, .38, .15), L.pants, 0, -.19, 0, kn, 'leg');
    mesh(B(.15, .08, .16), 0x23262b, 0, -.04, .01, kn, 'leg');                                    // diz pedi
    mesh(B(.15, .09, .27), 0x15171b, 0, -.42, -.04, kn, 'leg', .2, .6);                           // bot
    return { hp, kn };
  };
  const RL = leg(1), LL = leg(-1);

  const weaponSlot = grp(0, -.02, 0, R.hand);
  root.userData = {
    body, hips, torso, neck, head, rSh: R.sh, rEl: R.el, lSh: Lf.sh, lEl: Lf.el, rHip: RL.hp, rKnee: RL.kn, lHip: LL.hp, lKnee: LL.kn,
    weaponSlot, hit, team, agent: agentId, phase: 0, t: 0, dead: 0, wid: null, weapon: null,
    cur: { hipY: .95, torsoX: 0, torsoY: 0, torsoZ: 0, headX: 0, rShX: .2, rShZ: -.05, rElX: 0, lShX: .2, lShZ: .05, lElX: 0, rHipX: 0, rKneeX: 0, lHipX: 0, lKneeX: 0, bodyY: 0 }
  };
  return root;
};

PA.setCharWeapon = (g, id) => {
  const u = g.userData;
  if (u.wid === id) return;
  if (u.weapon) u.weaponSlot.remove(u.weapon);
  u.wid = id; u.weapon = PA.buildWeaponModel(id);
  u.weapon.rotation.x = -Math.PI / 2; u.weapon.scale.setScalar(.95);
  u.weapon.position.set(0, -.02, 0);
  u.weaponSlot.add(u.weapon);
};

/* Poz tabanlı animasyon.  st: { speed, air, sneak, fire, reload, plant, dead, pitch, melee, swing, hurt } */
PA.animateAgent = (g, dt, st) => {
  const u = g.userData, c = u.cur;
  u.t += dt;
  const sp = st.speed || 0, mv = Math.min(1, sp / 5.5) * (st.sneak ? .55 : 1);
  u.dead = st.dead ? Math.min(1, u.dead + dt * 2.6) : Math.max(0, u.dead - dt * 4);
  if (sp > .2 && !st.air) u.phase += dt * (3.2 + sp * 1.5) * (st.sneak ? .7 : 1);
  const s = Math.sin(u.phase), co = Math.cos(u.phase);
  const p = Math.max(-1.2, Math.min(1.2, st.pitch || 0));
  const T = {
    hipY: .95 - Math.abs(co) * .04 * mv, torsoX: Math.sin(u.t * 1.6) * .012, torsoY: 0, torsoZ: s * .04 * mv, headX: p * .55,
    rHipX: s * mv * .9, lHipX: -s * mv * .9, rKneeX: -Math.max(0, -co) * mv * 1.05, lKneeX: -Math.max(0, co) * mv * 1.05,
    rShX: 0, rShZ: -.12, rElX: .15, lShX: 0, lShZ: .12, lElX: .15
  };
  const kick = Math.min(1, st.fire || 0);
  if (st.melee) {                                                    // bıçak: kollar yürüyüşle sallanır
    T.rShX = -s * mv * .8 + .15; T.lShX = s * mv * .8 + .15; T.rElX = .3; T.lElX = .3;
    if (st.swing > 0) { const w = Math.sin(st.swing * Math.PI); T.rShX = .9 + w * 1.1; T.rElX = .2 + w * .6; T.torsoY = w * .5; }
  } else {                                                           // silah: nişan duruşu
    T.rShX = Math.PI / 2 + p * .8 + kick * .14; T.rShZ = -.1; T.rElX = .25;
    T.lShX = Math.PI / 2 + p * .8 - .12; T.lShZ = .5; T.lElX = .45;
    T.torsoX -= kick * .05;
    if (st.reload) { T.lShX = 1.15 + Math.sin(u.t * 9) * .12; T.lShZ = .22; T.lElX = .5; T.rShX -= .25; T.torsoX += .06; }
  }
  if (st.air) { T.rHipX = -.55; T.rKneeX = -1.0; T.lHipX = .3; T.lKneeX = -.5; T.hipY = .95; }
  if (st.plant) {                                                    // spike kurma/çözme: çömel
    T.hipY = .62; T.rHipX = 1.0; T.rKneeX = -1.9; T.lHipX = .8; T.lKneeX = -1.7; T.torsoX = -.5;
    T.rShX = .95; T.lShX = .95; T.rShZ = -.08; T.lShZ = .08; T.rElX = -.3 + Math.sin(u.t * 14) * .15; T.lElX = -.3 - Math.sin(u.t * 14) * .15; T.headX = .3;
  }
  if (st.hurt) { T.torsoX += st.hurt * .3; T.headX -= st.hurt * .3; }
  const k = 1 - Math.exp(-dt * 16);
  for (const key in T) c[key] += (T[key] - c[key]) * k;
  u.hips.position.y = c.hipY;
  u.torso.rotation.set(c.torsoX, c.torsoY, c.torsoZ);
  u.head.rotation.x = c.headX;
  u.rSh.rotation.set(c.rShX, 0, c.rShZ); u.lSh.rotation.set(c.lShX, 0, c.lShZ);
  u.rEl.rotation.x = c.rElX; u.lEl.rotation.x = c.lElX;
  u.rHip.rotation.x = c.rHipX; u.lHip.rotation.x = c.lHipX; u.rKnee.rotation.x = c.rKneeX; u.lKnee.rotation.x = c.lKneeX;
  // Ölüm: geriye devrilme (pivot ayaklarda)
  const e = u.dead * u.dead * (3 - 2 * u.dead);
  u.body.rotation.x = e * Math.PI / 2; u.body.position.y = e * .14;
  // Silah modeli geri tepmesi / flaş
  const w = u.weapon;
  if (w && w.userData.mf) {
    w.userData.mf.visible = (st.fire || 0) > .55;
    if (w.userData.slide) w.userData.slide.position.z = (w.userData.slide.userData.z0 ?? (w.userData.slide.userData.z0 = w.userData.slide.position.z)) + kick * .03;
  }
};
