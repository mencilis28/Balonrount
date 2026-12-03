(()=>{
const $=id=>document.getElementById(id),show=(id,v=true)=>$(id).classList.toggle('hide',!v);
const renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true});renderer.shadowMap.enabled=true;
const scene=new THREE.Scene();scene.background=new THREE.Color(0x1b2733);scene.fog=new THREE.Fog(0x1b2733,30,90);
const cam=new THREE.PerspectiveCamera(75,1,.05,200);cam.rotation.order='YXZ';scene.add(cam);
const resize=()=>{renderer.setSize(innerWidth,innerHeight);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();};addEventListener('resize',resize);resize();
MapGen.build(scene);
let mode='off',playing=false,locked=false,buyOpen=false,phase='live',timer=105,round=1,scores={A:0,B:0},myTeam='A',myId=null,gameOver=false;
const P={pos:new THREE.Vector3(0,0,18),vel:new THREE.Vector3(),yaw:0,pitch:0,hp:100,alive:true,ground:true,credits:800,primary:null,side:'classic',cur:'side',ammo:{},k:0,d:0,scoped:false,shield:0,idx:0};
const keys={};let mouseDown=false,lastShot=0,reloading=0,stepT=0,kick=0,fireLatch=false;
const targets=[],bots=[],remotes={},fx=[];
const ammoFor=id=>P.ammo[id]||(P.ammo[id]={mag:WEAPONS[id].mag,res:WEAPONS[id].res});
function give(id){const w=WEAPONS[id];if(w.cat==='Tabancalar')P.side=id;else if(!w.melee)P.primary=id;P.ammo[id]={mag:w.mag,res:w.res};equip(id);}
let vm=null;function equip(id){const slot=WEAPONS[id].melee?'knife':(id===P.side?'side':'primary');P.cur=slot;if(vm)cam.remove(vm);vm=buildWeaponModel(id);vm.position.set(.25,-.22,-.5);cam.add(vm);P.wid=id;reloading=0;scope(false);}
const curId=()=>P.cur==='knife'?'knife':P.cur==='side'?P.side:P.primary;
function scope(on){const w=WEAPONS[P.wid];P.scoped=on;show('scope',on&&w.scope);vm.visible=!(on&&w.scope);cam.fov=on?(w.scope?20:55):75;cam.updateProjectionMatrix();}
function dummy(color,owner){const g=new THREE.Group();const m=c=>new THREE.MeshStandardMaterial({color:c});
 const add=(geo,y,mult,c)=>{const o=new THREE.Mesh(geo,m(c));o.position.y=y;o.castShadow=true;o.userData={mult,owner};g.add(o);targets.push(o);return o;};
 add(new THREE.SphereGeometry(.14,12,12),1.65,3,0xddbb99);add(new THREE.BoxGeometry(.5,.7,.25),1.2,1,color);add(new THREE.BoxGeometry(.4,.8,.22),.4,.8,0x333344);g.userData.owner=owner;scene.add(g);return g;}
function removeTargets(g){g.children.forEach(o=>{const i=targets.indexOf(o);if(i>=0)targets.splice(i,1);});scene.remove(g);}
function tag(txt,col){const c=document.createElement('canvas');c.width=256;c.height=64;const x=c.getContext('2d');x.font='bold 36px Arial';x.textAlign='center';x.fillStyle=col;x.fillText(txt,128,44);
 const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false}));s.scale.set(1.2,.3,1);s.position.y=2.1;return s;}
function setW(r,w){if(r.w===w)return;r.w=w;if(r.wm)r.g.remove(r.wm);const m=buildWeaponModel(w);m.userData.lt.parent.remove(m.userData.lt);m.scale.setScalar(.8);m.position.set(.3,1.2,-.25);r.g.add(m);r.wm=m;}
function addRemote(p){const g=dummy(p.team==='A'?0xff4655:0x33aaff,p.id);if(p.team===myTeam)g.add(tag(p.name,'#7fff7f'));
 remotes[p.id]={g,team:p.team,tp:new THREE.Vector3(),yaw:0,pitch:0,alive:true,w:null,wm:null,init:false};setW(remotes[p.id],'classic');}
