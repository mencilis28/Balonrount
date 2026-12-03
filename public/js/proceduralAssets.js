const PA = {};

PA.tex = (draw, rx, ry) => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  draw(x);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  return t;
};

const noise = (x, a) => {
  for (let i = 0; i < 2500; i++) {
    x.fillStyle = `rgba(0,0,0,${Math.random() * a})`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
};

PA.textures = () => ({
  floor: PA.tex(x => {
    x.fillStyle = '#2b3440'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#161c24'; x.lineWidth = 3;
    for (let i = 0; i <= 256; i += 32) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256);
      x.moveTo(0, i); x.lineTo(256, i); x.stroke();
    }
    noise(x, .3);
  }, 16, 12),
  wall: PA.tex(x => {
    x.fillStyle = '#8a8d91'; x.fillRect(0, 0, 256, 256);
    noise(x, .5);
    x.strokeStyle = '#5d6064'; x.strokeRect(0, 0, 256, 256);
  }, 4, 1),
  crate: PA.tex(x => {
    x.fillStyle = '#5b6b45'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#e8c33a'; x.lineWidth = 14;
    for (let i = -256; i < 256; i += 48) {
      x.beginPath(); x.moveTo(i, 256); x.lineTo(i + 256, 0); x.stroke();
    }
    x.strokeStyle = '#2c3520'; x.lineWidth = 8; x.strokeRect(4, 4, 248, 248);
    noise(x, .3);
  }, 1, 1),
  barrier: PA.tex(x => {
    x.fillStyle = '#0a3a5a'; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = '#33ccff'; x.lineWidth = 2;
    for (let i = 0; i < 256; i += 16) {
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 16, 8); x.lineTo(i, 16); x.stroke();
    }
    for (let j = 0; j < 256; j += 16) x.strokeRect(0, j, 256, 1);
  }, 20, 1),
  siteA: PA.tex(x => {
    x.fillStyle = '#3a1010'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#ff4655'; x.font = 'bold 180px Arial';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('A', 128, 128);
    noise(x, .2);
  }, 1, 1),
  siteB: PA.tex(x => {
    x.fillStyle = '#101a3a'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#33aaff'; x.font = 'bold 180px Arial';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('B', 128, 128);
    noise(x, .2);
  }, 1, 1)
});

// ---- SES MOTORU ----
PA.audio = (() => {
  let ctx, nb;
  const init = () => {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  };
  const noise = (dur, f, g, type = 'lowpass', q = 1) => {
    init();
    const s = ctx.createBufferSource(); s.buffer = nb;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(g, ctx.currentTime);
    ga.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + dur);
    s.connect(fl).connect(ga).connect(ctx.destination);
    s.start(); s.stop(ctx.currentTime + dur);
  };
  const osc = (f0, f1, dur, g, type = 'sine') => {
    init();
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(f1, ctx.currentTime + dur);
    const ga = ctx.createGain();
    ga.gain.setValueAtTime(g, ctx.currentTime);
    ga.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + dur);
    o.connect(ga).connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + dur);
  };
  const SND = {
    classic: [.15, 2500, .4], shorty: [.2, 1800, .7], frenzy: [.1, 3000, .35],
    ghost: [.12, 2200, .3], sheriff: [.28, 1500, .7],
    stinger: [.08, 3500, .3], spectre: [.1, 3500, .35],
    bucky: [.25, 1600, .7], judge: [.15, 2000, .5],
    bulldog: [.13, 2200, .5], guardian: [.3, 1500, .65],
    phantom: [.16, 1800, .55], vandal: [.18, 2000, .6],
    marshal: [.35, 1200, .75], outlaw: [.4, 1000, .8], operator: [.5, 900, .9],
    ares: [.12, 2400, .45], odin: [.14, 2200, .5],
    knife: [.12, 6000, .15]
  };
  return {
    init,
    shot(id, v = 1) {
      const p = SND[id] || SND.classic;
      noise(p[0], p[1], p[2] * v);
      osc(180, 40, p[0], p[2] * .6 * v, 'square');
    },
    click() { osc(900, 500, .04, .2, 'square'); },
    reload() {
      noise(.08, 4000, .3, 'highpass');
      setTimeout(() => osc(300, 150, .1, .3, 'square'), 500);
      setTimeout(() => noise(.1, 3000, .4, 'highpass'), 900);
    },
    step() { noise(.06, 400, .15); },
    head() { osc(2200, 1800, .35, .3, 'triangle'); osc(3300, 2900, .35, .2, 'triangle'); },
    hit() { osc(500, 300, .08, .25, 'square'); },
    buy() { osc(600, 900, .1, .25, 'triangle'); setTimeout(() => osc(900, 1300, .12, .25, 'triangle'), 90); },
    spikeBeep() { osc(1800, 1800, .06, .25, 'square'); },
    spikePlant() { osc(400, 200, .3, .4, 'square'); setTimeout(() => osc(600, 300, .3, .4, 'square'), 200); },
    spikeExplode() {
      noise(.8, 400, 1.0);
      osc(80, 20, .8, .8, 'sawtooth');
    },
    flash() { noise(.15, 4000, .5, 'highpass'); osc(2000, 3000, .3, .3, 'triangle'); },
    heal() { osc(400, 800, .4, .3, 'sine'); },
    smoke() { noise(.5, 800, .3); }
  };
})();

