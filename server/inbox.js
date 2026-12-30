import {randomBytes} from "node:crypto";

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

// Single Render instance. Restarting the service invalidates all sessions.
const pending = new Map(), sessions = new Map();
const SID = '__Host-inbox', FLOW = '__Host-google-flow';
const random = () => randomBytes(32).toString('base64url');
const login = '/auth/google';
const cookie = (name,value,ttl) => name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+ttl;
function remember(map, data, seconds) {
  const id = random();
  if(map.size >= 512) map.delete(map.keys().next().value);
  map.set(id,{...data,expires:Date.now()+seconds*1000});
  return cookie(map===sessions?SID:FLOW,id,seconds);
}
function read(map,id) {
  const data=map.get(id);
  if(data?.expires>Date.now()) return data;
  map.delete(id);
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
      const response=await fetch('/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({credential})});
      if(response.ok) { location.replace('/auth/google'); return; }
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

export async function inbox(req,res,db,env=process.env,check=verify){
  const {INBOX_KEY:key,INBOX_EMAIL:email,INBOX_ORIGIN:origin,GOOGLE_CLIENT_ID:clientId}=env;
  if(!key||!email||!origin)return false;
  const root='/'+key, path=req.url.split('?')[0];
  if(![root,root+'/logout',login].includes(path))return false;
  const cookies=Object.fromEntries((req.headers.cookie||'').split(/; */).map(v=>v.split('=')));
  const sid=cookies[SID], flow=cookies[FLOW];
  const session=read(sessions,sid);
  const allowed=!!session && session.email===email && session.clientId===clientId;
  const challenge=read(pending,flow);
  if(path===login&&!challenge&&!allowed)return false;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('X-Frame-Options','DENY');
  const policy="default-src 'none'; style-src 'unsafe-inline' https://accounts.google.com/gsi/; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
  res.setHeader('Content-Security-Policy',policy);
  const send=(status,body)=>{
    res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});
    res.end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portfolio inbox</title><style>'+css+'</style><main>'+body+'</main></html>');
    return true;
  };
  const go=location=>{res.writeHead(303,{Location:location});res.end();return true};
  if(req.method==='POST'){
    if(req.headers.origin!==origin)return send(403,'Access denied');
    if(path===root+'/logout'){
      sessions.delete(sid);pending.delete(flow);
      res.setHeader('Set-Cookie',[cookie(SID,'',0),cookie(FLOW,'',0)]);
      return go(root);
    }
    if(path!==login||!challenge||!clientId)return false;
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(415,'Expected JSON');
    let size=0; const parts=[];
    for await(const part of req){
      size+=part.length;
      if(size>12288)return send(413,'Too large');
      parts.push(part);
    }
    let claims;
    try {
      const {credential}=JSON.parse(Buffer.concat(parts).toString());
      if(!credential||typeof credential!=='string')throw Error();
      claims=await check(credential,clientId);
    } catch {return send(403,'Invalid Google sign-in')}
    if(!claims?.sub || !['accounts.google.com','https://accounts.google.com'].includes(claims.iss)
      || claims.aud!==clientId || !(claims.exp>Date.now()/1000) || claims.nonce!==challenge.nonce
      || claims.email_verified!==true || claims.email?.toLowerCase()!==email)return send(403,'Access denied');
    if(!read(pending,flow))return send(401,'Expired');
    pending.delete(flow);sessions.delete(sid);
    res.setHeader('Set-Cookie',[cookie(FLOW,'',0),remember(sessions,{email,clientId,sub:claims.sub},3600)]);
    res.writeHead(204);res.end();return true;
  }
  if(req.method!=='GET'||path===root+'/logout')return false;
  if(!clientId||!/^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId))
    return send(503,'<section><h1>Private inbox</h1>Google sign-in is awaiting configuration.</section>');
  if(path===login){
    if(allowed)return go(root);
    const nonce=random();
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy','same-origin-allow-popups');
    res.setHeader('Content-Security-Policy',policy+"; script-src 'nonce-"+nonce+"' https://accounts.google.com/gsi/client; connect-src 'self' https://accounts.google.com/gsi/; frame-src https://accounts.google.com/gsi/; img-src data: https://accounts.google.com");
    return send(200,googlePage(clientId,challenge.nonce,nonce));
  }
  if(!allowed){
    pending.delete(flow);
    res.setHeader('Set-Cookie',remember(pending,{nonce:random()},600));
    return go(login);
  }
  const url=new URL(req.url,origin);
  const signout='<form action="'+root+'/logout" method="post"><button>Sign out</button></form>';
  const page=Math.max(1,Math.min(1000000,parseInt(url.searchParams.get('page'),10)||1));
  const {rows}=await db.query('SELECT sender,email,message,received_at FROM portfolio_enquiries ORDER BY received_at DESC,request_id DESC LIMIT 26 OFFSET $1',[(page-1)*25]);
  return send(200,'<nav><b>Shivam Goel / Portfolio</b>'+signout+'</nav><header><h1>Inbox</h1><a href="'+root+'">Refresh</a></header><small>Newest first · Page '+page+'</small>'+(rows.length?rows.slice(0,25).map(row=>card(row,email)).join(''):'<article>No messages here yet.</article>')+'<footer>'+(page>1?'<a href="?page='+(page-1)+'">Newer</a>':'')+(rows.length>25?'<a href="?page='+(page+1)+'">Older</a>':'')+'</footer>');
}
