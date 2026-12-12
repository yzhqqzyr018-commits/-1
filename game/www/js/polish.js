/* v2.9 polish: sky + light, city ramps, coins, respawn button, scenery and safety nets.
   Every block is wrapped so a failure here can never stop the base game. */
(function(){
'use strict';
const T=THREE,safe=(n,f)=>{try{f()}catch(e){console.warn('polish:'+n,e)}};
const lcg=seed=>{let s=seed>>>0;return()=>(s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296};
const C=window.CITY;
let sky=null;

/* ---------- 1. sky dome, warmer light, soft vignette ---------- */
safe('sky',()=>{
  const W=1024,Hh=512,cv=document.createElement('canvas');cv.width=W;cv.height=Hh;const x=cv.getContext('2d');
  const g=x.createLinearGradient(0,0,0,Hh);
  g.addColorStop(0,'#2a62b8');g.addColorStop(.26,'#4a8fd8');g.addColorStop(.44,'#9cc8ee');g.addColorStop(.5,'#cfe0ee');g.addColorStop(.58,'#e8e2d0');g.addColorStop(1,'#cfe0ee');
  x.fillStyle=g;x.fillRect(0,0,W,Hh);
  const d=new T.Vector3(SO[0],SO[1],SO[2]).normalize(),th=Math.acos(d.y),ph=((Math.atan2(d.z,-d.x)/(2*Math.PI))%1+1)%1,sx=ph*W,sy=th/Math.PI*Hh;
  const r=lcg(20261104);
  for(let i=0;i<24;i++){const cx=r()*W,cy=Hh*(.2+r()*.24),s=34+r()*52;
    if(Math.hypot(cx-sx,(cy-sy)*1.6)<150)continue;               /* keep the sun clear */
    for(let j=0;j<6;j++){const px=cx+(r()-.5)*s*1.8,py=cy+(r()-.5)*s*.25,rr=s*(.35+r()*.5),rg=x.createRadialGradient(px,py,0,px,py,rr);
      rg.addColorStop(0,'rgba(255,255,255,.42)');rg.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=rg;x.beginPath();x.ellipse(px,py,rr*1.6,rr*.5,0,0,6.2832);x.fill()}}
  const glow=x.createRadialGradient(sx,sy,0,sx,sy,170);glow.addColorStop(0,'rgba(255,250,225,1)');glow.addColorStop(.1,'rgba(255,238,190,.85)');glow.addColorStop(.35,'rgba(255,226,170,.28)');glow.addColorStop(1,'rgba(255,220,160,0)');
  x.fillStyle=glow;x.fillRect(0,0,W,Hh);
  const tex=new T.CanvasTexture(cv);tex.encoding=T.sRGBEncoding;
  sky=new T.Mesh(new T.SphereGeometry(600,32,16),new T.MeshBasicMaterial({map:tex,side:T.BackSide,fog:false,depthWrite:false,toneMapped:false}));
  sky.renderOrder=-100;sky.frustumCulled=false;sc.add(sky);
  sc.fog.near=130;sc.fog.far=480;
});
safe('light',()=>{
  const hemi=sc.children.find(o=>o.isHemisphereLight);if(hemi){hemi.intensity=1.05;hemi.groundColor.setHex(0x6b6a5a)}
  sun.color.setHex(0xffe8c4);sun.intensity=2.3;sun.shadow.mapSize.set(2048,2048);
  const c=sun.shadow.camera;c.left=c.bottom=-34;c.right=c.top=34;c.updateProjectionMatrix();
  rn.toneMappingExposure=1.1;
});
safe('css',()=>{
  const st=document.createElement('style');
  st.textContent='#VGN{position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 50%,transparent 58%,rgba(8,14,30,.34) 100%)}#rs{font-size:10px}';
  document.head.appendChild(st);
  const v=document.createElement('div');v.id='VGN';document.body.insertBefore(v,document.body.children[1]||null);
});

/* ---------- street grid helpers (same grid the collision uses) ---------- */
const CS=6.5,CX=150,CZ=0,GMX=-7.6,GMZ=-7.8,GC=.08,GNX=183,GNZ=157;
const blocked=(x,z)=>!!(window.cityBlockedAt&&window.cityBlockedAt(x,z));
const cellOf=(x,z)=>[Math.floor(((x-CX)/CS-GMX)/GC),Math.floor(((z-CZ)/CS-GMZ)/GC)];
const reach=new Uint8Array(GNX*GNZ);
safe('flood',()=>{
  /* flood fill from the race start: only cells a rider can really reach count as road */
  const R0=C.route[0],[sx,sz]=cellOf(R0[0],R0[1]),q=new Int32Array(GNX*GNZ);let h=0,t=0;
  const cx=ix=>CX+(GMX+(ix+.5)*GC)*CS,cz=iz=>CZ+(GMZ+(iz+.5)*GC)*CS;
  const push=(ix,iz)=>{if(ix<0||iz<0||ix>=GNX||iz>=GNZ)return;const i=iz*GNX+ix;if(reach[i]||blocked(cx(ix),cz(iz)))return;reach[i]=1;q[t++]=i};
  push(sx,sz);
  while(h<t){const i=q[h++],ix=i%GNX,iz=(i/GNX)|0;push(ix+1,iz);push(ix-1,iz);push(ix,iz+1);push(ix,iz-1)}
  window.cityReachCount=t;
});
const reachable=(x,z)=>{const[ix,iz]=cellOf(x,z);return ix>=0&&iz>=0&&ix<GNX&&iz<GNZ&&reach[iz*GNX+ix]===1};
const clearAround=(x,z,r)=>{if(blocked(x,z)||!reachable(x,z))return false;for(let a=0;a<8;a++){if(blocked(x+Math.cos(a*.785)*r,z+Math.sin(a*.785)*r))return false}return true};

/* ---------- 2. stunt ramps on the city streets ---------- */
const ramps=[];
safe('ramps',()=>{
  const R=C.route,N=R.length,NCP=6,cps=[];for(let i=0;i<NCP;i++)cps.push(Math.round(i*N/NCP)%N);
  const rectFree=(px,pz,h,l0,l1,w)=>{const fx=Math.sin(h),fz=Math.cos(h),rx=Math.cos(h),rz=-Math.sin(h);
    for(let l=l0;l<=l1;l+=.5)for(let s=-w;s<=w;s+=.5){const x=px+fx*l+rx*s,z=pz+fz*l+rz*s;if(blocked(x,z)||!reachable(x,z))return false}return true};
  const L=6,H=1.15,W=4.4,chosen=[];
  /* scan every reachable street spot + 16 headings for a straight, clear run-up and landing */
  const cand=[],startP=R[(N-4)%N];
  for(let x=C.minX+12;x<C.maxX-10;x+=2.5)for(let z=C.minZ+10;z<C.maxZ-8;z+=2.5){
    if(!reachable(x,z)||blocked(x,z))continue;
    if(Math.hypot(x-startP[0],z-startP[1])<18)continue;
    if(cps.some(c=>Math.hypot(R[c][0]-x,R[c][1]-z)<14))continue;
    for(let a=0;a<16;a++){
      const h=a*Math.PI/8;
      if(!rectFree(x,z,h,-4,15,3.0))continue;
      let run=15;while(run<42&&!blocked(x+Math.sin(h)*run,z+Math.cos(h)*run))run+=1;
      /* keep the race route itself clear of ramps */
      const fx=Math.sin(h),fz=Math.cos(h),rx=Math.cos(h),rz=-Math.sin(h);
      if(R.some(p=>{const dx=p[0]-x,dz=p[1]-z,lx=dx*fx+dz*fz,lz=dx*rx+dz*rz;return lx>-2&&lx<L+2&&Math.abs(lz)<W/2+1.2}))continue;
      cand.push({x,z,h,score:run});break;
    }
  }
  cand.sort((u,v)=>v.score-u.score);
  for(const c of cand){
    if(chosen.length>=7)break;
    if(chosen.some(o=>Math.hypot(o.x-c.x,o.z-c.z)<30))continue;
    chosen.push({x:c.x,z:c.z,h:c.h,L,H,W,fx:Math.sin(c.h),fz:Math.cos(c.h),rx:Math.cos(c.h),rz:-Math.sin(c.h)});
  }
  chosen.forEach(r=>ramps.push(r));
  window.cityRamps=ramps;
  if(!ramps.length)return;
  const rampAt=(x,z)=>{let best=0;for(const r of ramps){const dx=x-r.x,dz=z-r.z,lx=dx*r.fx+dz*r.fz;if(lx<0||lx>r.L)continue;const lz=dx*r.rx+dz*r.rz;if(Math.abs(lz)>r.W/2)continue;const t=lx/r.L,v=r.H*(.25*t+.75*t*t);if(v>best)best=v}return best};
  const base=window.cityHeightAt;
  window.cityHeightAt=(x,z)=>{const g=base(x,z);return(g===null||g===undefined)?g:g+rampAt(x,z)};
  /* meshes */
  const mat=new T.MeshStandardMaterial({map:typeof wood!=='undefined'?wood:null,color:0xffd9a8,roughness:.8});
  const lipM=new T.MeshStandardMaterial({color:0xff7a1a,emissive:0xff5a00,emissiveIntensity:.5,roughness:.4});
  const ch=new T.Shape();ch.moveTo(0,.8);ch.lineTo(.95,-.3);ch.lineTo(.55,-.55);ch.lineTo(0,.2);ch.lineTo(-.55,-.55);ch.lineTo(-.95,-.3);ch.closePath();
  const cg=new T.ShapeGeometry(ch);cg.rotateX(Math.PI/2);
  const cm=new T.MeshBasicMaterial({color:0xffc933,transparent:true,opacity:.92,side:T.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  for(const r of ramps){
    const s=new T.Shape();s.moveTo(0,0);for(let i=0;i<=12;i++){const t=i/12;s.lineTo(r.L*t,r.H*(.25*t+.75*t*t))}s.lineTo(r.L,0);s.closePath();
    const g=new T.ExtrudeGeometry(s,{depth:r.W,bevelEnabled:false});g.translate(0,0,-r.W/2);
    const m=new T.Mesh(g,mat);m.position.set(r.x,C.g,r.z);m.rotation.y=r.h-Math.PI/2;m.castShadow=true;m.receiveShadow=true;
    const lip=new T.Mesh(new T.CylinderGeometry(.07,.07,r.W+.04,10).rotateX(Math.PI/2),lipM);lip.position.set(r.L,r.H,0);m.add(lip);
    sc.add(m);
    for(let k=1;k<=3;k++){const c=new T.Mesh(cg,cm);c.position.set(r.x-r.fx*(k*2.1),C.g+.07,r.z-r.fz*(k*2.1));c.rotation.y=r.h;sc.add(c)}
  }
});

/* ---------- 3. coins ---------- */
const coins=[];window.coinList=coins;let coinMesh=null,combo=0,lastPick=-9;
function addCoin(x,z,y){coins.push({x,z,y,on:1,t:0,ph:coins.length*.7})}
safe('city-coins',()=>{
  const R=C.route,N=R.length,pts=[];
  const nearRamp=(x,z)=>ramps.some(r=>{const dx=x-r.x,dz=z-r.z,lx=dx*r.fx+dz*r.fz,lz=dx*r.rx+dz*r.rz;return lx>-4&&lx<r.L+2&&Math.abs(lz)<r.W/2+1.4});
  for(let i=2;i<N;i+=4){const p=R[i];if(!nearRamp(p[0],p[1])&&clearAround(p[0],p[1],.9))pts.push(p)}
  const rnd=lcg(777),extra=[];
  for(let n=0;n<4000&&extra.length<46;n++){
    const x=C.minX+4+rnd()*(C.maxX-C.minX-8),z=C.minZ+4+rnd()*(C.maxZ-C.minZ-8);
    if(!clearAround(x,z,1.6)||nearRamp(x,z))continue;
    if(pts.concat(extra).some(p=>Math.hypot((p[0]||p.x)-x,(p[1]||p.z)-z)<8))continue;
    extra.push([x,z]);
  }
  pts.concat(extra).forEach(p=>addCoin(p[0],p[1],C.g+1.0));
  /* a coin arc over every ramp: land it for a bonus */
  for(const r of ramps){for(let k=0;k<4;k++){const l=r.L+2+k*2.6;addCoin(r.x+r.fx*l,r.z+r.fz*l,C.g+r.H+1.2+Math.sin(k/3*Math.PI)*1.6)}}
});
(function waitPark(){
  if(!window.parkReady||!window.parkHeightAt){setTimeout(waitPark,500);return}
  safe('park-coins',()=>{
    const STEP=1.25,MIN=-90,N=145,hs=new Float32Array(N*N);
    for(let r=0;r<N;r++)for(let c=0;c<N;c++){const h=window.parkHeightAt(MIN+c*STEP,MIN+r*STEP);hs[r*N+c]=h===null?NaN:h}
    const ok=(c,r)=>c>=0&&r>=0&&c<N&&r<N&&Number.isFinite(hs[r*N+c])&&hs[r*N+c]>=5.29;
    const seen=new Uint8Array(N*N),q=[];const sc0=Math.round((-8-MIN)/STEP),sr0=sc0;
    if(ok(sc0,sr0)){seen[sr0*N+sc0]=1;q.push([sc0,sr0])}
    for(let i=0;i<q.length;i++){const[c,r]=q[i],h0=hs[r*N+c];for(const[dc,dr]of[[1,0],[-1,0],[0,1],[0,-1]]){const nc=c+dc,nr=r+dr;if(!ok(nc,nr)||seen[nr*N+nc])continue;if(Math.abs(hs[nr*N+nc]-h0)>.55)continue;seen[nr*N+nc]=1;q.push([nc,nr])}}
    const flat=(c,r)=>{if(!ok(c,r)||!seen[r*N+c])return false;const h=hs[r*N+c];for(const[dc,dr]of[[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]]){const nc=c+dc,nr=r+dr;if(!ok(nc,nr)||!seen[nr*N+nc]||Math.abs(hs[nr*N+nc]-h)>.3)return false}return true};
    const rnd=lcg(424242);let strings=0;
    for(let n=0;n<3000&&strings<14;n++){
      const c=4+(rnd()*(N-8))|0,r=4+(rnd()*(N-8))|0;if(!flat(c,r))continue;
      const a=rnd()*6.283,pos=[];let good=true;
      for(let k=0;k<5;k++){const x=MIN+c*STEP+Math.cos(a)*k*2.5,z=MIN+r*STEP+Math.sin(a)*k*2.5,cc=Math.round((x-MIN)/STEP),rr=Math.round((z-MIN)/STEP);if(!flat(cc,rr)){good=false;break}pos.push([x,z])}
      if(!good)continue;
      if(coins.some(o=>Math.hypot(o.x-pos[0][0],o.z-pos[0][1])<14))continue;
      pos.forEach(p=>addCoin(p[0],p[1],H(p[0],p[1])+1.0));strings++;
    }
    window.parkCoinStrings=strings;
    buildCoinMesh();
  });
})();
function buildCoinMesh(){
  if(coinMesh){sc.remove(coinMesh);coinMesh.dispose()}
  if(!coins.length)return;
  const g=new T.CylinderGeometry(.42,.42,.09,18);g.rotateX(Math.PI/2);
  coinMesh=new T.InstancedMesh(g,new T.MeshStandardMaterial({color:0xffc933,emissive:0xb87400,emissiveIntensity:.7,metalness:.3,roughness:.35}),coins.length);
  coinMesh.frustumCulled=false;coinMesh.castShadow=false;sc.add(coinMesh);
}
safe('coin-mesh',buildCoinMesh);
const dummy=new T.Object3D();
function beep(){try{if(!AC||window.muted)return;const o=AC.createOscillator(),g=AC.createGain(),t=AC.currentTime;o.type='sine';o.frequency.setValueAtTime(880,t);o.frequency.exponentialRampToValueAtTime(1500,t+.07);g.gain.setValueAtTime(.07,t);g.gain.exponentialRampToValueAtTime(.001,t+.11);o.connect(g).connect(AC.destination);o.start(t);o.stop(t+.12)}catch(e){}}
function updateCoins(dt){
  if(!coinMesh||coinMesh.count!==coins.length){buildCoinMesh();if(!coinMesh)return}
  const now=performance.now()/1000;
  for(let i=0;i<coins.length;i++){
    const c=coins[i];
    if(!c.on){if(now-c.t>120)c.on=1;else{dummy.scale.setScalar(0);dummy.position.set(c.x,c.y,c.z);dummy.updateMatrix();coinMesh.setMatrixAt(i,dummy.matrix);continue}}
    const dx=S.x-c.x,dz=S.z-c.z;
    if(dx*dx+dz*dz<2.9&&Math.abs(S.y+.9-c.y)<2.3){
      c.on=0;c.t=now;combo=(now-lastPick<2.2)?Math.min(5,combo+1):1;lastPick=now;
      const v=2*combo;S.cash+=v;pop('+$'+v+(combo>1?'  x'+combo:''),650);beep();
      dummy.scale.setScalar(0);
    }else dummy.scale.setScalar(1);
    dummy.position.set(c.x,c.y+Math.sin(now*2.4+c.ph)*.12,c.z);dummy.rotation.set(0,now*3+c.ph,0);dummy.updateMatrix();coinMesh.setMatrixAt(i,dummy.matrix);
  }
  dummy.rotation.set(0,0,0);
  coinMesh.instanceMatrix.needsUpdate=true;
}

/* ---------- 4. scenery: trees around the city (soft collision) ---------- */
safe('trees',()=>{
  const NT=150,rnd=lcg(9090),list=[];
  for(let n=0;n<4000&&list.length<NT;n++){
    const x=96+rnd()*170,z=-125+rnd()*250;
    if(x>C.minX-16&&x<C.maxX+16&&z>C.minZ-16&&z<C.maxZ+16)continue;   /* keep clear of the city */
    if(x<C.minX&&Math.abs(z+17)<10)continue;                          /* keep the park-to-city road open */
    list.push([x,z,H(x,z),.8+rnd()*.9]);
  }
  const trunk=new T.InstancedMesh(new T.CylinderGeometry(.18,.4,5.2,7),new T.MeshStandardMaterial({color:0x5a4030,roughness:1}),list.length);
  const fg=new T.IcosahedronGeometry(2.0,1),leaf=[0,1].map(()=>new T.InstancedMesh(fg,new T.MeshStandardMaterial({roughness:.95}),list.length));
  const cl=[0x4d7c2a,0x5f9232,0x6a9a30,0x3f7a3a,0xc9a02a,0xd2691e],o=new T.Object3D(),m=new T.Matrix4,b=new T.Matrix4,c=new T.Color,rr=lcg(31);
  list.forEach((t,i)=>{
    o.position.set(t[0],t[2],t[1]);o.rotation.y=rr()*6;o.scale.setScalar(t[3]);o.updateMatrix();
    m.copy(o.matrix).multiply(b.makeTranslation(0,2.6,0));trunk.setMatrixAt(i,m);
    const hx=cl[rr()*cl.length|0];
    [[0,5.6,0,1.1],[1.1,4.7,.6,.8]].forEach((q,j)=>{b.compose(new T.Vector3(q[0],q[1],q[2]),new T.Quaternion,new T.Vector3(q[3],q[3]*.9,q[3]));m.multiplyMatrices(o.matrix,b);leaf[j].setMatrixAt(i,m);leaf[j].setColorAt(i,c.setHex(hx).offsetHSL((rr()-.5)*.03,0,(rr()-.5)*.1))});
  });
  trunk.castShadow=false;sc.add(trunk);leaf.forEach(l=>{l.castShadow=false;sc.add(l)});
  window.envTrees=list;
});

/* ---------- 5. respawn + unstuck ---------- */
function respawn(msg){
  S.v=0;S.air=0;S.vy=0;S.pvy=0;S.crash=0;S.spin=S.pit=0;S.lean=S.cz=0;S.wh=0;S.whT=0;S.hand=0;S.st=0;
  const inCity=S.x>93;
  if(inCity){
    const R=C.route,N=R.length;let bi=0,bd=1e9;
    for(let i=0;i<N;i++){const d=Math.hypot(R[i][0]-S.x,R[i][1]-S.z);if(d<bd){bd=d;bi=i}}
    const a=R[bi],b=R[(bi+2)%N];S.x=a[0];S.z=a[1];S.h=Math.atan2(b[0]-a[0],b[1]-a[1]);
  }else{S.x=-8;S.z=-8;S.h=0}
  S.y=H(S.x,S.z);S.lx=S.x;S.lz=S.z;cameraYaw=0;cameraPitch=0;
  cam.position.set(S.x-Math.sin(S.h)*6,S.y+3,S.z-Math.cos(S.h)*6);
  pop(msg||'Back on track',1300);
}
window.respawn=respawn;
safe('reset-btn',()=>{
  const T0=document.getElementById('T');if(!T0)return;
  const b=document.createElement('div');b.className='m';b.id='rs';b.textContent='Reset';b.onclick=()=>respawn();T0.appendChild(b);
});
let stuck=0,lastMsg=0;
function nudgeOut(){
  /* rider ended up inside a building cell: step to the nearest free spot, else respawn */
  for(let r=.6;r<=4;r+=.6)for(let a=0;a<12;a++){const x=S.x+Math.cos(a*.5236)*r,z=S.z+Math.sin(a*.5236)*r;if(!blocked(x,z)){S.x=x;S.z=z;S.v=0;return}}
  respawn('Back on the road');
}
function post(dt){
  if(sky)sky.position.copy(cam.position);
  if(window.parkReady&&blocked(S.x,S.z)&&!S.air)nudgeOut();
  if((k.t||k.w)&&S.v<.4&&!S.air&&!S.crash&&!(window.RACE&&RACE.state.st==='cd'))stuck+=dt;else stuck=0;
  if(stuck>2.6&&performance.now()-lastMsg>4000){lastMsg=performance.now();pop('Stuck? Tap Reset',2200)}
  if(stuck>7){stuck=0;respawn('Back on the road')}
  if(Math.abs(S.x)>268||Math.abs(S.z)>268)respawn('Out of bounds');
  updateCoins(dt);
}
let broken=false;
const _step=step;
step=function(dt){_step(dt);if(broken)return;try{post(dt)}catch(e){broken=true;console.warn('polish post disabled',e)}};

/* ---------- 6. failsafes ---------- */
setTimeout(()=>{const go=document.getElementById('go');if(go&&go.disabled){go.disabled=false;const l=go.firstElementChild;if(l)l.textContent='FREE RIDE'}},60000);
const ver=document.querySelector('.ver');if(ver)ver.textContent='v2.9';
})();
