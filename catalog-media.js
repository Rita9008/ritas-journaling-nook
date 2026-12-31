// Serve only already-published product manifest images. Never proxy user-supplied URLs.
const MANIFESTS=["/product-media-1.js","/product-media-2.js"];
const ID=/^[A-Za-z0-9_-]{20,100}$/;
const RASTER=/^image\/(?:jpeg|png|webp|gif)$/i;
const LIMIT=16*1024*1024;
const TOKEN_URL="https://oauth2.googleapis.com/token";
const DRIVE_API="https://www.googleapis.com/drive/v3/files/";
const SCOPE="https://www.googleapis.com/auth/drive.readonly";
const fail=(status,message)=>new Response(message,{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8","X-Content-Type-Options":"nosniff"}});
let manifestCache=new WeakMap();
export function manifestIds(text){
 const match=String(text).match(/^\s*window\.RITA_MEDIA=Object\.assign\(window\.RITA_MEDIA\|\|\{\},(\{[\s\S]*\})\);?\s*$/);
 if(!match)throw Error("Unexpected media manifest format");
 const o=JSON.parse(match[1]);const ids=[];
 for(const [product,files] of Object.entries(o)){
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(product)||!Array.isArray(files))throw Error("Invalid media manifest");
  for(const row of files){
   if(!Array.isArray(row)||row.length!==2||typeof row[0]!=="string"||!(/\.(?:jpe?g|png|webp|gif)$/i.test(row[0]))||!ID.test(row[1]))throw Error("Invalid media record");
   ids.push(row[1]);
  }
 }
 return ids;
}
async function allowed(env,origin){
 let result=manifestCache.get(env.ASSETS);
 if(result&&result.until>Date.now())return result.promise;
 const promise=(async()=>{
  const ids=new Set();
  for(const name of MANIFESTS){const res=await env.ASSETS.fetch(new Request(origin+name));if(!res.ok)throw Error("Media manifest unavailable");for(const id of manifestIds(await res.text()))ids.add(id);}
  return ids;
 })();
 manifestCache.set(env.ASSETS,{promise,until:Date.now()+5*60*1000});
 try{return await promise}catch(e){manifestCache.delete(env.ASSETS);throw e;}
}
const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const encode=x=>base64url(new TextEncoder().encode(JSON.stringify(x)));
let oauth=null;
async function driveToken(env,fetcher){
 const account=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON||"{}");
 if(!account.client_email||!account.private_key)throw Error("Drive read-only authorization unavailable");
 if(oauth?.email===account.client_email&&oauth.until>Date.now())return oauth.token;
 const now=Math.floor(Date.now()/1000),input=encode({alg:"RS256",typ:"JWT"})+"."+encode({iss:account.client_email,scope:SCOPE,aud:TOKEN_URL,iat:now,exp:now+3600});
 const pem=account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(input));
 const res=await fetcher(TOKEN_URL,{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:input+"."+base64url(new Uint8Array(signature))})});
 if(!res.ok)throw Error("Drive token unavailable");
 const data=await res.json();if(typeof data.access_token!=="string"||!data.access_token)throw Error("Drive token unavailable");
 oauth={email:account.client_email,token:data.access_token,until:Date.now()+Math.max(0,Number(data.expires_in||3600)-120)*1000};
 return oauth.token;
}
function mimeOf(b){
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return "image/jpeg";
 if(b.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>b[i]===x))return "image/png";
 if(b.length>=6&&String.fromCharCode(...b.slice(0,6)).match(/^GIF8[79]a$/))return "image/gif";
 if(b.length>=12&&String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP")return "image/webp";
 return "";
}
async function raster(res){
 if(!res.ok||!RASTER.test((res.headers.get("Content-Type")||"").split(";")[0].trim())||Number(res.headers.get("Content-Length")||0)>LIMIT||!res.body){await res.body?.cancel();return null;}
 const reader=res.body.getReader(),chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>LIMIT){await reader.cancel();return null;}chunks.push(value);}}finally{reader.releaseLock();}
 const b=new Uint8Array(total);let offset=0;for(const chunk of chunks){b.set(chunk,offset);offset+=chunk.byteLength;}
 const mime=mimeOf(b);if(!mime)return null;
 return new Response(b,{headers:{"Content-Type":mime,"Content-Length":String(b.byteLength),"Cache-Control":"public, max-age=3600, s-maxage=3600","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
}
const googleImageHost=h=>h==="drive.google.com"||h==="lh3.googleusercontent.com"||h.endsWith(".googleusercontent.com")||h==="drive.usercontent.google.com";
async function publicImage(url,fetcher){
 for(let i=0;i<4;i++){
  const u=new URL(url);if(u.protocol!=="https:"||u.username||u.password||!googleImageHost(u.hostname))return null;
  const r=await fetcher(u.href,{redirect:"manual",headers:{Accept:"image/jpeg,image/png,image/webp,image/gif"}});
  if(r.status>=300&&r.status<400){const loc=r.headers.get("Location");await r.body?.cancel();if(!loc)return null;url=new URL(loc,u).href;continue;}
  return raster(r);
 }
 return null;
}
const anyone=p=>Array.isArray(p)&&p.some(x=>x?.type==="anyone"&&["reader","commenter","writer","owner"].includes(x.role)&&x.deleted!==true);
async function originalImage(id,env,fetcher,tokenProvider){
 const token=await tokenProvider(env,fetcher),headers={Authorization:"Bearer "+token};
 const base=DRIVE_API+encodeURIComponent(id);
 const meta=await fetcher(base+"?fields=id,mimeType,size,trashed,permissions(type,role,deleted)&supportsAllDrives=true",{headers,redirect:"error"});
 if(!meta.ok){await meta.body?.cancel();return null;}
 const data=await meta.json();
 if(data.id!==id||data.trashed||!RASTER.test(data.mimeType||"")||Number(data.size||0)>LIMIT)return null;
 // A readable file is not necessarily public. Fail closed if Google's public grant cannot be established.
 if(!anyone(data.permissions)){
  const perms=await fetcher(base+"/permissions?fields=permissions(type,role,deleted)&pageSize=100&supportsAllDrives=true",{headers,redirect:"error"});
  if(!perms.ok){await perms.body?.cancel();return null;}
  if(!anyone((await perms.json()).permissions))return null;
 }
 return raster(await fetcher(base+"?alt=media&supportsAllDrives=true",{headers,redirect:"error"}));
}
export async function catalogImage(request,env,ctx,dependencies={}){
 const url=new URL(request.url),match=url.pathname.match(/^\/media\/([A-Za-z0-9_-]{20,100})$/);
 if(!["GET","HEAD"].includes(request.method))return fail(405,"Method not allowed");
 if(!match)return fail(404,"Image not found");
 const id=match[1];let ids;
 try{ids=await allowed(env,url.origin);}catch{return fail(503,"Image catalog unavailable");}
 if(!ids.has(id))return fail(404,"Image not found");
 const key=new Request(url.origin+"/media/"+id),cache=dependencies.cache??globalThis.caches?.default;
 let cached=null;try{cached=await cache?.match(key)}catch{}
 const responseFor=r=>request.method==="HEAD"?new Response(null,{status:r.status,headers:r.headers}):r;
 if(cached)return responseFor(cached);
 const fetcher=dependencies.fetcher??fetch,tokenProvider=dependencies.tokenProvider??driveToken;
 let image=null;
 // Thumbnail first, then independent public image URL, finally permission-checked original.
 for(const source of ["https://drive.google.com/thumbnail?id="+id+"&sz=w1200","https://lh3.googleusercontent.com/d/"+id+"=w1200"]){
  try{image=await publicImage(source,fetcher);}catch{}
  if(image)break;
 }
 if(!image)try{image=await originalImage(id,env,fetcher,tokenProvider)}catch{}
 if(!image)return fail(502,"Product image temporarily unavailable");
 if(cache){const task=cache.put(key,image.clone()).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(task);else await task;}
 return responseFor(image);
}
