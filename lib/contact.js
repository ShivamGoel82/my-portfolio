import {reply,jsonBody} from './http.js';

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
  let discard=false;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout='4s'");
    await client.query('SELECT pg_advisory_xact_lock(58149012)');
    const seen=await client.query(
      'SELECT (sender=$2 AND email=$3 AND message=$4) AS matches FROM portfolio_enquiries WHERE request_id=$1',values);
    let status=seen.rowCount && !seen.rows[0].matches ? 409 : 200;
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
    try { await client.query('ROLLBACK'); } catch { discard=true; }
    throw error;
  } finally { client.release(discard) }
}

export async function contact(request,origin,getDb) {
  if (request.headers.get('origin')!==origin) return reply(403);
  const headers={'Access-Control-Allow-Origin':origin};
  if (request.method==='OPTIONS') return reply(204,{...headers,
    'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Content-Type',
    'Access-Control-Max-Age':'600'});
  if (request.method!=='POST') return reply(405,{...headers,Allow:'POST, OPTIONS'});
  const {data,status}=await jsonBody(request,8192);
  if (status) return reply(status,headers);
  const values=validate(data);
  if (!values) return reply(400,headers);
  const code=await store(getDb(),values);
  if (code===429) headers['Retry-After']='900';
  return reply(code,headers);
}
