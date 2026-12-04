const SPIKE = {
  obj: null, planted: false, timer: ECON.SPIKE_TIME, defuseProgress: 0, plantProgress: 0,
  site: null, scene: null,

  init(scene) {
    this.scene = scene;
  },

  reset() {
    if (this.obj) { this.scene.remove(this.obj); this.obj = null; }
    this.planted = false;
    this.timer = ECON.SPIKE_TIME;
    this.defuseProgress = 0;
    this.plantProgress = 0;
    this.site = null;
  },

  plant(pos, site) {
    if (this.planted) return;
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(.2, .25, .5, 8),
      new THREE.MeshStandardMaterial({ color: 0xff4655, emissive: 0xaa0022, emissiveIntensity: .6 })
    );
    body.position.y = .25;
    g.add(body);
    const light = new THREE.PointLight(0xff2244, 1, 8);
    light.position.y = .6;
    g.add(light);
    g.position.copy(pos);
    g.position.y = 0;
    this.scene.add(g);
    this.obj = g;
    this.planted = true;
    this.timer = ECON.SPIKE_TIME;
    this.site = site;
    PA.audio.plant();
    PA.audio.beep();
  },

  update(dt) {
    if (!this.planted) return;
    this.timer -= dt;
    if (this.obj) {
      const blink = Math.sin(performance.now() / 150) > 0 ? 2 : .5;
      this.obj.children[1].intensity = blink;
      // Bip sesi (her saniyede bir)
      if (Math.floor(this.timer * 2) !== Math.floor((this.timer + dt) * 2)) {
        PA.audio.beep(this.timer < 10 ? 1 : 0);
      }
    }
    return this.timer;
  },

  defuseTick(dt) {
    if (!this.planted) return false;
    this.defuseProgress += dt;
    if (this.defuseProgress >= 7) {
      PA.audio.defused();
      this.reset();
      return true;
    }
    return false;
  }
};
