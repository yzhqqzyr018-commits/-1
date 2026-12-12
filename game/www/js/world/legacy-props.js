/* ramps, trees, park props (needs world.js) */
const propsRoot=new T.Group();sc.add(propsRoot);
function plankTex(){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle='#b58a55';x.fillRect(0,0,128,128);
for(let i=0;i<8;i++){x.fillStyle=`rgba(55,30,8,${.2+R()*.2})`;x.fillRect(0,i*16,128,2);x.fillStyle=`rgba(255,225,170,${R()*.14})`;x.fillRect(0,i*16+3,128,12)}
const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.encoding=T.sRGBEncoding;t.anisotropy=4;return t}
const steel=new T.MeshStandardMaterial({color:0xaab0b8,roughness:.3,metalness:.9}),dark=new T.MeshStandardMaterial({color:0x2b2f36,roughness:.5,metalness:.7});
const wood=plankTex(),conc=nt('#8d9096',1);
for(const r of rm){const s=new T.Shape;s.moveTo(0,0);for(let i=0;i<=14;i++)s.lineTo(r[3]*i/14,r[5]*(i/14)**2);s.lineTo(r[3],0);
const g=new T.ExtrudeGeometry(s,{depth:r[4],bevelEnabled:false});g.translate(0,0,-r[4]/2);
const isW=r[6]==0xb98a52,m=new T.Mesh(g,new T.MeshStandardMaterial({map:isW?wood:conc,roughness:.85}));
m.position.set(r[0],0,r[1]);m.rotation.y=r[2];m.castShadow=m.receiveShadow=true;
const lip=new T.Mesh(new T.CylinderGeometry(.045,.045,r[4]+.02,10).rotateX(PI/2),steel);lip.position.set(r[3],r[5],0);lip.castShadow=true;m.add(lip);
if(isW)for(const sd of[-1,1]){const b=new T.Mesh(new T.BoxGeometry(r[3],.12,.12),new T.MeshStandardMaterial({color:0x7a5530,roughness:.9}));b.position.set(r[3]/2,r[5]*.5,sd*(r[4]/2+.06));b.rotation.z=Math.atan2(r[5],r[3])*.8;b.castShadow=true;m.add(b)}
propsRoot.add(m)}
/* trees: trunk + 3 irregular foliage blobs, each instanced */
const trees=[],NT=90,tr=new T.InstancedMesh(new T.CylinderGeometry(.18,.42,5.6,7),new T.MeshStandardMaterial({color:0x5a4030,roughness:1}),NT);
const fg=new T.IcosahedronGeometry(2.1,1);{const p=fg.attributes.position;for(let i=0;i<p.count;i++){const n=1+.2*Math.sin(p.getX(i)*3.1+p.getY(i)*2.3)*Math.cos(p.getZ(i)*2.7);p.setXYZ(i,p.getX(i)*n,p.getY(i)*n*.85,p.getZ(i)*n)}fg.computeVertexNormals()}
const BL=[[0,6.3,0,1.15],[1.4,5.2,.7,.85],[-1.2,5.6,-.9,.8]],lv=BL.map(()=>new T.InstancedMesh(fg,new T.MeshStandardMaterial({roughness:.95}),NT));
{const cl=[0xc0392b,0xe67e22,0xe8b923,0x4d7c2a,0x6a9a30],o=new T.Object3D,bm=new T.Matrix4,mm=new T.Matrix4,c=new T.Color,q=new T.Quaternion;
for(let i=0;i<NT;i++){let x,z;do{x=(R()-.5)*360;z=(R()-.5)*360}while(Math.hypot(x,z)<46);const y=H(x,z),s=.8+R()*.9,hx=cl[R()*5|0];trees.push([x,z,y,s]);
o.position.set(x,y,z);o.rotation.y=R()*6;o.scale.setScalar(s);o.updateMatrix();
mm.copy(o.matrix).multiply(bm.makeTranslation(0,2.8,0));tr.setMatrixAt(i,mm);
BL.forEach((b,j)=>{bm.compose(new T.Vector3(b[0],b[1],b[2]),q,new T.Vector3(b[3],b[3]*.9,b[3]));mm.multiplyMatrices(o.matrix,bm);lv[j].setMatrixAt(i,mm);lv[j].setColorAt(i,c.setHex(hx).offsetHSL((R()-.5)*.03,0,(R()-.5)*.1))})}}
tr.castShadow=true;propsRoot.add(tr);lv.forEach(m=>{m.castShadow=true;propsRoot.add(m)});
/* park props */
function lamp(x,z,ry){const g=new T.Group,p=new T.Mesh(new T.CylinderGeometry(.05,.08,5.2,10),dark),a=new T.Mesh(new T.BoxGeometry(1,.08,.1),dark),h=new T.Mesh(new T.BoxGeometry(.5,.08,.22),new T.MeshStandardMaterial({color:0xfff4d0,emissive:0xffe9a0,emissiveIntensity:.8}));
p.position.y=2.6;a.position.set(.5,5.2,0);h.position.set(.95,5.14,0);[p,a,h].forEach(m=>{m.castShadow=true;g.add(m)});g.position.set(x,0,z);g.rotation.y=ry;propsRoot.add(g)}
[[-34,-34,0],[34,-34,PI],[-34,34,0],[34,34,PI]].forEach(a=>lamp(...a));
function rail(x,z,ry,len){const g=new T.Group,t=new T.Mesh(new T.CylinderGeometry(.04,.04,len,10).rotateZ(PI/2),steel);t.position.y=.55;t.castShadow=true;g.add(t);
for(const sx of[-1,1]){const l=new T.Mesh(new T.CylinderGeometry(.03,.03,.55,8),dark);l.position.set(sx*(len/2-.3),.27,0);l.castShadow=true;g.add(l)}g.position.set(x,0,z);g.rotation.y=ry;propsRoot.add(g)}
rail(-6,-24,0,6);rail(26,-26,.4,5);rail(8,30,PI/2,6);
const cone=new T.MeshStandardMaterial({color:0xff6a00,roughness:.6});for(let i=0;i<8;i++){const c=new T.Mesh(new T.ConeGeometry(.17,.46,14),cone);c.position.set(-14+i*1.6,.23,6+Math.sin(i)*.6);c.castShadow=true;propsRoot.add(c)}
