import { DurableObject } from "cloudflare:workers";
const WINDOW=12*60*60*1000, LIMIT=5;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export class SurpriseQuota extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.sql.exec("CREATE TABLE IF NOT EXISTS quota (id INTEGER PRIMARY KEY CHECK(id=1), used INTEGER NOT NULL, reset_at INTEGER NOT NULL)");}
 async fetch(request){
  const now=Date.now(), consume=request.method==="POST";
  const result=this.ctx.storage.transactionSync(()=>{
   const row=this.sql.exec("SELECT used, reset_at FROM quota WHERE id=1").toArray()[0];
   let used=row&&row.reset_at>now?row.used:0, resetAt=row&&row.reset_at>now?row.reset_at:0;
   let allowed=used<LIMIT;
   if(consume&&allowed){if(!resetAt)resetAt=now+WINDOW;used++;this.sql.exec("INSERT INTO quota(id,used,reset_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET used=excluded.used,reset_at=excluded.reset_at",used,resetAt);}
   return {used,limit:LIMIT,resetAt,allowed:consume?allowed:used<LIMIT};
  });
  if(consume&&result.allowed)await this.ctx.storage.setAlarm(result.resetAt);
  return json(result,consume&&!result.allowed?429:200);
 }
 async alarm(){const row=this.sql.exec("SELECT reset_at FROM quota WHERE id=1").toArray()[0];if(row&&row.reset_at<=Date.now())this.sql.exec("DELETE FROM quota");else if(row)await this.ctx.storage.setAlarm(row.reset_at);}
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname!=="/api/surprise-quota")return env.ASSETS.fetch(request);
 if(!["GET","POST"].includes(request.method))return json({error:"method"},405);
 if(request.method==="POST"&&(request.headers.get("Origin")&&request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"))return json({error:"origin"},403);
 const ip=request.headers.get("CF-Connecting-IP");
 if(!ip)return json({error:"IP unavailable"},503);
 const stub=env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName(ip));
 return stub.fetch(new Request("https://quota.internal/",{method:request.method}));
}};