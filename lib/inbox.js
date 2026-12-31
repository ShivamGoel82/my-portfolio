import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {jsonBody,reply} from './http.js';

const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
const css=`
*{box-sizing:border-box}body{margin:0;background:#f2f6ff;color:#101c38;font:16px/1.55 system-ui,sans-serif}
main{max-width:840px;margin:auto;padding:6vh 5%}h1{font-size:clamp(32px,6vw,54px);letter-spacing:-.06em;line-height:1.05;margin:16px 0 26px}
header,nav,footer{display:flex;gap:12px;flex-wrap:wrap;align-items:center;justify-content:space-between}
b{overflow-wrap:anywhere}article,section{background:white;border:1px solid #d8e1f5;padding:clamp(18px,4vw,32px);border-radius:18px;margin:16px 0;overflow-wrap:anywhere}
section{margin:13vh auto;max-width:490px;border-top:6px solid #214cdc}
small,time{font-size:14px;color:#475675}p{white-space:pre-wrap;margin:22px 0}
a,button{display:inline-block;text-decoration:none;background:#153ec6;color:white;border:none;font:600 15px system-ui;padding:11px 18px;border-radius:24px;cursor:pointer}
nav button,nav a,footer a{background:#e1eaff;color:#16399e}a:hover,button:hover{background:#101c38;color:white}
article footer{border-top:1px solid #e6ebf4;padding-top:14px}form{margin:0}
`;
export function card(row,admin){
  const {sender,email,message,received_at}=row;
  const url=new URL('https://mail.google.com/mail/');
  url.search=new URLSearchParams({authuser:admin,view:'cm',fs:'1',to:email,su:'Re: Portfolio enquiry'});
  const safe=/^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
  return '<article><header><b>'+escape(sender)+'</b><time>'+date.format(received_at)+' IST</time></header><small>'+escape(email)+'</small><p>'+escape(message)+'</p><footer><small>'+(safe?'Review the draft before sending':'Check the address before replying')+'</small>'+(safe?'<a rel="noopener noreferrer" target="_blank" href="'+escape(url.href)+'">Reply in Gmail</a>':'')+'</footer></article>';
}

async function verify(credential,audience) {
  const {OAuth2Client}=await import('google-auth-library');
  const ticket=await new OAuth2Client(audience).verifyIdToken({idToken:credential,audience});
  return ticket.getPayload();
}

function googlePage(clientId,nonce,scriptNonce) {
  return `<section><small>Shivam Goel / Portfolio</small>
  <h1>Private inbox</h1>
  <p>Use the Google account linked to this portfolio.</p>
  <div id="google"></div><p role="status" id="status">Loading Google sign-in…</p></section>
  <script nonce="${scriptNonce}">
  const statusLine=document.getElementById('status');
  const delay=setTimeout(()=>statusLine.textContent='Google sign-in could not load. Check your connection and reload.',12000);
  async function finish({credential}) {
    statusLine.textContent='Verifying your account…';
    try {
      const response=await fetch('/api/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential})});
      if(response.ok) { location.replace('/api/auth/google'); return; }
      statusLine.textContent=response.status===403?'Access denied. Choose the approved Google account.':'Sign-in expired. Open your private link again.';
    } catch {statusLine.textContent='Could not reach the server. Try again.'}
  }
  function start() {
    google.accounts.id.initialize({client_id:${JSON.stringify(clientId)},nonce:${JSON.stringify(nonce)},callback:finish,ux_mode:'popup',auto_select:false});
    google.accounts.id.renderButton(document.getElementById('google'),{theme:'outline',size:'large',text:'continue_with',shape:'pill'});
    clearTimeout(delay);
    statusLine.textContent='';
  }
  </script><script src="https://accounts.google.com/gsi/client" async defer></script>
  <script nonce="${scriptNonce}">window.addEventListener('load',()=>{if(window.google?.accounts?.id) start()})</script>`;
}