// ---- AJAN MODELÄ° (eklemli) ----
PA.buildAgent = (color, team) => {
  const g = new THREE.Group();
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .7 });
  const part = (geo, c, px, py, pz, parent) => {
    const m = new THREE.Mesh(geo, mat(c));
    m.position.set(px, py, pz);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const hips = new THREE.Group(); hips.position.y = 1.0; g.add(hips);
  part(new THREE.BoxGeometry(.45, .35, .25), color, 0, 0, 0, hips);
  const torso = new THREE.Group(); torso.position.y = .25; hips.add(torso);
  part(new THREE.BoxGeometry(.5, .6, .28), color, 0, .3, 0, torso);
  const head = new THREE.Group(); head.position.y = .7; torso.add(head);
  part(new THREE.SphereGeometry(.14, 12, 12), 0xddbb99, 0, 0, 0, head);
  const lArm = new THREE.Group(); lArm.position.set(-.3, .55, 0); torso.add(lArm);
  part(new THREE.BoxGeometry(.12, .5, .12), color, 0, -.25, 0, lArm);
  const rArm = new THREE.Group(); rArm.position.set(.3, .55, 0); torso.add(rArm);
  part(new THREE.BoxGeometry(.12, .5, .12), color, 0, -.25, 0, rArm);
  const lLeg = new THREE.Group(); lLeg.position.set(-.12, -.17, 0); hips.add(lLeg);
  part(new THREE.BoxGeometry(.16, .6, .16), 0x333344, 0, -.3, 0, lLeg);
  const rLeg = new THREE.Group(); rLeg.position.set(.12, -.17, 0); hips.add(rLeg);
  part(new THREE.BoxGeometry(.16, .6, .16), 0x333344, 0, -.3, 0, rLeg);
  g.userData = { hips, torso, head, lArm, rArm, lLeg, rLeg, team, phase: 0, state: 'idle' };
  return g;
};

PA.animateAgent = (g, dt, state) => {
  const u = g.userData;
  u.state = state;
  const speed = state === 'run' ? 12 : state === 'walk' ? 7 : 2;
  u.phase += dt * speed;
  const s = Math.sin(u.phase);
  if (state === 'run' || state === 'walk') {
    const amp = state === 'run' ? .8 : .4;
    u.lLeg.rotation.x = s * amp;
    u.rLeg.rotation.x = -s * amp;
    u.lArm.rotation.x = -s * .6;
    u.rArm.rotation.x = s * .6;
    u.torso.rotation.z = s * .05;
    u.hips.position.y = 1.0 + Math.abs(s) * .04;
  } else if (state === 'dead') {
    g.rotation.z = Math.min(Math.PI / 2, g.rotation.z + dt * 3);
    g.position.y = Math.max(0, g.position.y - dt * 2);
  } else {
    u.torso.rotation.z = Math.sin(u.phase) * .02;
    u.lArm.rotation.x = .1;
    u.rArm.rotation.x = .1;
    u.lLeg.rotation.x = 0;
    u.rLeg.rotation.x = 0;
    u.hips.position.y = 1.0;
  }
};

