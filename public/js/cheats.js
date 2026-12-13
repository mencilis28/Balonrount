
V/* cheats.js — test hile menüsü. INS: aç/kapat, menü açıkken 1/2/3: hile aç/kapat.
   Wallhack istemcide çalışır; ulti/yetenek çevrimiçi modda çalışır. */
(() => {
  const G = window.TestAPI;
  const C = { wall: false, ult: false, ab: false };
  const items = [['wall', 'Wallhack'], ['ult', 'Sınırsız ulti'], ['ab', 'Sınırsız yetenek']];
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:16px;top:40%;z-index:9999;display:none;min-width:220px;padding:12px 14px;background:rgba(15,25,35,.92);border-left:3px solid #ff4655;color:#ece8e1;font:14px/1.9 system-ui,sans-serif;pointer-events:none';
  document.body.appendChild(panel);
  const draw = () => {
    panel.innerHTML = '<b>Test menüsü v4</b>' + items.map(([k, n], i) =>
      `<div>${i + 1}. ${n}: <b style="color:${C[k] ? '#3ddca0' : '#8b978f'}">${C[k] ? 'açık' : 'kapalı'}</b></div>`).join('') +
      `<small>konum: ${G.P.pos.x.toFixed(1)}, ${G.P.pos.y.toFixed(1)}, ${G.P.pos.z.toFixed(1)}<br>mod: ${G.mode === 'on' ? 'çevrimiçi' : 'pratik (ulti/yetenek yok)'} | düşman: ${seen} | sunucu: ${Date.now() - okAt < 3000 ? 'hile alındı' : 'yanıt yok'}</small>`;
  };
  let used = false, okAt = 0, seen = 0, hooked = null;
  const send = () => {
    if (Net.s && hooked !== Net.s) { hooked = Net.s; hooked.on('cheatOk', () => { okAt = Date.now(); }); }
    if (used && G.mode === 'on') Net.emit('cheat', { ult: C.ult, ab: C.ab });
    if (panel.style.display !== 'none') draw();
  };
  setInterval(send, 1000);   // odaya sonradan girilirse de sunucu öğrensin

  addEventListener('keydown', e => {
    const open = panel.style.display !== 'none';
    const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (e.code === 'Insert') { draw(); panel.style.display = open ? 'none' : 'block'; }
    else if (open && i >= 0) { if (!e.repeat) { const k = items[i][0]; C[k] = !C[k]; used = true; draw(); send(); } }
    else return;
    e.preventDefault(); e.stopImmediatePropagation();   // silah değiştirme tetiklenmesin
  }, true);

  // Wallhack: düşmanların üstüne duvar arkasından da görünen kırmızı çerçeve
  const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(.8, 1.8, .8));
  const mat = new THREE.LineBasicMaterial({ color: 0xff2030, depthTest: false, depthWrite: false, transparent: true, fog: false });
  const pool = [];
  (function frame() {
    requestAnimationFrame(frame);
    let n = 0;
    if (C.wall && G.playing) {
      const enemies = G.mode === 'on'
        ? Object.values(G.remotes).filter(r => r.team !== G.myTeam && r.alive && r.init).map(r => r.g)
        : G.bots.filter(b => !b.dead).map(b => b.g);
      for (const g of enemies) {
        let box = pool[n];
        if (!box) { box = pool[n] = new THREE.LineSegments(geo, mat); box.renderOrder = 999; box.frustumCulled = false; G.scene.add(box); }
        box.position.set(g.position.x, g.position.y + .9, g.position.z); box.visible = true; n++;
      }
    }
    seen = n;
    for (; n < pool.length; n++) pool[n].visible = false;
  })();
})();
