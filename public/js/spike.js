/* =====================================================================
   spike.js — Katmanlı Spike modeli, durum halkaları, geri sayım ışığı
   Dışa açık API (main.js ile uyumlu): init, reset, plant, update, defuseTick,
   obj, planted, timer, setProgress(type, p, pos), clearProgress()
   Model: sekizgen taban + 4 hidrolik kelepçe + dönen kristal çekirdek +
          durum halkası (hızlandıkça kırmızıya/beyaza kayan nabız).
   ===================================================================== */
const SPIKE = {
  obj: null, planted: false, timer: ECON.SPIKE_TIME, defuseProgress: 0, plantProgress: 0,
  site: null, scene: null, _u: null, _prog: null, _drop: null, lightsOn: true,

  init(scene) { this.scene = scene; },

  _disposeGroup(g) {                       // geometri önbellekten gelir; yalnızca bu modele özel malzemeleri bırak
    g.traverse(o => { if (o.userData && o.userData.own && o.material) o.material.dispose(); });
    this.scene.remove(g);
  },

  reset() {
    if (this.obj) { this._disposeGroup(this.obj); this.obj = null; this._u = null; }
    this.hideDrop();
    this.clearProgress();
    this.planted = false;
    this.timer = ECON.SPIKE_TIME;
    this.defuseProgress = 0;
    this.plantProgress = 0;
    this.site = null;
  },

  /* Cihaz modeli. light=true: sahnede tek PointLight (yalnızca kurulu Spike). Elde/yerde ışıksız. */
  _device(light) {
    const g = new THREE.Group(), u = {};
    const add = (geo, mat, x, y, z, parent = g) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
    };
    const metal = PA.mat(0x2a2f38, .85, .35), dark = PA.mat(0x15181d, .6, .5), trim = PA.mat(0x6b7480, .9, .28);
    // Taban: sekizgen plaka + alçak halka
    add(PA.geo.cylY(.34, .06, 8), dark, 0, .03);
    add(PA.geo.cylY(.3, .05, 8), metal, 0, .085);
    // 4 kelepçe (hidrolik kol + pençe)
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, c = new THREE.Group();
      c.position.set(Math.cos(a) * .22, .11, Math.sin(a) * .22); c.rotation.y = -a; g.add(c);
      add(PA.geo.box(.16, .05, .06), trim, .03, .02, 0, c);
      add(PA.geo.box(.04, .2, .05), metal, .09, .1, 0, c).rotation.z = -.35;
      add(PA.geo.box(.03, .04, .045), PA.mat(0xff4655, .4, .4, 0xff4655, 1.2), .12, .2, 0, c);
    }
    // Gövde: silindirik kasa + üst kapak
    add(PA.geo.cylY(.19, .26, 8), metal, 0, .26);
    add(PA.geo.cylY(.2, .02, 8), trim, 0, .39);
    add(PA.geo.cylY(.2, .02, 8), trim, 0, .15);
    // Dönen çekirdek (kristal) — oktahedron
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xff4655, emissive: 0xff1133, emissiveIntensity: 1.1, metalness: .2, roughness: .15, transparent: true, opacity: .92 });
    const core = new THREE.Mesh(PA.cache.geo.spikeCore || (PA.cache.geo.spikeCore = new THREE.OctahedronGeometry(.11, 0)), coreMat);
    core.position.y = .56; core.scale.y = 1.5; core.userData.own = true; g.add(core);
    // Durum halkaları (yatay) — yan yana iki ince halka
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2244, transparent: true, opacity: .85, depthWrite: false });
    const ring = new THREE.Mesh(PA.cache.geo.spikeRing || (PA.cache.geo.spikeRing = new THREE.TorusGeometry(.26, .012, 6, 28)), ringMat);
    ring.rotation.x = Math.PI / 2; ring.position.y = .44; ring.userData.own = true; g.add(ring);
    Object.assign(u, { core, coreMat, ring, ringMat });
    if (light) {                                   // Tek ışık (sahnedeki ışık sayısı sabit kalsın)
      const l = new THREE.PointLight(0xff2244, 1, 9); l.position.y = .7; l.visible = this.lightsOn; g.add(l); u.light = l;
    }
    return { g, u };
  },

  _build() {
    const d = this._device(true);
    this._u = d.u;
    return d.g;
  },

  /* ---- Elde tutulan Spike (birinci şahıs görünümü + uzak oyuncu eli) ----
     Silah modeli sözleşmesi: userData.{cls, grip, fore, muzzleZ}. 'dev' içindeki cihaz dik inşa edilir;
     karakter elinde namlu ekseni gibi öne uzanır (-90° X), birinci şahısta main.js eğip gösterir. */
  buildHeld() {
    const root = new THREE.Group(), d = this._device(false), dev = d.g;
    dev.scale.setScalar(.55);
    dev.rotation.x = -Math.PI / 2;
    root.add(dev);
    // Dönen çekirdek rengi sabit, hafif parıltı: elde taşınırken "canlı" görünsün
    d.u.coreMat.emissiveIntensity = 1.2;
    root.userData = { cls: 'spike', dev, core: d.u.core, grip: [0, 0, -.1], fore: [0, -.03, -.1], muzzleZ: -.35,
      dispose() { d.u.coreMat.dispose(); d.u.ringMat.dispose(); } };
    return root;
  },

  /* ---- Yere düşen Spike (taşıyıcı öldü/ayrıldı) ---- */
  showDrop(pos) {
    this.hideDrop();
    if (!this.scene) return;
    const d = this._device(false), g = d.g;
    g.position.set(pos.x, pos.y, pos.z);
    // Uzaktan görünür, ucuz işaret ışını (additive, depthWrite kapalı)
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(PA.cache.geo.spikeBeam || (PA.cache.geo.spikeBeam = new THREE.CylinderGeometry(.18, .18, 4, 10, 1, true)), beamMat);
    beam.position.y = 2; beam.userData.own = true; beam.raycast = () => {}; g.add(beam);
    g.traverse(o => { if (o.isMesh && o !== beam) o.raycast = () => {}; });
    this.scene.add(g);
    this._drop = { g, u: d.u, beamMat, t: 0 };
  },
  hideDrop() {
    if (!this._drop) return;
    this._disposeGroup(this._drop.g);
    this._drop = null;
  },
  dropPos() { return this._drop ? this._drop.g.position : null; },

  /* Her karede çağrılır: yerdeki Spike'ın dönüş/nabız animasyonu */
  animate(dt) {
    const d = this._drop; if (!d) return;
    d.t += dt;
    d.u.core.rotation.y += dt * 2.4;
    d.u.core.position.y = .56 + Math.sin(d.t * 3) * .03;
    const on = Math.sin(d.t * 6) > 0;
    d.u.ringMat.opacity = on ? .95 : .4;
    d.beamMat.opacity = .12 + (on ? .1 : 0);
  },

  /* Grafik ayarı: dinamik ışıklar kapalıyken Spike ışığı da kapanır (ışık sayısı düşer) */
  setLights(on) {
    this.lightsOn = !!on;
    if (this._u && this._u.light) this._u.light.visible = this.lightsOn;
  },

  plant(pos, site) {
    if (this.planted) return;
    const g = this._build();
    g.position.set(pos.x, pos.y || 0, pos.z);
    this.scene.add(g);
    this.obj = g;
    this.planted = true;
    this.timer = ECON.SPIKE_TIME;
    this.site = site;
    this.clearProgress();
    PA.audio.plant();
    PA.audio.beep();
  },

  update(dt) {
    if (!this.planted) return;
    this.timer -= dt;
    const u = this._u;
    if (this.obj && u) {
      const urgency = this.timer < 10 ? 1 : this.timer < 20 ? .5 : 0;            // 0..1: yavaş -> hızlı
      const rate = 150 - urgency * 90;                                            // ms
      const on = Math.sin(performance.now() / rate) > 0;
      if (u.light) u.light.intensity = on ? 2.2 + urgency : .5;
      u.core.rotation.y += dt * (2 + urgency * 6);
      u.core.position.y = .56 + Math.sin(performance.now() / 420) * .015;
      u.coreMat.emissiveIntensity = on ? 1.6 : .7;
      u.coreMat.emissive.setHex(urgency > .9 ? 0xffe0e0 : 0xff1133);
      u.ringMat.opacity = on ? .95 : .35;
      u.ring.scale.setScalar(1 + (on ? .06 : 0));
      // Bip sesi (saniyede iki kez; son 10 sn'de daha tiz)
      if (Math.floor(this.timer * 2) !== Math.floor((this.timer + dt) * 2)) PA.audio.beep(this.timer < 10 ? 1 : 0);
    }
    this._updProgress(dt);
    return this.timer;
  },

  defuseTick(dt) {
    if (!this.planted) return false;
    this.defuseProgress += dt;
    if (this.defuseProgress >= ECON.DEFUSE_TIME) { PA.audio.defused(); this.reset(); return true; }
    return false;
  },

  /* ---- Kurma / çözme ilerleme halkası (3B dünyada, spike konumunda) ---- */
  setProgress(type, p, pos) {
    if (!this.scene) return;
    p = Math.max(0, Math.min(1, p));
    if (!this._prog) {
      const geo = new THREE.RingGeometry(.55, .68, 40, 1, 0, Math.PI * 2);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .9, side: THREE.DoubleSide, depthWrite: false });
      const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.renderOrder = 3;
      this.scene.add(m); this._prog = { m, geo, mat, last: -1, type: null };
    }
    const q = this._prog;
    if (q.type !== type) { q.type = type; q.mat.color.setHex(type === 'defuse' ? 0x4fc3f7 : 0xffd23f); q.last = -1; }
    const seg = Math.max(1, Math.round(p * 40));
    if (seg !== q.last) {                                     // yalnızca dilim değişince geometriyi yeniden kur
      q.last = seg;
      q.m.geometry.dispose();
      q.m.geometry = new THREE.RingGeometry(.55, .68, 40, 1, 0, Math.max(.05, p * Math.PI * 2));
    }
    q.m.position.set(pos.x, .06, pos.z);
  },

  clearProgress() {
    if (!this._prog) return;
    this.scene.remove(this._prog.m);
    this._prog.m.geometry.dispose(); this._prog.mat.dispose();
    this._prog = null;
  },

  _updProgress() {}
};
