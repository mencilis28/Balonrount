const WEAPONS={
 knife:{n:'Bıçak',price:0,cat:'',dmg:50,rate:.55,mag:0,res:0,auto:false,spread:0,rec:0,spd:1.15,melee:true},
 classic:{n:'Classic',price:0,cat:'Tabancalar',dmg:26,rate:.17,mag:12,res:36,auto:false,spread:.012,rec:.012,spd:1},
 sheriff:{n:'Sheriff',price:800,cat:'Tabancalar',dmg:55,rate:.4,mag:6,res:24,auto:false,spread:.01,rec:.04,spd:1},
 spectre:{n:'Spectre',price:1600,cat:'Hafif Makineliler',dmg:26,rate:.075,mag:30,res:90,auto:true,spread:.014,rec:.008,spd:.98},
 vandal:{n:'Vandal',price:2900,cat:'Tüfekler',dmg:40,rate:.1,mag:25,res:75,auto:true,spread:.01,rec:.02,spd:.95},
 operator:{n:'Operator',price:4700,cat:'Tüfekler',dmg:150,rate:1.2,mag:5,res:15,auto:false,spread:.004,rec:.05,spd:.9,scope:true}};
const SHIELDS={light:{n:'Hafif Kalkan (+25)',price:400,v:25},heavy:{n:'Ağır Kalkan (+50)',price:1000,v:50}};
function buildWeaponModel(id){const g=new THREE.Group();const bx=(w,h,d,x,y,z,c=0x222222)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:c,metalness:.7,roughness:.4}));m.position.set(x,y,z);g.add(m);return m;};
 const cy=(r,l,x,y,z)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,l,10),new THREE.MeshStandardMaterial({color:0x111111,metalness:.8}));m.rotation.x=Math.PI/2;m.position.set(x,y,z);g.add(m);};
 let muzzle=-.3;
 if(id==='knife'){bx(.02,.04,.3,0,0,-.15,0xcccccc);bx(.03,.03,.12,0,-.02,.05,0x442211);muzzle=-.3;}
 else if(id==='classic'){bx(.05,.07,.2,0,0,-.1);cy(.012,.1,0,.01,-.25);bx(.04,.1,.05,0,-.08,0,0x333333);muzzle=-.3;}
 else if(id==='sheriff'){bx(.06,.08,.22,0,0,-.1,0x888888);cy(.018,.2,0,.02,-.28);bx(.045,.12,.06,0,-.09,.02,0x553311);muzzle=-.38;}
 else if(id==='spectre'){bx(.06,.09,.4,0,0,-.2);cy(.012,.15,0,.02,-.5);bx(.04,.16,.05,0,-.12,-.15,0x333333);bx(.04,.1,.05,0,-.08,.02);bx(.03,.03,.1,0,.07,-.2,0x00aaff);muzzle=-.58;}
 else if(id==='vandal'){bx(.06,.1,.5,0,0,-.25);cy(.013,.35,0,.03,-.65);bx(.04,.18,.06,.0,-.13,-.2,0x333333);bx(.05,.1,.2,0,-.01,.1,0x553311);bx(.03,.04,.08,0,.08,-.3,0x222222);muzzle=-.82;}
 else{bx(.06,.1,.7,0,0,-.35);cy(.015,.5,0,.03,-.95);bx(.05,.08,.2,0,-.01,.15,0x335533);const s=new THREE.Mesh(new THREE.CylinderGeometry(.03,.03,.3,12),new THREE.MeshStandardMaterial({color:0x111111}));s.rotation.x=Math.PI/2;s.position.set(0,.1,-.35);g.add(s);bx(.04,.12,.05,0,-.1,-.25,0x333333);muzzle=-1.2;}
 const mf=new THREE.Mesh(new THREE.BoxGeometry(.08,.08,.08),new THREE.MeshBasicMaterial({color:0xffcc33}));mf.position.set(0,.02,muzzle);mf.visible=false;g.add(mf);
 const lt=new THREE.PointLight(0xffaa33,0,6);lt.position.copy(mf.position);g.add(lt);g.userData={mf,lt};return g;}