const login='/api/auth/google';
const SID='__Host-inbox', FLOW='__Host-google-flow';
const random=()=>randomBytes(32).toString('base64url');
const digest=s=>createHash('sha256').update(s).digest('hex');
const cookie=(name,value,seconds)=>name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
const policy="default-src 'none'; style-src 'unsafe-inline' https://accounts.google.com/gsi/; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
function protect(headers=new Headers()){
  headers.set('Cache-Control','private, no-store');
  headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
  headers.set('X-Frame-Options','DENY');
  headers.set('X-Content-Type-Options','nosniff');
  headers.set('Referrer-Policy','no-referrer');
  headers.set('Content-Security-Policy',policy);
  return headers;
}
function html(body,nonce,google=false){
  const headers=protect();
  headers.set('Content-Type','text/html; charset=utf-8');
  if(nonce) {
    const gis='https://accounts.google.com/gsi/';
    const scripts=google?" "+gis+"client; frame-src "+gis+"; img-src data: https://accounts.google.com":'';
    headers.set('Content-Security-Policy',policy+"; script-src 'nonce-"+nonce+"'"+scripts+"; connect-src 'self'"+(google?" "+gis:''));
  }
  if(google){
    headers.set('Referrer-Policy','strict-origin-when-cross-origin');
    headers.set('Cross-Origin-Opener-Policy','same-origin-allow-popups');
  }
  return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portfolio inbox</title><style>'+css+'</style><main>'+body+'</main></html>',{headers});
}
function finish(location,cookies=[]){
  const headers=protect();
  for(const item of cookies) headers.append('Set-Cookie',item);
  if(location) headers.set('Location',location);
  return new Response(null,{status:location?303:204,headers});
}

// Only the non-secret routing prefix reaches request logs. Send the suffix
// from the bookmark fragment in a same-origin body, before loading Google.
function gate(){
  const nonce=random();
  return html(`<section><h1>Private inbox</h1><p id="note">Open your complete private bookmark to sign in.</p></section>
    <script nonce="${nonce}">
    (async()=>{
      const key=location.hash.slice(1);
      history.replaceState(null,'',location.pathname);
      if(!key)return;
      const note=document.getElementById('note');
      note.textContent='Checking access…';
      try{
        const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});
        if(r.status===204){location.replace('/api/auth/google');return}
        note.textContent=r.status===404?'Invalid bookmark.':'Could not start sign-in. Reopen the private bookmark.';
      }catch{note.textContent='Connection failed. Reopen the private bookmark.'}
    })()
    </script>`,nonce);
}

