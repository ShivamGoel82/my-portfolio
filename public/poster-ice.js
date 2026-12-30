const $=(q,root=document)=>root.querySelector(q), all=q=>[...document.querySelectorAll(q)];
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const stationary=()=>reduced.matches||document.documentElement.classList.contains('paused');
const menu=$('.menu'),nav=$('nav');
function toggle(on){
 nav.classList.toggle('shown',on);
 menu.setAttribute('aria-expanded',String(on));
 menu.textContent=on?'Close':'Menu';
}
menu.onclick=()=>toggle(!nav.classList.contains('shown'));
document.addEventListener('click',e=>{if(!menu.contains(e.target))toggle(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('shown')){toggle(false);menu.focus()}});
$('header').addEventListener('focusout',e=>{if(e.relatedTarget&&!$('header').contains(e.relatedTarget))toggle(false)});
const links=all('nav a'), header=$('header');
matchMedia('(max-width:970px)').addEventListener('change',()=>toggle(false));
function highlight(){
 header.classList.toggle('scrolled',scrollY>12);
 const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-2;
 const current=atEnd?links.at(-1):links.filter(x=>$(x.hash).getBoundingClientRect().top<innerHeight*.38).pop();
 for(const a of links)if(a===current)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
}
window.addEventListener('scroll',highlight,{passive:true});highlight();
// Keep the lanyard anchored at the top. Pointer displacement sets the
// pendulum angle, while vertical pull extends only the hanging strap.
let idle;
const rig=$('.rig'),badge=$('.badge'),stage=$('.stage');
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
let grab,raf=0,last=0,dragged=false;
let angle=0,velocity=0,pull=0,speed=0,tiltX=0,tiltY=0;
function paint(){
 rig.style.setProperty('--swing',angle+'deg');
 rig.style.setProperty('--pull',pull+'px');
 badge.style.transform='rotateX('+tiltX+'deg) rotateY('+tiltY+'deg)';
}
function settle(now){
 const dt=clamp((now-last)/1000,0.001,.024);
 last=now;
 velocity+=(-63*angle-6.6*velocity)*dt;
 speed+=(-155*pull-13*speed)*dt;
 angle+=velocity*dt;pull+=speed*dt;
 tiltX*=Math.exp(-12*dt);tiltY*=Math.exp(-12*dt);
 if(Math.abs(angle)+Math.abs(velocity)+Math.abs(speed)+Math.abs(pull)+Math.abs(tiltX)+Math.abs(tiltY)<.04 || stationary()){
  resetRig();return;
 }
 paint();raf=requestAnimationFrame(settle);
}
function resetRig(){
 cancelAnimationFrame(raf);
 grab=null;raf=angle=velocity=pull=speed=tiltX=tiltY=0;
 rig.classList.remove('held','lit');
 paint();
}
function release(){
 if(!grab)return;
 if(dragged&&!stationary()){
  navigator.vibrate?.(10);
  velocity=clamp(velocity,-72,72);
  if(pull>4)speed=Math.min(speed,0);
 }
 grab=null;rig.classList.remove('held','lit');
 last=performance.now();raf=requestAnimationFrame(settle);
}
function illuminate(e){
 const r=stage.getBoundingClientRect();
 const x=clamp((e.clientX-r.left)/r.width,0,1),y=clamp((e.clientY-r.top)/r.height,0,1);
 tiltX=(.5-y)*12;tiltY=(x-.5)*17;
 badge.style.setProperty('--shine',x*100+'%');
 badge.style.setProperty('--light',y*100+'%');
 rig.classList.add('lit');
}
rig.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return;
 dragged=false;
 if(stationary())return;
 cancelAnimationFrame(raf);
 grab={x:e.clientX,y:e.clientY,angle,pull,id:e.pointerId,t:e.timeStamp};
 velocity=speed=0;
 rig.classList.add('held');
 illuminate(e);paint();
};
rig.onpointermove=e=>{
 if(stationary()||!e.isPrimary)return;
 if(!grab){
  if(e.pointerType==='mouse'&&!e.buttons){illuminate(e);paint()}
  return;
 }
 if(grab.id!==e.pointerId)return;
 const dx=e.clientX-grab.x,dy=e.clientY-grab.y;
 if(!dragged&&Math.hypot(dx,dy)<6)return;
 if(!dragged){rig.setPointerCapture(e.pointerId);dragged=true}
 const width=rig.offsetWidth;
 const max=matchMedia('(max-width:760px)').matches?13:23;
 const next=clamp(grab.angle-dx*48/width,-max,max);
 const stretch=clamp(grab.pull+dy*.52,-width*.05,width*.205);
 const dt=Math.max(.008,(e.timeStamp-grab.t)/1000);
 velocity=.55*velocity+.45*(next-angle)/dt;
 speed=clamp((stretch-pull)/dt,-250,250);
 grab.t=e.timeStamp;
 angle=next;pull=stretch;
 illuminate(e);paint();
};
rig.onpointerleave=()=>{
 if(grab||stationary())return;
 rig.classList.remove('lit');
 tiltX=tiltY=0;paint();
};
for(const name of ['pointerup','pointercancel','lostpointercapture']){
 window.addEventListener(name,e=>{if(grab?.id===e.pointerId)release()});
}
window.addEventListener('blur',resetRig);
// Use device tilt only when the browser already supplies readings.
// Direct touch always takes priority. No permission prompt or sensor storage.
if(navigator.maxTouchPoints && 'DeviceOrientationEvent' in window){
 let baseline=null;
 window.addEventListener('deviceorientation',e=>{
  if(stationary()||grab||raf||document.hidden||$('.hero').classList.contains('offstage')){
   baseline=null;
   return;
  }
  if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;
  baseline??={beta:e.beta,gamma:e.gamma};
  const x=clamp((e.gamma-baseline.gamma)/30,-1,1);
  const y=clamp((e.beta-baseline.beta)/30,-1,1);
  tiltY+=(x*7-tiltY)*.18;
  tiltX+=(-y*5-tiltX)*.18;
  badge.style.setProperty('--shine',(50+tiltY*6)+'%');
  badge.style.setProperty('--light',(50-tiltX*8)+'%');
  rig.classList.toggle('lit',Math.abs(tiltX)+Math.abs(tiltY)>1);
  paint();
 },{passive:true});
}
rig.addEventListener('click',e=>{
 if(dragged&&e.detail!==0){e.preventDefault();e.stopImmediatePropagation()}
},true);
function filterProjects(type){
 for(const chip of all('[data-filter]'))chip.setAttribute('aria-pressed',String(chip.dataset.filter===type));
 for(const card of all('.card'))card.hidden=type!=='all'&&card.dataset.type!==type;
}
for(const chip of all('[data-filter]'))chip.onclick=()=>filterProjects(chip.dataset.filter);
$('.role').onclick=()=>filterProjects('full');
for(const link of all('[data-all]'))link.onclick=()=>filterProjects('all');
const milestones=all('.timeline li');
function timeline(){
 const threshold=innerHeight*.8;
 for(const item of milestones)item.classList.toggle('reached',stationary()||item.getBoundingClientRect().top+35<=threshold);
}
window.addEventListener('scroll',timeline,{passive:true});
window.addEventListener('resize',timeline);
timeline();
const dialog=$('dialog');
for(const button of all('[data-project]')){
 const template=document.getElementById(button.dataset.project);
 button.onclick=()=>{
  const content=template.content.cloneNode(true);
  $('.dialogbody').replaceChildren(content);
  dialog.showModal();
  dialog.scrollTop=0;
 };
}
dialog.addEventListener('close',()=>$('.dialogbody').replaceChildren());
$('.close').onclick=()=>dialog.close();
dialog.onclick=e=>{
 if(e.target===dialog){
   const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
 }
};
const pause=$('#pause');
pause.hidden=reduced.matches;
reduced.onchange=()=>{pause.hidden=reduced.matches;resetRig();timeline();if(stationary())stopSort()};
pause.onclick=()=>{
 const stopped=document.documentElement.classList.toggle('paused');
 pause.setAttribute('aria-pressed',String(stopped));
 pause.textContent=stopped?'Resume motion':'Pause motion';
 if(stopped){stopSort();resetRig()}timeline();
};
function countUp(){
 for(const value of all('[data-count]')){
   const end=Number(value.dataset.count);
   const t0=performance.now();
   function tick(now){
     const k=stationary()?1:Math.min(1,Math.max(0,(now-t0)/1100));
     value.textContent=Math.round(end*(1-(1-k)**3));
     if(k<1)requestAnimationFrame(tick);
   }
   requestAnimationFrame(tick);
 }
}
if('IntersectionObserver' in window){
 const io=new IntersectionObserver(entries=>{
  for(const item of entries){
   if(item.target===$('.hero')){item.target.classList.toggle('offstage',!item.isIntersecting);continue}
   if(!item.isIntersecting)continue;
   item.target.classList.remove('waiting');
   if(item.target===$('.record'))countUp();
   io.unobserve(item.target);
  }
 });
 io.observe($('.hero'));
 for(const el of all('.heading,.record,.card,.tools article,.block>h2,.contactcols>div')){
  if(el.getBoundingClientRect().top>=innerHeight)el.classList.add('reveal','waiting');
  io.observe(el);
 }
}

