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
// The turntable uses 72 views of the same Cycles model. Prioritize the
// requested angle, then fill in the gaps between the coarser views.
const stage=$('.stage'), control=$('.machine'), image=$('.model');
let frame=0,visible=0,start=null,idle=0,animated=false,animationId;
let is3D=false;
const count=72,wrap=n=>(Math.round(n)%count+count)%count;
const cache=new Map([[0,image.src]]),pending=new Set();
const distance=(a,b)=>Math.min(wrap(a-b),wrap(b-a));
function showBest(){
  let best=visible;
  for(const n of cache.keys())if(distance(frame,n)<distance(frame,best))best=n;
  if(best!==visible){image.src=cache.get(best); visible=best}
}
function load(n){
  if(cache.has(n)||pending.has(n))return;
  pending.add(n);
  const pic=new Image();
  pic.onload=()=>{pending.delete(n);cache.set(n,pic.src);showBest();fill()};
  pic.onerror=()=>{pending.delete(n);fill()};
  pic.src='spin/'+String(n).padStart(2,'0')+'.webp';
}
let queue=[];
function fill(){
  while(pending.size<5 && queue.length && is3D)load(queue.shift());
}
function prepare(){
  if(!animated){
    animated=true;
    for(const step of [6,3,1])for(let i=step;i<=36;i+=step)queue.push(wrap(-i),wrap(i));
    queue=[...new Set(queue)];
  }
  fill();
}
function setFrame(n){
  frame=wrap(n);
  control.setAttribute('aria-valuenow',frame*5);
  control.setAttribute('aria-valuetext',frame*5+' degrees');
  load(frame);showBest();
  stage.classList.toggle('moving',frame!==0||!!start);
}
function rotateBy(delta){
  cancelAnimationFrame(animationId);
  if(stationary()){setFrame(frame+delta);return}
  const first=frame, then=performance.now();
  function tick(t){
    const f=Math.min(1,(t-then)/Math.max(270,Math.abs(delta)*14));
    setFrame(first+delta*(1-Math.pow(1-f,3)));
    if(f<1)animationId=requestAnimationFrame(tick);
  }
  animationId=requestAnimationFrame(tick);
}
control.addEventListener('pointerenter',()=>{if(is3D) prepare()});
control.addEventListener('pointerdown',e=>{
  if(!is3D||!e.isPrimary||e.button!==0)return;
  cancelAnimationFrame(animationId);prepare();control.setPointerCapture(e.pointerId);
  start={x:e.clientX,frame,id:e.pointerId,dragged:false};
});
control.addEventListener('pointermove',e=>{
  if(!start||start.id!==e.pointerId)return;
  const dx=e.clientX-start.x;
  if(Math.abs(dx)>4) start.dragged=true;
  if(start.dragged)setFrame(start.frame-dx/control.clientWidth*65);
});
function finish(e){
  if(!start||start.id!==e.pointerId)return;
  const wasDrag=start.dragged;
  start=null;
  if(!wasDrag && e.type==='pointerup') rotateBy(frame===0?-12:frame>36?72-frame:-frame);
  else setFrame(frame);
}
control.addEventListener('pointerup',finish);
control.addEventListener('pointercancel',finish);
control.addEventListener('lostpointercapture',finish);
control.addEventListener('keydown',e=>{
 if(!is3D)return;
 const keys={ArrowRight:-1,ArrowLeft:1,ArrowUp:1,ArrowDown:-1,Home:-frame,End:71-frame,' ':12,Enter:12};
 if(Object.hasOwn(keys,e.key)){
  e.preventDefault();prepare();cancelAnimationFrame(animationId);setFrame(frame+keys[e.key]);
 }
});

// Flip the ID card while keeping the lanyard fixed to its top edge.
const front=$('.front'),back=$('.back'),returnButton=$('.return');
function flip(toComputer){
 is3D=toComputer;
 cancelAnimationFrame(animationId);start=null;
 document.documentElement.dataset.mode=toComputer?'3':'2';
 front.inert=toComputer;back.inert=!toComputer;
 if(toComputer){setFrame(0);prepare();control.focus({preventScroll:true})}
 else front.focus({preventScroll:true});
}
front.onclick=()=>flip(true);
returnButton.onclick=()=>flip(false);
back.addEventListener('keydown',e=>{if(e.key==='Escape')flip(false)});
const dialog=$('dialog');
all('.project').forEach(button=>button.onclick=()=>{
  $('.dialogbody').replaceChildren($('#'+button.dataset.project).content.cloneNode(true));
  dialog.showModal();dialog.scrollTop=0;
});
$('.close').onclick=()=>dialog.close();
dialog.onclick=e=>{
 if(e.target===dialog){
   const r=dialog.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
 }
};
const pause=$('#pause');
pause.hidden=reduced.matches;
reduced.onchange=()=>{pause.hidden=reduced.matches};
pause.onclick=()=>{
 const stopped=document.documentElement.classList.toggle('paused');
 pause.setAttribute('aria-pressed',String(stopped));
 pause.textContent=stopped?'Resume motion':'Pause motion';
 if(stopped)stopSort();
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
 for(const el of all('.heading,.record,.card,.tools article,.block>h2,#about li,.contactcols>div')){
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