const feedEl=document.createElement('div');feedEl.style.cssText='position:absolute;top:50px;right:15px;text-align:right;font-size:16px;text-shadow:0 0 4px #000';$('hud').appendChild(feedEl);
function feed(t){const d=document.createElement('div');d.textContent=t;feedEl.appendChild(d);setTimeout(()=>d.remove(),5000);}
function flash(){document.body.style.boxShadow='inset 0 0 90px #f00';setTimeout(()=>document.body.style.boxShadow='',150);}
function tracer(a,b){const l=new THREE.Line(new THREE.BufferGeometry().setFromPoints([a,b]),new THREE.LineBasicMaterial({color:0xffdd88}));scene.add(l);fx.push({m:l,t:.06});}
function spectate(dt){const k=Math.min(1,dt*15);for(const r of Object.values(remotes)){r.g.position.lerp(r.tp,k);r.g.rotation.y=r.yaw;}
 if(vm)vm.visible=P.alive&&!(P.scoped&&WEAPONS[P.wid].scope);
 if(mode==='on'&&!P.alive){const t=Object.values(remotes).find(r=>r.alive&&r.team===myTeam)||Object.values(remotes).find(r=>r.alive);
  if(t){cam.position.set(t.g.position.x,t.g.position.y+1.6,t.g.position.z);cam.rotation.set(t.pitch,t.yaw,0);if(phase!=='end')$('msg').textContent='İZLİYORSUN';}}}
// ---- Çarpışma ----
const hits=(p)=>{const mn=[p.x-.35,p.y,p.z-.35],mx=[p.x+.35,p.y+1.8,p.z+.35];const L=MapGen.active?MapGen.boxes.concat(MapGen.barrierBoxes):MapGen.boxes;
 for(const b of L)if(mx[0]>b.min.x&&mn[0]<b.max.x&&mx[1]>b.min.y&&mn[1]<b.max.y&&mx[2]>b.min.z&&mn[2]<b.max.z)return b;return null;};
function moveAxis(ax,d){P.pos[ax]+=d;let b=hits(P.pos);if(b){if(b.max.y-P.pos.y<=.6&&b.max.y-P.pos.y>0){const y=P.pos.y;P.pos.y=b.max.y+.01;if(hits(P.pos))P.pos.y=y,P.pos[ax]-=d;}else P.pos[ax]-=d;}}
function physics(dt){let f=(keys.KeyW?1:0)-(keys.KeyS?1:0),s=(keys.KeyD?1:0)-(keys.KeyA?1:0);const w=WEAPONS[P.wid];
 const sp=6*w.spd*(keys.ShiftLeft?.45:1)*(buyOpen||!P.alive||(phase==='buy'&&mode==='on'&&false)?0:1);
 const l=Math.hypot(f,s)||1;f/=l;s/=l;const dx=(-Math.sin(P.yaw)*f+Math.cos(P.yaw)*s)*sp*dt,dz=(-Math.cos(P.yaw)*f-Math.sin(P.yaw)*s)*sp*dt;
 if(locked&&P.alive){moveAxis('x',dx);moveAxis('z',dz);}P.moving=(f||s)&&locked&&P.alive;
 if(keys.Space&&P.ground&&locked&&P.alive){P.vel.y=7;P.ground=false;}
 P.vel.y-=22*dt;const oy=P.pos.y;P.pos.y+=P.vel.y*dt;P.ground=false;
 if(P.pos.y<=0){P.pos.y=0;P.vel.y=0;P.ground=true;}
 const b=hits(P.pos);if(b){if(P.vel.y<=0&&oy>=b.max.y-.05){P.pos.y=b.max.y;P.vel.y=0;P.ground=true;}else{P.pos.y=oy;P.vel.y=Math.min(0,P.vel.y);}}
 else if(P.vel.y<=0&&P.pos.y>0){const t=P.pos.clone();t.y-=.05;if(hits(t)&&P.vel.y>-1)P.ground=true;}
 if(P.moving&&P.ground&&!keys.ShiftLeft){stepT-=dt;if(stepT<=0){PA.audio.step();stepT=.4;}}
 cam.position.set(P.pos.x,P.pos.y+1.6,P.pos.z);cam.rotation.set(P.pitch,P.yaw,0);}
