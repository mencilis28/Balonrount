const MapGen={boxes:[],barrierBoxes:[],meshes:[],barrierMeshes:[],
build(scene){const T=PA.textures();const M={floor:new THREE.MeshStandardMaterial({map:T.floor,roughness:.5,metalness:.6}),wall:new THREE.MeshStandardMaterial({map:T.wall,roughness:.9}),
 crate:new THREE.MeshStandardMaterial({map:T.crate,roughness:.8}),bar:new THREE.MeshBasicMaterial({map:T.barrier,transparent:true,opacity:.35,side:THREE.DoubleSide})};
 const fl=new THREE.Mesh(new THREE.PlaneGeometry(64,48),M.floor);fl.rotation.x=-Math.PI/2;fl.receiveShadow=true;scene.add(fl);this.meshes.push(fl);
 const add=(x,y,z,w,h,d,m)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y+h/2,z);b.castShadow=b.receiveShadow=true;scene.add(b);b.updateMatrixWorld();this.meshes.push(b);this.boxes.push(new THREE.Box3().setFromObject(b));};
 add(0,0,-24.5,66,6,1,M.wall);add(0,0,24.5,66,6,1,M.wall);add(-32.5,0,0,1,6,50,M.wall);add(32.5,0,0,1,6,50,M.wall);
 add(0,0,0,4,3,4,M.crate);// Mid
 for(const s of[-1,1]){add(s*10,0,-9,1,4,10,M.wall);add(s*10,0,9,1,4,10,M.wall);// koridor duvarları
  add(s*22,0,-2,8,1,8,M.wall);add(s*16.5,0,-2,1.5,.5,4,M.wall);add(s*23,1,-3,2,1.5,2,M.crate);add(s*20,1,1,1.5,1.2,1.5,M.crate);// A/B platformları + rampa basamakları
  add(s*6,0,10,2,1.5,2,M.crate);add(s*6,0,-10,2,1.5,2,M.crate);add(s*26,0,10,3,2,3,M.crate);add(s*26,0,-10,3,2,3,M.crate);add(s*15,0,0,1.5,2,1.5,M.crate);}
 add(0,0,12,3,1.2,1.2,M.crate);add(0,0,-12,3,1.2,1.2,M.crate);
 for(const z of[-15.5,15.5]){const b=new THREE.Mesh(new THREE.BoxGeometry(64,5,.3),M.bar);b.position.set(0,2.5,z);b.visible=false;scene.add(b);b.updateMatrixWorld();this.barrierMeshes.push(b);this.barrierBoxes.push(new THREE.Box3().setFromObject(b));}
 scene.add(new THREE.HemisphereLight(0xbfd8ff,0x223,.8));const sun=new THREE.DirectionalLight(0xffffff,.9);sun.position.set(20,30,10);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
 Object.assign(sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40,far:80});scene.add(sun);},
setBarriers(on){this.barrierMeshes.forEach(b=>b.visible=on);this.active=on;}};
