/* Owner-managed catalog color themes. Isolated Durable Object settings.
 * Add a future deployed theme to THEME_DIRECTORY once; owner then controls release in the UI.
 */
export const THEME_DIRECTORY=Object.freeze([
 Object.freeze({id:"atelier",path:"/atelier",asset:"/",en:"Atelier",zh:"法式纸品工作室",descriptionEn:"Warm cream · botanical details",descriptionZh:"奶油色 · 法式花草",color:"#eee5d7",accent:"#69765e",symbol:"✿"}),
 Object.freeze({id:"snow",path:"/snow",asset:"/snow",en:"Snow Edition",zh:"冬日余白",descriptionEn:"Misty blue · snowy pines",descriptionZh:"雾蓝色 · 雪地松林",color:"#e2edf3",accent:"#638497",symbol:"❄"}),
 Object.freeze({id:"sakura",path:"/sakura",asset:"/sakura",en:"Sakura Edition",zh:"樱花留白",descriptionEn:"Ivory · soft blush · cherry blossoms",descriptionZh:"米白 · 雾粉 · 樱花留白",color:"#f4e8e8",accent:"#96727c",symbol:"✿"}),
 Object.freeze({id:"teddy",path:"/teddy",asset:"/teddy",en:"Cozy Teddy Edition",zh:"小熊礼物铺",descriptionEn:"English vintage · navy · dusty rose",descriptionZh:"英式古董礼物店 · 海军蓝 · 暗玫瑰粉",color:"#e9d6dc",accent:"#243c59",symbol:"♡"}),
 Object.freeze({id:"wisteria",path:"/wisteria",asset:"/wisteria",en:"Wisteria Romance",zh:"紫藤花语",descriptionEn:"Icy mint · lavender · romantic stationery",descriptionZh:"清透水绿 · 浅紫藤 · 浪漫纸品",color:"#d8f5eb",accent:"#8768ae",symbol:"✧"}),
 Object.freeze({id:"rose",path:"/rose",asset:"/rose",en:"Le Jardin des Roses",zh:"玫瑰花房",descriptionEn:"French romance · forest green · rose pink",descriptionZh:"法式浪漫 · 墨绿 · 玫瑰粉",color:"#f2d8df",accent:"#234839",symbol:"❀"})
]);
const byId=new Map(THEME_DIRECTORY.map(t=>[t.id,t]));
const BOOT=Object.freeze({revision:0,defaultTheme:"wisteria",seasonalTheme:"snow",landing:"default"});
const namespace="rita-theme-settings-v1";
const previews=new Set(["customer","live","sku"]);
const publicMeta=({asset,...style})=>({...style});
const json=(body,status=200,owner=false)=>Response.json(body,{status,headers:{"Cache-Control":owner?"private, no-store":"no-store","X-Content-Type-Options":"nosniff"}});
const unavailable=()=>new Response("Store theme settings temporarily unavailable. Please refresh shortly.",{status:503,headers:{"Content-Type":"text/plain; charset=UTF-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const redirect=(url,owner=false)=>new Response(null,{status:302,headers:{Location:url.href,"Cache-Control":owner?"private, no-store":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
function validateValues(v){
 if(!v||typeof v!=="object"||Array.isArray(v)||!byId.has(v.defaultTheme)||v.seasonalTheme!==null&&!byId.has(v.seasonalTheme))throw Error("请选择已存在的默认及当季主题");
 if(v.seasonalTheme===v.defaultTheme)throw Error("当季限定主题不能和默认主题相同");
 if(!["default","seasonal"].includes(v.landing)||v.landing==="seasonal"&&!v.seasonalTheme)throw Error("当季主题未启用，不能设为优先入口");
 return {defaultTheme:v.defaultTheme,seasonalTheme:v.seasonalTheme,landing:v.landing};
}
export function validateThemePatch(body){
 if(!body||Object.keys(body).sort().join(",")!=="defaultTheme,expectedRevision,landing,seasonalTheme"||!Number.isSafeInteger(body.expectedRevision)||body.expectedRevision<0||body.expectedRevision>=Number.MAX_SAFE_INTEGER)throw Error("设置或版本无效，请刷新后重试");
 return {expectedRevision:body.expectedRevision,...validateValues(body)};
}
function checkedStored(v){if(!Number.isSafeInteger(v?.revision)||v.revision<0)throw Error("主题配置版本无效");return {revision:v.revision,...validateValues(v)}}
export function publicThemes(config=BOOT){
 const v=validateValues(config),allowed=[v.defaultTheme,...(v.seasonalTheme?[v.seasonalTheme]:[])],currentTheme=v.landing==="seasonal"?v.seasonalTheme:v.defaultTheme;
 // No revision or unavailable styles are exposed to unauthenticated shoppers.
 return {...v,currentTheme,allowed,themes:allowed.map(id=>publicMeta(byId.get(id)))};
}
function ownerThemes(config){return {...publicThemes(config),revision:config.revision,directory:THEME_DIRECTORY.map(publicMeta)};}
export async function themeStorage(ctx,request){
 const url=new URL(request.url),isPublic=url.pathname==="/themes/public",isAdmin=url.pathname==="/themes/admin";
 if(!isPublic&&!isAdmin)return json({error:"Not found"},404);
 const sql=ctx.storage.sql;
 sql.exec("CREATE TABLE IF NOT EXISTS theme_settings (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)");
 const read=()=>{const row=sql.exec("SELECT payload FROM theme_settings WHERE id=1").toArray()[0];return row?checkedStored(JSON.parse(row.payload)):{...BOOT};};
 if(request.method==="GET"){try{const v=read();return json(isAdmin?ownerThemes(v):publicThemes(v),200,isAdmin)}catch{return json({error:"主题设置暂不可用"},503,isAdmin);}}
 if(!isAdmin||request.method!=="PATCH")return json({error:"Method not allowed"},405,isAdmin);
 let patch;
 try{const raw=await request.text();if(raw.length>10000)return json({error:"主题设置过大"},413,true);patch=validateThemePatch(JSON.parse(raw));}
 catch(e){return json({error:e.message||"主题设置无效"},400,true)}
 try{
  const saved=ctx.storage.transactionSync(()=>{
   const current=read();if(current.revision!==patch.expectedRevision)return null;
   const next={revision:current.revision+1,defaultTheme:patch.defaultTheme,seasonalTheme:patch.seasonalTheme,landing:patch.landing};
   sql.exec("INSERT INTO theme_settings(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",JSON.stringify(next));
   // Verify the persisted value before accepting the mutation.
   const actual=read();
   if(JSON.stringify(actual)!==JSON.stringify(next))throw Error("主题设置回读不一致");
   return actual;
  });
  return saved?json(ownerThemes(saved),200,true):json({error:"另一处已经修改此配置，请刷新后再编辑"},409,true);
 }catch{return json({error:"主题设置未能确认，请重新读取；不要重复保存"},503,true);}
}
function stub(env){return env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName(namespace));}
export async function themesRoute(request,env,url,admin=false){
 if(!admin&&request.method!=="GET")return json({error:"Method not allowed"},405);
 if(admin&&!["GET","PATCH"].includes(request.method))return json({error:"Method not allowed"},405,true);
 if(admin&&request.method==="PATCH"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"||!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||"")))return json({error:"禁止跨站写入"},403,true);
 try{
  // This is called only after the Worker has authenticated an owner for admin=true.
  const raw=request.method==="PATCH"?await request.text():null;
  if(raw!==null&&raw.length>10000)return json({error:"主题设置过大"},413,true);
  return await stub(env).fetch(new Request("https://quota.internal/themes/"+(admin?"admin":"public"),{method:request.method,...(raw!==null?{body:raw,headers:{"Content-Type":"application/json"}}:{})}));
 }catch{return json({error:"主题设置服务暂不可用"},503,admin)}
}
async function released(env){
 const r=await stub(env).fetch(new Request("https://quota.internal/themes/public"));
 if(!r.ok)throw Error("Theme configuration unavailable");
 const body=await r.json();return publicThemes(body);
}
export function classifyThemePath(pathname){
 let raw;try{raw=decodeURIComponent(pathname)}catch{return null}
 raw=raw.replace(/\/+$/,"").toLowerCase();
 if(raw===""||raw==="/index"||raw==="/index.html")return {entry:true,explicitIndex:raw!==""};
 const match=raw.match(/^\/([a-z0-9-]+)(?:\.html)?$/);
 if(match&&byId.has(match[1]))return {entry:false,id:match[1]};
 return null;
}
function previewMethod(url){
 const p=url.searchParams.get("preview");
 return previews.has(p)?p:url.searchParams.get("live")==="1"?"live":null;
}
export function themeDecision(url,config){
 const route=classifyThemePath(url.pathname);if(!route)return null;
 const cfg=publicThemes(config),preview=previewMethod(url);
 if(preview){
  const id=route.entry?(route.explicitIndex?"atelier":cfg.currentTheme):route.id;
  const target=new URL("/admin/theme-preview",url);
  target.search=url.search;target.searchParams.set("theme",id);target.searchParams.set("preview",preview);target.searchParams.delete("live");
  return {kind:"private-preview",target};
 }
 const id=route.entry||!cfg.allowed.includes(route.id)?cfg.currentTheme:route.id,theme=byId.get(id);
 // Root and explicit index.html always follow saved entry. /atelier is the explicit legacy Atelier theme.
 if(route.entry||route.id!==id||url.pathname!==theme.path){
  const target=new URL(theme.path,url);target.search=url.search;for(const flag of ["preview","live","theme","owner","admin"])target.searchParams.delete(flag);return {kind:"redirect",target};
 }
 return {kind:"asset",theme};
}
function privateHeaders(headers){
 const out=new Headers(headers);out.set("Cache-Control","private, no-store");out.set("Referrer-Policy","no-referrer");out.set("X-Frame-Options","DENY");out.set("X-Content-Type-Options","nosniff");
 return out;
}
export async function publicThemePage(request,env,url){
 const path=classifyThemePath(url.pathname);if(!path)return null;
 if(!["GET","HEAD"].includes(request.method))return json({error:"Method not allowed"},405);
 // An explicit theme preview can redirect to the auth gate even if the release storage is temporarily unavailable.
 if(previewMethod(url)&&(!path.entry||path.explicitIndex)){
  const id=path.entry?"atelier":path.id,target=new URL("/admin/theme-preview",url);target.search=url.search;target.searchParams.set("theme",id);target.searchParams.set("preview",previewMethod(url));target.searchParams.delete("live");return redirect(target,true);
 }
 let config;try{config=await released(env)}catch{return unavailable()}
 const decision=themeDecision(url,config);
 if(decision.kind!=="asset")return redirect(decision.target,decision.kind==="private-preview");
 // /atelier has no separate static file; the root asset index.html is the Atelier design.
 if(decision.theme.id==="atelier"){
  const asset=new URL(decision.theme.asset,url);return env.ASSETS.fetch(new Request(asset,{method:request.method}));
 }
 return env.ASSETS.fetch(request);
}
export async function ownerThemePreview(request,env,url){
 // Caller must already have passed the Worker Access JWT gate.
 if(!["GET","HEAD"].includes(request.method))return json({error:"Method not allowed"},405,true);
 const theme=byId.get(url.searchParams.get("theme"));if(!theme)return json({error:"主题不存在"},400,true);
 const p=previewMethod(url);
 if(!p){const target=new URL(url);target.searchParams.set("preview","customer");target.searchParams.delete("live");return redirect(target,true);}
 try{
  const asset=new URL(theme.asset,url),r=await env.ASSETS.fetch(new Request(asset,{method:request.method,headers:{Accept:"text/html"}}));
  if(!r.ok)return json({error:"主题文件暂不可用"},503,true);
  const headers=privateHeaders(r.headers);
  if(request.method==="HEAD")return new Response(null,{status:200,headers});
  const html=await r.text(),pattern=/<head\b[^>]*>/i;
  if(!pattern.test(html))return json({error:"主题页面格式无法预览"},503,true);
  const rendered=html.replace(pattern,m=>m+'<base href="/"><meta name="rita-owner-theme-preview" content="'+theme.id+'">');
  for(const name of ["Content-Length","Content-Encoding","ETag","Last-Modified"])headers.delete(name);
  headers.set("Content-Type","text/html; charset=UTF-8");
  return new Response(rendered,{status:200,headers});
 }catch{return json({error:"主题预览暂不可用"},503,true)}
}