// Store each comparison and swap independently so a single step has a precise meaning.
const bars=$('.bars'),play=$('#play'),step=$('#step'),notes=$('.sortnote');
const descriptions={bubble:'Compare neighbours and move the larger value right.',selection:'Find the smallest remaining value and put it in the next slot.',insertion:'Move each value left until it fits the sorted prefix.'};
let original=[6,3,8,2,7,4,1,5],algo='bubble',historyList=[],position=0,timer=null;
function buildStates(){
 const arr=original.slice();
 let comparisons=0,swaps=0;
 historyList=[];
 function save(a=-1,b=-1){historyList.push({values:arr.slice(),comparisons,swaps,a,b})}
 function compare(a,b){comparisons++;save(a,b);return arr[a]>arr[b]}
 function swap(a,b){[arr[a],arr[b]]=[arr[b],arr[a]];swaps++;save(a,b)}
 save();
 if(algo==='bubble'){
   for(let i=arr.length-1;i>0;i--){
    let changed=false;
    for(let j=0;j<i;j++)if(compare(j,j+1)){swap(j,j+1);changed=true}
    if(!changed)break;
   }
 }else if(algo==='selection'){
   for(let i=0;i<arr.length-1;i++){
     let low=i;
     for(let j=i+1;j<arr.length;j++)if(compare(low,j))low=j;
     if(low!==i)swap(i,low);
   }
 }else{
   for(let i=1;i<arr.length;i++){
    for(let j=i;j>0&&compare(j-1,j);j--)swap(j,j-1);
   }
 }
 save();
}
for(const n of original)bars.append(document.createElement('span'));
function stopSort(){clearInterval(timer);timer=null;play.textContent=position===historyList.length-1?'Replay':'Run sort'}
function draw(){
 const state=historyList[position],done=position===historyList.length-1;
 state.values.forEach((n,i)=>{
  const bar=bars.children[i];
  bar.style.height=(14+n*10.6)+'%';
  bar.textContent=n;
  bar.className=done?'done':i===state.a||i===state.b?'checked':'';
 });
 bars.setAttribute('aria-label','Array '+state.values.join(', '));
 $('#comp').textContent=state.comparisons;$('#swaps').textContent=state.swaps;
 step.disabled=done;
 if(done)stopSort();
 const note=done?'Sorted in '+state.comparisons+' comparisons and '+state.swaps+' swaps.':descriptions[algo];
 if(notes.textContent!==note) notes.textContent=note;
}
function initialize(){position=0;buildStates();stopSort();draw()}
function advance(){if(position<historyList.length-1)position++;draw()}
play.onclick=()=>{
 if(timer){stopSort();return}
 if(position===historyList.length-1)position=0;
 draw();play.textContent='Pause';
 timer=setInterval(advance,stationary()?480:255);
};
step.onclick=()=>{stopSort();advance()};
$('#shuffleBtn').onclick=()=>{
 for(let i=original.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));
   [original[i],original[j]]=[original[j],original[i]];
 }
 initialize();
};
all('[data-algo]').forEach(button=>button.onclick=()=>{
 algo=button.dataset.algo;
 for(const b of all('[data-algo]'))b.setAttribute('aria-pressed',String(b===button));
 initialize();
});
initialize();
$('.playground').addEventListener('toggle',e=>{if(!e.currentTarget.open)stopSort()});
const address=$('.address a').textContent;
$('#copyemail').onclick=async()=>{
 try{await navigator.clipboard.writeText(address);$('#copied').textContent='Email copied'}
 catch{
   const selection=getSelection(),range=document.createRange();range.selectNodeContents($('.address a'));
   selection.removeAllRanges();selection.addRange(range);
   $('#copied').textContent=document.execCommand('copy')?'Email copied':'Select and copy my email';
 }
 clearTimeout(idle);idle=setTimeout(()=>$('#copied').textContent='',2800);
};
