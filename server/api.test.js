import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {api,initialize,validate} from './api.js';

const origin='https://portfolio.example';
const sample=()=>({sender:"O'Neil",email:'test@example.org',message:'Website enquiry नमस्ते',id:randomUUID()});
const url=process.env.TEST_DATABASE_URL;
test('validation accepts Unicode and rejects malformed, trapped and oversize data',()=>{
  assert.equal(validate(sample())[3],sample().message);
  for(const bad of [{sender:' '},{email:'x@'},{message:'a'.repeat(1001)},{id:'x'},{message:42},{company:'bot'}]){
    assert.equal(validate({...sample(),...bad}),undefined);
  }
});

async function serve(t, db) {
  const server=api(db,origin);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  return (data=sample(),options={})=>fetch('http://127.0.0.1:'+server.address().port+(options.path||'/api/contact'),{
    method: options.method||'POST',headers:{origin:options.origin||origin,'content-type':options.type||'application/json'},
    body:options.method==='GET'?undefined:JSON.stringify(data)
  });
}
test('does not expose messages, accepts only allowed preflights and validated JSON',async t=>{
  const send=await serve(t,{});
  assert.equal((await send(null,{method:'GET'})).status,405);
  assert.equal((await send(null,{origin:'https://other.example'})).status,403);
  assert.equal((await send(null,{method:'OPTIONS'})).status,204);
  assert.equal((await send(null,{type:'text/plain'})).status,415);
  assert.equal((await send('a'.repeat(8500))).status,413);
  assert.equal((await send({})).status,400);
});
test('unavailable database gives a generic failure',async t=>{
  const send=await serve(t,{connect:async()=>{throw Error('private details')}});
  const response=await send();
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{ok:false});
});
test('Postgres storage, concurrent retries and per-email throttling',{skip:!url},async t=>{
  const schema='test_'+randomUUID().replaceAll('-','');
  const admin=new pg.Client({connectionString:url});
  await admin.connect();
  await admin.query('CREATE SCHEMA '+schema);
  const db=new pg.Pool({connectionString:url,options:'-c search_path='+schema});
  t.after(async()=>{await db.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end()});
  await initialize(db);await initialize(db);
  const send=await serve(t,db);
  assert.equal((await send(null,{path:'/healthz',method:'GET'})).status,200);
  const data=sample();
  const outcomes=await Promise.all([send(data),send(data),send(data)]);
  assert.deepEqual(outcomes.map(v=>v.status).sort(),[200,200,201]);
  const {rows}=await db.query('SELECT sender,email,message FROM portfolio_enquiries');
  assert.deepEqual(rows,[{sender:data.sender,email:data.email,message:data.message}]);
  const extra=await Promise.all([send(),send(),send({...sample(),email:'TEST@example.org'})]);
  assert.deepEqual(extra.map(v=>v.status).sort(),[201,201,429]);
  assert.equal((await send(data)).status,200);
});

test('legacy root points to the configured site without forwarding query strings',async t=>{
  const server=api({},origin);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base='http://127.0.0.1:'+server.address().port;
  for(const method of ['GET','HEAD']){
    const result=await fetch(base+'/?next=https://other.example',{method,redirect:'manual'});
    assert.equal(result.status,308);
    assert.equal(result.headers.get('location'),origin+'/');
    assert.equal(result.headers.get('referrer-policy'),'no-referrer');
  }
  assert.equal((await fetch(base+'/',{method:'POST',redirect:'manual'})).status,404);
});
