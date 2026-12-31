import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {handler} from '../lib/handler.js';
import {validate} from '../lib/contact.js';
import {originFor} from '../lib/http.js';
const site='https://example.org';
const env={SITE_ORIGIN:site,INBOX_EMAIL:'admin@example.org',INBOX_KEY:randomBytes(32).toString('hex'),
  GOOGLE_CLIENT_ID:'123456-test.apps.googleusercontent.com'};
const entry='/api/'+env.INBOX_KEY.slice(0,16), google='/api/auth/google';
const sample=()=>({id:randomUUID(),sender:'Jo',email:'jo@example.org',message:'Hello नमस्ते'});
function req(path,body,headers={},method=body===undefined?'GET':'POST',host=site){
  return new Request(host+path,{method,headers:{origin:host,'content-type':'application/json',...headers},
    body:typeof body==='string'?body:JSON.stringify(body)});
}
const contact=(body,headers)=>req('/api/contact',body,headers);
test('origins are exact and scoped to the deployment',async()=>{
  const preview={...env,VERCEL_ENV:'preview',VERCEL_URL:'build.vercel.app',VERCEL_BRANCH_URL:'branch.vercel.app'};
  for(const url of ['https://build.vercel.app','https://branch.vercel.app']){
    assert.equal(originFor(new Request(url),preview),url);
    assert.equal(originFor(new Request(url),env),null);
  }
  for(const url of [site,'https://build.vercel.app.other.net','https://other.vercel.app','http://build.vercel.app'])
    assert.equal(originFor(new Request(url),preview),null);
  assert.equal((await handler(preview)(contact(sample()))).status,403);
});
test('validation, body limits and preflights fail closed before touching the database',async()=>{
  let calls=0;
  const run=handler(env,()=>{calls++;throw Error()});
  for(const patch of [{company:'trap'},{message:'   '},{message:2},{sender:'A\nB'},{id:'abc'},{email:'@bad'},{sender:'x'.repeat(81)},{message:'x'.repeat(1001)},{message:'\0'}])
    assert.equal(validate({...sample(),...patch}),undefined);
  assert.equal((await run(contact('x'.repeat(8193)))).status,413);
  assert.equal((await run(contact('{'))).status,400);
  assert.equal((await run(contact(sample(),{origin:'null'}))).status,403);
  assert.equal((await run(contact(sample(),{'content-type':'text/plain'}))).status,415);
  const pre=await run(req('/api/contact',undefined,{},'OPTIONS'));
  assert.equal(pre.status,204);
  assert.equal(pre.headers.get('access-control-allow-origin'),site);
  assert.equal((await run(req('/api/contact'))).status,405);
  for(const path of [google,'/api/admin','/api/inbox','/api/messages','/api/logout'])
    assert.equal((await run(req(path))).status,404);
  const gate=await run(req(entry));
  assert.ok(!(await gate.text()).includes(env.INBOX_KEY.slice(16)));
  assert.equal((await run(req(entry,{key:'wrong'}))).status,404);
  assert.equal((await run(req(entry,{key:env.INBOX_KEY.slice(16)},{origin:'https://wrong.test'}))).status,403);
  assert.equal(calls,0);
});
test('a failed commit never acknowledges the message',async()=>{
  let rollback=false;
  const run=handler(env,()=>({connect:async()=>({release(){},async query(sql){
    if(sql==='COMMIT')throw Error('private driver data');
    if(sql==='ROLLBACK')rollback=true;
    return {rowCount:0,rows:[{per_sender:0,recent:0}]};
  }})}));
  const r=await run(contact(sample()));
  assert.equal(r.status,503);assert.deepEqual(await r.json(),{ok:false});assert.ok(rollback);
});

