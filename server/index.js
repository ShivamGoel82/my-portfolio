import pg from 'pg';
import {api, initialize} from './api.js';

const {DATABASE_URL, FRONTEND_ORIGIN, PORT='8080'}=process.env;
if(!DATABASE_URL || !FRONTEND_ORIGIN) throw Error('Set DATABASE_URL and FRONTEND_ORIGIN on the API service');
const site=new URL(FRONTEND_ORIGIN);
const local=host=>['localhost','127.0.0.1','[::1]'].includes(host);
if((!local(site.hostname) && site.protocol!=='https:') || site.origin==='null' || site.href!==site.origin+'/') throw Error('Expected a frontend origin without a path');
const dbURL=new URL(DATABASE_URL);
if(!['postgres:','postgresql:'].includes(dbURL.protocol)) throw Error('Expected a PostgreSQL URL');
const remote=!local(dbURL.hostname);
if(remote) dbURL.searchParams.set('sslmode','verify-full');
const pool=new pg.Pool({connectionString:dbURL.href,max:4,connectionTimeoutMillis:10000,idleTimeoutMillis:20000,statement_timeout:8000});
pool.on('error',()=>console.error('Database connection interrupted'));
try {
  if(process.env.SCHEMA_READY==='true') await pool.query('SELECT request_id, email, received_at FROM portfolio_enquiries LIMIT 0');
  else await initialize(pool);
} catch {
  console.error('Unable to initialize the portfolio schema. Check the database connection and permissions.');
  process.exit(1);
}
const server=api(pool,site.origin);
server.listen(Number(PORT),process.env.RENDER ? '0.0.0.0':'127.0.0.1',()=>console.log('Portfolio API ready'));
for(const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>server.close(()=>pool.end()));
