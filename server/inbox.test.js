import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inbox} from './inbox.js';
import {Readable} from 'node:stream';
const origin='https://example.org', clientId='123456-test.apps.googleusercontent.com';
const env={INBOX_KEY:'test-only',INBOX_EMAIL:'owner@example.org',INBOX_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId};
const root='/test-only',login='/auth/google';
async function request(url,cookie='',claims,from=origin,options=env){
 const req=Readable.from([Buffer.from('{"credential":"fake-token"}')]);
 req.url=url;
 req.method=claims?'POST':'GET';
 req.headers={cookie,origin:from,'content-type':'application/json'};
 const res={setHeader(k,v){this[k]=v},writeHead(s,h){this.status=s;this.location=h?.Location},end(s){this.body=s}};
 const db={query:async()=>{res.read=true;return {rows:[{sender:'<script>',email:'qa@example.org',message:'<img src=x>',received_at:new Date()}]}}};
 const check=claims==='real'?undefined:async()=>claims;
 res.handled=await inbox(req,res,db,options,check);
 return res;
}
test('no secret route or messages on unauthenticated requests',async()=>{
 for(const path of ['/admin',login,'/api/enquiries',root+'/login']){
   assert.equal((await request(path)).handled,false);
 }
 const off=await request(root,'',null,origin,{...env,GOOGLE_CLIENT_ID:''});
 assert.equal(off.status,503);
 assert.ok(!off.read);
 const fake=await request(root,'__Host-inbox=fake');
 assert.equal(fake.location,login);
 assert.ok(!fake.read);
});
test('Google callback, owner authorization, replay protection and logout',async()=>{
 const start=await request(root);
 const cookie=start['Set-Cookie'].split(';')[0];
 assert.match(start['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);
 const page=await request(login,cookie);
 assert.equal(page['Referrer-Policy'],'strict-origin-when-cross-origin');
 assert.match(page.body,/accounts.google.com\/gsi\/client/);
 assert.ok(!page.body.includes(root));
 const nonce=page.body.match(/nonce:"([\w-]+)"/)[1];
 const valid={iss:'https://accounts.google.com',exp:Date.now()/1000+600,sub:'123',aud:clientId,email:env.INBOX_EMAIL,email_verified:true,nonce};
 for(const patch of [{email:'other@example.org'},{email_verified:false},{aud:'other'},{nonce:'bad'},{iss:'fake'},{exp:0},{sub:null}]){
   const denied=await request(login,cookie,{...valid,...patch});
   assert.equal(denied.status,403);
   assert.ok(!denied.read);
 }
 assert.equal((await request(login,cookie,valid,'https://other.example')).status,403);
 assert.equal((await request(login,cookie,'real')).status,403);
 const auth=await request(login,cookie,valid);
 assert.equal(auth.status,204);
 const sid=auth['Set-Cookie'][1].split(';')[0];
 assert.equal((await request(login,cookie,valid)).handled,false);
 assert.equal((await request(login,sid)).location,root);
 const inboxPage=await request(root,sid);
 assert.equal(inboxPage.status,200);
 assert.ok(inboxPage.read);
 assert.match(inboxPage.body,/Reply in Gmail/);
 assert.ok(!inboxPage.body.includes('<img'));
 await request(root+'/logout',sid,{});
 assert.ok(!(await request(root,sid)).read);
});
