/* =====================================================================
   characterModels.js — GLB karakter modelleri (Mixamo kemik yapılı)
   * Modeller KODA GÖMÜLMEZ: public/models/ klasöründen yüklenir.
   * Dosya bulunamazsa / yüklenemezse oyun otomatik olarak model.js'deki
     prosedürel (kutu) karakterlere döner — oyun asla bozulmaz.
   * Animasyon kemikler üzerinden kodla yapılır (yürüme, nişan, çömelme,
     ölüm...). Kollar 2 kemikli IK ile silahı gerçekten tutar.
   * Hitbox: görünmez kutular kemiklere bağlıdır (kafa x3, gövde x1, bacak x.8).
   ===================================================================== */
(() => {
'use strict';
if (typeof PA === 'undefined' || typeof THREE === 'undefined') return;

/* ------------------ AYAR: klasör ve dosya adları ------------------ */
const MODEL_DIR = 'models/';                       // => public/models/
const MODEL_FILES = {                               // ajan id -> dosya adı (GitHub'a attığın adlarla aynı)
  jett:    'jett__valorant-guided.glb',
  phoenix: 'phoenix__valorant-guided.glb',
  reyna:   'reyna_valorant-guided.glb',
  sage:    'sage__valorant-guided.glb',
  clove:   'clove__valorant-guided.glb'
};
const HEIGHT = 1.84;                                // oyundaki karakter boyu (m)
const RIG_SCALE = HEIGHT / 2.0;                     // GLB'ler ~2 m boyunda

const procBuild = PA.buildAgent, procAnim = PA.animateAgent, procWeapon = PA.setCharWeapon;
const loaded = {};                                  // id -> yüklenmiş sahne (prototip)
let botCycle = 0;

/* ------------------ yükleme ------------------ */
function fixMaterials(mat) {
  (Array.isArray(mat) ? mat : [mat]).forEach(m => {
    if (!m) return;
    // Oyun renderer'ı sRGB çıkışı kullanmıyor: dokular yaratıldığı gibi görünsün
    ['map', 'emissiveMap'].forEach(k => { if (m[k]) { m[k].encoding = THREE.LinearEncoding; m[k].needsUpdate = true; } });
    if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, .15);   // ortam haritası yok: siyah görünmesin
    if (m.transparent || m.alphaTest > 0) m.side = THREE.DoubleSide;
    m.needsUpdate = true;
  });
}

function prepare(scene) {
  // Dosyadaki kök düğümde (-46, 0, 350) konum ve 1.07 ölçek var: sıfırla => model orijinde, 2 m boyunda
  const root = scene.getObjectByName('Guided_humanoid_BBW32') || scene.children[0];
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.set(1, 1, 1);
  scene.traverse(o => {
    if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; fixMaterials(o.material); }
  });
  return scene;
}

function setStatus(txt, color) {
  let el = document.getElementById('mdlStatus');
  if (!el) {
    el = document.createElement('p'); el.id = 'mdlStatus';
    el.style.cssText = 'font-size:12px;opacity:.8;margin:6px 0 0;text-align:center';
    const menu = document.getElementById('menu'); if (menu) menu.appendChild(el);
  }
  el.textContent = txt; el.style.color = color || '';
}

function loadAll() {
  const ids = Object.keys(MODEL_FILES);
  const btns = ['bPractice', 'bCreate', 'bJoin'].map(i => document.getElementById(i)).filter(Boolean);
  if (!THREE.GLTFLoader || !THREE.SkeletonUtils) {
    console.warn('[characterModels] GLTFLoader/SkeletonUtils yüklenemedi, prosedürel modeller kullanılacak.');
    return Promise.resolve();
  }
  btns.forEach(b => b.disabled = true);
  let done = 0, failed = 0;
  const loader = new THREE.GLTFLoader();
  const tick = () => setStatus(`Karakter modelleri yükleniyor… ${done}/${ids.length}`);
  tick();
  return Promise.all(ids.map(id => new Promise(res => {
    const fin = ok => { done++; if (!ok) failed++; tick(); res(); };
    loader.load(MODEL_DIR + MODEL_FILES[id],
      gltf => { try { loaded[id] = prepare(gltf.scene); fin(true); } catch (e) { console.error('[characterModels]', id, e); fin(false); } },
      undefined,
      err => { console.warn('[characterModels] yüklenemedi:', MODEL_DIR + MODEL_FILES[id], err); fin(false); });
  }))).then(() => {
    btns.forEach(b => b.disabled = false);
    if (!failed) setStatus('');
    else setStatus(`${failed} model bulunamadı (public/${MODEL_DIR} klasörünü kontrol et) — eksikler için basit model kullanılır`, '#ffb347');
  });
}
PA.modelsReady = loadAll();
PA.hasGlbModel = id => !!loaded[id];

