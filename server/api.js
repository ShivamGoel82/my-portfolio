import {inbox} from "./inbox.js";
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';

export async function initialize(db) {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url),'utf8'));
}

export function validate(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  const {id,sender,email,message,company} = data;
  if (company || ![id,sender,email,message].every(v => typeof v === 'string' && !v.includes('\0'))) return;
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id)) return;
  if (!sender.trim() || sender.length > 80 || /[\r\n]/.test(sender)) return;
  if (email.length > 160 || !/^[^@\s]+@[^@\s.]+(?:\.[^@\s.]+)+$/.test(email)) return;
  if (!message.trim() || message.length > 1000) return;
  return [id, sender.trim(), email, message.trim()];
}

// Low-volume portfolio. Serialize admission checks across replicas, including retries.
async function store(db, values) {
  const client=await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(58149012)');
    const seen=await client.query('SELECT 1 FROM portfolio_enquiries WHERE request_id=$1',[values[0]]);
    let status=200;
    if(!seen.rowCount){
      const counts=await client.query(`
        SELECT count(*) FILTER (WHERE lower(email)=lower($1)) AS per_sender,
               count(*) FILTER (WHERE received_at >= now()-interval '1 minute') AS recent
        FROM portfolio_enquiries WHERE received_at >= now()-interval '15 minutes'`,[values[2]]);
      const {per_sender,recent}=counts.rows[0];
      if(Number(per_sender)>=3 || Number(recent)>=30) status=429;
      else {
        await client.query('INSERT INTO portfolio_enquiries(request_id,sender,email,message) VALUES ($1,$2,$3,$4)', values);
        status=201;
      }
    }
    await client.query('COMMIT');
    return status;
  } catch(error) {
    await client.query('ROLLBACK').catch(()=>{});
    throw error;
  } finally { client.release() }
}

export function api(db, origin) {
  return createServer({requestTimeout:15000,headersTimeout:10000}, async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Vary','Origin');
    const reply=(status)=>{
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(status===204 ? '' : JSON.stringify({ok:status<300}));
    };
    try {
      // Keep legacy API clients intact. Only public homepage visits move.
      if((req.method==='GET'||req.method==='HEAD') && req.url.split('?')[0]==='/'){
        res.writeHead(308,{'Location':origin+'/','Referrer-Policy':'no-referrer','Cache-Control':'private, max-age=86400'});
        return res.end();
      }
      if(req.method==='GET' && req.url==='/healthz') {
        await db.query('SELECT 1');
        return reply(200);
      }
      if(await inbox(req,res,db)) return;
      if(req.url!=='/api/contact') return reply(404);
      if(req.headers.origin!==origin) return reply(403);
      res.setHeader('Access-Control-Allow-Origin',origin);
      if(req.method==='OPTIONS'){
        res.setHeader('Access-Control-Allow-Methods','POST');
        res.setHeader('Access-Control-Allow-Headers','Content-Type');
        res.setHeader('Access-Control-Max-Age','600');
        return reply(204);
      }
      if(req.method!=='POST') return reply(405);
      if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json') return reply(415);
      const limit=8192;
      if(Number(req.headers['content-length'])>limit) return reply(413);
      const chunks=[]; let size=0;
      for await(const chunk of req){
        size+=chunk.length;
        if(size>limit) return reply(413);
        chunks.push(chunk);
      }
      let body;
      try { body=JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { return reply(400) }
      const data=validate(body);
      if(!data) return reply(400);
      const status=await store(db,data);
      if(status===429) res.setHeader('Retry-After','900');
      return reply(status);
    } catch {
      console.error('Portfolio API request failed');
      if(!res.headersSent) reply(503);
    }
  });
}