const url=process.env.TEST_DATABASE_URL;
async function setup(t){
  if(!['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname))throw Error('Use a disposable local database');
  const schema='test_'+randomUUID().replaceAll('-','');
  const admin=new pg.Client({connectionString:url});
  await admin.connect();
  await admin.query('CREATE SCHEMA '+schema);
  const pools=[1,2].map(()=>new pg.Pool({connectionString:url,options:'-c search_path='+schema}));
  t.after(async()=>{await Promise.all(pools.map(p=>p.end()));await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end()});
  const migration=await readFile(new URL('../migrations/001-functions.sql',import.meta.url),'utf8');
  for(const p of pools)await p.query(migration);
  return pools;
}
test('two instances share deduplication, both rate windows and health checks',{skip:!url},async t=>{
  const [db,other]=await setup(t);
  const a=handler(env,()=>db),b=handler(env,()=>other);
  for(const path of ['/api/ready','/api/healthz'])assert.equal((await a(req(path))).status,200);
  const data=sample();
  const codes=await Promise.all([a,b,a].map(async run=>(await run(contact(data))).status));
  assert.deepEqual(codes.sort(),[200,200,201]);
  assert.equal((await a(contact({...data,message:'changed'}))).status,409);
  for(let i=0;i<2;i++)assert.equal((await b(contact(sample()))).status,201);
  const limited=await a(contact({...sample(),email:'JO@EXAMPLE.ORG'}));
  assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'900');
  assert.equal((await b(contact(data))).status,200);
  await db.query("UPDATE portfolio_enquiries SET received_at=now()-interval '16 minutes'");
  assert.equal((await b(contact(sample()))).status,201);
  await db.query("INSERT INTO portfolio_enquiries SELECT gen_random_uuid(),'Jo','other@example.org','hi',now() FROM generate_series(1,29)");
  assert.equal((await a(contact(sample()))).status,429);
  await db.query("UPDATE portfolio_enquiries SET received_at=now()-interval '2 minutes' WHERE email='other@example.org'");
  assert.equal((await a(contact(sample()))).status,201);
});
test('cross-instance Google challenges, owner checks, single use, pagination, logout and expiry',{skip:!url},async t=>{
  const [db,other]=await setup(t);
  let claims;
  const a=handler(env,()=>db,async()=>claims),b=handler(env,()=>other,async()=>claims);
  const start=async()=>{
    const begin=await a(req(entry,{key:env.INBOX_KEY.slice(16)}));
    assert.equal(begin.status,204);
    assert.match(begin.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax; Max-Age=600/);
    const cookie=begin.headers.get('set-cookie').split(';')[0];
    const page=await b(req(google,undefined,{cookie}));
    assert.match(page.headers.get('content-security-policy'),/accounts.google.com/);
    const body=await page.text();
    assert.ok(!body.includes(entry));
    const nonce=body.match(/nonce:"([\w-]+)"/)[1];
    claims={iss:'https://accounts.google.com',sub:'owner',email:env.INBOX_EMAIL,email_verified:true,
      exp:Date.now()/1000+90,aud:env.GOOGLE_CLIENT_ID,nonce};
    return cookie;
  };
  const cookie=await start(),auth=()=>req(google,{credential:'mock'},{cookie});
  const valid=claims;
  for(const patch of [{iss:'other'},{sub:null},{email:'other@example.org'},{email_verified:false},{exp:0},{nonce:'bad'},{aud:'wrong'}]){
    claims={...valid,...patch};assert.equal((await a(auth())).status,403);
  }
  claims=valid;
  assert.equal((await b(req(google,{credential:'mock'},{cookie,origin:'https://other.test'}))).status,403);
  const results=await Promise.all([a(auth()),b(auth())]);
  assert.equal(results.filter(r=>r.status===204).length,1);
  assert.equal((await a(auth())).status,404);
  const session=r=>r.headers.getSetCookie().find(c=>c.startsWith('__Host-inbox=')).split(';')[0];
  const sid=session(results.find(r=>r.status===204));
  assert.equal((await b(req(google,undefined,{cookie:sid}))).headers.get('location'),entry);
  await db.query("INSERT INTO portfolio_enquiries SELECT gen_random_uuid(),'<script>','jo@example.org','<img>',now() FROM generate_series(1,26)");
  const inbox=await b(req(entry,undefined,{cookie:sid}));
  assert.match(inbox.headers.get('cache-control'),/no-store/);
  const body=await inbox.text();
  assert.equal(body.match(/<article>/g).length,25);assert.match(body,/Reply in Gmail/);
  assert.ok(!body.includes('<img>'));assert.match(body,/Older/);
  assert.match(await (await a(req(entry+'?page=2',undefined,{cookie:sid}))).text(),/Newer/);
  assert.equal((await a(req('/api/logout','',{cookie:sid}))).status,303);
  assert.ok(!(await (await b(req(entry,undefined,{cookie:sid}))).text()).includes('Reply in Gmail'));
  const fresh=await start();
  const expired=session(await a(req(google,{credential:'mock'},{cookie:fresh})));
  const waiting=await start();
  await db.query("UPDATE portfolio_access SET expires_at=now()-interval '2 minutes'");
  assert.equal((await b(req(google,{credential:'mock'},{cookie:waiting}))).status,404);
  assert.ok(!(await (await a(req(entry,undefined,{cookie:expired}))).text()).includes('Reply in Gmail'));
  await start();
  assert.equal((await db.query('SELECT 1 FROM portfolio_access')).rowCount,1);
});