// ---- Ateş ----
const ray=new THREE.Raycaster();
function spreadNow(){const w=WEAPONS[P.wid];let s=w.spread;if(P.moving&&!keys.ShiftLeft)s+=w.scope?.12:.025;if(keys.ShiftLeft)s*=.5;if(!P.ground)s+=w.scope?.2:.05;if(P.scoped&&!P.moving)s*=.3;return s;}
function fire(){const id=curId(),w=WEAPONS[id],now=performance.now()/1000;if(!P.alive||reloading||now-lastShot<w.rate||buyOpen)return;
 if(phase==='buy'&&mode==='on')return;const a=w.melee?null:ammoFor(id);
 if(a&&a.mag<=0){PA.audio.click();lastShot=now;return;}lastShot=now;if(a)a.mag--;PA.audio.shot(id);
 kick=w.melee?.15:.06+w.rec*2;vm.userData.mf.visible=true;vm.userData.lt.intensity=2;setTimeout(()=>{vm.userData.mf.visible=false;vm.userData.lt.intensity=0;},50);
 const sp=spreadNow();ray.setFromCamera({x:(Math.random()-.5)*sp*2,y:(Math.random()-.5)*sp*2},cam);ray.far=w.melee?2.2:200;if(mode==='on'){const d=ray.ray.direction;Net.emit('shot',{w:id,x:cam.position.x,y:cam.position.y,z:cam.position.z,dx:d.x,dy:d.y,dz:d.z});}
 const th=ray.intersectObjects(targets.filter(o=>o.parent&&o.parent.visible),false)[0],wh=ray.intersectObjects(MapGen.meshes,false)[0];
 if(th&&(!wh||th.distance<wh.distance)){const mult=th.object.userData.mult;const dmg=w.dmg*mult;
  if(mult===3)PA.audio.head();else PA.audio.hit();$('hit').style.opacity=1;setTimeout(()=>$('hit').style.opacity=0,80);
  const ow=th.object.userData.owner;if(ow.bot){ow.hp-=dmg;if(ow.hp<=0){ow.g.visible=false;ow.dead=performance.now()+2000;}}else if(remotes[ow]&&remotes[ow].team!==myTeam&&remotes[ow].alive)Net.emit('hit',{id:ow,w:id,part:mult===3?'head':mult===1?'body':'leg'});}
 else if(wh){decal(wh);}
 if(w.rec){P.pitch+=w.rec*(P.scoped?.6:1)*(keys.ShiftLeft?.6:1);P.yaw+=(Math.random()-.5)*w.rec*1.2;}
 if(a&&a.mag===0&&a.res>0)reload();}
function decal(h){const n=h.face.normal.clone().transformDirection(h.object.matrixWorld);
 const d=new THREE.Mesh(new THREE.CircleGeometry(.05,8),new THREE.MeshBasicMaterial({color:0x000000}));d.position.copy(h.point).addScaledVector(n,.01);d.lookAt(h.point.clone().add(n));scene.add(d);fx.push({m:d,t:20});
 for(let i=0;i<5;i++){const s=new THREE.Mesh(new THREE.BoxGeometry(.02,.02,.02),new THREE.MeshBasicMaterial({color:0xffcc44}));s.position.copy(h.point);s.userData.v=n.clone().add(new THREE.Vector3(Math.random()-.5,Math.random()-.5,Math.random()-.5)).multiplyScalar(3);scene.add(s);fx.push({m:s,t:.4,spark:true});}}