// ---- Dummy (hedef) ----
PA.dummy = (color) => {
  const g = PA.buildAgent(color, 'dummy');
  g.userData.hitboxes = [];
  g.traverse(o => {
    if (o.isMesh) {
      const p = o.position;
      o.userData.mult = p.y > 1.5 ? 3 : p.y < 1.0 ? .8 : 1;
      o.userData.owner = g;
      g.userData.hitboxes.push(o);
    }
  });
  return g;
};

// ---- Silah Modeli ----
PA.buildWeaponModel = (id) => {
  const g = new THREE.Group();
  const mat = (c, m = .7, r = .4) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
  const bx = (w, h, d, x, y, z, c = 0x222222) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c));
    m.position.set(x, y, z); g.add(m); return m;
  };
  const cy = (r, l, x, y, z, c = 0x111111) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10), mat(c));
    m.rotation.x = Math.PI / 2; m.position.set(x, y, z); g.add(m); return m;
  };
  let muzzle = -.3;
  if (id === 'knife') { bx(.02, .04, .3, 0, 0, -.15, 0xcccccc); bx(.03, .03, .12, 0, -.02, .05, 0x442211); muzzle = -.3; }
  else if (id === 'classic') { bx(.05, .07, .2, 0, 0, -.1); cy(.012, .1, 0, .01, -.25); bx(.04, .1, .05, 0, -.08, 0, 0x333333); muzzle = -.3; }
  else if (id === 'sheriff') { bx(.06, .08, .22, 0, 0, -.1, 0x888888); cy(.018, .2, 0, .02, -.28); bx(.045, .12, .06, 0, -.09, .02, 0x553311); muzzle = -.38; }
  else if (id === 'shorty') { bx(.07, .1, .3, 0, 0, -.15); cy(.03, .15, 0, .02, -.32); bx(.05, .12, .05, 0, -.1, 0, 0x333333); muzzle = -.4; }
  else if (id === 'frenzy') { bx(.06, .09, .18, 0, 0, -.09, 0x777777); cy(.015, .12, 0, .02, -.2); bx(.04, .14, .06, 0, -.09, .02, 0x333333); muzzle = -.26; }
  else if (id === 'ghost') { bx(.06, .09, .22, 0, 0, -.11, 0x666666); cy(.02, .2, 0, .02, -.28, 0x222222); bx(.045, .12, .06, 0, -.09, .02, 0x333333); muzzle = -.38; }
  else if (id === 'stinger') { bx(.07, .1, .35, 0, 0, -.18); cy(.013, .15, 0, .02, -.42); bx(.05, .16, .06, 0, -.11, -.15, 0x333333); bx(.04, .1, .05, 0, -.07, .02); muzzle = -.5; }
  else if (id === 'spectre') { bx(.06, .09, .4, 0, 0, -.2); cy(.012, .15, 0, .02, -.5); bx(.04, .16, .05, 0, -.12, -.15, 0x333333); bx(.04, .1, .05, 0, -.08, .02); bx(.03, .03, .1, 0, .07, -.2, 0x00aaff); muzzle = -.58; }
  else if (id === 'bucky') { bx(.07, .1, .5, 0, 0, -.25); cy(.035, .35, 0, .02, -.55, 0x222222); bx(.05, .14, .06, 0, -.1, .1, 0x553311); muzzle = -.72; }
  else if (id === 'judge') { bx(.08, .11, .45, 0, 0, -.22); cy(.04, .3, 0, .02, -.5, 0x222222); bx(.06, .12, .06, 0, -.1, .1, 0x553311); bx(.04, .12, .05, 0, -.06, -.1); muzzle = -.65; }
  else if (id === 'bulldog') { bx(.06, .1, .5, 0, 0, -.25); cy(.013, .3, 0, .03, -.58); bx(.04, .18, .06, 0, -.13, -.2, 0x333333); bx(.05, .1, .2, 0, -.01, .1, 0x553311); muzzle = -.75; }
  else if (id === 'guardian') { bx(.06, .1, .55, 0, 0, -.28, 0x888888); cy(.015, .4, 0, .03, -.7); bx(.04, .16, .06, 0, -.13, -.2, 0x333333); bx(.05, .1, .25, 0, -.01, .15, 0x553311); bx(.03, .06, .1, 0, .08, -.3); muzzle = -.92; }
  else if (id === 'phantom') { bx(.06, .1, .55, 0, 0, -.28); cy(.013, .3, 0, .03, -.62, 0x222222); bx(.04, .18, .06, 0, -.13, -.2, 0x333333); bx(.05, .1, .22, 0, -.01, .12, 0x553311); muzzle = -.8; }
  else if (id === 'vandal') { bx(.06, .1, .5, 0, 0, -.25); cy(.013, .35, 0, .03, -.65); bx(.04, .18, .06, 0, -.13, -.2, 0x333333); bx(.05, .1, .2, 0, -.01, .1, 0x553311); bx(.03, .04, .08, 0, .08, -.3); muzzle = -.82; }
  else if (id === 'marshal') { bx(.05, .1, .6, 0, 0, -.3, 0xaa8855); cy(.014, .45, 0, .03, -.78); bx(.04, .14, .06, 0, -.12, -.15, 0x333333); bx(.05, .08, .3, 0, -.01, .2, 0x553311); bx(.03, .05, .12, 0, .08, -.3); muzzle = -1.0; }
  else if (id === 'outlaw') { bx(.06, .1, .65, 0, 0, -.32, 0xaa7733); cy(.016, .5, 0, .03, -.85); bx(.04, .16, .06, 0, -.13, -.2, 0x333333); bx(.05, .1, .25, 0, -.01, .18, 0x553311); muzzle = -1.1; }
  else if (id === 'operator') { bx(.06, .1, .7, 0, 0, -.35); cy(.015, .5, 0, .03, -.95); bx(.05, .08, .2, 0, -.01, .15, 0x335533); const s = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .3, 12), mat(0x111111, .8)); s.rotation.x = Math.PI / 2; s.position.set(0, .1, -.35); g.add(s); bx(.04, .12, .05, 0, -.1, -.25, 0x333333); muzzle = -1.2; }
  else if (id === 'ares') { bx(.08, .12, .7, 0, 0, -.35); cy(.018, .4, 0, .03, -.88); bx(.06, .18, .08, 0, -.13, -.2, 0x333333); bx(.06, .1, .3, 0, -.01, .15, 0x553311); const d = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .15, 12), mat(0x222222)); d.rotation.x = Math.PI / 2; d.position.set(0, -.05, -.15); g.add(d); muzzle = -1.1; }
  else if (id === 'odin') { bx(.09, .13, .8, 0, 0, -.4); cy(.02, .5, 0, .03, -1.0); bx(.07, .2, .08, 0, -.14, -.25, 0x333333); bx(.06, .12, .35, 0, -.01, .15, 0x553311); const d = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .18, 12), mat(0x222222)); d.rotation.x = Math.PI / 2; d.position.set(0, -.05, -.18); g.add(d); muzzle = -1.3; }
  else { bx(.06, .1, .5, 0, 0, -.25); cy(.013, .35, 0, .03, -.65); muzzle = -.82; }

  const mf = new THREE.Mesh(new THREE.BoxGeometry(.08, .08, .08), new THREE.MeshBasicMaterial({ color: 0xffcc33 }));
  mf.position.set(0, .02, muzzle); mf.visible = false; g.add(mf);
  const lt = new THREE.PointLight(0xffaa33, 0, 6); lt.position.copy(mf.position); g.add(lt);
  g.userData = { mf, lt };
  return g;
};