/* ------------------ karakter kurulumu ------------------ */
const BONES = {
  hips: 'Hips', spine: 'Spine', spine1: 'Spine1', spine2: 'Spine2', neck: 'Neck', head: 'Head',
  lArm: 'LeftArm', lFore: 'LeftForeArm', lHand: 'LeftHand', rArm: 'RightArm', rFore: 'RightForeArm', rHand: 'RightHand',
  lUp: 'LeftUpLeg', lLeg: 'LeftLeg', lFoot: 'LeftFoot', rUp: 'RightUpLeg', rLeg: 'RightLeg', rFoot: 'RightFoot'
};
const noRay = () => {};
const hbMat = new THREE.MeshBasicMaterial({ visible: false });      // çizilmez ama ışın çarpar
const UP = new THREE.Vector3(0, 1, 0);

function buildGLB(id, team) {
  const rig = THREE.SkeletonUtils.clone(loaded[id]);
  rig.scale.setScalar(RIG_SCALE);
  rig.rotation.y = Math.PI;                         // GLB +Z'ye bakar, oyun -Z'ye
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body); body.add(rig);

  const b = {};
  for (const k in BONES) {
    b[k] = rig.getObjectByName('mixamorig' + BONES[k]);
    if (!b[k]) { console.warn('[characterModels] kemik yok:', BONES[k], id); return null; }
  }
  // Kol segment uzunlukları ve dinlenme yönleri (tüm kemiklerin dinlenme rotasyonu = birim)
  const rest = {}, len = {};
  ['l', 'r'].forEach(s => {
    rest[s + '1'] = b[s + 'Fore'].position.clone().normalize(); len[s + '1'] = b[s + 'Fore'].position.length();
    rest[s + '2'] = b[s + 'Hand'].position.clone().normalize(); len[s + '2'] = b[s + 'Hand'].position.length();
  });

  // Görünen (skinned) mesh'ler ışına kapalı — T/A-pozundaki bağ geometrisine çarpmasın
  rig.traverse(o => { if (o.isMesh) { o.raycast = noRay; o.userData.part = 'body'; } });

  // Kemiklere bağlı görünmez hitbox'lar
  const hit = [];
  const addBox = (parent, sx, sy, sz, cx, cy, cz, part, dir) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), hbMat);
    m.position.set(cx, cy, cz);
    if (dir) m.quaternion.setFromUnitVectors(UP, dir);
    m.userData.part = part; parent.add(m); hit.push(m); return m;
  };
  const limb = (bone, child, w, part) => {
    const L = child.position.length(), d = child.position.clone().normalize();
    addBox(bone, w, L, w, child.position.x / 2, child.position.y / 2, child.position.z / 2, part, d);
  };
  addBox(b.head, .22, .27, .26, 0, .04, -.01, 'head');
  addBox(b.spine1, .44, .52, .28, 0, .02, 0, 'body');
  addBox(b.hips, .38, .24, .26, 0, -.02, 0, 'body');
  ['l', 'r'].forEach(s => {
    limb(b[s + 'Arm'], b[s + 'Fore'], .11, 'body');
    limb(b[s + 'Fore'], b[s + 'Hand'], .09, 'body');
    limb(b[s + 'Up'], b[s + 'Leg'], .20, 'leg');
    limb(b[s + 'Leg'], b[s + 'Foot'], .16, 'leg');
    addBox(b[s + 'Foot'], .14, .10, .30, 0, -.05, .08, 'leg');
  });

  // Takım halkası (ayak altında)
  const teamCol = team === 'A' ? 0xff4655 : team === 'B' ? 0x33aaff : 0xff4655;
  const ring = new THREE.Mesh(new THREE.RingGeometry(.42, .5, 32),
    new THREE.MeshBasicMaterial({ color: teamCol, transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .03; ring.raycast = noRay; body.add(ring);

  const slot = new THREE.Group(); slot.visible = false; slot.scale.setScalar(.95 / RIG_SCALE); rig.add(slot);

  root.userData = {
    glb: true, rig, body, b, rest, len, slot, ring, hit, team, agent: id, restY: b.hips.position.y,
    phase: 0, t: 0, dead: 0, wid: null, weapon: null, oneHand: false,
    cur: { mv: 0, plant: 0, air: 0, aim: 0, one: 0, kick: 0, hurt: 0, reload: 0 }
  };
  return root;
}

PA.buildAgent = (agentId, team) => {
  let id = agentId;
  if (!loaded[id]) {                                  // 'bot' veya yüklenemeyen ajan: yüklü modellerden sırayla
    const ids = Object.keys(loaded);
    if (!ids.length) return procBuild(agentId, team);
    id = ids[botCycle++ % ids.length];
  }
  return buildGLB(id, team) || procBuild(agentId, team);
};

PA.setCharWeapon = (g, id) => {
  const u = g.userData;
  if (!u.glb) return procWeapon(g, id);
  if (u.wid === id) return;
  if (u.weapon) u.slot.remove(u.weapon);
  u.wid = id; u.weapon = null; u.oneHand = false; u.slot.visible = false;
  if (!id) return;
  const w = PA.buildWeaponModel(id), gr = w.userData.grip || [0, -.05, 0];
  w.position.set(-gr[0], -gr[1], -gr[2]);             // kabza = elin tuttuğu nokta
  w.traverse(o => { if (o.isMesh) o.raycast = noRay; });
  u.slot.add(w); u.slot.visible = true; u.weapon = w;
  u.oneHand = id === 'knife' || id === 'blade' || id === 'spike' || !!(typeof WEAPONS !== 'undefined' && WEAPONS[id] && WEAPONS[id].melee);
};

/* ------------------ animasyon ------------------ */
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
const _A = V(), _d = V(), _pl = V(), _E = V(), _H = V(), _u1 = V(), _u2 = V(), _O = V(), _t = V(), _f = V(), _pole = V();
const _rR = V(), _rL = V(), _tR = V(), _tL = V(), _pR = V(), _pL = V();
const _Qp = Qn(), _Qr = Qn(), _q1 = Qn(), _q2 = Qn(), _Qa = Qn(), _Qk = Qn();
const _X = new THREE.Vector3(1, 0, 0);
const _flip = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);

/* İki kemikli IK: omuz -> dirsek -> el, el 'target' noktasına (rig uzayında) uzanır. */
function solveArm(u, s, target, pole) {
  const sh = u.b[s + 'Arm'], fo = u.b[s + 'Fore'];
  const L1 = u.len[s + '1'], L2 = u.len[s + '2'];
  sh.getWorldPosition(_A); u.rig.worldToLocal(_A);
  _d.subVectors(target, _A);
  let dist = _d.length();
  if (dist < 1e-4) { _d.set(0, -1, 0); dist = .3; } else _d.divideScalar(dist);
  dist = clamp(dist, Math.abs(L1 - L2) + .01, L1 + L2 - .005);
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _pl.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_pl.lengthSq() < 1e-6) _pl.set(0, 0, -1);
  _pl.normalize();
  _E.copy(_A).addScaledVector(_d, a).addScaledVector(_pl, h);
  _H.copy(_A).addScaledVector(_d, dist);
  _u1.subVectors(_E, _A).normalize();
  _u2.subVectors(_H, _E).normalize();
  // omuz kemiğinin (parent) rig uzayındaki dünya rotasyonu
  sh.parent.getWorldQuaternion(_Qp); u.rig.getWorldQuaternion(_Qr); _Qp.premultiply(_Qr.invert());
  _q1.setFromUnitVectors(u.rest[s + '1'], _u1);              // üst kol dünya rotasyonu
  sh.quaternion.copy(_Qp).invert().multiply(_q1);
  _q2.setFromUnitVectors(u.rest[s + '2'], _u2);              // ön kol dünya rotasyonu
  fo.quaternion.copy(_q1).invert().multiply(_q2);
}

