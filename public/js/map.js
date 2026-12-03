const MapGen = {
  boxes: [], barrierBoxes: [], meshes: [], barrierMeshes: [], active: false,
  sites: { A: { x: -22, z: -12, r: 8 }, B: { x: 22, z: 12, r: 8 } },

  build(scene) {
    const T = PA.textures();
    const M = {
      floor: new THREE.MeshStandardMaterial({ map: T.floor, roughness: .5, metalness: .6 }),
      wall: new THREE.MeshStandardMaterial({ map: T.wall, roughness: .9 }),
      crate: new THREE.MeshStandardMaterial({ map: T.crate, roughness: .8 }),
      bar: new THREE.MeshBasicMaterial({ map: T.barrier, transparent: true, opacity: .35, side: THREE.DoubleSide }),
      siteA: new THREE.MeshStandardMaterial({ map: T.siteA, roughness: .6, emissive: 0x330000 }),
      siteB: new THREE.MeshStandardMaterial({ map: T.siteB, roughness: .6, emissive: 0x001133 })
    };

    // Zemin
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(72, 56), M.floor);
    fl.rotation.x = -Math.PI / 2;
    fl.receiveShadow = true;
    scene.add(fl);
    this.meshes.push(fl);

    // Site işaretleri
    const siteA = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), M.siteA);
    siteA.rotation.x = -Math.PI / 2;
    siteA.position.set(this.sites.A.x, .02, this.sites.A.z);
    scene.add(siteA); this.meshes.push(siteA);

    const siteB = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), M.siteB);
    siteB.rotation.x = -Math.PI / 2;
    siteB.position.set(this.sites.B.x, .02, this.sites.B.z);
    scene.add(siteB); this.meshes.push(siteB);

    const add = (x, y, z, w, h, d, m) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      b.position.set(x, y + h / 2, z);
      b.castShadow = b.receiveShadow = true;
      scene.add(b); b.updateMatrixWorld();
      this.meshes.push(b);
      this.boxes.push(new THREE.Box3().setFromObject(b));
    };

    // Ana duvarlar
    add(0, 0, -28.5, 74, 6, 1, M.wall);
    add(0, 0, 28.5, 74, 6, 1, M.wall);
    add(-36.5, 0, 0, 1, 6, 58, M.wall);
    add(36.5, 0, 0, 1, 6, 58, M.wall);

    // Mid kutu
    add(0, 0, 0, 5, 3, 5, M.crate);

    // A bölgesi etrafı
    add(-22, 0, -6, 6, 2, 1.5, M.crate);
    add(-28, 0, -12, 2, 2, 6, M.crate);
    add(-16, 0, -18, 4, 1.5, 2, M.crate);
    add(-30, 0, -18, 3, 3, 3, M.crate);

    // B bölgesi etrafı
    add(22, 0, 6, 6, 2, 1.5, M.crate);
    add(28, 0, 12, 2, 2, 6, M.crate);
    add(16, 0, 18, 4, 1.5, 2, M.crate);
    add(30, 0, 18, 3, 3, 3, M.crate);

    // Koridorlar
    for (const s of [-1, 1]) {
      add(s * 10, 0, -9, 1, 4, 10, M.wall);
      add(s * 10, 0, 9, 1, 4, 10, M.wall);
      add(s * 6, 0, 10, 2, 1.5, 2, M.crate);
      add(s * 6, 0, -10, 2, 1.5, 2, M.crate);
      add(s * 26, 0, 10, 3, 2, 3, M.crate);
      add(s * 26, 0, -10, 3, 2, 3, M.crate);
      add(s * 15, 0, 0, 1.5, 2, 1.5, M.crate);
    }
    add(0, 0, 12, 3, 1.2, 1.2, M.crate);
    add(0, 0, -12, 3, 1.2, 1.2, M.crate);

    // Rampa/balkon
    add(-32, 0, 20, 6, 1.2, 8, M.crate);
    add(32, 0, -20, 6, 1.2, 8, M.crate);

    // Bariyerler (buy fazında görünür)
    for (const z of [-20, 20]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(74, 5, .3), M.bar);
      b.position.set(0, 2.5, z);
      b.visible = false;
      scene.add(b); b.updateMatrixWorld();
      this.barrierMeshes.push(b);
      this.barrierBoxes.push(new THREE.Box3().setFromObject(b));
    }

    // Işık
    scene.add(new THREE.HemisphereLight(0xbfd8ff, 0x223, .8));
    const sun = new THREE.DirectionalLight(0xffffff, .9);
    sun.position.set(20, 30, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, far: 100 });
    scene.add(sun);
  },

  setBarriers(on) {
    this.barrierMeshes.forEach(b => b.visible = on);
    this.active = on;
  },

  inSite(pos) {
    for (const s in this.sites) {
      const v = this.sites[s];
      if (Math.hypot(pos.x - v.x, pos.z - v.z) < v.r) return s;
    }
    return null;
  }
};
