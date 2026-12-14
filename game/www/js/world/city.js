/* Open city world v2.8: smaller city (scale 6.5), collision rebuilt from the real geometry,
   flat terrain around it, race route data and a map image of the streets. */
(function(){
  const T=THREE;
  const CITY_FILE='models/city.glb';
  const CITY_SCALE=6.5, CITY_X=150, CITY_Y=5.5, CITY_Z=0;
  const CITY_GROUND=CITY_Y+0.0605*CITY_SCALE+0.01;
  const CITY_MIN_X=CITY_X-7.6*CITY_SCALE, CITY_MAX_X=CITY_X+7.0*CITY_SCALE;
  const CITY_MIN_Z=CITY_Z-7.8*CITY_SCALE, CITY_MAX_Z=CITY_Z+4.8*CITY_SCALE;
  window.cityHeightAt=function(x,z){
    if(x>=CITY_MIN_X&&x<=CITY_MAX_X&&z>=CITY_MIN_Z&&z<=CITY_MAX_Z) return CITY_GROUND;
    return null;
  };
  const CITY_GRID={minX:-7.6,minZ:-7.8,cell:0.08,nx:183,nz:157};
  const CITY_BLOCK_BITS=Uint8Array.from(atob('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcP8AAAAAAAAAAAAAAAAAAAAAAAAAAAD+fwAAAAAAAAAAAAAAAAAAAAAAAAAAAP8/AAAAAAAAAAAAAAAAAAAAAAAAAACA/z8AAAAAAAAAAAAAAAAAAAAAAAAAAMD/HwAAAAAAAAAAAAAAAAAAAAAAAAAA+P8PAAAAAAAAAAAAAAAAAAAAAAAAAAD8/w8AAAAAAAAAAAAAAAAAAAAAAAAAAP7/PwAAAAAAAAAAAAAAAAAAAAAAAAAH/98fAAAAAAAAAAAAAAAAAAAAAAAA4OP/wx8AAAAAAAAAAAAAAAAAAAAAAADwcX/gDwAAAAAAAAAAAAAAAAAAAAAAAPg4PvAHAAAAAAAAAAAAAAAAAAAAAADAH5wf+AEAAAAAAAAAAAAAAAAAAAAAAOAPzx98HAAAAAAAAAAAAAAAAAAAAAAA8Pf3D/wPAAAAAAAAAAAAAAAAAAAAAAD4//sP/g8AAAAAAAAAAAAAAAAAAAAAgP///Af+BwAAAAAAAAAAAAAAAAAAAADA/z/+A/8DAAAAAAAAAAAAAAAAAAAAAOD/H/4B/wEAAAAcAAAAAAAAAAAAAAAAwP8f/ID/AAAAAL4HAAAAAAAAAAAAAADg/x9+gD8AAAAA/wMAAAAAAAAAAAAAAPD4Dz8A/gEAAID/HwAAAAAAAAAAAAAA8PjnHwD/AQAAgP8PAAAAAAAAAAAAAAB4/P8fgP8AAADA7wcAAAAAAAAAAAAAADz+/w+AfwAAAMD/AwAAAAAAAAAAAAAAf/7/B8B/BwAAwP8HAAAAAAAAAAAAAIA///8H4L8DAAD4/wcAAAAAAAAAAAAAwB/4/wfg3wEAAPz/AwAAAAAAAAAAAADgH/z/A/D/AABw/v8DAAAAAAAAAAA4APAP/v8B+H8AALz//wEAAAAAAAAAAB4AgAf+/wH4PwDg////AAAAAAAAAAD8DwDAB///AfwfAPD3+w8AAAAAAAAAAP4HAOAD//8B/A8A+P/hHwAAAAAAAAAA/wEA/4H//wH+BwD+fuAPAAAAAAAAAMD/P4D/gf//Af8DAP8f8AcAAAAAAAAA8P8/wP/B//8A/wGA/w88AAAAAAAAAAD++x/g/+D/fwD/A+D/Ax8AAAAAAAAA8P/7D/h/4P9/gP8f8P+AHwAAAAAAAAD4//8H/z/w/z+A/3/4f8AfAAAAAAAAAP7//+f/P/D//4D///8f8A8AAAAAAAAA//////8f+P//wP///w/8BwAAAAAAAMD//////w/4/3sA////A34AAAAAAAAA8P//////B+D/PYD///+ADwAAAAAAAAD4+f////8HwH8eAPD/f8APAAAAAAAAAPx5+P///wPAnw8AwP8f4A8AAAAAAAAA/n38////AQDwBwAA/gD4BwAAAAAAAADw//////8AAPgBAABwAP4DAAAAAAAAAPj/////fwAA/AAAAACA/wAAAAAAAAAA+P////8fAAAAAAAAAMD/AAAAAAAAAAD//v///w8AAAAAAAAA4H8AAAAAAAAAgP//////AwAAAH8AAADwfwAAAAAAAADAf/////8BAID/PwAAAPh/AAAAAAAAAMA/////PwAA4P8fHwAA/H8AAAAAAAAAwB////8PAAD4/49/AAD+PwAAAAAAAMDjj////wEAAPz/x/8AAP4/AAAAAAAA4PuH//8/AAAA/v/j/wAA/x8AAAAAAADwP8D/3wcAAOD///N/AID/HwAAAAAAAPAfwP8PAAAA////+38AgP8fOAAAAAAA8AfA/wcAAID/////PwDA/3+8DwAAAADwAcD/AAAe4P////8/AMD///8HAAAAAHAA4D8AgB/4/////x8AwP///wMAAAAAAADgBwDgD/7/////DwDg////AAAAAAAAAOABAP4H//8H/P8HAOD///8AAAAAAAAAAAAA/4P//wf+/wEA4P///QEAAAAAAAAAAID/wf/PA/7/AADg/wH+AAAAAAAAAAAAwP/g//8H/z8AAOB/8H8AAAAAAAAAAIDnf+D//4//HwAA4Af+BwAAAAAAAAAAwPd58P//n/8HAAAA4P8DAAAAAAAAAADg83z4B////wMAAAD8PwAAAAAAAAAAAOD7PPwP////AQAAwP8fAAAAAAAAAAAO8Ps+/of7/38AAAD8/w8AAAAAAAAAgA/wex7+x///DwAAAP4fBwAAAAAAAADwB/B9H//j//kBAAAAPw4AAAAAAAAAAPwH8PwP//E/HADg8ID/AwAAAAAAAAAA/wd4/r8/+B8AAP7/wP8BAAAAAAAAAID/B3j+nx/8AwD+/3/g/wAAAAAAAAAA8P8D/P6f//8B4P//P/AHAAAAAAAAAAD+8QP+/9///wD8//8f4AAAAAAAAAAAAH/wg//f7/9/gP///w/4eDgAAAAAAACA//jB/////x/w////B3z8HwAAAAAAAMD///j/j///B/7///8D/v8PAAAAAAAAwP/7v//H33/wf9//fwD///8BAAAAAADg//mf//HvP/7/D/8/AP///wAAAAAAAAD8/P9//v/f//0H/A8A//9/AAAAAAAAAAD8//3///8//gMAAAAAeA8AAAAAAAAAAPz//v///x/+AQAAAACADwAAAAAAAAAA/P/+////n/8AAAAA+P8PAAAAAAAAAMD//5//////d8D/DwD8/wcAAAAAAAAA4P//z/////8/4P8HAP7/AwAAAAAAAADw/v/n//+//x/w/wMA/z8AAAAAAAAAAPz//wPg/8/HD3juAYD7AAAAAAAAAADg////AcB/AOAHPPcAwHEAAAAAAAAAAPj/Af8A4D8AgAOeewAAOAAAAAAAAAAA/v+BfwAADwDAAQ88AAAAAAAAAAAAAID//8EDAAAAAOCABx4AABwAAAAAAAAA4P//4AEAAAAAcMBzDwDgDwAAAAAAAAD4+3/+DwAAAAB/4LkHAPAHAAAAAAAAAP74P/8HAAAAgD/w/wMA+H8AAAAAAADAP/if/wMAAADAH/j/AQD8PwAAAAAAAOAP+AceAAAAAAAP/P8AOP4fAAAAAAAA8AP4AQ8AAAAAgAf+AwAcfAcAAAAAAAD4APyABwDAAeD4AwAAAA6AAwAAAAAAAAAAP/h/AOAAcP+B/w8Ax/8BAAAAAAAAAMAf/D8AcAC4/8D/B4D//wAAAAAAAAAA8A/+3/n//99/4P8DwP9/AAAAAAAAAAD8A/D//P//zx/wPwDg/z8AAAAAAAAAAP8A+P//////D3gAAHAcAAAAAAAAAACAPwD8//////8HHAAAOA4AAAAAAAAAAMAPAP7//////wMOAAAcAAAAAAAAAAAA4AMA//+DH+D/AQcAAA4AAAAAAAAAAADgAYDjAAAAcA6AAwAABwAAAAAAAAAAAPAA4HEAAAA4B8ABAAAAAAAAAAAAAAAAeADwOAAAAJwD4AAAAAAAAAAAAAAAAAAAAHgAAAAAAABwAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='),c=>c.charCodeAt(0));
  window.cityBlockedAt=function(x,z){
    const lx=(x-CITY_X)/CITY_SCALE,lz=(z-CITY_Z)/CITY_SCALE;
    const ix=Math.floor((lx-CITY_GRID.minX)/CITY_GRID.cell),iz=Math.floor((lz-CITY_GRID.minZ)/CITY_GRID.cell);
    if(ix<0||iz<0||ix>=CITY_GRID.nx||iz>=CITY_GRID.nz)return false;
    const bit=iz*CITY_GRID.nx+ix;
    return !!(CITY_BLOCK_BITS[bit>>3]&(1<<(bit&7)));
  };
  /* ring-road race circuit, local city coordinates (computed from the free-road grid) */
  const ROUTE_LOCAL=[[4.251,-1.215],[4.122,-1.061],[3.952,-0.957],[3.759,-0.902],[3.559,-0.88],[3.359,-0.865],[3.168,-0.807],[3.006,-0.69],[2.9,-0.521],[2.849,-0.327],[2.84,-0.126],[2.84,0.075],[2.84,0.276],[2.84,0.477],[2.84,0.678],[2.84,0.879],[2.808,1.077],[2.738,1.264],[2.634,1.436],[2.488,1.573],[2.314,1.672],[2.119,1.716],[1.919,1.698],[1.718,1.695],[1.517,1.695],[1.317,1.702],[1.12,1.745],[0.921,1.753],[0.726,1.704],[0.544,1.62],[0.361,1.538],[0.164,1.499],[-0.028,1.547],[-0.193,1.661],[-0.349,1.788],[-0.521,1.891],[-0.708,1.964],[-0.906,1.993],[-1.101,1.949],[-1.286,1.87],[-1.48,1.823],[-1.681,1.819],[-1.878,1.859],[-2.063,1.936],[-2.257,1.988],[-2.457,1.998],[-2.654,1.963],[-2.841,1.89],[-3.009,1.782],[-3.144,1.633],[-3.24,1.457],[-3.299,1.266],[-3.284,1.067],[-3.22,0.877],[-3.303,0.808],[-3.487,0.889],[-3.684,0.912],[-3.875,0.853],[-4.047,0.75],[-4.194,0.613],[-4.305,0.447],[-4.388,0.264],[-4.434,0.069],[-4.44,-0.132],[-4.44,-0.333],[-4.423,-0.533],[-4.365,-0.725],[-4.293,-0.912],[-4.24,-1.106],[-4.189,-1.3],[-4.165,-1.5],[-4.144,-1.699],[-4.067,-1.884],[-3.949,-2.046],[-3.793,-2.171],[-3.615,-2.266],[-3.427,-2.334],[-3.23,-2.373],[-3.036,-2.423],[-2.847,-2.492],[-2.656,-2.556],[-2.478,-2.648],[-2.304,-2.748],[-2.126,-2.841],[-1.953,-2.943],[-1.786,-3.055],[-1.605,-3.143],[-1.415,-3.205],[-1.215,-3.21],[-1.038,-3.122],[-0.896,-2.98],[-0.814,-3.068],[-0.742,-3.256],[-0.632,-3.423],[-0.482,-3.556],[-0.307,-3.653],[-0.116,-3.717],[0.083,-3.742],[0.283,-3.76],[0.483,-3.775],[0.679,-3.818],[0.873,-3.871],[1.067,-3.924],[1.263,-3.966],[1.464,-3.971],[1.664,-3.952],[1.862,-3.916],[2.058,-3.873],[2.254,-3.832],[2.446,-3.772],[2.628,-3.687],[2.792,-3.572],[2.928,-3.425],[3.014,-3.244],[3.098,-3.061],[3.198,-2.887],[3.335,-2.741],[3.503,-2.632],[3.672,-2.523],[3.834,-2.404],[3.995,-2.284],[4.142,-2.147],[4.256,-1.983],[4.328,-1.796],[4.36,-1.598],[4.327,-1.4]];
  const ROUTE=ROUTE_LOCAL.map(p=>[CITY_X+p[0]*CITY_SCALE,CITY_Z+p[1]*CITY_SCALE]);
  const r0=ROUTE[0],r1=ROUTE[1];
  window.CITY={x:CITY_X,z:CITY_Z,s:CITY_SCALE,g:CITY_GROUND,route:ROUTE,minX:CITY_MIN_X,maxX:CITY_MAX_X,minZ:CITY_MIN_Z,maxZ:CITY_MAX_Z};
  window.cityReady=false;
  /* spawn a few route points behind the start line (always on free road), facing along the route */
  (function(){const N=ROUTE.length,a=ROUTE[(N-4)%N],b=ROUTE[(N-3)%N],dx=b[0]-a[0],dz=b[1]-a[1];window.cityStart={x:a[0],z:a[1],h:Math.atan2(dx,dz)}})();
  /* top-down street image for the map: dark = buildings, light = open road */
  (function(){
    const cv=document.createElement('canvas');cv.width=CITY_GRID.nx;cv.height=CITY_GRID.nz;
    const c=cv.getContext('2d'),im=c.createImageData(cv.width,cv.height);
    for(let i=0;i<cv.width*cv.height;i++){
      const b=!!(CITY_BLOCK_BITS[i>>3]&(1<<(i&7))),o=i*4;
      if(b){im.data[o]=70;im.data[o+1]=82;im.data[o+2]=92;im.data[o+3]=255}
      else{im.data[o]=196;im.data[o+1]=203;im.data[o+2]=190;im.data[o+3]=255}
    }
    c.putImageData(im,0,0);
    window.cityMap={canvas:cv,x0:CITY_X+CITY_GRID.minX*CITY_SCALE,z0:CITY_Z+CITY_GRID.minZ*CITY_SCALE,ppm:CITY_GRID.cell*CITY_SCALE};
  })();
  function mergeByMaterial(root){
    const buckets=new Map();
    root.updateMatrixWorld(true);
    root.traverse(obj=>{
      if(!obj.isMesh||!obj.geometry||Array.isArray(obj.material))return;
      const mat=obj.material;
      let list=buckets.get(mat);if(!list){list=[];buckets.set(mat,list)}
      const g=obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      if(!g.attributes.normal)g.computeVertexNormals();
      list.push(g);
    });
    let mergedCount=0;
    for(const [mat,parts] of buckets){
      let total=0,indexTotal=0,hasUv=false;
      for(const g of parts){total+=g.attributes.position.count;indexTotal+=g.index?g.index.count:g.attributes.position.count;if(g.attributes.uv)hasUv=true}
      const pos=new Float32Array(total*3),norm=new Float32Array(total*3),uv=hasUv?new Float32Array(total*2):null;
      const idx=new Uint32Array(indexTotal);let vo=0,io=0;
      for(const g of parts){
        const pa=g.attributes.position.array,na=g.attributes.normal.array,ua=g.attributes.uv&&g.attributes.uv.array,n=g.attributes.position.count;
        pos.set(pa,vo*3);norm.set(na,vo*3);
        if(uv&&ua)uv.set(ua,vo*2);
        if(g.index){const a=g.index.array;for(let j=0;j<a.length;j++)idx[io++]=a[j]+vo}
        else for(let j=0;j<n;j++)idx[io++]=j+vo;
        vo+=n;
      }
      const out=new T.BufferGeometry();
      out.setAttribute('position',new T.BufferAttribute(pos,3));
      out.setAttribute('normal',new T.BufferAttribute(norm,3));
      if(uv)out.setAttribute('uv',new T.BufferAttribute(uv,2));
      out.setIndex(new T.BufferAttribute(idx,1));out.computeBoundingSphere();
      const mesh=new T.Mesh(out,mat);mesh.castShadow=false;mesh.receiveShadow=true;sc.add(mesh);mergedCount++;
      for(const g of parts)g.dispose();
    }
    return mergedCount;
  }

  function fixMaterials(root){
    /* original GLB materials are metallic with no env-map, which rendered the buildings pitch black */
    const seen=new Set();
    root.traverse(o=>{
      if(!o.isMesh||!o.material)return;
      const mats=Array.isArray(o.material)?o.material:[o.material];
      for(const m of mats){
        if(seen.has(m))continue;seen.add(m);
        /* v3: material look (metalness/roughness/env) is classified by W9 lookdev on 'world:city-ready'; only repair broken data here */
        if(m.metalness!==undefined&&!Number.isFinite(m.metalness))m.metalness=0;
        if(m.roughness!==undefined&&!Number.isFinite(m.roughness))m.roughness=.9;
        if(m.map){m.map.anisotropy=4;m.map.encoding=T.sRGBEncoding;m.map.needsUpdate=true}
        m.needsUpdate=true;
      }
    });
  }
  function addCityRoads(){
    /* soft grass skirt under the city, so there is no hard-edged slab */
    const mat=new T.MeshStandardMaterial({color:0x5f7a4a,roughness:1});
    const g=new T.Mesh(new T.PlaneGeometry(CITY_MAX_X-CITY_MIN_X+30,CITY_MAX_Z-CITY_MIN_Z+30),mat);
    g.rotation.x=-Math.PI/2;g.position.set((CITY_MIN_X+CITY_MAX_X)/2,CITY_GROUND-.09,(CITY_MIN_Z+CITY_MAX_Z)/2);g.receiveShadow=true;sc.add(g);
  }
  GAME.loading.start('city','CITY');
  window.loadGLB(CITY_FILE).then(root=>{
    root.name='Open_World_City';root.scale.setScalar(CITY_SCALE);root.position.set(CITY_X,CITY_Y,CITY_Z);root.updateMatrixWorld(true);
    fixMaterials(root);
    addCityRoads();
    const count=mergeByMaterial(root);
    window.cityMeshCount=count;window.cityReady=true;
    if(typeof window.onCityHeightReady==='function')window.onCityHeightReady();
    const toast=document.getElementById('P');if(toast){toast.textContent='CITY READY · CITY RACE UNLOCKED';toast.style.opacity=1;setTimeout(()=>toast.style.opacity=0,2200)}
    console.log('City loaded; merged draw calls:',count);
    GAME.loading.done('city');GAME.emit('world:city-ready',{});
  }).catch(err=>{
    console.error('City model failed to load',err);
    window.cityReady=true;GAME.loading.done('city');
    if(typeof window.onCityHeightReady==='function')window.onCityHeightReady();
  });
})();
