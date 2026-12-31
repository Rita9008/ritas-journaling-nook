// Homepage campaign configuration. Stored in an isolated Durable Object, not product sheets.
const categories=["seasonal","new"];
const templates=["wisteria","paper","rose","midnight"];
const MAX_IMAGE=200000;
const blank=type=>({type,enabled:false,template:type==="seasonal"?"wisteria":"paper",titleEn:type==="seasonal"?"Seasonal collection":"New arrivals",titleZh:type==="seasonal"?"季度限定":"新品上线",subtitleEn:"",subtitleZh:"",ctaEn:"Explore",ctaZh:"去看看",product:"",start:"",end:"",image:"",fit:"contain"});
export const initialCampaign=()=>({revision:0,slides:categories.map(blank)});
const todayToronto=(now=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).filter(x=>["year","month","day"].includes(x.type)).reduce((o,x)=>(o[x.type]=x.value,o),{});
const dayKey=now=>{const p=todayToronto(now);return p.year+"-"+p.month+"-"+p.day};
const dayValid=v=>v===""||typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
function validImage(v){if(v==="")return true;if(typeof v!=="string"||v.length>MAX_IMAGE||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return false;try{const b=atob(v.slice(23));return b.length>4&&b.charCodeAt(0)===255&&b.charCodeAt(1)===216&&b.charCodeAt(b.length-2)===255&&b.charCodeAt(b.length-1)===217}catch{return false}}
export function validateCampaign(input){
 if(!input||!Number.isSafeInteger(input.revision)||input.revision<0||!Array.isArray(input.slides)||input.slides.length!==2)throw Error("配置格式错误");
 const slides=categories.map(type=>{
 const x=input.slides.find(s=>s?.type===type);if(!x)throw Error("缺少活动类型");
 const result={type};
 if(typeof x.enabled!=="boolean"||!templates.includes(x.template)||!["contain","cover"].includes(x.fit))throw Error("活动选项无效");
 Object.assign(result,{enabled:x.enabled,template:x.template,fit:x.fit});
 for(const [k,max] of Object.entries({titleEn:60,titleZh:35,subtitleEn:110,subtitleZh:65,ctaEn:25,ctaZh:14,product:100})){
  if(typeof x[k]!=="string"||x[k].length>max)throw Error("文字过长或格式错误："+k);result[k]=x[k].trim();
 }
 if(result.product&&!/^[A-Za-z0-9_-]{1,100}$/.test(result.product))throw Error("商品编号无效");
 if(!dayValid(x.start)||!dayValid(x.end)||(x.start&&x.end&&x.start>x.end))throw Error("日期范围无效");
 if(!validImage(x.image))throw Error("图片无效或过大，请重新上传");
 if(x.enabled&&(!result.titleEn||!result.titleZh))throw Error("发布前请填写中英文标题");
 return {...result,start:x.start,end:x.end,image:x.image};
 });
 return {revision:input.revision,slides};
}
export function publicCampaign(config,now=new Date()){
 const d=dayKey(now);
 return {slides:config.slides.filter(s=>s.enabled&&(!s.start||s.start<=d)&&(!s.end||s.end>=d)).map(({type,template,titleEn,titleZh,subtitleEn,subtitleZh,ctaEn,ctaZh,product,image,fit})=>({type,template,titleEn,titleZh,subtitleEn,subtitleZh,ctaEn,ctaZh,product,image,fit}))};
}
const response=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export async function campaignStorage(ctx,request){
 const url=new URL(request.url),sql=ctx.storage.sql;
 sql.exec("CREATE TABLE IF NOT EXISTS homepage_campaign (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)");
 const read=()=>{const row=sql.exec("SELECT payload FROM homepage_campaign WHERE id=1").toArray()[0];return row?JSON.parse(row.payload):initialCampaign()};
 if(request.method==="GET")return response(url.pathname==="/campaign/public"?publicCampaign(read()):read());
 if(request.method!=="PUT"||url.pathname!=="/campaign/admin")return response({error:"Method not allowed"},405);
 try{
  const raw=await request.text();if(raw.length>430000)return response({error:"图片或配置过大"},413);
  const next=validateCampaign(JSON.parse(raw));
  const saved=ctx.storage.transactionSync(()=>{const current=read();if(current.revision!==next.revision)return null;next.revision++;sql.exec("INSERT INTO homepage_campaign(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",JSON.stringify(next));return next});
  return saved?response(saved):response({error:"另一处已修改，请重新读取后编辑"},409);
 }catch(e){return response({error:e instanceof SyntaxError?"配置 JSON 无效":e.message||"无法保存"},400)}
}
export async function campaignRoute(request,env,url,admin=false){
 if(admin){if(!["GET","PUT"].includes(request.method))return response({error:"Method not allowed"},405);if(request.method==="PUT"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"||!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||"")))return response({error:"禁止跨站写入"},403);}
 else if(request.method!=="GET")return response({error:"Method not allowed"},405);
 try{const stub=env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName("rita-homepage-campaign-v1"));return await stub.fetch(new Request("https://quota.internal/campaign/"+(admin?"admin":"public"),{method:request.method,...(request.method==="PUT"?{body:request.body,headers:{"Content-Type":"application/json"}}:{})}));}catch{return response({error:"首页活动服务暂不可用"},503)}
}