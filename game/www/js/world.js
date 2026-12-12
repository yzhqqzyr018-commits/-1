
const T=THREE,R=Math.random,PI=Math.PI,$=i=>document.getElementById(i);
const rn=new T.WebGLRenderer({antialias:true});rn.setPixelRatio(Math.min(devicePixelRatio,1.5));rn.outputEncoding=T.sRGBEncoding;rn.toneMapping=T.ACESFilmicToneMapping;rn.toneMappingExposure=1.05;rn.shadowMap.enabled=true;rn.shadowMap.type=T.PCFSoftShadowMap;
document.body.prepend(rn.domElement);rn.domElement.style.cssText='position:fixed;inset:0;width:100%;height:100%';
const sc=new T.Scene,cam=new T.PerspectiveCamera(62,1,.1,700);
let cv=document.createElement('canvas');cv.width=2;cv.height=256;let cx=cv.getContext('2d'),gr=cx.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#2f6fc4');gr.addColorStop(.45,'#7fb4e6');gr.addColorStop(.8,'#cfe3f2');gr.addColorStop(1,'#f4ead6');cx.fillStyle=gr;cx.fillRect(0,0,2,256);
sc.background=new T.CanvasTexture(cv);sc.background.encoding=T.sRGBEncoding;sc.fog=new T.Fog(0xcfe0ee,150,520);
sc.add(new T.HemisphereLight(0xcfe3ff,0x5c6a3c,1.15));
const sun=new T.DirectionalLight(0xffe9c8,2.1);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);const sh=sun.shadow.camera;sh.left=sh.bottom=-28;sh.right=sh.top=28;sh.far=140;sun.shadow.bias=-.0006;sc.add(sun,sun.target);
function nt(a,rep){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.fillStyle=a;x.fillRect(0,0,128,128);for(let i=0;i<2800;i++){const g=R()*255|0;x.fillStyle=`rgba(${g},${g},${g},.1)`;x.fillRect(R()*128,R()*128,2,2)}const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rep,rep);t.encoding=T.sRGBEncoding;t.anisotropy=4;return t}
const sm=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
const H0raw=(x,z)=>(7*Math.sin(x*.035+1)*Math.cos(z*.03)+4*Math.sin(x*.08)*Math.sin(z*.07)+3)*sm(40,85,Math.hypot(x,z));
/* terrain is levelled around the city so the streets sit on flat ground (no hills poking through) */
const FLAT_Y=5.82;
const H0=(x,z)=>{const h=H0raw(x,z);if(x<88)return h;const dx=Math.max(88-x,x-232,0),dz=Math.max(-92-z,z-62,0);const w=1-sm(0,34,Math.hypot(dx,dz));return h*(1-w)+FLAT_Y*w};
const rm=[[12,-8,0,7,4,1.5,0x8d9096],[-20,-14,PI/2,16,9,5,0xb98a52],[-4,22,PI,6,5,2.6,0x8d9096],[22,18,-PI/2,8,4,1.8,0x8d9096],[0,-30,0,12,6,3.2,0xb98a52]];
function H(x,z){if(window.cityHeightAt){const ch=window.cityHeightAt(x,z);if(Number.isFinite(ch))return ch}if(window.parkHeightAt){const ph=window.parkHeightAt(x,z);if(Number.isFinite(ph))return ph}let h=H0(x,z);for(const r of rm){const c=Math.cos(r[2]),s=Math.sin(r[2]),dx=x-r[0],dz=z-r[1],lx=dx*c-dz*s,lz=dx*s+dz*c;if(lx>=0&&lx<=r[3]&&Math.abs(lz)<r[4]/2){const t=lx/r[3];h+=r[5]*t*t}}return h}
{const g=new T.PlaneGeometry(600,600,180,180);g.rotateX(-PI/2);const P=g.attributes.position,C=new Float32Array(P.count*3),c=new T.Color;
for(let i=0;i<P.count;i++){const x=P.getX(i),z=P.getZ(i);P.setY(i,H0(x,z));const n=.5+.5*Math.sin(x*.21)*Math.cos(z*.17)+.2*Math.sin(x*.9+z*.7);c.setRGB(.2+.25*n,.38+.1*n,.1+.03*n);C.set([c.r,c.g,c.b],i*3)}
g.setAttribute('color',new T.BufferAttribute(C,3));g.computeVertexNormals();const m=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,map:nt('#ffffff',70),roughness:1}));m.receiveShadow=true;sc.add(m);
const a=new T.Mesh(new T.CircleGeometry(40,48),new T.MeshStandardMaterial({map:nt('#6a6e75',22),roughness:.92}));a.rotation.x=-PI/2;a.position.y=.03;a.receiveShadow=true;sc.add(a)}
