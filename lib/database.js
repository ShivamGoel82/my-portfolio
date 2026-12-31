import pg from 'pg';
import {attachDatabasePool} from '@vercel/functions';

let pool;
export function database() {
  if (pool) return pool;
  const url = new URL(process.env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !/^[a-z0-9-]+-pooler\..+\.neon\.tech$/.test(url.hostname)) throw Error('Expected a pooled Neon connection');
  if (process.env.VERCEL_ENV === 'preview' && url.pathname !== '/portfolio_preview') {
    throw Error('Preview requires an isolated database');
  }
  if (process.env.VERCEL_ENV === 'production' && url.pathname !== '/portfolio') {
    throw Error('Production requires the portfolio database');
  }
  url.searchParams.set('sslmode','verify-full');
  pool = new pg.Pool({ connectionString:url.href, max:3, idleTimeoutMillis:5000,
    connectionTimeoutMillis:6500, query_timeout:6000, allowExitOnIdle:true });
  pool.on('error', () => console.error('Portfolio database connection interrupted'));
  attachDatabasePool(pool);
  return pool;
}
