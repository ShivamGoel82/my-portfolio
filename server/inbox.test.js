import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inbox} from './inbox.js';
const env={INBOX_KEY:'test-only',INBOX_EMAIL:'owner@example.org',INBOX_ORIGIN:'https://example.org',AUTH_BASE:'https://auth.example.org',AUTH_COOKIE_SECRET:'test'};
test('only verified owner with Google can query the inbox',async()=>{
 let reads=0;
 const db={query:async()=>{reads++;return {rows:[{email:'contact@example.org',sender:'<script>',message:'<img src=x>',received_at:new Date()}]}}};
 for(const [email,verified,provider,status] of [['other@example.org',true,'google',403],[env.INBOX_EMAIL,false,'google',403],[env.INBOX_EMAIL,true,'credential',403],[env.INBOX_EMAIL,true,'google',200]]){
 const check=async(a,b,path)=>Response.json(path==='get-session'?{user:{id:'u',email,emailVerified:verified},session:{userId:'u'}}:[{providerId:provider,userId:'u'}]);
 const res={setHeader(){},writeHead(s){this.status=s},end(s){this.html=s}};
 const req={method:'GET',url:'/test-only',headers:{cookie:'__Secure-neon-auth.session_token=fake'}};
 assert.equal(await inbox({...req,url:'/admin'},res,db,env,check),false);
 await inbox({...req,headers:{}},res,db,env,check);
 assert.match(res.html,/Continue with Google/);
 await inbox(req,res,db,env,check);
 assert.equal(res.status,status);
 assert.equal(res.html.includes('contact@example.org'),status===200);
 assert.ok(!res.html.includes('<img'));
 if(status===200)assert.match(res.html,/Reply in Gmail/);
 }
 assert.equal(reads,1);
});