function reload(){const id=curId(),w=WEAPONS[id];if(w.melee||reloading)return;const a=ammoFor(id);if(a.mag>=w.mag||a.res<=0)return;PA.audio.reload();reloading=1.4;
 setTimeout(()=>{if(!reloading)return;const n=Math.min(w.mag-a.mag,a.res);a.mag+=n;a.res-=n;reloading=0;},1400);}
// ---- Botlar ----
function makeBots(){[[-8,-8,0],[8,-12,1],[0,-18,0],[-20,8,1],[15,6,0]].forEach(([x,z,m],i)=>{const g=dummy(0xcc3344,{bot:true});const b={bot:true,g,hp:100,x,z,moves:m,ph:i*2};g.children.forEach(o=>o.userData.owner=b);bots.push(b);});}
function updBots(t){bots.forEach(b=>{if(b.dead&&performance.now()>b.dead){b.dead=0;b.hp=100;b.g.visible=true;}const dx=b.moves?Math.sin(t+b.ph)*4:0;b.g.position.set(b.x+dx,0,b.z);b.g.rotation.y=0;});}
// ---- UI: Satın alma ----
function buildBuy(){const cats={};Object.keys(WEAPONS).forEach(k=>{const w=WEAPONS[k];if(w.cat&&w.price>0)(cats[w.cat]=cats[w.cat]||[]).push([k,w.n,w.price,()=>give(k)]);});
 cats['Kalkanlar']=Object.keys(SHIELDS).map(k=>[k,SHIELDS[k].n,SHIELDS[k].price,()=>{P.shield=SHIELDS[k].v;P.hp=100+P.shield;Net.emit('shield',P.shield);}]);
 $('bg').innerHTML='';Object.keys(cats).forEach(c=>{const d=document.createElement('div');d.innerHTML=`<b>${c}</b>`;cats[c].forEach(([k,n,p,fn])=>{const b=document.createElement('button');b.dataset.p=p;b.textContent=`${n} — ${p}₡`;
  b.onclick=()=>{if(mode==='off'||P.credits>=p){if(mode==='on')P.credits-=p;fn();PA.audio.buy();refreshBuy();}};d.appendChild(b);});$('bg').appendChild(d);});}
function refreshBuy(){$('bg').querySelectorAll('button').forEach(b=>b.disabled=mode==='on'&&P.credits<+b.dataset.p);}
function toggleBuy(){if(!playing||(mode==='on'&&phase!=='buy'))return;buyOpen=!buyOpen;show('buy',buyOpen);refreshBuy();if(buyOpen)document.exitPointerLock();else $('c').requestPointerLock();}
function board(){const rows=[{name:'Sen',team:myTeam,k:P.k,d:P.d}].concat(mode==='on'?(window._pl||[]).filter(p=>p.id!==myId):[]);
 $('bt').innerHTML='<tr><th>Oyuncu</th><th>Takım</th><th>K</th><th>D</th></tr>'+rows.map(p=>`<tr><td>${p.name}</td><td>${p.team}</td><td>${p.k}</td><td>${p.d}</td></tr>`).join('');}
function hud(){const id=curId(),w=WEAPONS[id],a=w.melee?null:ammoFor(id);$('hp').textContent=Math.max(0,Math.min(100,Math.round(P.hp)));$('ar').textContent=Math.max(0,Math.round(P.hp-100));
 $('cr').textContent=mode==='off'?'∞':P.credits;$('wn').textContent=w.n+(reloading?' (yenileniyor)':'');$('am').textContent=a?`${a.mag} / ${a.res}`:'';
 $('rn').textContent=`${round} / 5`;$('sc').textContent=`${scores.A} - ${scores.B}`;$('tm').textContent=mode==='off'?'PRATİK':(phase==='buy'?'SATIN ALMA ':'')+Math.floor(timer/60)+':'+String(timer%60).padStart(2,'0');
 const g=6+spreadNow()*400;$('ch').style.setProperty('--g',g+'px');$('ch').style.display=P.scoped&&w.scope?'none':'block';}
