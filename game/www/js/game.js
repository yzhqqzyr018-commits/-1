/* state */
const CS0=window.cityStart||{x:136.4,z:-17,h:-PI/2};
const S={x:CS0.x,z:CS0.z,h:CS0.h,v:0,y:0,vy:0,pvy:0,air:0,spin:0,pit:0,lean:0,gp:0,wh:0,whT:0,whS:0,cash:0,crash:0,cs:1,cz:0,mode:1,lvl:0,hand:0,jd:0,fp:0};
try{const sv=JSON.parse(localStorage.g||'{}');S.cash=sv.c|0;S.lvl=sv.l|0;S.own=Array.isArray(sv.o)?sv.o:['classic'];S.eq=sv.e||'classic'}catch(e){}
S.own=S.own||['classic'];S.eq=S.eq||'classic';
const k={},MX=[35,62,92],MN=['ECO','SPORT','RACE'],SO=[44,46,26];
window.onParkHeightReady=()=>{S.y=H(S.x,S.z);S.pvy=0;};
window.onCityHeightReady=()=>{S.y=H(S.x,S.z);S.pvy=0;cam.position.set(S.x-Math.sin(S.h)*6,S.y+3,S.z-Math.cos(S.h)*6)};
document.querySelectorAll('[data-k]').forEach(e=>{const n=e.dataset.k,d=v=>ev=>{ev.preventDefault();k[n]=v;e.classList.toggle('on',!!v)};e.onpointerdown=ev=>{e.setPointerCapture(ev.pointerId);d(1)(ev)};e.onpointerup=e.onpointercancel=d(0)});
const KM={ArrowLeft:'l',ArrowRight:'r',ArrowUp:'t',ArrowDown:'b',a:'l',d:'r',w:'t',s:'b',' ':'j',q:'w',e:'nh',r:'oh'};
let cameraYaw=0,cameraPitch=0,cameraDrag=null;
const viewCanvas=()=>document.querySelector('canvas');
function attachCameraDrag(){
  const canvas=viewCanvas();if(!canvas||canvas.dataset.cameraDrag)return;
  canvas.dataset.cameraDrag='1';canvas.style.touchAction='none';
  canvas.addEventListener('pointerdown',e=>{cameraDrag={id:e.pointerId,x:e.clientX,y:e.clientY};try{canvas.setPointerCapture(e.pointerId)}catch(_){}});
  canvas.addEventListener('pointermove',e=>{if(!cameraDrag||cameraDrag.id!==e.pointerId)return;const dx=e.clientX-cameraDrag.x,dy=e.clientY-cameraDrag.y;cameraDrag.x=e.clientX;cameraDrag.y=e.clientY;cameraYaw-=dx*.008;cameraPitch=Math.max(-.28,Math.min(.42,cameraPitch+dy*.0045));});
  const stop=e=>{if(cameraDrag&&cameraDrag.id===e.pointerId)cameraDrag=null};
  canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);
}
requestAnimationFrame(attachCameraDrag);

