import {tariffStorage,tariffRoute,tariffOverlay,tariffOverlayLocal} from "./tariff-rules.js";
import {operationsRoute,operationsStorage} from "./operations-records.js";
import {testOrderRoute,testOrdersStorage,testOrdersAlarm,testCatalogOverlay} from "./test-orders.js";
import { catalogImage } from "./catalog-media.js";
import { themeStorage, themesRoute, publicThemePage, ownerThemePreview } from "./theme-settings.js";
import { campaignStorage, campaignRoute } from "./homepage-campaign.js";
import { studioCatalog, storeSortCatalog, storeCatalogDetails, storeCatalogLive, inventoryRoute, readTestOrderCatalog, readTariffOwnerCatalog, imageStudioRoute } from "./studio-sheets.js";
import { DurableObject } from "cloudflare:workers";
const WINDOW=12*60*60*1000, LIMIT=5;
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export class SurpriseQuota extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.sql=ctx.storage.sql;this.sql.exec("CREATE TABLE IF NOT EXISTS quota (id INTEGER PRIMARY KEY CHECK(id=1), used INTEGER NOT NULL, reset_at INTEGER NOT NULL)");}
 async fetch(request){
  const url=new URL(request.url);
  // A dedicated namespace ID shares this existing class, but never shares quota state with IP counters.
  // Serialize catalog PATCH and inventory POST through one owner writer; direct Sheet editors remain external.
  if(url.pathname==="/api/admin/catalog"||url.pathname==="/api/admin/inventory"||url.pathname==="/api/admin/image-studio"){
   const run=()=>url.pathname==="/api/admin/image-studio"?imageStudioRoute(request,this.env,url):url.pathname==="/api/admin/catalog"?studioCatalog(request,this.env,url):inventoryRoute(request,this.env,url);
   const task=(this.writerTail||Promise.resolve()).then(run,run);this.writerTail=task.catch(()=>{});return task;
  }
  if(url.pathname.startsWith("/internal/operations/"))return operationsStorage(this.ctx,request);
  if(url.pathname.startsWith("/internal/tariffs/"))return tariffStorage(this.ctx,request,()=>readTariffOwnerCatalog(this.env));
  if(url.pathname.startsWith("/internal/test-orders/")){
   const run=()=>testOrdersStorage(this.ctx,request,async()=>tariffOverlayLocal(await readTestOrderCatalog(this.env,["/internal/test-orders/pos-catalog","/internal/test-orders/pos-submit"].includes(url.pathname)),this.ctx));
   // Serialize fresh Sheets reads and atomic TEST reservation writes across public and POS submissions.
   if(["/internal/test-orders/submit","/internal/test-orders/pos-submit"].includes(url.pathname)){const task=(this.orderWriterTail||Promise.resolve()).then(run,run);this.orderWriterTail=task.catch(()=>{});return task;}
   return run();
  }
  if(url.pathname.startsWith("/themes/"))return themeStorage(this.ctx,request);
  if(url.pathname.startsWith("/campaign/"))return campaignStorage(this.ctx,request);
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
 async alarm(){if(await testOrdersAlarm(this.ctx))return;const row=this.sql.exec("SELECT reset_at FROM quota WHERE id=1").toArray()[0];if(row&&row.reset_at<=Date.now())this.sql.exec("DELETE FROM quota");else if(row)await this.ctx.storage.setAlarm(row.reset_at);}
}