export async function inbox(req,origin,env,getDb,check=verify){
  const {INBOX_KEY:key,INBOX_EMAIL:email,GOOGLE_CLIENT_ID:clientId}=env;
  if(!/^[a-f0-9]{48,128}$/.test(key||'')||!email)return reply(404);
  const root='/api/'+key.slice(0,16);
  const url=new URL(req.url),path=url.pathname;
  if(![root,login,'/api/logout'].includes(path))return reply(404);
  const post=req.method==='POST';
  if(!post&&req.method!=='GET')return reply(405);
  if(post&&req.headers.get('origin')!==origin)return reply(403);
  if(!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId||''))return reply(path===root?503:404);
  const cookies=Object.fromEntries((req.headers.get('cookie')||'').split(/; */).map(pair=>pair.split('=')));
  const sid=digest(cookies[SID]||''),flow=digest(cookies[FLOW]||'');
  const scope=digest(JSON.stringify([origin,clientId,email,key]));
  if(path==='/api/logout'){
    if(!post||(!cookies[SID]&&!cookies[FLOW]))return reply(404);
    await getDb().query('DELETE FROM portfolio_access WHERE scope=$1 AND token_hash IN ($2,$3)',[scope,sid,flow]);
    return finish(root,[cookie(SID,'',0),cookie(FLOW,'',0)]);
  }
  if(post && path===root){
    const {data,status}=await jsonBody(req,512);
    if(status)return reply(status);
    const supplied=data?.key;
    if(typeof supplied!=='string'||!timingSafeEqual(Buffer.from(digest(supplied)),Buffer.from(digest(key.slice(16)))))return reply(404);
    const id=random();
    await getDb().query(`WITH cleanup AS (
      DELETE FROM portfolio_access WHERE expires_at<=now()
        OR (scope=$1 AND token_hash=$2 AND kind='challenge'))
      INSERT INTO portfolio_access(token_hash,scope,kind,nonce,expires_at)
      VALUES ($3,$1,'challenge',$4,now()+interval '10 minutes')`,[scope,flow,digest(id),random()]);
    return finish(null,[cookie(FLOW,id,600)]);
  }
  if(!post&&cookies[SID]){
    const session=await getDb().query(`SELECT 1 FROM portfolio_access WHERE scope=$1 AND token_hash=$2
      AND kind='session' AND expires_at>now()`,[scope,sid]);
    if(session.rowCount)return path===login?finish(root):messages(getDb(),url,root,email);
  }
  if(path===root)return gate();
  if(!cookies[FLOW])return reply(404);
  const db=getDb();
  const challenge=(await db.query(`SELECT nonce FROM portfolio_access WHERE scope=$1 AND token_hash=$2
    AND kind='challenge' AND expires_at>now()`,[scope,flow])).rows[0];
  if(!challenge)return reply(404);
  if(!post){
    const nonce=random();
    return html(googlePage(clientId,challenge.nonce,nonce),nonce,true);
  }
  const {data,status}=await jsonBody(req,12288);
  if(status)return reply(status);
  if(!data?.credential||typeof data.credential!=='string')return reply(403);
  let claims;
  try {claims=await check(data.credential,clientId)} catch {return reply(403)}
  if(!claims?.sub||typeof claims.sub!=='string'||!['accounts.google.com','https://accounts.google.com'].includes(claims.iss)
    ||claims.aud!==clientId||!(claims.exp>Date.now()/1000)||claims.nonce!==challenge.nonce
    ||claims.email_verified!==true||typeof claims.email!=='string'||claims.email.toLowerCase()!==email)return reply(403);
  const id=random();
  // Atomically claim the unexpired nonce. Concurrent callbacks can issue only one session.
  const result=await db.query(`WITH used AS (
      DELETE FROM portfolio_access WHERE scope=$1 AND kind='challenge'
        AND token_hash=$2 AND nonce=$3 AND expires_at>now() RETURNING scope),
    retired AS (DELETE FROM portfolio_access WHERE scope=$1 AND kind='session'
        AND token_hash=$4 AND EXISTS(SELECT 1 FROM used))
    INSERT INTO portfolio_access(token_hash,scope,kind,subject,expires_at)
    SELECT $5,scope,'session',$6,now()+interval '1 hour' FROM used`,
    [scope,flow,challenge.nonce,sid,digest(id),claims.sub]);
  if(result.rowCount!==1)return reply(401);
  return finish(null,[cookie(FLOW,'',0),cookie(SID,id,3600)]);
}
async function messages(db,url,root,email){
  const signout='<form action="/api/logout" method="post"><button>Sign out</button></form>';
  const page=Math.max(1,Math.min(1000000,parseInt(url.searchParams.get('page'),10)||1));
  const {rows}=await db.query('SELECT sender,email,message,received_at FROM portfolio_enquiries ORDER BY received_at DESC,request_id DESC LIMIT 26 OFFSET $1',[(page-1)*25]);
  return html('<nav><b>Shivam Goel / Portfolio</b>'+signout+'</nav><header><h1>Inbox</h1><a href="'+root+'">Refresh</a></header><small>Newest first · Page '+page+'</small>'+(rows.length?rows.slice(0,25).map(row=>card(row,email)).join(''):'<article>No messages here yet.</article>')+'<footer>'+(page>1?'<a href="?page='+(page-1)+'">Newer</a>':'')+(rows.length>25?'<a href="?page='+(page+1)+'">Older</a>':'')+'</footer>');
}