onkeydown=e=>{if(KM[e.key])k[KM[e.key]]=1};onkeyup=e=>{if(KM[e.key])k[KM[e.key]]=0};
function pop(t,ms=1800){const e=$('P');e.textContent=t;e.style.opacity=1;clearTimeout(pop.t);pop.t=setTimeout(()=>e.style.opacity=0,ms)}
const md=()=>{[...$('md').children].forEach((e,i)=>e.classList.toggle('on',i==S.mode))};md();
$('K').onclick=()=>{S.mode=(S.mode+1)%3;md()};
$('sw').onclick=()=>riderSwitch();
$('cr').onclick=()=>{if(S.cash<100)return pop('Not enough cash');S.cash-=100;const w=[0,50,50,150,300,1000][R()*6|0];S.cash+=w;pop('Crate: +$'+w)};
$('tn').onclick=()=>{const c=200+150*S.lvl;if(S.cash<c)return pop('Tuning costs $'+c);S.cash-=c;S.lvl++;pop('Tuning Lv '+S.lvl+' (+5 km/h)')};
const RC=[OR,0x2a9dff,0xe0245e,0x2ecc71];let ri=0;$('rd').onclick=()=>{ri=(ri+1)%4;acc.material.color.setHex(RC[ri])};
let AC,os,gn;$('go').onclick=()=>{$('O').style.display='none';try{AC=new(window.AudioContext||window.webkitAudioContext);os=AC.createOscillator();gn=AC.createGain();os.type='sawtooth';gn.gain.value=0;os.connect(gn).connect(AC.destination);os.start()}catch(e){}};
function bail(){S.crash=2.4;S.v*=.4;S.air=0;S.spin=S.pit=0;S.cs=R()<.5?1:-1;S.whT=0;pop('Wipeout!',2000)}
function land(){const a=Math.abs(S.spin),n=Math.round(a/PI),es=Math.abs(a-n*PI),fl=Math.round(-S.pit/(2*PI)),ef=Math.abs(-S.pit-fl*2*PI);
if((n||fl||S.vy<-14)&&(es>.8||ef>.9||S.vy<-14))bail();else if(n||fl){const mu=1+(S.whS>1?.1*Math.floor(S.whS):0),c=Math.round((n*10+fl*35)*(1+(S.hand?.5:0))*mu);S.cash+=c;const l=[fl?(fl>1?fl+'x ':'')+'Backflip':'',n?n*180:''].filter(Boolean).join(' + ');pop(l+'! (+$'+c+')')}
S.air=0;S.spin=0;S.pit=0;S.vy=0;S.hand=0}
/* collision: move (dx,dz); block void/edges and walls taller than maxStep above y. returns true if blocked */
function moveCol(dx,dz,maxStep,allowPit){
  if(!window.parkReady){S.x+=dx;S.z+=dz;return false}
  const ox=S.x,oz=S.z,ok=(x,z)=>{const g=H(x,z),ph=window.parkHeightAt?window.parkHeightAt(x,z):null,blocked=window.cityBlockedAt&&window.cityBlockedAt(x,z);return Number.isFinite(g)&&g-S.y<=maxStep&&!blocked&&(allowPit||!Number.isFinite(ph)||ph>=5.29);};
  const nx=ox+dx,nz=oz+dz;
  moveCol.bx=0;moveCol.bz=0;
  if(ok(nx,nz)){S.x=nx;S.z=nz;return false}
  if(ok(nx,oz)){S.x=nx;moveCol.bz=1;return true}
  if(ok(ox,nz)){S.z=nz;moveCol.bx=1;return true}
  moveCol.bx=moveCol.bz=1;return true}
