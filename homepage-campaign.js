// Homepage campaign configuration. Stored in an isolated Durable Object, not product sheets.
const categories=["seasonal","new","featured","sale","custom"];
const templates=["follow","wisteria","paper","rose","midnight","snow","sakura","teddy"];
const MAX_IMAGE=200000;
const blank=type=>({type,enabled:false,template:type==="seasonal"?"wisteria":"paper",titleEn:type==="seasonal"?"Seasonal collection":"New arrivals",titleZh:type==="seasonal"?"季度限定":"新品上线",subtitleEn:"",subtitleZh:"",ctaEn:"Explore",ctaZh:"去看看",product:"",start:"",end:"",image:"",fit:"contain"});
const defaults={paletteMode:"follow",transition:"gradient",strength:65,decor:"auto",motion:"float",targetMode:"all",ids:[],category:"",keywords:"",sort:"default"};
const migrate=x=>({...x,autoplay:x.autoplay!==false,seconds:[5,7,10].includes(x.seconds)?x.seconds:7,slides:x.slides.map((s,i)=>({...defaults,...s,id:s.id||"legacy-"+i,targetMode:s.targetMode||(s.product?"selected":"all"),ids:s.ids||(s.product?[s.product]:[])}))});
export const initialCampaign=()=>migrate({revision:0,slides:categories.slice(0,2).map(blank)});
const todayToronto=(now=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now).filter(x=>["year","month","day"].includes(x.type)).reduce((o,x)=>(o[x.type]=x.value,o),{});
const dayKey=now=>{const p=todayToronto(now);return p.year+"-"+p.month+"-"+p.day};
const dayValid=v=>v===""||typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
function validImage(v){if(v==="")return true;if(typeof v!=="string"||v.length>MAX_IMAGE||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return false;try{const b=atob(v.slice(23));return b.length>4&&b.charCodeAt(0)===255&&b.charCodeAt(1)===216&&b.charCodeAt(b.length-2)===255&&b.charCodeAt(b.length-1)===217}catch{return false}}
export function validateCampaign(input){
 if(!input||!Number.isSafeInteger(input.revision)||input.revision<0||!Array.isArray(input.slides)||input.slides.length>5)throw Error("配置格式错误");
 input=migrate(input);const seen=new Set();
 const slides=input.slides.map(x=>{
 const type=x.type;if(!categories.includes(type)||typeof x.id!=="string"||! /^[A-Za-z0-9_-]{1,80}$/.test(x.id)||seen.has(x.id))throw Error("活动编号或类型无效");seen.add(x.id);
 const result={type,id:x.id};if(!["follow","fixed"].includes(x.paletteMode))throw Error("配色模式无效");result.paletteMode=x.paletteMode;
 if(typeof x.enabled!=="boolean"||!templates.includes(x.template)||!["contain","cover"].includes(x.fit))throw Error("活动选项无效");
 Object.assign(result,{enabled:x.enabled,template:x.template,fit:x.fit});
 for(const [k,max] of Object.entries({titleEn:60,titleZh:35,subtitleEn:110,subtitleZh:65,ctaEn:25,ctaZh:14,product:100})){
  if(typeof x[k]!=="string"||x[k].length>max)throw Error("文字过长或格式错误："+k);result[k]=x[k].trim();
 }
 if(result.product&&!/^[A-Za-z0-9_-]{1,100}$/.test(result.product))throw Error("商品编号无效");
 if(!dayValid(x.start)||!dayValid(x.end)||(x.start&&x.end&&x.start>x.end))throw Error("日期范围无效");
 if(!validImage(x.image))throw Error("图片无效或过大，请重新上传");
 if(x.enabled&&(!result.titleEn||!result.titleZh))throw Error("发布前请填写中英文标题");
 for(const [k,allowed] of Object.entries({transition:["none","gradient","glass","veil","glow"],decor:["auto","none","petals","stars","houses","paper"],motion:["static","float","tilt"],targetMode:["all","selected","filter","collection"],sort:["default","low","high","stock","name"]})){if(!allowed.includes(x[k]))throw Error("活动选项无效："+k);result[k]=x[k]}
 if(!Number.isInteger(x.strength)||x.strength<0||x.strength>100)throw Error("融合强度无效");result.strength=x.strength;
 if(!Array.isArray(x.ids)||x.ids.length>100||x.ids.some(id=>typeof id!=="string"||! /^[A-Za-z0-9_-]{1,100}$/.test(id)))throw Error("商品集合无效");result.ids=[...new Set(x.ids)];
 if(typeof x.category!=="string"||x.category.length>100||! /^[A-Za-z0-9_:-]*$/.test(x.category)||typeof x.keywords!=="string"||x.keywords.length>200)throw Error("专题筛选无效");
 result.category=x.category;result.keywords=x.keywords.trim();
 if(x.enabled&&x.targetMode==="selected"&&!result.ids.length)throw Error("指定商品活动至少选择一件商品");
 return {...result,start:x.start,end:x.end,image:x.image};
 });
 return {revision:input.revision,autoplay:input.autoplay,seconds:input.seconds,slides};
}
export function campaignStatus(config,now=new Date()){
 const d=dayKey(now);return {date:d,revision:config.revision,slides:config.slides.map(s=>({id:s.id,reason:!s.enabled?"disabled":s.start&&s.start>d?"scheduled":s.end&&s.end<d?"expired":"published"}))};
}
export function publicCampaign(config,now=new Date()){
 const d=dayKey(now);
 config=migrate(config);return {version:3,revision:config.revision,autoplay:config.autoplay,seconds:config.seconds,slides:config.slides.filter(s=>s.enabled&&(!s.start||s.start<=d)&&(!s.end||s.end>=d)).map(({enabled,start,end,...s})=>s)};
}
const response=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export async function campaignStorage(ctx,request){
 const url=new URL(request.url),sql=ctx.storage.sql;
 sql.exec("CREATE TABLE IF NOT EXISTS homepage_campaign (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)");
 const read=()=>{const row=sql.exec("SELECT payload FROM homepage_campaign WHERE id=1").toArray()[0];return row?migrate(JSON.parse(row.payload)):initialCampaign()};
 if(request.method==="GET"){const current=read();return response(url.pathname==="/campaign/public"?publicCampaign(current):{...current,publication:campaignStatus(current)});}
 if(request.method!=="PUT"||url.pathname!=="/campaign/admin")return response({error:"Method not allowed"},405);
 try{
  const raw=await request.text();if(raw.length>1100000)return response({error:"图片或配置过大"},413);
  const next=validateCampaign(JSON.parse(raw));
  const saved=ctx.storage.transactionSync(()=>{const current=read();if(current.revision!==next.revision)return null;next.revision++;sql.exec("INSERT INTO homepage_campaign(id,payload) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",JSON.stringify(next));return next});
  return saved?response({...saved,publication:campaignStatus(saved)}):response({error:"另一处已修改，请重新读取后编辑"},409);
 }catch(e){return response({error:e instanceof SyntaxError?"配置 JSON 无效":e.message||"无法保存"},400)}
}
export async function campaignRoute(request,env,url,admin=false){
 if(admin){if(!["GET","PUT"].includes(request.method))return response({error:"Method not allowed"},405);if(request.method==="PUT"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"||!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||"")))return response({error:"禁止跨站写入"},403);}
 else if(request.method!=="GET")return response({error:"Method not allowed"},405);
 try{const stub=env.SURPRISE_QUOTA.get(env.SURPRISE_QUOTA.idFromName("rita-homepage-campaign-v1"));return await stub.fetch(new Request("https://quota.internal/campaign/"+(admin?"admin":"public"),{method:request.method,...(request.method==="PUT"?{body:request.body,headers:{"Content-Type":"application/json"}}:{})}));}catch{return response({error:"首页活动服务暂不可用"},503)}
}