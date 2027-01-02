// Private, revisioned US customs classification configuration. Never edits product or stock Sheets.
const TABLE="us_tariffs_v1", HISTORY="us_tariffs_history_v1";
const categories=["washi","pet-roll","pet-flat","paper-litho","paper-other","bound-memo","loose-memo","paper-sticker","mixed","other"];
export const fallbackRate=15;
const origins=["CN","JP","TW","CA"];
const htsSource="https://hts.usitc.gov/";
const ustr="https://public-inspection.federalregister.gov/2026-15181.pdf";
const section338="https://public-inspection.federalregister.gov/2026-14997.pdf ; https://www.whitehouse.gov/wp-content/uploads/2026/10/2026ModifyingAuto338.prc_.AnnexII-2.pdf";
const descriptions={"washi":["4811.41.2100","Self-adhesive paper tape",37.5],"pet-roll":["3919.10.20","Self-adhesive PET roll ≤20cm",43.3],"pet-flat":["3919.90.5060","Flat self-adhesive PET stickers",43.3],"paper-litho":["4911.91.2040","Lithographic paper print ≤0.51mm",12.5],"paper-other":["4911.91.4040","Other printed decorative paper",20],"bound-memo":["4820.10.20","Bound memo or notebook",37.5],"loose-memo":["4811.90.90","Rectangular loose printed writing stationery (provisional heading)",37.5]};
const seedRules=()=>Object.entries(descriptions).flatMap(([category,[hts,composition,cn]])=>origins.map(origin=>({id:category+"-"+origin,category,origin,hts,composition,rate:origin==="CN"?cn:origin==="JP"?12.5:origin==="TW"?10:category==="washi"||category==="paper-litho"||category==="loose-memo"?null:50,status:"review",reference:htsSource+" ; "+(origin==="CA"?section338:ustr)})));
const callError=(status,message)=>{throw Object.assign(Error(message),{status})};
const answer=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const str=(x,max=500)=>{if(x==null)return "";if(typeof x!=="string"||x.length>max)callError(400,"Invalid tariff field");return x.trim()};
const rate=x=>{if(x==null||x==="")return null;if(typeof x!=="number"||!Number.isFinite(x)||x<0||x>1000||Math.abs(x*100-Math.round(x*100))>1e-7)callError(400,"Invalid tariff percentage");return x};
const code=x=>{const s=str(x,20).replace(/\./g,"");if(s&&!/^\d{4,10}$/.test(s))callError(400,"Invalid HTS code");return s};
const status=x=>{if(!["review","verified"].includes(x))callError(400,"Invalid review status");return x};
const origin=x=>{const s=str(x,2).toUpperCase();if(s&&!origins.includes(s))callError(400,"Unsupported origin");return s};
const fields=x=>({origin:origin(x.origin),hts:code(x.hts),composition:str(x.composition),rate:rate(x.rate),status:status(x.status),reference:str(x.reference,2000)});
function complete(x){return origins.includes(x.origin)&&/^\d{10}$/.test(x.hts)&&!!x.composition&&x.rate!==null&&typeof x.rate==="number"&&!!x.reference}
function effective(a,r){return {origin:a.origin||r?.origin||"",hts:a.hts||r?.hts||"",composition:a.composition||r?.composition||"",rate:a.rate??r?.rate??null,reference:a.reference||r?.reference||""}}
const signature=(p,o)=>JSON.stringify([p.id,p.kind,p.tab,p.sub,o.style,o.pack,o.spec,material(p,o)]);
function material(p,o){return (p.details||[]).filter(d=>d.style===o.style||(!o.style&&d.style==="默认款")).map(d=>d.material||"").join(" / ")}
function detailFor(p,o){const rows=(p.details||[]).filter(d=>d.style===o.style||(!o.style&&d.style==="默认款"));return rows.length===1?rows[0]:{}}
export function candidate(p,o){
 const d=detailFor(p,o),m=[d.material,d.materialEn,o.style,o.styleEn].filter(Boolean).join(" "),name=[p.name,p.nameEn].join(" "),local=[m,o.pack,o.spec].join(" "),kind=String(p.kind||"").toLowerCase(), isPack=/^Pack_|craft_pack/i.test(p.id+" "+p.tab);
 if(isPack)return "mixed";
 // Classify exact sold style first. Series names often contain both paper and PET sibling options.
 const pet=/\bPET\b|聚对苯二甲酸乙二醇酯|聚酯薄膜/i.test(m),paper=/和纸|washi|书写纸|刚古纸|牛皮纸|牛纸|棉纸|硫酸纸|白牛|蒙肯纸|paper/i.test(m),fabric=/布贴|聚酯纤维|fabric|毛毡|felt|刺绣|embroid|纺织|布条/i.test(m);
 if(fabric)return "other";
 const roll=/整卷|full roll|\d+(?:\.\d+)?\s*(?:cm|mm|m)\b/i.test([o.pack,o.spec].join(" ")),styleTape=/胶带|tape|贴纸卷|sticker roll/i.test(m),styleSticker=/贴纸|sticker/i.test(m)&&!styleTape,styleMemo=/便签|memo/i.test(m)&&!styleTape;
 const tape=roll&&(/^tapes?$/.test(kind)||styleTape||/胶带|tape/i.test(name))||styleTape&&!styleSticker;
 const sticker=!tape&&(/^stickers?$/.test(kind)||styleSticker||/不干胶|self.adhesive/i.test(m));
 if(tape){
  if(pet&&!paper)return "pet-roll";
  if(paper&&!pet)return "washi";
  // A title may be used only for a single material, not a multi-material family.
  if(!pet&&!paper&&!/和纸|washi|书写纸|paper/i.test(m)&&/\bPET\b/i.test(name)&&!/和纸|washi|书写纸|paper/i.test(name))return "pet-roll";
  if(!pet&&!paper&&/和纸|washi|书写纸|刚古纸/i.test(name)&&!/\bPET\b|PVC|塑料/i.test(name))return "washi";
  return "other";
 }
 if(sticker){
  if(pet&&!paper&&!/转印|transfer|PVC/i.test(m+" "+name))return "pet-flat";
  if(paper||/书写纸|和纸|牛皮纸|纸质/i.test(name))return "paper-sticker";
  return "other";
 }
 if(/^memos?$/.test(kind)||styleMemo){
  if(/日历|台历|calendar|机关书|folding/i.test(name+" "+m))return "other";
  const dieCut=/异形|刀模|die.cut|折叠|fold|插槽/i.test([d.finish,d.finishEn,d.detailSummary,d.detailSummaryEn,name].join(" "));
  const book=/便签本|纸砖|memo pad|notebook|笔记本/i.test(name+" "+m+" "+(d.detailSummary||"")+" "+(d.detailSummaryEn||""));
  if(!dieCut&&book&&/^(?:整本|full book)$/i.test(String(o.pack).trim()))return "bound-memo";
  const rectangular=/^\s*\d+(?:\.\d+)?\s*[×xX*]\s*\d+(?:\.\d+)?\s*mm\s*$/i.test(String(d.dimensions||"").replace(/\s/g,""));
  const printed=/\d+\s*(?:图|款|designs?)|印刷|printed|图案/i.test([d.detailSummary,d.detailSummaryEn,d.finish].join(" "));
  if(!dieCut&&paper&&rectangular&&printed&&/分装|small pack|整包|full pack/i.test(o.pack||""))return "loose-memo";
  return "other";
 }
 return "other";
}
function estimatedOrigin(p,o){
 const tab=String(p.tab||"").toLowerCase(),sub=String(p.sub||"").toLowerCase(),specific=[p.name,p.nameEn,p.brand,o.style,o.styleEn,p.kind].join(" ");
 if(/加拿大自印|本地自印|加拿大印制|printed in canada|self.printed in canada|canada self.print/i.test(specific)||/^(?:ca|canada|self-print-ca|canadian)$/.test(tab))return {origin:"CA",reason:"Owner assumption: Canadian self-print category; origin and USMCA eligibility unconfirmed"};
 if(/^jp$|japan|japanese|日本/.test(tab)||/^jp$|japan|japanese|日本/.test(sub))return {origin:"JP",reason:"Owner assumption from Japanese catalog tag; actual manufacture not verified"};
 if(/^tw$|taiwan|taiwanese|台湾|臺灣/.test(tab)||/^tw$|taiwan|taiwanese|台湾|臺灣/.test(sub))return {origin:"TW",reason:"Owner assumption from Taiwan catalog tag; actual manufacture not verified"};
 return {origin:"CN",reason:"Owner assumption: other imported, AVER, Hot Sale and craft packs China; actual manufacture not verified"};
}
export function estimateFor(p,o){
 const cat=candidate(p,o),{origin,reason}=estimatedOrigin(p,o),d=descriptions[cat],ca=origin==="CA",caCovered=ca&&["pet-roll","pet-flat","bound-memo","paper-other"].includes(cat),known=!!d&&(!ca||caCovered);
 return {classificationStatus:"estimated",estimatedOrigin:origin,estimatedHts:known?d[0].replace(/\./g,""):"",origin:"",hts:"",composition:known?d[1]:(cat==="paper-sticker"?"Paper sticker; exact HTS requires review":cat==="mixed"?"Mixed craft materials; component breakdown requires review":"Unclassified material or format"),rate:known?(caCovered?50:origin==="CN"?d[2]:origin==="JP"?12.5:10):fallbackRate,estimateReason:reason+"; "+(known?"Provisional tariff category/rate (HTSUS https://hts.usitc.gov/); exact HTS and import treatment require broker review":"Owner-approved 15% unclassified TEST estimate; actual rate may be higher; no HTS or origin verified")};
}
function init(ctx){const sql=ctx.storage.sql;sql.exec("CREATE TABLE IF NOT EXISTS "+TABLE+" (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL,data TEXT NOT NULL)");sql.exec("CREATE TABLE IF NOT EXISTS "+HISTORY+" (revision INTEGER PRIMARY KEY, saved_at TEXT NOT NULL,data TEXT NOT NULL)")}
function read(ctx){init(ctx);const row=ctx.storage.sql.exec("SELECT revision,data FROM "+TABLE+" WHERE id=1").toArray()[0];return row?{revision:row.revision,...JSON.parse(row.data)}:{revision:0,rules:seedRules(),assignments:[]}}
function productRows(catalog){return (catalog.items||[]).map(p=>({id:p.id,name:p.name||p.nameEn,options:(p.options||[]).filter(o=>o.current!==false).map(o=>{const e=estimateFor(p,o);return {id:o.id,style:o.style,pack:o.pack,spec:o.spec,material:material(p,o),category:candidate(p,o),candidateCategory:candidate(p,o),candidateHts:descriptions[candidate(p,o)]?.[0]||"",estimatedOrigin:e.estimatedOrigin,estimatedHts:e.estimatedHts,estimatedRate:e.rate,estimateReason:e.estimateReason,signature:signature(p,o)}})}))}
export function validateTariffConfig(body,prior,catalog){
 if(body.revision!==prior.revision)callError(409,"Tariff configuration changed; refresh first");
 if(!Array.isArray(body.rules)||body.rules.length>200||!Array.isArray(body.assignments)||body.assignments.length>10000)callError(400,"Invalid tariff configuration");
 const rules=body.rules.map(x=>{const id=str(x.id,100),category=str(x.category,30),r={id,category,...fields(x)};if(!/^[a-zA-Z0-9_-]+$/.test(id)||!categories.includes(category)||r.status==="verified"&&!complete(r))callError(400,"Verified rule requires complete 10-digit HTS, origin, composition, rate and reference");return r});
 const rm=new Map(rules.map(r=>[r.id,r]));if(rm.size!==rules.length)callError(400,"Duplicate rules");
 const pm=new Map(productRows(catalog).flatMap(p=>p.options.map(o=>[o.id,o]))),old=new Map(prior.assignments.map(a=>[a.skuId,a]));
 const assignments=body.assignments.map(x=>{const skuId=str(x.skuId,200),ruleId=str(x.ruleId,100),p=pm.get(skuId),r=rm.get(ruleId),a={skuId,ruleId,...fields(x)};
  if(!p){const existing=old.get(skuId);if(existing&&JSON.stringify({...existing,signature:undefined})===JSON.stringify(a))return existing;callError(400,"Unknown or historical SKU: "+skuId)}
  if(ruleId&&!r)callError(400,"Unknown category rule");
  if(a.status==="verified"&&r&&a.origin&&a.origin!==r.origin)callError(400,"Choose a verified rule for the actual country of origin");
  if(a.status==="verified"&&(!complete(effective(a,r))||r&&r.status!=="verified"))callError(400,"Verified SKU requires complete classification and a verified linked rule");
  const previous=old.get(skuId);const previousRule=prior.rules.find(x=>x.id===ruleId);if(previous?.status==="verified"&&a.status==="verified"&&previousRule&&r&&[previousRule.origin,previousRule.hts,previousRule.composition].join("|")!==[r.origin,r.hts,r.composition].join("|"))callError(409,"Rule classification changed; set linked SKU to review first");const unchanged=previous&&JSON.stringify({...previous,signature:undefined})===JSON.stringify(a);
  // Any changed classification must be reviewed explicitly; an unchanged stale assignment cannot automatically rebind to changed SKU facts.
  return {...a,signature:unchanged?previous.signature:p.signature};
 });
 if(new Set(assignments.map(a=>a.skuId)).size!==assignments.length)callError(400,"Duplicate SKU assignments");
 return {rules,assignments};
}
export function applyTariffs(catalog,config,privateFields=false){
 const rules=new Map(config.rules.map(r=>[r.id,r])),assignments=new Map(config.assignments.map(a=>[a.skuId,a]));
 return {...catalog,items:(catalog.items||[]).map(p=>({...p,options:(p.options||[]).map(o=>{const a=assignments.get(o.id),r=rules.get(a?.ruleId),e=a?effective(a,r):null;
 const verified=!!(a&&a.status==="verified"&&(!a.ruleId||r?.status==="verified")&&a.signature===signature(p,o)&&complete(e));
 const classification=verified?{...e,classificationStatus:"verified",estimatedOrigin:"",estimatedHts:"",estimateReason:"",category:r?.category||candidate(p,o)}:estimateFor(p,o);return {...o,dutyRate:classification.rate,dutyStatus:classification.classificationStatus,...(privateFields?{customsClassification:classification}:{})};
 })}))};
}
// Read and update from the same order DO, so submission sees a current classification snapshot.
export async function tariffStorage(ctx,request,readOwnerCatalog){
 try{const url=new URL(request.url);if(url.pathname.endsWith("/config")&&request.method==="GET")return answer(read(ctx));
  const catalog=await readOwnerCatalog();
  if(request.method==="GET"){const cfg=read(ctx);return answer({...cfg,products:productRows(catalog),fallbackRate});}
  if(request.method!=="PUT")callError(405,"Method not allowed");
  const raw=await request.text();if(raw.length>3*1024*1024)callError(413,"Tariff configuration too large");let body;try{body=JSON.parse(raw)}catch{callError(400,"Invalid JSON")}
  const cfg=ctx.storage.transactionSync(()=>{const prior=read(ctx),next=validateTariffConfig(body,prior,catalog),revision=prior.revision+1,data=JSON.stringify(next);ctx.storage.sql.exec("INSERT INTO "+TABLE+" VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data",revision,data);ctx.storage.sql.exec("INSERT INTO "+HISTORY+" VALUES(?,?,?)",revision,new Date().toISOString(),data);return {revision,...next}});
  return answer({...cfg,products:productRows(catalog)});
 }catch(e){return answer({error:e.status?e.message:"Tariff configuration temporarily unavailable"},e.status||503)}
}
export async function tariffRoute(request,env){const url=new URL(request.url);if(!["GET","PUT"].includes(request.method))return answer({error:"Method not allowed"},405);if(request.method==="PUT"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"))return answer({error:"Invalid origin"},403);const ns=env.SURPRISE_QUOTA,stub=ns.get(ns.idFromName("isolated-test-orders-v1"));return stub.fetch(new Request("https://orders.internal/internal/tariffs/owner",request))}
export async function tariffOverlay(catalog,env,privateFields=false){const ns=env.SURPRISE_QUOTA,stub=ns.get(ns.idFromName("isolated-test-orders-v1"));const res=await stub.fetch(new Request("https://orders.internal/internal/tariffs/config"));if(!res.ok)return {...catalog,items:(catalog.items||[]).map(p=>({...p,options:p.options.map(o=>({...o,dutyRate:null,dutyStatus:"review"}))}))};return applyTariffs(catalog,await res.json(),privateFields)}
export function tariffOverlayLocal(catalog,ctx){return applyTariffs(catalog,read(ctx),true)}
// Allocate discounted value in cents deterministically; aggregate duty rounding agrees with UI.
export function calculateCustoms(lines,subtotal,discount){
 const net=subtotal-discount;if(!subtotal||net<0)callError(400,"Invalid customs value");
 const rows=lines.map(l=>{const c=l.customsClassification;if(!c||!(c.classificationStatus==="verified"&&complete(c)||c.classificationStatus==="estimated"&&typeof c.rate==="number"&&Number.isFinite(c.rate)&&c.rate>=0&&c.rate<=1000&&c.estimateReason))callError(409,"US tariff estimate unavailable. Request a quote.");const gross=Math.round(l.unitPrice*100)*l.qty;const exactValue=gross*net/subtotal,exactDuty=exactValue*c.rate/100;return {skuId:l.skuId,name:l.name,origin:c.classificationStatus==="verified"?c.origin:"",hts:c.classificationStatus==="verified"?c.hts:"",estimatedOrigin:c.estimatedOrigin||"",estimatedHts:c.estimatedHts||"",classificationStatus:c.classificationStatus,estimateReason:c.estimateReason||"",composition:c.composition,rate:c.rate,qty:l.qty,exactValue,exactDuty}});
 const allocate=(key,total)=>{const vals=rows.map(r=>Math.floor(r[key])),remaining=Math.round(total-vals.reduce((a,b)=>a+b,0));const sorted=rows.map((r,i)=>[i,r[key]-vals[i]]).sort((a,b)=>b[1]-a[1]||a[0]-b[0]);for(let i=0;i<remaining;i++)vals[sorted[i][0]]++;return vals};
 const duty=Math.round(rows.reduce((n,r)=>n+r.exactDuty,0)),values=allocate("exactValue",net),duties=allocate("exactDuty",duty);
 return {duty,customsLines:rows.map(({exactValue,exactDuty,...r},i)=>({...r,declaredValue:values[i]/100,duty:duties[i]/100}))};
}
