import {cp,writeFile} from 'node:fs/promises';
const raw=process.env.PUBLIC_API_ORIGIN;
if(!raw && process.env.VERCEL) throw Error('Set PUBLIC_API_ORIGIN to the Render web service origin');
const url=new URL(raw || 'http://127.0.0.1:8080');
const local=['127.0.0.1','localhost'].includes(url.hostname) && !process.env.VERCEL;
if((url.protocol!=='https:' && !local) || url.href!==url.origin+'/') throw Error('Invalid API origin');
await cp('public','dist',{recursive:true});
await writeFile('dist/config.js','window.PORTFOLIO_API = '+JSON.stringify(url.origin)+';\n');
