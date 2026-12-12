/* scooter + rider models (needs world.js). B = model space: y up from ground, forward +z */
const piv=new T.Group,B=new T.Group,st=new T.Group,SB=new T.Group;piv.rotation.order='YXZ';B.position.y=-.7;piv.add(B,st);B.add(SB);sc.add(piv);
const MT=(c,r=.6,m=.1,e)=>{const x=new T.MeshStandardMaterial({color:c,roughness:r,metalness:m});if(e!=null){x.emissive.setHex(e)}return x};
const mk=(g,mt,p,par)=>{const o=new T.Mesh(g,mt);o.position.set(...p);o.castShadow=true;par.add(o);return o};
const OR=0xff7a1a,OM=MT(OR,.4,.25),LM=MT(OR,.5,0,OR),BKM=MT(0x16181c,.45,.6),RUB=MT(0x0d0d0f,.95,0),SKM=MT(0xd9a77e,.65,0),WH=MT(0xf2f2f2,.7,0),TOP=MT(0x3fb8e8,.85,0);
const acc={material:{color:{setHex:h=>{OM.color.setHex(h);LM.color.setHex(h);LM.emissive.setHex(h)}}}};
function rb(w,h,d,r=.02){const s=new T.Shape,x=w/2-r,y=d/2-r;s.moveTo(-x,-y);s.lineTo(x,-y);s.lineTo(x,y);s.lineTo(-x,y);s.closePath();
const g=new T.ExtrudeGeometry(s,{depth:h-2*r,bevelEnabled:true,bevelThickness:r,bevelSize:r,bevelSegments:2,curveSegments:2});g.translate(0,0,-(h-2*r)/2);g.rotateX(-PI/2);return g}
/* ---- scooter ---- */
const grip=MT(0x1c1c1f,.95,0);grip.map=nt('#26262a',1);
mk(rb(.24,.07,.8,.028),BKM,[0,.2,0],SB);mk(rb(.2,.012,.68,.004),grip,[0,.241,0],SB);
mk(rb(.17,.045,.5,.02),BKM,[0,.15,0],SB);mk(new T.BoxGeometry(.19,.008,.6),LM,[0,.123,0],SB);
const fen=mk(rb(.11,.035,.3,.014),OM,[0,.32,-.47],SB);fen.rotation.x=.18;mk(new T.BoxGeometry(.06,.025,.02),MT(0xff1a1a,.4,0,0xff0000),[0,.28,-.64],SB);
for(const sx of[-1,1])mk(new T.CylinderGeometry(.014,.014,.34,8),BKM,[sx*.055,.29,.5],SB);
const stem=mk(new T.CylinderGeometry(.022,.026,1.04,14),BKM,[0,.72,.46],SB);stem.rotation.x=-.12;
const cl=mk(new T.CylinderGeometry(.034,.034,.07,14),OM,[0,.56,.472],SB);cl.rotation.x=-.12;mk(new T.BoxGeometry(.05,.07,.04),BKM,[0,.34,.49],SB);
mk(new T.CylinderGeometry(.016,.016,.64,10).rotateZ(PI/2),BKM,[0,1.21,.4],SB);
for(const sx of[-1,1]){mk(new T.CylinderGeometry(.021,.021,.11,12).rotateZ(PI/2),RUB,[sx*.275,1.21,.4],SB);mk(new T.BoxGeometry(.07,.008,.014),BKM,[sx*.2,1.235,.44],SB)}
mk(rb(.1,.03,.07,.012),BKM,[0,1.235,.395],SB);mk(new T.BoxGeometry(.075,.004,.045),MT(0x66ffcc,.3,0,0x33ffaa),[0,1.252,.395],SB);
mk(rb(.07,.05,.045,.015),MT(0xfff6d6,.3,0,0xffeeaa),[0,1.02,.49],SB);
function wheel(z){const g=new T.Group;g.position.set(0,.135,z);SB.add(g);
mk(new T.TorusGeometry(.1,.035,12,28).rotateY(PI/2),RUB,[0,0,0],g);mk(new T.CylinderGeometry(.099,.099,.05,28).rotateZ(PI/2),MT(0xb8bcc4,.3,.9),[0,0,0],g);
mk(new T.CylinderGeometry(.052,.052,.07,16).rotateZ(PI/2),OM,[0,0,0],g);
for(let i=0;i<5;i++){const s=mk(new T.BoxGeometry(.06,.175,.014),BKM,[0,0,0],g);s.rotation.x=i*PI*.4}return g}
const fw=wheel(.5),rw=wheel(-.5);
/* ---- rider (2-bone IK limbs) ---- */
const Y=new T.Vector3(0,1,0),V=(x,y,z)=>new T.Vector3(x,y,z);
function ik(P,Tg,l1,l2,pole){const d0=Tg.clone().sub(P),d=Math.min(d0.length(),(l1+l2)*.999),n=d0.normalize();
const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(l1*l1-a*a,0)),pv=pole.clone().sub(n.clone().multiplyScalar(pole.dot(n))).normalize();
return[P.clone().add(n.clone().multiplyScalar(a)).add(pv.multiplyScalar(h)),P.clone().add(n.multiplyScalar(d))]}
function seg(o,a,b){const d=b.clone().sub(a),L=d.length();o.position.copy(a).add(b).multiplyScalar(.5);o.scale.set(1,L,1);o.quaternion.setFromUnitVectors(Y,d.divideScalar(L))}
function limb(r,mu,ml){const q=(a,b,m)=>mk(new T.CylinderGeometry(a,b,1,12),m,[0,0,0],B);return{u:q(r[0],r[1],mu),l:q(r[1],r[2],ml),j:mk(new T.SphereGeometry(r[1]*1.02,12,9),ml,[0,0,0],B)}}
function pose(lb,P,Tg,l1,l2,pole){const[J,E]=ik(P,Tg,l1,l2,pole);seg(lb.u,P,J);seg(lb.l,J,E);lb.j.position.copy(J);return E}
const tor=new T.Group;tor.position.set(0,1.06,-.04);tor.rotation.set(.14,.55,0);B.add(tor);
mk(new T.CylinderGeometry(.15,.16,.2,16),WH,[0,0,0],tor);
const ab=mk(new T.CylinderGeometry(.14,.15,.3,16),TOP,[0,.2,0],tor);ab.scale.z=.72;
const ch=mk(new T.SphereGeometry(.2,18,14),TOP,[0,.38,0],tor);ch.scale.set(1,.85,.68);
mk(new T.CylinderGeometry(.045,.05,.1,10),SKM,[0,.56,0],tor);
const hd=new T.Group;hd.position.set(0,.76,.0);hd.rotation.set(-.12,-.55,0);tor.add(hd);
const hh=mk(new T.SphereGeometry(.105,20,16),SKM,[0,0,0],hd);hh.scale.set(.92,1.08,1);
const hel=mk(new T.SphereGeometry(.125,20,14,0,PI*2,0,PI*.56),MT(OR,.25,.3),[0,.015,-.005],hd);hel.scale.set(1,1.02,1.08);
mk(new T.BoxGeometry(.17,.03,.045),MT(0x0a0a0c,.2,.5),[0,.012,.1],hd);mk(new T.BoxGeometry(.2,.016,.05),MT(0x1a1a1e,.4,.2),[0,.075,.105],hd);
mk(new T.SphereGeometry(.014,8,6),SKM,[0,-.02,.108],hd);
const legs=[limb([.088,.074,.06],WH,SKM),limb([.088,.074,.06],WH,SKM)],arms=[limb([.052,.044,.036],SKM,SKM),limb([.052,.044,.036],SKM,SKM)];
const shoes=[0,1].map(()=>mk(rb(.11,.075,.29,.025),MT(0xf4f4f4,.6,0),[0,0,0],B)),hands=[0,1].map(()=>mk(new T.SphereGeometry(.04,10,8),SKM,[0,0,0],B));
tor.updateMatrix();
const SH=[V(.2,.45,0),V(-.2,.45,0)].map(v=>v.applyMatrix4(tor.matrix)),HP=[V(.095,0,0),V(-.095,0,0)].map(v=>v.applyMatrix4(tor.matrix));
SH.forEach(p=>mk(new T.SphereGeometry(.058,12,9),SKM,[p.x,p.y,p.z],B));
const BAR=[V(.285,1.21,.4),V(-.285,1.21,.4)],UP=[V(.32,2.05,-.12),V(-.32,2.05,-.12)],POL=[V(1,-.25,-.5),V(-1,-.25,-.5)];
let sw=1,swA=1,aU=[0,0];function riderSwitch(){sw*=-1}
function animRider(dt,nh,oh){swA+=(sw-swA)*Math.min(1,dt*8);const k=Math.min(1,dt*9);aU[0]+=((nh?1:0)-aU[0])*k;aU[1]+=((oh?1:0)-aU[1])*k;
const zf=.15,zr=-.22,f=(swA+1)/2,zs=[zr+(zf-zr)*f,zf+(zr-zf)*f];
for(let i=0;i<2;i++){const fx=i?-.03:.03,E=pose(legs[i],HP[i],V(fx,.35,zs[i]),.47,.46,V(0,0,1));shoes[i].position.set(fx,.285,zs[i]+.03);
const h=pose(arms[i],SH[i],BAR[i].clone().lerp(UP[i],aU[i]),.31,.29,POL[i]);hands[i].position.copy(h)}}

