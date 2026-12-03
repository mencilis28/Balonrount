const express=require('express'),http=require('http'),{Server}=require('socket.io');
const app=express(),srv=http.createServer(app),io=new Server(srv);
app.use(express.static('public'));
const rooms={};
const WD={classic:[26,.17],sheriff:[55,.4],spectre:[26,.075],vandal:[40,.1],operator:[150,1.2],knife:[50,.55]};
const MULT={head:3,body:1,leg:.8};
const list=r=>Object.values(r.players).map(p=>({id:p.id,name:p.name,team:p.team,ready:p.ready,hp:p.hp,k:p.k,d:p.d}));
const alive=(r,t)=>Object.values(r.players).filter(p=>p.team===t&&p.hp>0).length;
const teams=r=>new Set(Object.values(r.players).map(p=>p.team)).size;
function startRound(r){r.round++;r.phase='buy';r.t=12;Object.values(r.players).forEach(p=>p.hp=100+(p.shield||0));
 io.to(r.code).emit('round',{round:r.round,scores:r.scores,players:list(r)});}
function endMatch(r){clearInterval(r.iv);r.phase='end';io.to(r.code).emit('matchEnd',{scores:r.scores,players:list(r)});}
function endRound(r,w){if(r.phase==='end')return;r.phase='end';r.scores[w]++;
 io.to(r.code).emit('roundEnd',{winner:w,scores:r.scores,players:list(r)});
 if(r.round>=5)setTimeout(()=>endMatch(r),2500);else setTimeout(()=>{if(rooms[r.code]&&!r.over)startRound(r);},4000);}
function begin(r){r.round=0;r.scores={A:0,B:0};r.started=true;io.to(r.code).emit('start');startRound(r);
 r.iv=setInterval(()=>{if(r.phase==='end')return;r.t--;io.to(r.code).emit('tick',{phase:r.phase,t:r.t});
  if(r.t<=0){if(r.phase==='buy'){r.phase='live';r.t=105;}else endRound(r,'B');}},1000);}
io.on('connection',s=>{let r=null;
 const join=(code,name)=>{r=rooms[code];if(!r)return s.emit('err','Oda bulunamadı');if(r.started)return s.emit('err','Maç başlamış');
  if(Object.keys(r.players).length>=10)return s.emit('err','Oda dolu');
  s.join(code);r.players[s.id]={id:s.id,name:String(name||'Oyuncu').slice(0,14),team:'A',ready:false,hp:100,k:0,d:0,shield:0,x:0,y:0,z:0,last:{}};
  s.emit('joined',{code,id:s.id});io.to(code).emit('lobby',list(r));};
 s.on('create',n=>{let c;do c=String(Math.floor(10000+Math.random()*90000));while(rooms[c]);
  rooms[c]={code:c,players:{},started:false,scores:{A:0,B:0},round:0};join(c,n);});
 s.on('join',(c,n)=>join(String(c),n));
 s.on('team',t=>{if(r&&!r.started&&r.players[s.id]&&(t==='A'||t==='B')){r.players[s.id].team=t;r.players[s.id].ready=false;io.to(r.code).emit('lobby',list(r));}});
 s.on('ready',()=>{if(!r||r.started)return;r.players[s.id].ready=true;io.to(r.code).emit('lobby',list(r));
  const ps=Object.values(r.players);if(!ps.every(p=>p.ready))return;
  if(ps.length<2||teams(r)<2){ps.forEach(p=>p.ready=false);io.to(r.code).emit('lobby',list(r));return io.to(r.code).emit('err','Her takımda en az 1 oyuncu olmalı');}
  begin(r);});
 s.on('shield',v=>{if(r&&r.players[s.id]&&r.phase==='buy'&&(v===25||v===50)){r.players[s.id].shield=v;r.players[s.id].hp=100+v;}});
 s.on('pos',d=>{if(!r||!r.players[s.id])return;const p=r.players[s.id];p.x=+d.x||0;p.y=+d.y||0;p.z=+d.z||0;s.to(r.code).emit('pos',{id:s.id,...d});});
 s.on('shot',d=>{if(r&&r.phase==='live'&&r.players[s.id]&&r.players[s.id].hp>0)s.to(r.code).emit('shot',{id:s.id,...d});});
 s.on('hit',({id,w,part})=>{if(!r||r.phase!=='live')return;const t=r.players[id],k=r.players[s.id],wd=WD[w],m=MULT[part];
  if(!t||!k||!wd||!m||t.hp<=0||k.hp<=0||t.team===k.team)return;
  const now=Date.now();if(now-(k.last[w]||0)<wd[1]*800)return;k.last[w]=now;
  if(w==='knife'&&Math.hypot(t.x-k.x,t.z-k.z)>4)return;
  t.hp=Math.max(0,t.hp-wd[0]*m);if(t.hp<=0){t.d++;k.k++;}
  io.to(r.code).emit('hp',{id,hp:t.hp,killer:t.hp<=0?s.id:null,players:list(r)});
  if(alive(r,'A')===0)endRound(r,'B');else if(alive(r,'B')===0)endRound(r,'A');});
 s.on('disconnect',()=>{if(!r)return;delete r.players[s.id];const n=Object.keys(r.players).length;
  if(!n){clearInterval(r.iv);r.over=true;delete rooms[r.code];return;}
  io.to(r.code).emit('left',s.id);io.to(r.code).emit('lobby',list(r));
  if(r.started&&r.phase!=='end'){if(teams(r)<2){r.over=true;endMatch(r);}else if(r.phase==='live'){if(alive(r,'A')===0)endRound(r,'B');else if(alive(r,'B')===0)endRound(r,'A');}}});
});
srv.listen(process.env.PORT||3000,()=>console.log('http://localhost:3000'));
