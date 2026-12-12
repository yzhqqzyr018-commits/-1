/* S-Mart skatepark: render all pieces, but use only walkable surfaces for rider physics. */
(function(){
  if(!window.loadGLB) return;
  const PARK_FILE='models/smart-park.glb';
  const N=145, STEP=1.25, MIN=-90, PARK_SCALE=1.15, PIT_HEIGHT=4.6*PARK_SCALE;
  /* collide with every solid surface (ramps, wood, metal, concrete, brick, ground) except roofs, signs, foliage and sky */
  const SKIP=/_(?:Window\d*|Windows|ShopLowSign|ShopLow|ShopTrim|ShopTrimTop|Sign|RedRoof\d*|Door\d|Roof\d|Trim\d|Vent|VentFan|LightOn|Leaves|Bush BG|TreeBG|WaterTower|Clear|Valve)$/i;
  const WALKABLE={test:n=>!SKIP.test(n)};
  let heights=null, meshes=[];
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
    return weight>=.55?sum/weight:null;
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
