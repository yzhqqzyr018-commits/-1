/* Scooter shop: recolored copies of the scooter model, 3D preview, buy/equip */
(function(){
 const $=i=>document.getElementById(i);
 const SC=[
  {id:'classic',name:'CITY RIDER',price:0,hue:0,bonus:0,acc:1,img:'img/shop-classic.png',desc:'The original mint-green scooter. Easy to control, great for learning tricks.'},
  {id:'blaze',name:'BLAZE X',price:400,hue:190,bonus:22,acc:1.35,img:'img/shop-blaze.png',desc:'Same frame, fire-red paint and a tuned motor. +22 km/h top speed and a much faster launch.'}
 ];
 const byId=id=>SC.find(s=>s.id===id)||SC[0];
 /* ---- recolor ---- */
 const texCache={},matCache={};
 function hueMatrix(deg){const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return[.213+c*.787-s*.213,.715-c*.715-s*.715,.072-c*.072+s*.928,
         .213-c*.213+s*.143,.715+c*.285+s*.140,.072-c*.072-s*.283,
         .213-c*.213-s*.787,.715-c*.715+s*.715,.072+c*.928+s*.072]}
 function shiftTex(tex,hue){
  const key=tex.uuid+'_'+hue;if(texCache[key])return texCache[key];
  const img=tex.image;if(!img||!img.width){return tex}
  const sc=Math.min(1,1024/Math.max(img.width,img.height)),w=Math.max(1,img.width*sc|0),h=Math.max(1,img.height*sc|0);
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;const cx=cv.getContext('2d');cx.drawImage(img,0,0,w,h);
  let d;try{d=cx.getImageData(0,0,w,h)}catch(e){return tex}
  const m=hueMatrix(hue),p=d.data;
  for(let i=0;i<p.length;i+=4){const r=p[i],g=p[i+1],b=p[i+2];
   let R2=r*m[0]+g*m[1]+b*m[2],G2=r*m[3]+g*m[4]+b*m[5],B2=r*m[6]+g*m[7]+b*m[8];
   const y=(R2+G2+B2)/3,k=1.7; /* richer, deeper color */
   p[i]=Math.max(0,Math.min(255,y+(R2-y)*k));p[i+1]=Math.max(0,Math.min(255,y+(G2-y)*k));p[i+2]=Math.max(0,Math.min(255,y+(B2-y)*k))}
  cx.putImageData(d,0,0);
  const t=new THREE.CanvasTexture(cv);t.flipY=tex.flipY;t.wrapS=tex.wrapS;t.wrapT=tex.wrapT;t.encoding=tex.encoding;t.anisotropy=4;t.needsUpdate=true;
  return texCache[key]=t}
 function variantMat(m,hue){
  if(!hue||!m.map)return m;
  const key=m.uuid+'_'+hue;if(matCache[key])return matCache[key];
  const n=m.clone();n.map=shiftTex(m.map,hue);return matCache[key]=n}
 function paint(root,hue){root.traverse(o=>{if(!o.isMesh)return;
   if(!o.__orig)o.__orig=o.material;
   const f=mm=>variantMat(mm,hue);
   o.material=Array.isArray(o.__orig)?o.__orig.map(f):f(o.__orig)})}
 /* ---- equip in game ---- */
 function applyEquipped(){const s=byId(S.eq);window.scBonus=s.bonus;window.scAcc=s.acc;
  if(typeof importedScooter!=='undefined'&&importedScooter)paint(importedScooter,s.hue)}
 const w=setInterval(()=>{if(typeof importedScooter!=='undefined'&&importedScooter){clearInterval(w);applyEquipped()}},400);
 window.scBonus=byId(S.eq).bonus;window.scAcc=byId(S.eq).acc;
 function save(){try{localStorage.g=JSON.stringify({c:S.cash,l:S.lvl,o:S.own,e:S.eq})}catch(e){}}
 /* ---- UI ---- */
 const SHOP=$('SHOP'),pvc=$('pvc'),list=$('sl');let sel=S.eq,tt,R=null,scene,cam,pivot,models={},raf=0,rotY=.6,drag=null;
 function toast(m){const t=$('stoast');t.textContent=m;t.style.opacity=1;clearTimeout(tt);tt=setTimeout(()=>t.style.opacity=0,1800)}
 function buildList(){list.innerHTML='';SC.forEach(s=>{
   const d=document.createElement('div');d.className='card'+(s.id===sel?' sel':'');
   const owned=S.own.includes(s.id),eq=S.eq===s.id;
   d.innerHTML=`<img src="${s.img}" alt=""><div class=t><span>${s.name}</span><em>${owned?'':'$'+s.price}</em></div>${eq?'<div class=tag>EQUIPPED</div>':owned?'<div class=tag>OWNED</div>':''}`;
   d.onclick=()=>{sel=s.id;refresh()};list.appendChild(d)})}
 function refresh(){
  const s=byId(sel),owned=S.own.includes(s.id),eq=S.eq===s.id;buildList();
  $('scash').textContent='$'+S.cash;$('sn').textContent=s.name;$('sd').textContent=s.desc;
  $('bs').style.width=(45+s.bonus*1.6)+'%';$('ba').style.width=(40+(s.acc-1)*110)+'%';
  $('bst').textContent=s.bonus?'+'+s.bonus+' km/h':'standard';$('bat').textContent=s.acc>1?'+'+Math.round((s.acc-1)*100)+'%':'standard';
  const b=$('sbuy');b.disabled=eq;b.textContent=eq?'EQUIPPED':owned?'EQUIP':'BUY  $'+s.price;
  showModel(s)}
 $('sbuy').onclick=()=>{const s=byId(sel);
  if(!S.own.includes(s.id)){if(S.cash<s.price){toast('Not enough cash — need $'+(s.price-S.cash)+' more');return}S.cash-=s.price;S.own.push(s.id);toast(s.name+' purchased!')}
  else toast(s.name+' equipped');
  S.eq=s.id;applyEquipped();save();refresh()};
 /* ---- 3D preview ---- */
 function initPreview(){
  if(R||!window.THREE)return true;
  try{R=new THREE.WebGLRenderer({canvas:pvc,antialias:true,alpha:true});}catch(e){R=null;return false}
  R.outputEncoding=THREE.sRGBEncoding;R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=1.15;R.setClearColor(0,0);
  scene=new THREE.Scene();cam=new THREE.PerspectiveCamera(32,1,.1,50);
  scene.add(new THREE.HemisphereLight(0xdfeaff,0x303820,1.1));
  const k=new THREE.DirectionalLight(0xfff0d8,2.2);k.position.set(3,4,2);scene.add(k);
  const rim=new THREE.DirectionalLight(0x8fd11e,1.6);rim.position.set(-3,2,-3);scene.add(rim);
  const base=new THREE.Mesh(new THREE.CylinderGeometry(.95,1,.06,48),new THREE.MeshStandardMaterial({color:0x14180c,roughness:.5,metalness:.6}));base.position.y=-.03;scene.add(base);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(.97,.015,8,64).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0x8fd11e}));ring.position.y=.01;scene.add(ring);
  pivot=new THREE.Group();scene.add(pivot);
  pvc.addEventListener('pointerdown',e=>{drag={x:e.clientX};try{pvc.setPointerCapture(e.pointerId)}catch(_){}});
  pvc.addEventListener('pointermove',e=>{if(drag){rotY+=(e.clientX-drag.x)*.012;drag.x=e.clientX}});
  const up=()=>drag=null;pvc.addEventListener('pointerup',up);pvc.addEventListener('pointercancel',up);
  return true}
 function showModel(s){
  if(!initPreview()||typeof importedScooter==='undefined'||!importedScooter)return;
  if(!models[s.id]){const m=importedScooter.clone(true);m.position.set(0,0,0);m.rotation.set(0,Math.PI/2,0); /* face camera side */
   const g=new THREE.Group();g.add(m);m.updateMatrixWorld(true);
   const bb=new THREE.Box3().setFromObject(g);const c=bb.getCenter(new THREE.Vector3());m.position.x-=c.x;m.position.z-=c.z;m.position.y-=bb.min.y;
   const sz=bb.getSize(new THREE.Vector3()),sc=1.45/Math.max(sz.x,sz.y,sz.z);g.scale.setScalar(sc);
   m.traverse(o=>{if(o.isMesh)o.__orig=importedScooter.getObjectByProperty('uuid',o.uuid)?o.material:o.material});
   /* start from original materials (importedScooter may already be painted) */
   m.traverse(o=>{if(o.isMesh&&o.__orig&&o.__orig.__base)o.material=o.__orig.__base});
   paintFromBase(m,s.hue);models[s.id]=g}
  pivot.clear();pivot.add(models[s.id])}
 /* the in-game scooter may already be painted; recover base materials via the stored originals */
 function paintFromBase(root,hue){
  const src=[];importedScooter.traverse(o=>{if(o.isMesh)src.push(o)});let i=0;
  root.traverse(o=>{if(!o.isMesh)return;const so=src[i++];const base=so&&so.__orig?so.__orig:o.material;o.__orig=base;
   const f=mm=>variantMat(mm,hue);o.material=Array.isArray(base)?base.map(f):f(base)})}
 function fit(){const r=pvc.getBoundingClientRect(),dpr=Math.min(window.devicePixelRatio||1,2);
  R.setPixelRatio(dpr);R.setSize(r.width,r.height,false);cam.aspect=r.width/Math.max(1,r.height);cam.updateProjectionMatrix();
  const d=4.1;cam.position.set(0,.95,d);cam.lookAt(0,.66,0)}
 function loop(){raf=requestAnimationFrame(loop);if(!R)return;if(!drag)rotY+=.008;pivot.rotation.y=rotY;R.render(scene,cam)}
 function open(){SHOP.style.display='block';sel=S.eq;refresh();if(R){fit();cancelAnimationFrame(raf);loop()}else if(initPreview()){fit();loop()}}
 function close(){SHOP.style.display='none';cancelAnimationFrame(raf)}
 $('sb').onclick=close;$('m_sh').onclick=open;addEventListener('resize',()=>{if(R&&SHOP.style.display!=='none')fit()});
 /* garage: MY RIDES cycles owned scooters */
 function cycle(){const i=S.own.indexOf(S.eq);S.eq=S.own[(i+1)%S.own.length];applyEquipped();save();const msg=byId(S.eq).name+' equipped';const t=$('toast');if(t&&$('O').style.display!=='none'){t.textContent=msg;t.style.opacity=1;setTimeout(()=>t.style.opacity=0,1800)}else{const p=$('P');p.textContent=msg;p.style.opacity=1;setTimeout(()=>p.style.opacity=0,1800)}}
 $('rd').onclick=cycle;$('m_rd').onclick=cycle;
 /* keep the main-menu cash in sync */
 window.openShop=open;
})();
