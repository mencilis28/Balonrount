const express=require('express'),http=require('http'),{Server}=require('socket.io');
const app=express(),srv=http.createServer(app),io=new Server(srv);
app.use(express.static('public'));
const rooms={};
const list=r=>Object.values(r.players).map(p=>({id:p.id,name:p.name,team:p.team,ready:p.ready,hp:p.hp,k:p.k,d:p.d}));
const alive=(r,t)=>Object.values(r.players).filter(p=>p.team===t&&p.hp>0).length;
function startRound(r){r.round++;r.phase='buy';r.t=12;Object.values(r.players).forEach(p=>p.hp=100+(p.shield||0));
 io.to(r.code).emit('round',{round:r.round,scores:r.scores,players:list(r)});}
function endRound(r,w){if(r.phase==='end')return;r.phase='end';r.scores[w]++;
 io.to(r.code).emit('roundEnd',{winner:w,scores:r.scores,players:list(r)});
 if(r.round>=5){clearInterval(r.iv);io.to(r.code).emit('matchEnd',{scores:r.scores,players:list(r)});}
 else setTimeout(()=>startRound(r),4000);}
function begin(r){r.round=0;r.scores={A:0,B:0};r.started=true;io.to(r.code).emit('start');startRound(r);
 r.iv=setInterval(()=>{if(r.phase==='end')return;r.t--;io.to(r.code).emit('tick',{phase:r.phase,t:r.t});
  if(r.t<=0){if(r.phase==='buy'){r.phase='live';r.t=105;}else endRound(r,'B');}},1000);}
io.on('connection',s=>{let r=null;
 const join=(code,name)=>{r=rooms[code];if(!r||r.started)return s.emit('err','Oda bulunamadı veya başladı');
  s.join(code);r.players[s.id]={id:s.id,name:name||'Oyuncu',team:'A',ready:false,hp:100,k:0,d:0,shield:0};
  s.emit('joined',{code,id:s.id});io.to(code).emit('lobby',list(r));};
 s.on('create',n=>{let c;do c=String(Math.floor(10000+Math.random()*90000));while(rooms[c]);
  rooms[c]={code:c,players:{},started:false,scores:{A:0,B:0},round:0};join(c,n);});
 s.on('join',(c,n)=>join(c,n));
 s.on('team',t=>{if(r&&r.players[s.id]){r.players[s.id].team=t;r.players[s.id].ready=false;io.to(r.code).emit('lobby',list(r));}});
 s.on('ready',()=>{if(!r)return;r.players[s.id].ready=true;io.to(r.code).emit('lobby',list(r));
  const ps=Object.values(r.players);if(ps.length>=2&&ps.every(p=>p.ready)&&!r.started)begin(r);});
 s.on('shield',v=>{if(r&&r.players[s.id]){r.players[s.id].shield=v;r.players[s.id].hp=100+v;}});
 s.on('pos',d=>{if(r)s.to(r.code).emit('pos',{id:s.id,...d});});
 s.on('hit',({id,dmg})=>{if(!r||r.phase!=='live')return;const t=r.players[id],k=r.players[s.id];
  if(!t||t.hp<=0||k.hp<=0||t.team===k.team)return;t.hp=Math.max(0,t.hp-dmg);
  if(t.hp<=0){t.d++;k.k++;}io.to(r.code).emit('hp',{id,hp:t.hp,killer:t.hp<=0?s.id:null,players:list(r)});
  if(alive(r,'A')===0)endRound(r,'B');else if(alive(r,'B')===0)endRound(r,'A');});
 s.on('disconnect',()=>{if(!r)return;delete r.players[s.id];if(!Object.keys(r.players).length){clearInterval(r.iv);delete rooms[r.code];}else io.to(r.code).emit('lobby',list(r));});
});
srv.listen(process.env.PORT||3000,()=>console.log('http://localhost:3000'));
