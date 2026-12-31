import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
const script=await readFile(new URL('../public/contact.js',import.meta.url),'utf8');
function page(){
  const fields=[{value:'Jo'},{value:'jo@example.org'},{value:'Hello'}];
  const email={href:'mailto:owner@example.org',textContent:'owner@example.org'};
  const submit={disabled:true},events={},requests=[];
  const status={dataset:{},append(...nodes){this.link=nodes[1]}};
  const form={
    querySelector:s=>s.includes('submit')?submit:status,
    querySelectorAll:()=>fields,
    addEventListener:(event,func)=>events[event]=func,
    reset:()=>fields.forEach(el=>el.value='')
  };
  let timer,delay;
  vm.runInNewContext(script,{
    document:{querySelector:s=>s.includes('compose')?form:email,createElement:()=>({})},
    crypto:{randomUUID},AbortController,JSON,
    FormData:class { *[Symbol.iterator](){yield* ['sender','email','message'].map((k,i)=>[k,fields[i].value]);}},
    setTimeout:(cb,ms)=>{timer=cb;delay=ms;return 1},clearTimeout:()=>{timer=null},
    fetch:(url,options)=>new Promise((resolve,reject)=>{
      requests.push({url,...options,data:JSON.parse(options.body),respond:(status,ok)=>resolve(Response.json({ok},{status}))});
      options.signal.addEventListener('abort',()=>reject(Error('timeout')));
    })
  });
  return {send:()=>events.submit({preventDefault(){}}),timeout:()=>{assert.equal(delay,15000);timer()},
    status,submit,fields,requests,email};
}
test('one same-origin request, timeout retains input and retry reuses ID',async()=>{
  const p=page(),flight=p.send();
  assert.ok(p.submit.disabled);assert.ok(p.fields.every(f=>f.readOnly));
  await p.send();assert.equal(p.requests.length,1);
  const r=p.requests[0];assert.equal(r.url,'/api/contact');assert.equal(r.mode,'same-origin');
  p.timeout();await flight;
  assert.ok(!p.submit.disabled);assert.equal(p.status.dataset.kind,'error');
  assert.equal(p.status.link.href,p.email.href);assert.equal(p.fields[2].value,'Hello');
  const retry=p.send();assert.equal(p.requests[1].data.id,r.data.id);
  p.requests[1].respond(200,true);await retry;
  assert.equal(p.status.dataset.kind,'success');assert.equal(p.fields[2].value,'');
});
test('HTTP errors and missing acknowledgements retain text, edits get a new ID',async()=>{
  const p=page();
  for(const code of [503,400,429,200]){
    const sending=p.send();p.requests.at(-1).respond(code,false);await sending;
    assert.equal(p.status.dataset.kind,'error');assert.equal(p.fields[2].value,'Hello');
    assert.ok(!p.submit.disabled);assert.equal(p.status.link.href,p.email.href);
  }
  p.fields[2].value='Different';
  const sending=p.send();assert.notEqual(p.requests.at(-1).data.id,p.requests[0].data.id);
  p.requests.at(-1).respond(201,true);await sending;assert.equal(p.status.dataset.kind,'success');
});