function hitWall(){const v=S.v,f=[Math.sin(S.h),Math.cos(S.h)],bx=moveCol.bx,bz=moveCol.bz,imp=bx&&bz?v:bx?Math.abs(f[0])*v:Math.abs(f[1])*v;
if(imp>12&&!S.crash){bail();return}
S.v=v*(1-.5*Math.min(1,imp/Math.max(v,.1)));
if(bx!==bz){const hT=bx?(f[1]>=0?0:PI):(f[0]>=0?PI/2:-PI/2);let d=hT-S.h;d=((d+PI)%(2*PI)+2*PI)%(2*PI)-PI;if(Math.abs(d)<1.25)S.h+=Math.max(-.05,Math.min(.05,d*.35))}
if(imp>6&&!S.crash&&(!hitWall.t||performance.now()-hitWall.t>900)){hitWall.t=performance.now();pop('Bonk!',500)}}
function treeHit(t){const dx=S.x-t[0],dz=S.z-t[1],d2=dx*dx+dz*dz;if(d2<.6&&S.y-t[2]<4){const d=Math.sqrt(d2)||.01;S.x+=dx/d*.12;S.z+=dz/d*.12;if(S.v>11&&!S.crash)bail();else S.v*=.8}}
function step(dt){const mx=(MX[S.mode]+S.lvl*5+(window.scBonus||0))/3.6,sg=(k.r?1:0)-(k.l?1:0),f=[Math.sin(S.h),Math.cos(S.h)];
if(S.crash){S.crash-=dt;if(S.crash<=0){S.crash=0;S.v=0;S.pvy=0;S.lean=0}S.v*=Math.max(0,1-3*dt);if(moveCol(f[0]*S.v*dt,f[1]*S.v*dt,1.0,false))S.v=0;S.y=H(S.x,S.z)}
else if(S.air){S.vy-=9.8*dt;S.y+=S.vy*dt;if(moveCol(f[0]*S.v*dt,f[1]*S.v*dt,.5,true))S.v*=.4;S.spin-=sg*7*dt;if(k.b)S.pit-=7*dt;if(k.nh||k.oh)S.hand=1;const g=H(S.x,S.z);if(S.y<=g){S.y=g;land();if(window.parkReady&&window.parkPit&&window.parkPit(S.x,S.z)){S.x=S.lx!==undefined?S.lx:-8;S.z=S.lz!==undefined?S.lz:-8;S.v=0;S.y=H(S.x,S.z);pop('Oops! Back to the park',1400)}}}
else{const wOn=!!(k.w&&(S.v>2||S.wh>.05)),cap=mx*(wOn?1.25:1);S.boost=wOn;if(k.t||k.w)S.v+=(6+(wOn?5:0))*(window.scAcc||1)*Math.max(0,1-S.v/cap)*dt;S.v-=(.22+.009*S.v)*dt;if(k.b)S.v-=16*dt;S.v=Math.max(0,S.v);S.v=Math.min(wOn?cap:Math.max(mx,S.v-8*dt),S.v);
const sl=(H(S.x+f[0]*.6,S.z+f[1]*.6)-H(S.x-f[0]*.6,S.z-f[1]*.6))/1.2;S.v=Math.max(0,S.v-7.2*sl*dt*.65);S.gp+=(-Math.atan(sl)-S.gp)*Math.min(1,dt*10);
S.st=(S.st||0)+(sg-(S.st||0))*Math.min(1,dt*11);S.h-=S.st*2.7*Math.min(1,S.v/2.5)/(1+S.v/15)*dt;if(moveCol(f[0]*S.v*dt,f[1]*S.v*dt,.9)&&S.v>.5)hitWall();
const g=H(S.x,S.z),dy=g-S.y,vs=Math.max(-30,Math.min(30,dy/dt));
if(S.v>3&&vs-S.pvy<-8){S.air=1;S.vy=S.pvy;S.spin=0;S.pit=0;S.hand=0}else{S.pvy+=(vs-S.pvy)*.5;S.y=g}
if(k.j&&!S.jd&&!S.air){S.jd=1;S.air=1;S.vy=S.pvy+4.2;S.spin=0;S.pit=0}
if(k.w&&S.v>2){S.wh+=(.5-S.wh)*Math.min(1,dt*6);S.whT+=dt}else{S.wh-=S.wh*Math.min(1,dt*8);if(S.whT>.4){const m=1+.1*Math.floor(S.whT),c=Math.round(S.whT*8*m);S.cash+=c;pop('Wheelie +$'+c)}S.whS=S.whT;S.whT=0}
for(const t of trees)treeHit(t);if(window.envTrees)for(const t of window.envTrees)treeHit(t);
S.lean+=(sg*Math.min(S.v/18,1)*.35-S.lean)*Math.min(1,dt*8)}
if(!k.j)S.jd=0;S.x=Math.max(-270,Math.min(270,S.x));S.z=Math.max(-270,Math.min(270,S.z));
if(!Number.isFinite(H(S.x,S.z))){S.x=S.lx!==undefined?S.lx:136.4;S.z=S.lz!==undefined?S.lz:-17;S.v=0;S.y=H(S.x,S.z);S.air=0;S.vy=0}else{S.lx=S.x;S.lz=S.z}
animRider(dt,!!k.nh,!!(k.nh||k.oh));animateHumanRider(dt,!!k.nh,!!k.oh,!!k.oh);
if(S.crash){S.cz+=(1.45*S.cs-S.cz)*Math.min(1,dt*8)}else S.cz-=S.cz*Math.min(1,dt*10);
piv.position.set(S.x,S.y+.7-Math.abs(S.cz)*.35,S.z);piv.rotation.set(S.air?S.pit:S.gp-S.wh,S.h+S.spin,S.lean+S.cz);
fw.rotation.x+=S.v*dt/.13;rw.rotation.x+=S.v*dt/.13;st.visible=!!S.crash;st.rotation.y+=6*dt;
const d=5.8+S.v*.04,yaw=S.h+cameraYaw,pitch=Math.max(-.12,Math.min(.58,.16+cameraPitch)),hd=d*Math.cos(pitch),tx=S.x-Math.sin(yaw)*hd,tz=S.z-Math.cos(yaw)*hd,ty=S.y+2.0+d*Math.sin(pitch),q=1-Math.exp(-5*dt);
let cf=1;if(window.cityBlockedAt){for(let i=1;i<=12;i++){const u=i/12;if(window.cityBlockedAt(S.x+(tx-S.x)*u,S.z+(tz-S.z)*u)){cf=Math.max(.25,(i-2)/12);break}}}
cam.position.lerp(new T.Vector3(S.x+(tx-S.x)*cf,S.y+2.0+(ty-S.y-2.0)*cf,S.z+(tz-S.z)*cf),cf<1?Math.min(1,q+.3):q);{const cg=window.parkReady?window.parkHeightAt(cam.position.x,cam.position.z):null;cam.position.y=Math.max(cam.position.y,(cg===null||cg===undefined?S.y:Math.max(cg,S.y-1))+.8)}
cam.lookAt(S.x+Math.sin(S.h)*2.5,S.y+1.2,S.z+Math.cos(S.h)*2.5);cam.fov+=(62+Math.min(S.v,28)*.7+(S.boost&&S.wh>.2?6:0)-cam.fov)*.05;cam.updateProjectionMatrix();
sun.position.set(S.x+SO[0],S.y+SO[1],S.z+SO[2]);sun.target.position.set(S.x,S.y,S.z);
if(os){os.frequency.value=70+S.v*9;gn.gain.value=(S.crash||window.muted)?0:.02}}
const mc=$('M').getContext('2d');
const MAP_BOUNDS={minX:-100,maxX:220,minZ:-90,maxZ:90};
function drawWorldMap(ctx,w,h,labels){
  ctx.save();ctx.clearRect(0,0,w,h);ctx.fillStyle='#111a27';ctx.fillRect(0,0,w,h);
  const spanX=MAP_BOUNDS.maxX-MAP_BOUNDS.minX,spanZ=MAP_BOUNDS.maxZ-MAP_BOUNDS.minZ;
  const scale=Math.min(w/spanX,h/spanZ),ox=(w-spanX*scale)/2,oy=(h-spanZ*scale)/2;
  const X=x=>ox+(x-MAP_BOUNDS.minX)*scale,Y=z=>oy+(MAP_BOUNDS.maxZ-z)*scale;
  const rr=(x1,z1,x2,z2,r,fill,stroke)=>{
    const l=X(x1),t=Y(z2),ww=(x2-x1)*scale,hh=(z2-z1)*scale;
    const rad=Math.max(1,r*scale);ctx.beginPath();ctx.roundRect(l,t,ww,hh,rad);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=Math.max(1,1.5*scale);ctx.stroke()}
  };
  // subtle world grid
  ctx.strokeStyle='rgba(190,207,220,.07)';ctx.lineWidth=1;
  for(let x=-100;x<=220;x+=20){ctx.beginPath();ctx.moveTo(X(x),Y(90));ctx.lineTo(X(x),Y(-90));ctx.stroke()}
  for(let z=-80;z<=80;z+=20){ctx.beginPath();ctx.moveTo(X(-100),Y(z));ctx.lineTo(X(220),Y(z));ctx.stroke()}
  // skatepark grounds and obstacles
  rr(-86,-78,86,78,7,'#707b86','#b7c0c8');
  rr(-78,-70,78,70,4,'#9ca4aa','#d2d8dd');
  const ramp=(x,z,ww,hh,rot=0)=>{ctx.save();ctx.translate(X(x),Y(z));ctx.rotate(rot);ctx.fillStyle='#946f4e';ctx.strokeStyle='#d1b08b';ctx.lineWidth=Math.max(1,scale);ctx.fillRect(-ww*scale/2,-hh*scale/2,ww*scale,hh*scale);ctx.strokeRect(-ww*scale/2,-hh*scale/2,ww*scale,hh*scale);ctx.restore()};
  ramp(-47,33,18,8,-.12);ramp(-10,31,22,7,.08);ramp(30,32,18,8,-.1);ramp(-43,-23,18,8,.12);ramp(4,-24,23,8,-.05);ramp(49,-21,16,7,.08);
  ctx.strokeStyle='#4b535b';ctx.lineWidth=Math.max(1.5,2.1*scale);
  for(const z of [-48,-9,42]){ctx.beginPath();ctx.moveTo(X(-65),Y(z));ctx.lineTo(X(65),Y(z));ctx.stroke()}
  // link road between park and city
  ctx.strokeStyle='#424a54';ctx.lineWidth=8*scale;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(X(70),Y(-17));ctx.lineTo(X(118),Y(-17));ctx.stroke();
  ctx.strokeStyle='#e8e4c9';ctx.lineWidth=Math.max(1,1.2*scale);ctx.setLineDash([5*scale,5*scale]);ctx.beginPath();ctx.moveTo(X(72),Y(-17));ctx.lineTo(X(116),Y(-17));ctx.stroke();ctx.setLineDash([]);
  // city: street image generated from the real collision data + race route
  if(window.cityMap){const m=window.cityMap,k2=m.ppm*scale;ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(X(m.x0),Y(m.z0));ctx.scale(k2,-k2);ctx.drawImage(m.canvas,0,0);ctx.restore();
    ctx.strokeStyle='#19e6ff';ctx.lineWidth=Math.max(1.5,2.2*scale);ctx.lineJoin='round';ctx.beginPath();window.CITY.route.forEach((p,i)=>i?ctx.lineTo(X(p[0]),Y(p[1])):ctx.moveTo(X(p[0]),Y(p[1])));ctx.closePath();ctx.stroke();
    ctx.strokeStyle='#799078';ctx.lineWidth=Math.max(1,1.5*scale);ctx.strokeRect(X(m.x0),Y(m.z0+157*m.ppm),183*m.ppm*scale,157*m.ppm*scale)}
  // two and only two destination labels
  if(labels){
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font=`800 ${Math.max(12,18*scale)}px system-ui`;ctx.fillStyle='#ffffff';ctx.shadowColor='#07101b';ctx.shadowBlur=8;
    ctx.fillText('SKATEPARK',X(0),Y(60));ctx.fillText('CITY',X(CITY_MAP_X),Y(36));ctx.shadowBlur=0;
  }
  // player marker
  const px=X(S.x),py=Y(S.z),size=Math.max(4,7*scale);
  ctx.save();ctx.translate(px,py);ctx.rotate(-S.h);ctx.fillStyle='#ff7a1a';ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(1,1.5*scale);ctx.beginPath();ctx.moveTo(0,-size*1.55);ctx.lineTo(size,size);ctx.lineTo(0,size*.45);ctx.lineTo(-size,size);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  ctx.restore();
}
const CITY_MAP_X=150;
function map(){drawWorldMap(mc,320,180,false)}
const mapOverlay=$('WM'),mapCanvas=$('WMCanvas');
function openWorldMap(){mapOverlay.style.display='flex';for(const n in k)k[n]=0;drawWorldMap(mapCanvas.getContext('2d'),mapCanvas.width,mapCanvas.height,true)}
function closeWorldMap(){mapOverlay.style.display='none'}
function teleport(dest){closeWorldMap();S.v=0;S.air=0;S.vy=0;S.pvy=0;S.crash=0;S.spin=S.pit=0;S.lean=S.cz=0;S.wh=0;S.whT=0;S.hand=0;cameraYaw=0;cameraPitch=0;
  if(window.RACE&&RACE.state.st!=='idle')RACE.reset();
  if(dest==='city'){S.x=cityStart.x;S.z=cityStart.z;S.h=cityStart.h}else{S.x=-8;S.z=-8;S.h=0}
  S.y=H(S.x,S.z);S.lx=S.x;S.lz=S.z;cam.position.set(S.x-Math.sin(S.h)*6,S.y+3,S.z-Math.cos(S.h)*6);pop(dest==='city'?'CITY · CROSS THE LINE TO RACE':'SKATEPARK',1600)}