/* st: { speed, air, sneak, fire, reload, plant, dead, pitch, melee, swing, hurt } — model.js ile aynı */
function animateGLB(g, dt, st) {
  const u = g.userData, c = u.cur, B = u.b;
  u.t += dt;
  const sp = st.speed || 0;
  const k = 1 - Math.exp(-dt * 14);
  u.dead = st.dead ? Math.min(1, u.dead + dt * 2.6) : Math.max(0, u.dead - dt * 4);
  if (sp > .2 && !st.air) u.phase += dt * (3.2 + sp * 1.5) * (st.sneak ? .7 : 1);
  const s = Math.sin(u.phase), co = Math.cos(u.phase);
  const p = clamp(st.pitch || 0, -1.2, 1.2);

  const hasW = !!u.weapon, oneHand = hasW && (u.oneHand || !!st.melee), gun = hasW && !oneHand;
  const tgt = {
    mv: Math.min(1, sp / 5.5) * (st.sneak ? .55 : 1), plant: st.plant ? 1 : 0, air: st.air ? 1 : 0,
    aim: gun ? 1 : 0, one: oneHand ? 1 : 0, reload: st.reload ? 1 : 0
  };
  for (const key in tgt) c[key] += (tgt[key] - c[key]) * k;
  c.kick = Math.min(1, st.fire || 0); c.hurt = st.hurt || 0;

  /* --- bacaklar --- */
  const A = .72;
  let hipL = -s * A * c.mv, hipR = s * A * c.mv;
  let knL = Math.max(0, co) * 1.05 * c.mv, knR = Math.max(0, -co) * 1.05 * c.mv;
  hipL = lerp(hipL, -1.0, c.plant); hipR = lerp(hipR, -1.0, c.plant);       // çömel
  knL = lerp(knL, 1.9, c.plant); knR = lerp(knR, 1.9, c.plant);
  hipR = lerp(hipR, -.55, c.air); knR = lerp(knR, 1.0, c.air);              // havada
  hipL = lerp(hipL, .25, c.air); knL = lerp(knL, .5, c.air);
  B.lUp.rotation.set(hipL, 0, 0); B.rUp.rotation.set(hipR, 0, 0);
  B.lLeg.rotation.set(knL, 0, 0); B.rLeg.rotation.set(knR, 0, 0);
  B.lFoot.rotation.set(-(hipL + knL) * .7, 0, 0); B.rFoot.rotation.set(-(hipR + knR) * .7, 0, 0);
  B.hips.position.y = u.restY - Math.abs(co) * .035 * c.mv - .35 * c.plant;

  /* --- gövde / kafa --- */
  const lean = .05 + .06 * c.mv + .5 * c.plant + c.hurt * .3 + c.kick * .03;
  const tw = s * .10 * c.mv * (1 - .6 * c.aim) + .14 * c.aim;                 // silahla hafif yan duruş
  const br = Math.sin(u.t * 1.6) * .012;
  B.spine.rotation.set(lean * .30, tw * .30, s * .03 * c.mv);
  B.spine1.rotation.set(lean * .35 + br, tw * .35, -s * .03 * c.mv);
  B.spine2.rotation.set(lean * .35 - p * .30, tw * .35, 0);
  B.neck.rotation.set(-lean * .45 - p * .25, -tw * .6, 0);
  B.head.rotation.set(-lean * .35 - p * .35, 0, 0);

  /* --- kollar (IK) --- */
  B.spine2.getWorldPosition(_O); u.rig.worldToLocal(_O);                      // nişan çerçevesi merkezi
  const aimAng = -(p - c.reload * .3 + c.kick * .05);
  _Qa.setFromAxisAngle(_X, aimAng);                                           // namlu bakış yönüne
  // rahat duruş: kollar yürüyüşle sallanır
  _rR.set(-.25, -.36, s * .22 * c.mv); _rL.set(.25, -.36, -s * .22 * c.mv);
  const wG = c.aim, wO = c.one, wA = clamp(wG + wO, 0, 1);
  // sağ el
  _tR.set(-.05, -.15, .24 - c.kick * .05).applyQuaternion(_Qa);              // tabanca/tüfek kabzası
  if (wO > 0) {                                                               // bıçak: tek elde, savurma
    const sw = st.swing > 0 ? Math.sin(st.swing * Math.PI) : 0;
    _t.set(-.22 + sw * .30, -.36 + sw * .16, .22 + sw * .30);
    _tR.lerp(_t, wO / Math.max(wA, 1e-3));
  }
  _tR.sub(_rR).multiplyScalar(wA).add(_rR);
  // sol el: silahın ön tutuşu
  if (gun && u.weapon.userData.fore) {
    // ön tutuş: kabzanın önünde (kol boyu yettiği kadar, en fazla .22) — silah uzunsa elin erişimi sınırlar
    const sc = .95 / RIG_SCALE, fo = u.weapon.userData.fore, gr = u.weapon.userData.grip || [0, 0, 0];
    const fz = clamp(-(fo[2] - gr[2]) * sc, .08, .22);
    _f.set(-(fo[0] - gr[0]) * sc, (fo[1] - gr[1]) * sc, fz).applyQuaternion(_Qa);
    _f.add(_t.set(-.05, -.15, .24 - c.kick * .05).applyQuaternion(_Qa));
    if (c.reload > 0) { _f.y -= .12 * c.reload; _f.z -= .12 * c.reload; _f.x += Math.sin(u.t * 9) * .015 * c.reload; }
  } else _f.set(.05, -.12, .45).applyQuaternion(_Qa);
  _tL.copy(_f).sub(_rL).multiplyScalar(wG).add(_rL);
  // dirsek yönleri
  _pR.set(-.5, -.6, -1).lerp(_pole.set(-.4, -1, -.1), wA);
  _pL.set(.5, -.6, -1).lerp(_pole.set(.3, -1, -.1), wG);
  if (st.plant) { _tR.set(-.12, -.45, .38); _tL.set(.12, -.45, .38); }        // spike kurma: iki el öne-aşağı
  solveArm(u, 'r', _tR.add(_O), _pR);
  solveArm(u, 'l', _tL.add(_O), _pL);

  /* --- silah --- */
  if (hasW) {
    const w = u.weapon;
    u.slot.position.copy(_tR);                                                // el ile aynı nokta
    if (oneHand) {
      const sw = st.swing > 0 ? Math.sin(st.swing * Math.PI) : 0;
      _Qk.setFromAxisAngle(_X, .35 - sw * 1.1);
      u.slot.quaternion.copy(_Qa).multiply(_Qk).multiply(_flip);
    } else u.slot.quaternion.copy(_Qa).multiply(_flip);
    const ud = w.userData;
    if (ud.mf) ud.mf.visible = (st.fire || 0) > .55;
    if (ud.slide) ud.slide.position.z = (ud.slide.userData.z0 ?? (ud.slide.userData.z0 = ud.slide.position.z)) + c.kick * .03;
  }

  /* --- ölüm: ayakları pivot alıp geriye devrilme --- */
  const e = u.dead * u.dead * (3 - 2 * u.dead);
  u.body.rotation.x = e * Math.PI / 2; u.body.position.y = e * .14;
}

PA.animateAgent = (g, dt, st) => g.userData.glb ? animateGLB(g, dt, st) : procAnim(g, dt, st);
})();