// Admin routes fail closed until Cloudflare Access settings are supplied.
// The JWT is checked against the Access team JWKS, issuer, audience and expiry.
const decodePart=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const parsePart=s=>JSON.parse(new TextDecoder().decode(decodePart(s)));
let keysCache={issuer:"",until:0,keys:[]};
async function adminIdentity(request,env){
 const team=String(env.ACCESS_TEAM_DOMAIN||"").trim().replace(/\/$/,"");
 const aud=String(env.ACCESS_AUD||"").trim();
 const owner=String(env.ADMIN_EMAIL||"").trim().toLowerCase();
 const missing=[];if(!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(team))missing.push("ACCESS_TEAM_DOMAIN");if(!aud)missing.push("ACCESS_AUD");if(!owner)missing.push("ADMIN_EMAIL");if(missing.length){console.warn("Admin configuration missing or invalid:",missing.join(", "));return {error:"Admin login has not been configured. Check Worker runtime variables.",status:503};}
 try{
  const token=request.headers.get("Cf-Access-Jwt-Assertion")||"";
  const parts=token.split(".");if(parts.length!==3)return {error:"Cloudflare Access login required.",status:401};
  const header=parsePart(parts[0]),claims=parsePart(parts[1]),now=Math.floor(Date.now()/1000);
  if(header.alg!=="RS256"||typeof header.kid!=="string"||claims.iss!==team||!(Array.isArray(claims.aud)?claims.aud:[claims.aud]).includes(aud)||typeof claims.exp!=="number"||claims.exp<=now||typeof claims.nbf==="number"&&claims.nbf>now||typeof claims.iat!=="number"||claims.iat>now+60||String(claims.email||"").toLowerCase()!==owner)return {error:"Access denied.",status:403};
  if(keysCache.issuer!==team||keysCache.until<Date.now()||!keysCache.keys.some(k=>k.kid===header.kid)){
   const res=await fetch(team+"/cdn-cgi/access/certs",{redirect:"error"});if(!res.ok)throw Error("JWKS");
   const data=await res.json();if(!Array.isArray(data.keys))throw Error("JWKS");keysCache={issuer:team,until:Date.now()+300000,keys:data.keys};
  }
  const jwk=keysCache.keys.find(k=>k.kid===header.kid&&k.kty==="RSA");if(!jwk)throw Error("key");
  const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  const valid=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,decodePart(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
  return valid?{email:owner,role:"owner"}:{error:"Access denied.",status:403};
 }catch{return {error:"Unable to verify Access session.",status:403};}
}
function adminPath(path){return path==="/admin"||path==="/admin.html"||path.startsWith("/admin/")||path==="/api/admin"||path.startsWith("/api/admin/");}
async function handleAdmin(request,env,url){
 const identity=await adminIdentity(request,env);
 if(identity.error)return json({error:identity.error},identity.status);
 if(url.pathname==="/api/admin/tariffs")return tariffRoute(request,env);
 if(["/api/admin/history-sales","/api/admin/preorders"].includes(url.pathname))return operationsRoute(request,env);
 if(["/api/admin/test-orders","/api/admin/pos-catalog","/api/admin/pos-order"].includes(url.pathname))return testOrderRoute(request,env,true);
 if(url.pathname==="/api/admin/themes")return themesRoute(request,env,url,true);
 if(url.pathname==="/admin/theme-preview"||url.pathname==="/admin/theme-preview/")return ownerThemePreview(request,env,url);
 if(url.pathname==="/api/admin/catalog-live")return storeCatalogLive(request,env,true);
 if(url.pathname==="/api/admin/homepage")return campaignRoute(request,env,url,true);
 if(url.pathname==="/api/admin/image-studio"){
  if(request.method==="GET")return imageStudioRoute(request,env,url);
  if(request.method!=="PUT")return json({error:"Method not allowed"},405);
  const writer=env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName("owner-catalog-inventory-writer-v1"));return writer.fetch(request);
 }
 if(url.pathname==="/api/admin/catalog"||url.pathname==="/api/admin/inventory"){
  if(request.method==="GET")return url.pathname==="/api/admin/catalog"?studioCatalog(request,env,url):inventoryRoute(request,env,url);
  if((url.pathname==="/api/admin/catalog"&&request.method!=="PATCH")||(url.pathname==="/api/admin/inventory"&&request.method!=="POST"))return json({error:"Method not allowed"},405);
  const writer=env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName("owner-catalog-inventory-writer-v1"));return writer.fetch(request);
 }
 if(request.method!=="GET"&&request.method!=="HEAD")return json({error:"Method not allowed"},405);
 if(url.pathname==="/api/admin/session")return json({email:identity.email,role:identity.role});
 if(url.pathname==="/admin"||url.pathname==="/admin/"||url.pathname==="/admin/index.html"){
  const asset=new URL("/admin.html",url);const response=await env.ASSETS.fetch(new Request(asset,{method:request.method}));
  const headers=new Headers(response.headers);headers.set("Cache-Control","private, no-store");headers.set("X-Content-Type-Options","nosniff");headers.set("X-Frame-Options","DENY");headers.set("Referrer-Policy","no-referrer");headers.set("Content-Security-Policy","default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data: blob: https://drive.google.com https://*.googleusercontent.com https://lh3.google.com; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");return new Response(response.body,{status:response.status,headers});
 }
 return json({error:"Not found"},404);
}

export default {async fetch(request,env,ctx){
 const url=new URL(request.url);
 if(["/api/test-orders","/api/test-carts","/api/test-order-lookup","/api/test-order-proof"].includes(url.pathname))return testOrderRoute(request,env,false);
 if(url.pathname.startsWith("/media/"))return catalogImage(request,env,ctx);
 if(url.pathname==="/api/themes")return themesRoute(request,env,url,false);
 if(url.pathname==="/theme-settings.js")return json({error:"Not found"},404);
 if(url.pathname==="/api/homepage")return campaignRoute(request,env,url,false);
 if(url.pathname==="/api/catalog-sort")return storeSortCatalog(request,env);
 if(url.pathname==="/api/catalog-live")return storeCatalogLive(request,env,false,async(c,e)=>testCatalogOverlay(await tariffOverlay(c,e),e));
 if(url.pathname==="/api/catalog-details")return storeCatalogDetails(request,env);
 if(adminPath(url.pathname))return handleAdmin(request,env,url);
 const theme=await publicThemePage(request,env,url);if(theme)return theme;
 if(url.pathname!=="/api/surprise-quota")return env.ASSETS.fetch(request);
 if(!["GET","POST"].includes(request.method))return json({error:"method"},405);
 if(request.method==="POST"&&(request.headers.get("Origin")&&request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"))return json({error:"origin"},403);
 const ip=request.headers.get("CF-Connecting-IP");
 if(!ip)return json({error:"IP unavailable"},503);
 const stub=env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName(ip));
 return stub.fetch(new Request("https://quota.internal/",{method:request.method}));
}};