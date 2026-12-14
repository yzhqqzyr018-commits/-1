/* S-Mart skatepark: render all pieces, but use only walkable surfaces for rider physics. */
(function(){
  if(!window.loadGLB) return;
  const PARK_FILE='models/smart-park.glb';
  const N=145, STEP=1.25, MIN=-90, PARK_SCALE=1.15, PIT_HEIGHT=4.6*PARK_SCALE;
  /* collide with every solid surface (ramps, wood, metal, concrete, brick, ground) except roofs, signs, foliage and sky */
  const SKIP=/_(?:Window\d*|Windows|ShopLowSign|ShopLow|ShopTrim|ShopTrimTop|Sign|RedRoof\d*|Door\d|Roof\d|Trim\d|Vent|VentFan|LightOn|Leaves|Bush BG|TreeBG|WaterTower|Clear|Valve)$/i;
  const WALKABLE={test:n=>!SKIP.test(n)};
  let heights=null, meshes=[];
  const GAP={x0:58,x1:100,z0:10.5,z1:33.5};
  function cutGap(o,b){
    const g=o.geometry,P=g.attributes.position,n=P.count,m=o.matrixWorld,v=new T.Vector3,W=new Float32Array(n*3);
    for(let i=0;i<n;i++){v.fromBufferAttribute(P,i).applyMatrix4(m);W[i*3]=v.x;W[i*3+1]=v.y;W[i*3+2]=v.z}
    const src=g.index?g.index.array:null,tc=src?src.length:n,keep=[];
    for(let t=0;t<tc;t+=3){
      const a=src?src[t]:t,c=src?src[t+1]:t+1,d=src?src[t+2]:t+2;
      const x0=Math.min(W[a*3],W[c*3],W[d*3]),x1=Math.max(W[a*3],W[c*3],W[d*3]),z0=Math.min(W[a*3+2],W[c*3+2],W[d*3+2]),z1=Math.max(W[a*3+2],W[c*3+2],W[d*3+2]);
      if(x1>b.x0&&x0<b.x1&&z1>b.z0&&z0<b.z1)continue;
      keep.push(a,c,d);
    }
    g.setIndex(keep);
  }
  function rockTex(lower){
    const r=lcg(lower?91:73),c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');
    x.fillStyle=lower?'#34312f':'#4a4642';x.fillRect(0,0,256,256);
    for(let i=0;i<7;i++){const y=(i/7)*256+r()*12;x.fillStyle=`rgba(${r()<.5?'20,18,16':'120,112,102'},${.12+r()*.16})`;x.fillRect(0,y,256,8+r()*22)}
    for(let i=0;i<2600;i++){x.fillStyle=r()<.5?'rgba(0,0,0,.35)':'rgba(190,180,165,.2)';x.fillRect(r()*256,r()*256,1+r()*2,1+r()*2)}
    x.strokeStyle='rgba(8,7,6,.6)';x.lineWidth=2;for(let i=0;i<9;i++){x.beginPath();let px=r()*256,py=r()*256;x.moveTo(px,py);for(let k=0;k<5;k++){px+=(r()-.5)*28;py+=14+r()*26;x.lineTo(px,py)}x.stroke()}
    if(!lower){const g=x.createLinearGradient(0,0,0,256);g.addColorStop(0,'rgba(30,22,14,.95)');g.addColorStop(.2,'rgba(40,30,20,.8)');g.addColorStop(.32,'rgba(40,30,20,0)');x.fillStyle=g;x.fillRect(0,0,256,256)}
    const sh=x.createLinearGradient(0,0,0,256);sh.addColorStop(0,'rgba(0,0,0,0)');sh.addColorStop(.55,'rgba(0,0,0,.25)');sh.addColorStop(1,'rgba(0,0,0,.72)');x.fillStyle=sh;x.fillRect(0,0,256,256);
    const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.encoding=T.sRGBEncoding;t.anisotropy=4;return t;
  }
  function fixCliff(o,lower){
    const mats=Array.isArray(o.material)?o.material:[o.material];
    for(const mt of mats){mt.map=rockTex(lower);mt.color&&mt.color.set(0xffffff);if(mt.emissive){mt.emissive.set(0);mt.emissiveMap=null}mt.emissiveIntensity=0;mt.roughness=1;mt.metalness=0;mt.needsUpdate=true}
  }
  window.parkHeightAt=function(x,z){
    if(!heights || x<MIN || z<MIN || x>MIN+STEP*(N-1) || z>MIN+STEP*(N-1)) return null;
    const gx=(x-MIN)/STEP, gz=(z-MIN)/STEP;
    const ix=Math.min(N-2,Math.max(0,Math.floor(gx))), iz=Math.min(N-2,Math.max(0,Math.floor(gz)));
    const tx=gx-ix, tz=gz-iz;
    const pts=[
      [iz*N+ix,(1-tx)*(1-tz)],
      [iz*N+ix+1,tx*(1-tz)],
      [(iz+1)*N+ix,(1-tx)*tz],
      [(iz+1)*N+ix+1,tx*tz]
    ];
    let sum=0,weight=0;
    for(const q of pts){const h=heights[q[0]];if(Number.isFinite(h)){sum+=h*q[1];weight+=q[1]}}
    return weight>=.55?sum/weight+(window.parkExtraAt?window.parkExtraAt(x,z):0):null;
  };
  /* fill single-cell gaps inside the park so they are not treated as void/walls */
  function fillHoles(){
    for(let pass=0;pass<3;pass++){
      const add=[];
      for(let r=1;r<N-1;r++)for(let c=1;c<N-1;c++){
        const i=r*N+c;if(Number.isFinite(heights[i]))continue;
        const nb=[heights[i-1],heights[i+1],heights[i-N],heights[i+N]].filter(Number.isFinite);
        if(nb.length>=3&&Math.max(...nb)-Math.min(...nb)<1.4)add.push([i,nb.reduce((a,b)=>a+b,0)/nb.length]);
      }
      add.forEach(a=>heights[a[0]]=a[1]);
      if(!add.length)break;
    }
    window.parkReady=true;
    /* deep cracks (below 4.6m) are death traps: rider cannot drive into them and respawns if a jump lands in one */
    window.parkPit=function(x,z){const h=window.parkHeightAt(x,z);return h!==null&&h<PIT_HEIGHT};
  }
  function buildMinimap(){
    const cv=document.createElement('canvas');cv.width=cv.height=N;
    const cx=cv.getContext('2d'),im=cx.createImageData(N,N);
    for(let i=0;i<N*N;i++){
      const h=heights[i],o=i*4;
      if(!Number.isFinite(h)){im.data[o]=18;im.data[o+1]=26;im.data[o+2]=38;im.data[o+3]=255;continue}
      const t=Math.max(0,Math.min(1,(h-6)/5)); // ground 6m -> raised parts brighter
      im.data[o]=110+t*140;im.data[o+1]=118+t*90;im.data[o+2]=128-t*60;im.data[o+3]=255;
    }
    cx.putImageData(im,0,0);
    window.parkMinimap={canvas:cv,N,STEP,MIN};
  }
  /* true when (x,z) is inside the drivable park, returns ground height */
  window.parkGround=function(x,z){return window.parkReady?window.parkHeightAt(x,z):undefined};
  function say(message){
    const el=document.getElementById('P');
    if(!el)return;
    el.textContent=message;el.style.opacity=1;
    clearTimeout(say.timer);say.timer=setTimeout(()=>{el.style.opacity=0},2200);
  }
  GAME.loading.start('park','SKATEPARK');
  window.loadGLB(PARK_FILE).then(root=>{
    root.name='Imported_S-Mart_Skatepark';
    if(typeof propsRoot!=='undefined') propsRoot.visible=false;
    root.scale.setScalar(PARK_SCALE);
    if(typeof trees!=='undefined') trees.length=0;
    sc.add(root);
    root.updateMatrixWorld(true);
    root.traverse(o=>{
      if(!o.isMesh)return;
      o.castShadow=false;o.receiveShadow=true;
      const name=o.name||'';
      /* model fixes: 'Clear' is an invisible collision wall that rendered as a giant white panel */
      if(/_Clear$/i.test(name)){o.visible=false;return}
      /* foliage / signs / glass textures carry an alpha channel the loader ignored (opaque squares) */
      if(/_(?:Leaves|Bush BG|TreeBG|Window\d*|Windows|Sign|ShopLowSign)$/i.test(name)&&o.material&&o.material.map){
        o.material.alphaTest=.4;o.material.needsUpdate=true}
      if(o.material&&o.material.map){o.material.map.anisotropy=4;o.material.map.needsUpdate=true}
      /* v3: the pit/crack walls used a glowing-lava texture (the red "lava cracks"); replace it with dark broken rock */
      if(/_(?:Cliff|CliffLower)$/i.test(name)&&o.material){fixCliff(o,/Lower/i.test(name))}
      /* v3: open the hedge wall on the east side for the link road (physics is unaffected: foliage is not collidable) */
      if(/_(?:Leaves|Bush BG|TreeBG)$/i.test(name)) cutGap(o,GAP);
      if(WALKABLE.test(name)) meshes.push(o);
    });
    window.importedParkRoot=root;
    window.parkCollisionMeshCount=meshes.length;
    const ray=new T.Raycaster();
    const origin=new T.Vector3(0,100,0), down=new T.Vector3(0,-1,0);
    heights=new Float32Array(N*N);heights.fill(NaN);
    let row=0;
    function sampleRows(){
      const end=Math.min(N,row+3);
      for(;row<end;row++){
        const z=MIN+row*STEP;
        for(let col=0;col<N;col++){
          const x=MIN+col*STEP;
          origin.set(x,100,z);ray.set(origin,down);ray.near=0;ray.far=110;
          const hits=ray.intersectObjects(meshes,false);
          for(const hit of hits){
            if(!hit.face)continue;
            const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            if(normal.y<.28)continue;
            if(hit.point.y < -1 || hit.point.y > 22)continue;
            heights[row*N+col]=hit.point.y;
            break;
          }
        }
      }
      if(row<N)requestAnimationFrame(sampleRows);
      else {
        fillHoles();buildMinimap();
        if(typeof window.onParkHeightReady==='function')window.onParkHeightReady();
        say('SKATEPARK READY · '+meshes.length+' COLLISION PIECES');
        GAME.loading.done('park');GAME.emit('world:park-ready',{});
      }
    }
    requestAnimationFrame(sampleRows);
  }).catch(err=>{
    console.error('Skatepark model could not load.',err);
    say('SKATEPARK MODEL FAILED TO LOAD');GAME.loading.done('park');
  });
})();
