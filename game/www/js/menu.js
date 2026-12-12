(function(){
 const $=i=>document.getElementById(i),O=$('O'),SP=$('SP'),go=$('go'),tx=$('toast');let tt;
 function toast(m){tx.textContent=m;tx.style.opacity=1;clearTimeout(tt);tt=setTimeout(()=>tx.style.opacity=0,2200)}
 // splash -> menu
 const hud=['M','T','J','A','D','S','K','C','W','MB','RC'].map($);
 function setHud(v){hud.forEach(e=>e&&(e.style.visibility=v?'visible':'hidden'))}
 setHud(false);
 let done=false;function endSplash(){if(done)return;done=true;SP.style.opacity=0;setTimeout(()=>SP.style.display='none',650)}
 setTimeout(endSplash,2500);SP.onclick=()=>{if(performance.now()>1200)endSplash()};
 // free ride waits for the park model
 const lbl=go.firstElementChild,orig='FREE RIDE';
 if(!window.parkReady||!window.cityReady){go.disabled=true;lbl.textContent='LOADING CITY + PARK…';const w=setInterval(()=>{if(window.parkReady&&window.cityReady){clearInterval(w);go.disabled=false;lbl.textContent=playing?'RESUME':orig}},300)}
 let playing=false;
 const startGo=go.onclick;
 go.onclick=ev=>{if(!playing&&startGo)startGo.call(go,ev);O.style.display='none';setHud(true);$('MB').style.display='flex';playing=true;lbl.textContent='RESUME'};
 $('MB').onclick=()=>{O.style.display='block';setHud(false);$('MB').style.display='none';lbl.textContent='RESUME'};
 $('MB').style.display='none';
 function via(id,msg){return()=>{$(id).click();setTimeout(()=>toast($('P').textContent||msg),60)}}
 $('m_cr').onclick=via('cr','Crate');$('m_tn').onclick=via('tn','Tuning');
 $('m_rd').onclick=()=>{$('rd').click();toast('Scooter color changed')};
 $('m_rc').onclick=()=>{go.click();setTimeout(()=>window.RACE&&RACE.start(),250)};
 $('m_hp').onclick=()=>$('hp').style.display='flex';$('hpx').onclick=()=>$('hp').style.display='none';
 $('tr').onclick=()=>toast('Cash $'+S.cash+' · Tuning Lv '+S.lvl);
 $('gs').onclick=()=>{window.muted=!window.muted;toast(window.muted?'Sound OFF':'Sound ON')};
 setInterval(()=>{const c=$('m_cr').querySelector('em');if(c)c.textContent='$100'},5000);
})();
