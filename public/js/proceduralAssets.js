const PA={};
PA.tex=(draw,rx,ry)=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');draw(x);
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rx,ry);return t;};
const noise=(x,a)=>{for(let i=0;i<2500;i++){x.fillStyle=`rgba(0,0,0,${Math.random()*a})`;x.fillRect(Math.random()*256,Math.random()*256,2,2);}};
PA.textures=()=>({
 floor:PA.tex(x=>{x.fillStyle='#2b3440';x.fillRect(0,0,256,256);x.strokeStyle='#161c24';x.lineWidth=3;for(let i=0;i<=256;i+=32){x.beginPath();x.moveTo(i,0);x.lineTo(i,256);x.moveTo(0,i);x.lineTo(256,i);x.stroke();}noise(x,.3);},16,12),
 wall:PA.tex(x=>{x.fillStyle='#8a8d91';x.fillRect(0,0,256,256);noise(x,.5);x.strokeStyle='#5d6064';x.strokeRect(0,0,256,256);},4,1),
 crate:PA.tex(x=>{x.fillStyle='#5b6b45';x.fillRect(0,0,256,256);x.strokeStyle='#e8c33a';x.lineWidth=14;for(let i=-256;i<256;i+=48){x.beginPath();x.moveTo(i,256);x.lineTo(i+256,0);x.stroke();}x.strokeStyle='#2c3520';x.lineWidth=8;x.strokeRect(4,4,248,248);noise(x,.3);},1,1),
 barrier:PA.tex(x=>{x.fillStyle='#0a3a5a';x.fillRect(0,0,256,256);x.strokeStyle='#33ccff';x.lineWidth=2;for(let i=0;i<256;i+=16){x.beginPath();x.moveTo(i,0);x.lineTo(i+16,8);x.lineTo(i,16);x.stroke();}for(let j=0;j<256;j+=16){x.strokeRect(0,j,256,1);}},20,1)});
// ---- Ses motoru ----
PA.audio=(()=>{let ctx,nb;const init=()=>{if(ctx)return;ctx=new (window.AudioContext||window.webkitAudioContext)();
 nb=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=nb.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;};
 const noise=(dur,f,g,type='lowpass',q=1)=>{init();const s=ctx.createBufferSource();s.buffer=nb;const fl=ctx.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q;
  const ga=ctx.createGain();ga.gain.setValueAtTime(g,ctx.currentTime);ga.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+dur);s.connect(fl).connect(ga).connect(ctx.destination);s.start();s.stop(ctx.currentTime+dur);};
 const osc=(f0,f1,dur,g,type='sine')=>{init();const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,ctx.currentTime);o.frequency.exponentialRampToValueAtTime(f1,ctx.currentTime+dur);
  const ga=ctx.createGain();ga.gain.setValueAtTime(g,ctx.currentTime);ga.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+dur);o.connect(ga).connect(ctx.destination);o.start();o.stop(ctx.currentTime+dur);};
 return{init,shot(id,v=1){const p={classic:[.15,2500,.4],sheriff:[.28,1500,.7],spectre:[.1,3500,.35],vandal:[.18,2000,.6],operator:[.5,900,.9],knife:[.12,6000,.15]}[id];
  noise(p[0],p[1],p[2]*v);osc(180,40,p[0],p[2]*.6*v,'square');},
  click(){osc(900,500,.04,.2,'square');},reload(){noise(.08,4000,.3,'highpass');setTimeout(()=>osc(300,150,.1,.3,'square'),500);setTimeout(()=>noise(.1,3000,.4,'highpass'),900);},
  step(){noise(.06,400,.15);},head(){osc(2200,1800,.35,.3,'triangle');osc(3300,2900,.35,.2,'triangle');},hit(){osc(500,300,.08,.25,'square');},
  buy(){osc(600,900,.1,.25,'triangle');setTimeout(()=>osc(900,1300,.12,.25,'triangle'),90);}};})();