// ---- Başlatma ----
function start(){playing=true;PA.audio.init();['menu','lobby'].forEach(i=>show(i,false));show('hud');buildBuy();give('classic');equip('classic');$('c').requestPointerLock();}
function spawn(){reloading=0;const i=P.idx;P.pos.set(-6+i*3,0,myTeam==='A'?18:-18);P.yaw=myTeam==='A'?0:Math.PI;P.pitch=0;P.vel.set(0,0,0);}
$('bPractice').onclick=()=>{mode='off';makeBots();MapGen.setBarriers(false);spawn();start();};
const NET=()=>{const s=Net.connect();if(!s){$('err').textContent='Sunucu bulunamadı: npm start ile çalıştırın';return null;}
 if(s._init)return s;s._init=true;mode='on';const nm=()=>$('name').value||'Ajan';
 s.on('err',e=>{$('err').textContent=e;$('lerr').textContent=e;$('bReady').disabled=false;});s.on('joined',d=>{myId=d.id;$('lc').textContent=d.code;show('menu',false);show('lobby');});
 s.on('lobby',l=>{window._pl=l;P.idx=Math.max(0,l.filter(p=>p.team===myTeam).findIndex(p=>p.id===myId));$('pl').innerHTML=l.map(p=>`<div>${p.name} — Takım ${p.team} ${p.ready?'✔':''}</div>`).join('');});
 s.on('start',()=>{const me=window._pl.find(p=>p.id===myId);myTeam=me.team;window._pl.filter(p=>p.team===myTeam).forEach((p,i)=>{if(p.id===myId)P.idx=i;});
  window._pl.forEach(p=>{if(p.id!==myId)addRemote(p);});start();});
 s.on('round',d=>{round=d.round;scores=d.scores;phase='buy';timer=12;window._pl=d.players;if(!P.alive)Object.assign(P,{primary:null,side:'classic'});if(!P.alive||round===1)give('classic');P.alive=true;P.hp=100+P.shield;if(!P.ammo[P.side])give(P.side);
  Object.values(remotes).forEach(r=>{r.g.visible=true;r.alive=true;r.init=false;});MapGen.setBarriers(true);spawn();$('msg').textContent='';});
 s.on('tick',d=>{phase=d.phase;timer=d.t;if(phase==='live'){MapGen.setBarriers(false);if(buyOpen)toggleBuy();}});
 s.on('pos',d=>{const r=remotes[d.id];if(!r)return;r.tp.set(d.x,d.y,d.z);r.yaw=d.yaw;r.pitch=d.pitch||0;if(!r.init){r.g.position.copy(r.tp);r.init=true;}if(WEAPONS[d.w])setW(r,d.w);});
 s.on('hp',d=>{window._pl=d.players;if(d.killer){const nm=i=>(d.players.find(p=>p.id===i)||{}).name||'?';feed(nm(d.killer)+'  ✕  '+nm(d.id));}if(d.id===myId){P.hp=d.hp;PA.audio.hit();flash();if(d.hp<=0){P.alive=false;P.d++;$('msg').textContent='ÖLDÜN';}}else if(d.hp<=0&&remotes[d.id]){remotes[d.id].g.visible=false;remotes[d.id].alive=false;}if(d.killer===myId){P.k++;P.credits+=200;}});
 s.on('roundEnd',d=>{scores=d.scores;P.credits+=(d.winner===myTeam?3000:1900);phase='end';$('msg').textContent=d.winner===myTeam?'RAUNT KAZANILDI':'RAUNT KAYBEDİLDİ';});
 s.on('matchEnd',d=>{gameOver=true;const w=d.scores.A>d.scores.B?'A':d.scores.B>d.scores.A?'B':'-';$('et').textContent=w===myTeam?'ZAFER':w==='-'?'BERABERE':'BOZGUN';
  $('es').textContent=`Skor A ${d.scores.A} - ${d.scores.B} B\n\n`+d.players.map(p=>`${p.name} (${p.team})  K:${p.k} D:${p.d}`).join('\n');document.exitPointerLock();show('end');});
 s.on('shot',d=>{const r=remotes[d.id];if(!r||!WEAPONS[d.w])return;const dist=Math.hypot(d.x-P.pos.x,d.z-P.pos.z);PA.audio.shot(d.w,Math.max(.08,1-dist/45));
  if(r.wm){r.wm.userData.mf.visible=true;setTimeout(()=>r.wm.userData.mf.visible=false,50);}
  if(!WEAPONS[d.w].melee){const a=new THREE.Vector3(d.x,d.y,d.z),dir=new THREE.Vector3(d.dx,d.dy,d.dz);tracer(a.clone().addScaledVector(dir,.8),a.clone().addScaledVector(dir,60));}});
 s.on('left',id=>{const r=remotes[id];if(r){removeTargets(r.g);delete remotes[id];}});
 s._nm=nm;return s;};
