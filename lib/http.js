export function originFor(request, env) {
  const origin = new URL(request.url).origin;
  const hosts = env.VERCEL_ENV === 'preview'
    ? [env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(Boolean).map(h => 'https://' + h)
    : [env.SITE_ORIGIN];
  if (!hosts.includes(origin) || (env.VERCEL && !origin.startsWith('https://'))) return null;
  return origin;
}

export function reply(status, extra={}) {
  const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff',
    'Vary':'Origin', 'X-Robots-Tag':'noindex, nofollow', ...extra};
  return status === 204 ? new Response(null,{status,headers})
    : Response.json({ok:status===200 || status===201},{status,headers});
}

export async function jsonBody(request, limit) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return {status:415};
  if (Number(request.headers.get('content-length'))>limit) return {status:413};
  if (!request.body) return {status:400};
  const chunks=[];
  let size=0;
  for await (const chunk of request.body) {
    if ((size+=chunk.byteLength)>limit) return {status:413};
    chunks.push(chunk);
  }
  try { return {data:JSON.parse(Buffer.concat(chunks).toString('utf8'))}; }
  catch { return {status:400}; }
}