window.teleport=teleport;
$('tpPark').onclick=()=>teleport('park');$('tpCity').onclick=()=>teleport('city');
$('M').addEventListener('click',openWorldMap);$('mapClose').addEventListener('click',closeWorldMap);
mapOverlay.addEventListener('click',e=>{if(e.target===mapOverlay)closeWorldMap()});
function resizeWorldMap(){mapCanvas.width=Math.max(320,innerWidth);mapCanvas.height=Math.max(220,innerHeight);if(mapOverlay.style.display==='flex')drawWorldMap(mapCanvas.getContext('2d'),mapCanvas.width,mapCanvas.height,true)}
addEventListener('resize',resizeWorldMap);resizeWorldMap();

function rs(){rn.setSize(innerWidth,innerHeight,false);cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix()}addEventListener('resize',rs);rs();
let lt=performance.now(),sv=0,physicsAccumulator=0;cam.position.set(150,15,-17);
const FIXED_DT=1/60;let mapTick=0,fpsE=1/60,fpsT=0;const prMax=Math.min(devicePixelRatio||1,1.35);let prDyn=prMax;rn.setPixelRatio(prMax);
(function loop(n){requestAnimationFrame(loop);const elapsed=Math.min(.12,(n-lt)/1000);lt=n;if(elapsed<=0)return;physicsAccumulator+=elapsed;
if(window.cityReady&&window.parkReady&&elapsed<.1){fpsE+=(elapsed-fpsE)*.05;fpsT+=elapsed;if(fpsT>2.5){fpsT=0;if(fpsE>1/42&&prDyn>.8){prDyn=Math.max(.8,prDyn-.15);rn.setPixelRatio(prDyn);rs()}else if(fpsE<1/57&&prDyn<prMax){prDyn=Math.min(prMax,prDyn+.1);rn.setPixelRatio(prDyn);rs()}}}
let steps=0;while(physicsAccumulator>=FIXED_DT&&steps<8){step(FIXED_DT);physicsAccumulator-=FIXED_DT;steps++}
if(steps===8)physicsAccumulator=0;
if((mapTick=(mapTick+1)%5)===0)map();
$('sp').textContent=Math.round(S.v*3.6);$('C').textContent='$'+S.cash;
const w=$('W');if(S.whT>.1){w.style.opacity=1;w.textContent='Wheelie '+S.whT.toFixed(1)+'s · '+(1+.1*Math.floor(S.whT)).toFixed(1)+'x Cash'}else w.style.opacity=0;
sv+=elapsed;if(sv>3){sv=0;try{localStorage.g=JSON.stringify({c:S.cash,l:S.lvl,o:S.own,e:S.eq})}catch(e){}}
rn.render(sc,cam)})(lt);