$('bCreate').onclick=()=>{const s=NET();if(s)s.emit('create',$('name').value||'Ajan');};
$('bJoin').onclick=()=>{const s=NET();if(s)s.emit('join',$('code').value.trim(),$('name').value||'Ajan');};
$('tA').onclick=()=>{myTeam='A';Net.emit('team','A');};$('tB').onclick=()=>{myTeam='B';Net.emit('team','B');};$('bReady').onclick=()=>{$('bReady').disabled=true;Net.emit('ready');};
// ---- Girdi ----
addEventListener('keydown',e=>{keys[e.code]=true;if(!playing)return;if(e.code==='Tab'){e.preventDefault();board();show('board');}
 if(e.code==='KeyB')toggleBuy();if(e.code==='KeyR')reload();if(buyOpen)return;
 if(e.code==='Digit1'&&P.primary)equip(P.primary);if(e.code==='Digit2')equip(P.side);if(e.code==='Digit3')equip('knife');
 if(e.code==='KeyP'&&mode==='off')P.credits=9999;});
addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Tab')show('board',false);});
addEventListener('mousedown',e=>{if(!playing||buyOpen)return;if(!locked)return $('c').requestPointerLock();if(e.button===0){mouseDown=true;if(!WEAPONS[curId()].auto)fire();}if(e.button===2)scope(!P.scoped);});
addEventListener('mouseup',e=>{if(e.button===0)mouseDown=false;});addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('mousemove',e=>{if(!locked)return;const k=.0022*(P.scoped?(WEAPONS[P.wid].scope?.25:.6):1);P.yaw-=e.movementX*k;P.pitch=Math.max(-1.5,Math.min(1.5,P.pitch-e.movementY*k));});
document.addEventListener('pointerlockchange',()=>locked=document.pointerLockElement===$('c'));
// ---- Döngü ----
let last=performance.now(),netT=0;
(function loop(now){requestAnimationFrame(loop);const dt=Math.min(.05,(now-last)/1000);last=now;if(playing&&!gameOver){
 physics(dt);if(mouseDown&&WEAPONS[curId()].auto)fire();updBots(now/1000);
 kick*=Math.pow(.001,dt);if(vm){vm.position.z=-.5+kick;vm.position.y=-.22-(P.moving?Math.abs(Math.sin(now/120))*.01:0);}
 for(let i=fx.length-1;i>=0;i--){const f=fx[i];f.t-=dt;if(f.spark)f.m.position.addScaledVector(f.m.userData.v,dt);if(f.t<=0){scene.remove(f.m);fx.splice(i,1);}}
 if(mode==='on'){netT+=dt;if(netT>.066){netT=0;Net.emit('pos',{x:P.pos.x,y:P.pos.y,z:P.pos.z,yaw:P.yaw,pitch:P.pitch,w:P.wid});}}
 hud();spectate(dt);}renderer.render(scene,cam);})(performance.now());
})();
