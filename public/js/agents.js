const AGENTS = {
  jett: {
    name: 'Jett', color: 0x33ccff, ultCost: 6,
    Q: { name: 'Updraft',   cd: 8,  use: (P) => { P.vel.y = 12; } },
    E: { name: 'Tailwind',  cd: 12, use: (P) => { P.vel.x += Math.sin(P.yaw) * 18; P.vel.z += Math.cos(P.yaw) * 18; } },
    C: { name: 'Cloudburst', cd: 20, use: (P, scene) => spawnSmoke(scene, P.pos.clone()) },
    X: { name: 'Blade Storm', ult: true, use: (P) => { P.ultBlades = 8; } }
  },
  phoenix: {
    name: 'Phoenix', color: 0xff8833, ultCost: 6,
    Q: { name: 'Curveball', cd: 10, use: (P, scene, cam) => spawnFlash(scene, P.pos.clone(), cam) },
    E: { name: 'Hot Hands', cd: 12, use: (P, scene) => spawnFireball(scene, P.pos.clone(), P.yaw) },
    C: { name: 'Blaze',     cd: 15, use: (P, scene) => spawnFireWall(scene, P.pos.clone(), P.yaw) },
    X: { name: 'Run It Back', ult: true, use: (P) => { P.returnPos = P.pos.clone(); P.returnTimer = 12; } }
  },
  reyna: {
    name: 'Reyna', color: 0xaa44aa, ultCost: 6,
    Q: { name: 'Devour',    cd: 8,  use: (P) => { P.hp = Math.min(100 + P.shield, P.hp + 30); } },
    E: { name: 'Dismiss',   cd: 10, use: (P) => { P.ghostTimer = 2; } },
    C: { name: 'Leer',      cd: 12, use: (P, scene) => spawnLeer(scene, P.pos.clone(), P.yaw) },
    X: { name: 'Empress',   ult: true, use: (P) => { P.empressTimer = 12; } }
  },
  sage: {
    name: 'Sage', color: 0x44ffaa, ultCost: 7,
    Q: { name: 'Slow Orb',  cd: 10, use: (P, scene) => spawnSlowOrb(scene, P.pos.clone(), P.yaw) },
    E: { name: 'Healing Orb', cd: 15, use: (P) => { P.healTimer = 3; } },
    C: { name: 'Barrier Orb', cd: 20, use: (P, scene) => spawnIceWall(scene, P.pos.clone(), P.yaw) },
    X: { name: 'Resurrection', ult: true, use: (P, scene) => reviveNearest(scene, P) }
  }
};

// ---- Yetenek görsel efektleri ----
function spawnSmoke(scene, pos) {
  const g = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(
      new THREE.SphereGeometry(.8 + Math.random() * .4, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x667788, transparent: true, opacity: .5 })
    );
    s.position.set((Math.random() - .5) * 3, (Math.random() - .5) * 2 + 1, (Math.random() - .5) * 3);
    g.add(s);
  }
  g.position.copy(pos);
  scene.add(g);
  const start = performance.now();
  const iv = setInterval(() => {
    const t = (performance.now() - start) / 1000;
    g.children.forEach(c => c.material.opacity = .5 * Math.max(0, 1 - t / 6));
    if (t > 6) { clearInterval(iv); scene.remove(g); }
  }, 100);
}

function spawnFlash(scene, pos, cam) {
  const g = new THREE.Mesh(
    new THREE.SphereGeometry(.2, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffff00 })
  );
  g.position.copy(pos);
  g.position.y += 1.6;
  scene.add(g);
  // Flaş ekranı
  const fl = document.createElement('div');
  fl.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:99;opacity:.9;pointer-events:none;transition:opacity 1.5s';
  document.body.appendChild(fl);
  setTimeout(() => fl.style.opacity = 0, 50);
  setTimeout(() => fl.remove(), 1600);
  // Ses
  PA.audio.flash();
  setTimeout(() => scene.remove(g), 300);
}

function spawnFireball(scene, pos, yaw) {
  const g = new THREE.Mesh(
    new THREE.SphereGeometry(.3, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff5500 })
  );
  g.position.copy(pos);
  g.position.y += 1.5;
  scene.add(g);
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  let t = 0;
  const iv = setInterval(() => {
    t += .05;
    g.position.addScaledVector(dir, 15 * .05);
    if (t > .6) { clearInterval(iv); scene.remove(g); }
  }, 50);
}

function spawnFireWall(scene, pos, yaw) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  for (let i = 0; i < 5; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.2, 1.5, .3),
      new THREE.MeshBasicMaterial({ color: 0xff4400, transparent: true, opacity: .7 })
    );
    m.position.copy(pos).addScaledVector(dir, i * 1.5);
    m.position.y += 1;
    g.add(m);
  }
  scene.add(g);
  setTimeout(() => scene.remove(g), 5000);
}

function spawnLeer(scene, pos, yaw) {
  const g = new THREE.Mesh(
    new THREE.SphereGeometry(.2, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xaa44aa })
  );
  g.position.copy(pos);
  g.position.y += 1.5;
  scene.add(g);
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  let t = 0;
  const iv = setInterval(() => {
    t += .05;
    g.position.addScaledVector(dir, 20 * .05);
    if (t > .4) { clearInterval(iv); scene.remove(g); }
  }, 50);
}

function spawnSlowOrb(scene, pos, yaw) {
  const g = new THREE.Mesh(
    new THREE.SphereGeometry(.4, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x44aaff, transparent: true, opacity: .6 })
  );
  g.position.copy(pos);
  g.position.y += 1.5;
  scene.add(g);
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  let t = 0;
  const iv = setInterval(() => {
    t += .05;
    g.position.addScaledVector(dir, 12 * .05);
    if (t > .8) { clearInterval(iv); scene.remove(g); }
  }, 50);
}

function spawnIceWall(scene, pos, yaw) {
  const g = new THREE.Group();
  const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.5, .4),
      new THREE.MeshStandardMaterial({ color: 0x88ccff, transparent: true, opacity: .8 })
    );
    m.position.copy(pos).addScaledVector(dir, 2);
    m.position.y = 1.25;
    m.position.x += (i - 1) * 1.6;
    g.add(m);
  }
  scene.add(g);
  setTimeout(() => scene.remove(g), 8000);
}

function reviveNearest(scene, P) {
  // Pratik modda: hiçbir şey yapma (bot yok); online'da sunucu yönetir
  P.hp = Math.min(100 + P.shield, P.hp + 100);
}