animRider(0,false,false);

/* New realistic human rider: rigged GLB with skin weights and a procedural riding pose. */
const legacyRider=new T.Group();legacyRider.name='Legacy_Rider_Fallback';B.add(legacyRider);
for(const child of [...B.children])if(child!==SB&&child!==legacyRider){B.remove(child);legacyRider.add(child)}
let humanRider=null,humanBones={},humanClock=0,humanHelmet=null;
function bone(name){return humanRider&&humanRider.getObjectByName(name)}
function addRiderHelmet(head){
  if(!head||humanHelmet)return;
  const g=new T.Group();g.name='SafetyHelmet';g.position.set(0,.115,-.015);head.add(g);
  const shell=new T.Mesh(new T.SphereGeometry(.165,24,14,0,Math.PI*2,0,Math.PI*.57),new T.MeshStandardMaterial({color:0xff7a1a,roughness:.32,metalness:.12}));
  shell.scale.set(1.02,.9,1.08);g.add(shell);
  const rim=new T.Mesh(new T.TorusGeometry(.151,.012,8,28),new T.MeshStandardMaterial({color:0x20242a,roughness:.55}));rim.rotation.x=Math.PI/2;rim.position.y=-.025;g.add(rim);
  const strapMat=new T.MeshStandardMaterial({color:0x181a1e,roughness:.8});
  for(const side of [-1,1]){const strap=new T.Mesh(new T.BoxGeometry(.018,.16,.02),strapMat);strap.position.set(side*.112,-.11,.025);strap.rotation.z=side*.28;g.add(strap)}
  const ventMat=new T.MeshStandardMaterial({color:0x20242a,roughness:.55});
  for(let i=-1;i<=1;i++){const vent=new T.Mesh(new T.BoxGeometry(.035,.008,.045),ventMat);vent.position.set(i*.055,.13,-.055);g.add(vent)}
  humanHelmet=g;
}
if(window.loadGLB){
  window.loadGLB('models/rider.glb').then(model=>{
    humanRider=model;humanRider.name='Human_Rider_Rigged';humanRider.scale.setScalar(1);
    B.add(humanRider);legacyRider.visible=false;
    ['Hips','Spine','Chest','Neck','Head','Shoulder.L','Shoulder.R','Elbow.L','Elbow.R','Hip.L','Hip.R','Knee.L','Knee.R','Ankle.L','Ankle.R'].forEach(n=>humanBones[n]=bone(n));
    addRiderHelmet(humanBones.Head);
    humanRider.traverse(o=>{if(o.isSkinnedMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false}});
    humanRider.updateMatrixWorld(true);
    window.humanRiderReady=true;
  }).catch(err=>{console.warn('Rigged human rider failed to load; using fallback.',err);legacyRider.visible=true});
}
function smoothRot(obj,x,y,z,a){if(!obj)return;obj.rotation.x+=(x-obj.rotation.x)*a;obj.rotation.y+=(y-obj.rotation.y)*a;obj.rotation.z+=(z-obj.rotation.z)*a}
function animateHumanRider(dt,noHands,oneHand,unused){
  if(!humanRider)return;
  humanClock+=dt;const a=Math.min(1,dt*9),air=S.air>0,landing=S.crash>0;
  const breathe=Math.sin(humanClock*2.1)*.012;
  const crouch=air?.16:landing?.28:0;
  smoothRot(humanBones.Hips, .03+S.wh*.16, 0, S.lean*.22, a);
  smoothRot(humanBones.Spine, .16+crouch+breathe+(S.wh*.08), 0, S.lean*.16, a);
  smoothRot(humanBones.Chest, .08+(air?-.08:0)+breathe*.6, 0, 0, a);
  smoothRot(humanBones.Neck, -.04-(air?.06:0), 0, 0, a);
  smoothRot(humanBones.Head, -.06+(Math.sin(humanClock*1.2)*.015), 0, 0, a);
  const armLift=noHands?.72:oneHand?.20:0;
  smoothRot(humanBones['Shoulder.L'], -.02-armLift, -1.02+(oneHand?.18:0), -.04, a);
  smoothRot(humanBones['Shoulder.R'], .02-armLift, 1.02-(oneHand?.18:0), .04, a);
  smoothRot(humanBones['Elbow.L'], -.32-(noHands?.25:0), 0, -.08, a);
  smoothRot(humanBones['Elbow.R'], .32+(noHands?.25:0), 0, .08, a);
  const knee=air?.78:landing?1.0:.38;
  smoothRot(humanBones['Hip.L'], .42+(air?.08:0), 0, .02, a);
  smoothRot(humanBones['Hip.R'], .42+(air?.08:0), 0, -.02, a);
  smoothRot(humanBones['Knee.L'], -knee, 0, 0, a);
  smoothRot(humanBones['Knee.R'], -knee, 0, 0, a);
  smoothRot(humanBones['Ankle.L'], -.12, 0, 0, a);
  smoothRot(humanBones['Ankle.R'], -.12, 0, 0, a);
}

/* Replace the placeholder scooter with the supplied detailed GLB model. */
let importedScooter=null;
if(window.loadGLB){
  window.loadGLB('models/scooter.glb').then(model=>{
    model.rotation.y=-PI/2;
    model.updateMatrixWorld(true);
    const box=new T.Box3().setFromObject(model);
    model.position.x-=((box.min.x+box.max.x)/2);
    model.position.z-=((box.min.z+box.max.z)/2);
    model.position.y-=box.min.y;
    B.add(model);
    importedScooter=model;
    SB.visible=false;
  }).catch(err=>console.warn('Scooter GLB could not load; using built-in scooter.',err));
}

/* crash stars */
for(let i=0;i<3;i++)mk(new T.SphereGeometry(.05,8,6),MT(0xffd400,.4,0,0xffd400),[Math.cos(i*2.1)*.3,1.5,Math.sin(i*2.1)*.3],st);st.visible=false;
