const authSDK = () => import('@neon/auth/server');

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

export async function inbox(req,res,db,env=process.env,check){
  const {INBOX_KEY:key,INBOX_EMAIL:email,INBOX_ORIGIN:origin,AUTH_BASE:baseUrl,AUTH_COOKIE_SECRET:cookieSecret}=env;
  if(!key||!email||!origin||!baseUrl||!cookieSecret||!req.url.startsWith('/'+key))return false;
  const root='/'+key, url=new URL(req.url,origin);
  if(![root,root+'/login',root+'/logout'].includes(url.pathname))return false;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  const send=(status,body)=>{
    res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});
    res.end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Portfolio inbox</title><style>'+css+'</style><main>'+body+'</main></html>');
    return true;
  };
  const go=location=>{res.writeHead(303,{Location:location});res.end();return true};
  const signout='<form action="'+root+'/logout" method="post"><button>Sign out</button></form>';
  const entry=(note='Only the approved Google account can open this inbox.')=>'<section><small>Shivam Goel / Portfolio</small><h1>Private inbox</h1><p>'+note+'</p><form method="post" action="'+root+'/login"><button>Continue with Google</button></form></section>';
  const headers={'cookie':req.headers.cookie||'',origin,'content-type':'application/json'};
  async function proxy(path,body){
    const request=new Request(origin+root+(body?'':url.search),{headers,method:body?'POST':'GET',body:body&&JSON.stringify(body)});
    const {handleAuthProxyRequest}=await authSDK();
    const result=await handleAuthProxyRequest({baseUrl,path,request,cookieSecret});
    const cookies=result.headers.getSetCookie();
    if(cookies.length)res.setHeader('Set-Cookie',cookies);
    return result;
  }
  if(req.method==='POST'){
    if(req.headers.origin!==origin)return send(403,'Access denied');
    if(url.pathname===root+'/logout'){
      await proxy('sign-out',{});
      res.setHeader('Set-Cookie',['session_token','session_data','session_challenge'].map(n=>'__Secure-neon-auth.'+n+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax'));
      return go(root);
    }
    if(url.pathname!==root+'/login')return false;
    const response=await proxy('sign-in/social',{provider:'google',callbackURL:origin+root,disableRedirect:true});
    const data=await response.json().catch(()=>null);
    if(!response.ok||!data?.url||new URL(data.url).protocol!=='https:')return send(502,entry('Google sign-in is unavailable. Please try again.'));
    return go(data.url);
  }
  if(req.method!=='GET'||url.pathname!==root)return false;
  if(url.searchParams.has('neon_auth_session_verifier')){
    if(!headers.cookie.includes('neon-auth.session_chall'))return send(403,entry('Sign-in expired. Please try again.'));
    const result=await proxy('get-session');
    return result.ok?go(root):send(403,entry('Sign-in expired. Please try again.'));
  }
  if(!headers.cookie.includes('neon-auth.session_token='))return send(200,entry());
  check ??= (await authSDK()).handleAuthRequest;
  const read=async path=>{
    const r=await check(baseUrl,new Request(origin+root,{headers}),path);
    return r.ok?r.json():null;
  };
  const session=await read('get-session');
  if(!session?.user||!session.session)return send(401,entry('Please sign in again.'));
  const u=session.user;
  if(u.emailVerified!==true||u.email?.toLowerCase()!==email||!((await read('list-accounts'))?.some(a=>a.providerId==='google'&&(!a.userId||a.userId===u.id))))
    return send(403,'<section><h1>Access denied</h1>'+signout+'</section>');
  const page=Math.max(1,Math.min(1000000,parseInt(url.searchParams.get('page'),10)||1));
  const {rows}=await db.query('SELECT sender,email,message,received_at FROM portfolio_enquiries ORDER BY received_at DESC,request_id DESC LIMIT 26 OFFSET $1',[(page-1)*25]);
  return send(200,'<nav><b>Shivam Goel / Portfolio</b>'+signout+'</nav><header><h1>Inbox</h1><a href="'+root+'">Refresh</a></header><small>Newest first · Page '+page+'</small>'+(rows.length?rows.slice(0,25).map(row=>card(row,email)).join(''):'<article>No messages here yet.</article>')+'<footer>'+(page>1?'<a href="?page='+(page-1)+'">Newer</a>':'')+(rows.length>25?'<a href="?page='+(page+1)+'">Older</a>':'')+'</footer>');
}
