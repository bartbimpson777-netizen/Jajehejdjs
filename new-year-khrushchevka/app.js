'use strict';
(() => {
 const TARGET = Date.parse('2027-01-01T00:00:00+03:00');
 const pad=n=>String(n).padStart(2,'0');
 function remaining(now=Date.now()){
   const t=Math.max(0,Math.ceil((TARGET-now)/1000));
   return {d:Math.floor(t/86400),h:Math.floor(t/3600)%24,m:Math.floor(t/60)%60,s:t%60,done:now>=TARGET};
 }
 const nodes=['days','hours','minutes','seconds'].map(id=>document.getElementById(id));
 function tick(){
   const a=remaining(),cd=document.getElementById('countdown'),msg=document.getElementById('new-year-message');
   if(a.done){cd.hidden=true;msg.hidden=false;document.getElementById('counter-label').textContent='Полночь наступила';}
   else{cd.hidden=false;msg.hidden=true;[a.d,a.h,a.m,a.s].forEach((v,i)=>nodes[i].textContent=pad(v));}
 }
 tick();setInterval(tick,250);
 // 2.5D animation over the actual 3D render. Masks keep snow BEHIND the window and tree.
 const view=document.getElementById('view'),scene=document.getElementById('scene'),canvas=document.getElementById('weather');
 const motion=document.getElementById('motion'),full=document.getElementById('fullscreen'),leave=document.getElementById('leave-fullscreen');
 const ctx=canvas.getContext('2d',{alpha:true});
 const REF_W=880,REF_H=550;
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let paused=reduce.matches,raf=0,stamp=0,elapsed=0,box={x:0,y:0,w:1,h:1},deviceScale=1;
 const rng=(min,max)=>min+Math.random()*(max-min);
 const particles=Array.from({length:118},()=>({x:rng(580,820),y:rng(81,293),r:rng(.25,1.35),speed:rng(15,48),drift:rng(-9,6),phase:rng(0,Math.PI*2),alpha:rng(.15,.62)}));
 const windows=[[590,80,150,207],[753,80,65,58],[753,147,65,140]];
 const treeMask=[[674,99],[707,99],[701,125],[715,166],[731,204],[746,237],[765,263],[780,290],[568,292],[596,270],[618,244],[644,211],[656,175],[672,138]];
 const windowPath=()=>{const p=new Path2D();windows.forEach(r=>p.rect(...r));return p};
 const excludePath=()=>{const p=new Path2D();p.rect(0,0,REF_W,REF_H);p.moveTo(...treeMask[0]);treeMask.slice(1).forEach(pt=>p.lineTo(...pt));p.closePath();p.rect(770,249,29,39);return p};
 const garland=[
 [10,85,'#ffe9a8'],[33,88,'#77c5fe'],[59,92,'#ff7461'],[84,92,'#ffce87'],[104,86,'#75e4c8'],
 [127,84,'#f8e5a7'],[146,82,'#77bfff'],[169,87,'#ff7166'],[187,92,'#ffd895'],[209,95,'#76eaa7'],
 [234,94,'#e5e5a6'],[255,92,'#94d4ff'],[279,91,'#ff7063'],[302,86,'#ffe7a4'],
 [461,90,'#eed0a3'],[480,85,'#76cbf8'],
 [676,190,'#ffb25e'],[713,196,'#ffc970'],[730,204,'#92d7ff'],[646,252,'#ffbd79'],[669,245,'#e3f793'],
 [721,252,'#82dbff'],[742,270,'#ff715e'],[630,288,'#ffd38f'],[695,284,'#ff9369'],[750,299,'#a4e7ef'],
 [620,352,'#f9eda8'],[655,345,'#87d8fe'],[707,337,'#f7aa78'],[754,341,'#74dbb0'],
 [627,394,'#ffac80'],[675,391,'#9bdbff'],[717,387,'#ffdc90'],[751,380,'#f38b6c']
 ];
 function resize(){
  const r=view.getBoundingClientRect();const aspect=REF_W/REF_H,w=Math.min(r.width,r.height*aspect),h=w/aspect;
  box={x:(r.width-w)/2,y:(r.height-h)/2,w,h};deviceScale=Math.min(window.devicePixelRatio||1,2);
  canvas.width=Math.max(1,Math.round(r.width*deviceScale));canvas.height=Math.max(1,Math.round(r.height*deviceScale));
  if(paused){ctx?.clearRect(0,0,canvas.width,canvas.height);}else if(!raf)raf=requestAnimationFrame(draw);
 }
 function draw(t){
  raf=0;if(!ctx||paused||document.hidden)return;
  const dt=stamp?Math.min((t-stamp)/1000,.05):0;stamp=t;elapsed+=dt;
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.setTransform(box.w/REF_W*deviceScale,0,0,box.h/REF_H*deviceScale,box.x*deviceScale,box.y*deviceScale);
  ctx.save();ctx.clip(windowPath());ctx.clip(excludePath(),'evenodd');
  for(const p of particles){
   p.y+=p.speed*dt;p.x+=(p.drift+Math.sin(elapsed*.9+p.phase)*5)*dt;
   if(p.y>295){p.y=79;p.x=rng(580,821)}if(p.x<575)p.x=823;if(p.x>825)p.x=578;
   ctx.beginPath();ctx.fillStyle='rgba(231,241,255,'+p.alpha+')';ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();
  // Small light blooms pinned to rendered bulbs, not floating over the room.
  ctx.globalCompositeOperation='screen';
  garland.forEach(([x,y,color],i)=>{
    const pulse=.5+.5*Math.sin(elapsed*(.46+(i%5)*.11)+i*2.7),intensity=.13+.33*pulse;
    const g=ctx.createRadialGradient(x,y,.2,x,y,4.8+1.4*pulse);
    g.addColorStop(0,color);g.addColorStop(.24,color+'88');g.addColorStop(1,color+'00');
    ctx.globalAlpha=intensity;ctx.fillStyle=g;ctx.fillRect(x-7,y-7,14,14);
  });
  // Muted CRT sweep over the real screen area.
  ctx.save();ctx.globalAlpha=.065;ctx.beginPath();ctx.roundRect(191,176,112,91,5);ctx.clip();
  const sy=178+(elapsed*24)%90;let scan=ctx.createLinearGradient(0,sy-2,0,sy+7);scan.addColorStop(0,'transparent');scan.addColorStop(.35,'#c7e9ff');scan.addColorStop(1,'transparent');ctx.fillStyle=scan;ctx.fillRect(191,sy-2,112,9);ctx.restore();
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';raf=requestAnimationFrame(draw);
 }
 function setPaused(value){
   paused=value;motion.setAttribute('aria-pressed',String(paused));motion.setAttribute('aria-label',paused?'Возобновить анимацию':'Поставить анимацию на паузу');
   motion.querySelector('span').textContent=paused?'Оживить':'Пауза';
   motion.querySelector('svg').innerHTML=paused?'<path d="M8 5l12 7-12 7V5z" fill="currentColor"/>':'<path d="M9 5v14M15 5v14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
   if(paused){cancelAnimationFrame(raf);raf=0;ctx?.clearRect(0,0,canvas.width,canvas.height);}else if(!document.hidden){stamp=0;if(!raf)raf=requestAnimationFrame(draw);}
 }
 motion.addEventListener('click',()=>setPaused(!paused));
 reduce.addEventListener?.('change',e=>setPaused(e.matches));
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else if(!paused){stamp=0;raf=requestAnimationFrame(draw);}});
 const toggleFallback=()=>{view.classList.toggle('is-immersive');document.body.classList.toggle('immersed',view.classList.contains('is-immersive'));resize();if(view.classList.contains('is-immersive'))leave.focus();else full.focus()};
 full.addEventListener('click',async()=>{if(view.requestFullscreen){try{await view.requestFullscreen();resize();leave.focus();return;}catch(_){} }toggleFallback();});
 leave.addEventListener('click',async()=>{if(document.fullscreenElement){await document.exitFullscreen();resize();full.focus();}else if(view.classList.contains('is-immersive'))toggleFallback();});
 document.addEventListener('fullscreenchange',()=>{resize();if(!document.fullscreenElement)full.focus();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&view.classList.contains('is-immersive'))toggleFallback();});
 scene.addEventListener('load',resize);new ResizeObserver(resize).observe(view);
 setPaused(paused);resize();
})();
