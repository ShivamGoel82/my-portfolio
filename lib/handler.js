import {database} from './database.js';
import {contact} from './contact.js';
import {inbox} from './inbox.js';
import {originFor,reply} from './http.js';

export function handler(env=process.env,getDb=database,verify) {
  return async function fetch(request) {
    try {
      const origin=originFor(request,env);
      if(!origin)return reply(403);
      const path=new URL(request.url).pathname;
      if(path==='/api/contact')return await contact(request,origin,getDb);
      if(path==='/api/ready'||path==='/api/healthz'){
        if(request.method!=='GET')return reply(405,{Allow:'GET'});
        await getDb().query('SELECT 1');
        return reply(200);
      }
      return await inbox(request,origin,env,getDb,verify);
    } catch {
      // Never include request paths, credentials, submitted content or driver errors.
      console.error('Portfolio API request failed');
      return reply(503);
    }
  };
}
