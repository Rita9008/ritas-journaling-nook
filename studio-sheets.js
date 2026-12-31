// Server-side Sheets adapter. Credentials must be a Worker secret, never a static asset.
const SHEETS_ID="1MxGWSOdbnT6L5rLwvb7tdm060kD3SUn9KkPxtTGiEPs";
const API="https://sheets.googleapis.com/v4/spreadsheets/"+SHEETS_ID;
const TOKEN_URL="https://oauth2.googleapis.com/token";
const SCOPE="https://www.googleapis.com/auth/spreadsheets";
const out=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const fail=(status,message)=>Object.assign(new Error(message),{status});
const b64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const enc=x=>b64(new TextEncoder().encode(JSON.stringify(x)));
let cached=null;
async function accessToken(env){
 if(!env.GOOGLE_SERVICE_ACCOUNT_JSON)throw fail(503,"尚未配置 Google Sheets 私有连接");
 let account;try{account=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON)}catch{throw fail(503,"Google Sheets 私有连接配置无效")}
 if(!account.client_email||!account.private_key)throw fail(503,"Google Sheets 私有连接配置不完整");
 if(cached&&cached.email===account.client_email&&cached.until>Date.now())return cached.token;
 const now=Math.floor(Date.now()/1000);
 const input=enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:account.client_email,scope:SCOPE,aud:TOKEN_URL,iat:now,exp:now+3600});
 const pem=account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(input));
 const res=await fetch(TOKEN_URL,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:input+"."+b64(new Uint8Array(sig))})});
 if(!res.ok)throw fail(502,"Google 身份验证失败，请检查服务账号");
 const data=await res.json();if(!data.access_token)throw fail(502,"Google 身份验证失败");
 cached={email:account.client_email,token:data.access_token,until:Date.now()+Math.max(0,Number(data.expires_in||3600)-120)*1000};
 return cached.token;
}
async function sheets(env,path,options={}){
 const token=await accessToken(env);
 const res=await fetch(API+path,{...options,headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"}});
 if(!res.ok){if(res.status===401)cached=null;throw fail(502,"Google Sheets 请求失败（"+res.status+"），请检查权限或稍后重试");}
 return res.json();
}
const cell=(v)=>v==null?"":v;
const str=v=>String(cell(v));
const mainHeaders={tab_key:0,sub_tab_key:1,kind_key:2,id:3,brand:4,name:6,variant:7,specs:8,image:9,status:12,sku_sync_check:19};
const skuHeaders={product_name:0,style:1,package:2,specs:3,price_cad:4,price_override:5,stock:6,weight_g:7,status:8,sku_id:10,parent_id:11,image_override:18};
function verify(headers,expected){for(const [k,i] of Object.entries(expected))if(headers[i]!==k)throw fail(409,"表格列结构已变化，请先检查 "+k);}
function parseGrid(values,kind){
 const [headers=[],...rows]=values||[];
 verify(headers,kind==="main"?mainHeaders:skuHeaders);
 const data=rows.map((r,i)=>kind==="main"?
 {row:i+2,id:str(r[3]),name:str(r[6]),style:str(r[7]),spec:str(r[8]),status:str(r[12]),syncCheck:str(r[19]),tab:str(r[0]),sub:str(r[1]),kind:str(r[2]),brand:str(r[4]),image:str(r[9])}:
 {row:i+2,id:str(r[10]),parent:str(r[11]),name:str(r[0]),style:str(r[1]),pack:str(r[2]),spec:str(r[3]),price:cell(r[4]),priceOverride:cell(r[5]),stock:cell(r[6]),weight:cell(r[7]),status:str(r[8]),image:str(r[18])}
 ).filter(r=>r.id&&(kind==="sku"||r.name));
 const ids=new Set();for(const r of data){if(ids.has(r.id))throw fail(409,"发现重复编号，暂停编辑，请检查表格");ids.add(r.id)}
 return data;
}
async function getCatalog(env){
 const p=new URLSearchParams();p.append("ranges","MAIN!A1:T");p.append("ranges","SKU!A1:S");p.set("valueRenderOption","UNFORMATTED_VALUE");
 const data=await sheets(env,"/values:batchGet?"+p.toString());
 return {date:new Date().toISOString(),products:parseGrid(data.valueRanges?.[0]?.values,"main"),skus:parseGrid(data.valueRanges?.[1]?.values,"sku")};
}
const skuFields={priceOverride:["F",v=>v===""||typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=100000&&Math.abs(v*100-Math.round(v*100))<1e-6],stock:["G",v=>v===""||Number.isSafeInteger(v)&&v>=0&&v<=1000000],weight:["H",v=>v===""||typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1000000],status:["I",v=>["Draft","Active","Hidden"].includes(v)]};
const mainFields={name:["G",v=>typeof v==="string"&&v.trim().length>0&&v.length<=1000],style:["H",v=>typeof v==="string"&&v.length<=2000],spec:["I",v=>typeof v==="string"&&v.length<=5000],status:["M",v=>["Active","Hidden","Pending"].includes(v)]};
const equal=(a,b)=>cell(a)===cell(b);
async function editCatalog(request,env,url){
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")throw fail(403,"禁止跨站写入");
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))throw fail(415,"需要 JSON");
 const raw=await request.text();if(raw.length>20000)throw fail(413,"请求过大");
 let b;try{b=JSON.parse(raw)}catch{throw fail(400,"无效 JSON")}
 const kind=b?.kind, id=b?.id, changes=b?.changes, expected=b?.expected;
 if(!["main","sku"].includes(kind)||typeof id!=="string"||id.length>200||!changes||Array.isArray(changes)||typeof changes!=="object"||!expected||typeof expected!=="object")throw fail(400,"缺少有效编辑参数");
 const rules=kind==="sku"?skuFields:mainFields,keys=Object.keys(changes);
 if(!keys.length||keys.some(k=>!Object.hasOwn(rules,k)||!rules[k][1](changes[k])||!Object.hasOwn(expected,k)))throw fail(400,"字段或输入值无效");
 const catalog=await getCatalog(env),row=(kind==="sku"?catalog.skus:catalog.products).find(r=>r.id===id);
 if(!row)throw fail(404,"编号不存在，请刷新");
 if(keys.some(k=>!equal(row[k],expected[k])))throw fail(409,"记录已变化，请刷新后再编辑");
 if(kind==="sku"){
  const next={...row,...changes};
  if(next.status==="Active"&&(!(typeof next.stock==="number"&&Number.isSafeInteger(next.stock)&&next.stock>=0)||!(typeof (next.priceOverride===""?(Object.hasOwn(changes,"priceOverride")?null:next.price):next.priceOverride)==="number")||(next.priceOverride===""?(Object.hasOwn(changes,"priceOverride")?0:next.price):next.priceOverride)<=0))throw fail(400,"Active 需要已确认库存及有效售价；清除手动价后请先保存为 Draft，再核实自动价");
 }
 const sheet=kind==="sku"?"SKU":"MAIN";
 const data=keys.map(k=>({range:sheet+"!"+rules[k][0]+row.row,values:[[changes[k]]]}));
 if(kind==="main"&&keys.some(k=>["name","style","spec"].includes(k)))data.push({range:"MAIN!T"+row.row,values:[["后台修改；待运行 SKU 同步宏"]]});
 // Update only changed, whitelisted cells. RAW preserves text and prevents formula injection.
 await sheets(env,"/values:batchUpdate",{method:"POST",body:JSON.stringify({valueInputOption:"RAW",data})});
 // This is an owner edit, not an atomic inventory transaction. Verify after write; never auto-retry writes.
 const fresh=await getCatalog(env);
 const saved=(kind==="sku"?fresh.skus:fresh.products).find(r=>r.id===id);
 if(!saved||keys.some(k=>!equal(saved[k],changes[k])))throw fail(409,"已发出写入，但回读未匹配；请到表格核实，不要重复提交");
 return out({ok:true,catalog:fresh});
}
export async function studioCatalog(request,env,url){
 try{
  if(request.method==="GET")return out(await getCatalog(env));
  if(request.method==="PATCH")return await editCatalog(request,env,url);
  return out({error:"Method not allowed"},405);
 }catch(e){return out({error:e.status?e.message:"Google Sheets 连接异常，请检查配置或稍后刷新；写入失败时请先核实表格"},e.status||502)}
}
