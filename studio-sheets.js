import {validDiscountPercent,discountPercent,priceForDiscount,planDiscountBatch} from "./catalog-discount.js";
import {validEnglishTitle} from "./catalog-localization.js";
import {buildLiveCatalog} from "./live-catalog.js";
import {planVisualSave,parseGalleryConfig,serializeGalleryConfig,visualSources} from "./visual-media.js";
import {createImageStudioApi} from "./image-studio-api.js";
import {createCatalogSyncApi} from "./catalog-sync-api.js";
import {createInventoryApi} from "./inventory-api.js";
import {currentOption,isOfflineOnlySku,isOfflineOnlyParent} from "./inventory-core.js";
import {DELETE_RANGES,buildDeleteSnapshot,planCatalogDeletion,deletionAbsent} from "./catalog-delete.js";
import { validateCanonicalOptions,parseMainOptions,plannedOptions,reconcileMainOptions,serializeOptions } from "./catalog-options.js";
import {PRICE_FIELDS,priceKey,checkedPriceChanges,validatePriceTuple,autoPrice,pricingMatch,parsePending,serializePending,pendingCanApply,isManualWeight} from "./catalog-pricing.js";
import {desiredSkuOrder,planRowMoves} from "./sku-order.js";
import {serializeDetails,parseDetails,publicDetails} from "./style-details.js";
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
// A nonempty manual override is the canonical price input; never fall back to a
// stale auto formula when F is present (including invalid text, which stays unpriced).
export const effectiveSkuPrice=(formulaValue,override)=>cell(override)!==""?cell(override):cell(formulaValue);
const str=v=>String(cell(v));
const mainHeaders={tab_key:0,sub_tab_key:1,kind_key:2,id:3,brand:4,name:6,variant:7,specs:8,image:9,price:10,stock:11,status:12,sku_sync_check:19};
const skuHeaders={product_name:0,style:1,package:2,specs:3,price_cad:4,price_override:5,stock:6,weight_g:7,status:8,sku_id:10,parent_id:11,image_override:18};
function verify(headers,expected){for(const [k,i] of Object.entries(expected))if(headers[i]!==k)throw fail(409,"表格列结构已变化，请先检查 "+k);}
function parseGrid(values,kind){
 const [headers=[],...rows]=values||[];
 verify(headers,kind==="main"?mainHeaders:skuHeaders);
 const data=rows.map((r,i)=>kind==="main"?
 {row:i+2,id:str(r[3]),name:str(r[6]),style:str(r[7]),spec:str(r[8]),status:str(r[12]),syncCheck:str(r[19]),tab:str(r[0]),sub:str(r[1]),kind:str(r[2]),brand:str(r[4]),image:str(r[9]),styleDetails:headers[25]==="style_details_json"?str(r[25]):"",pendingPricing:headers[26]==="pending_price_json"?str(r[26]):"",legacySeriesPrice:cell(r[10]),legacySeriesStock:cell(r[11]),displayNameEn:headers[27]==="display_name_en"?str(r[27]):"",englishTranslations:headers[28]==="english_translation_json"?str(r[28]):"",lastEditedAt:headers[30]==="last_edited_at"?str(r[30]):"",galleryOrder:headers[31]==="gallery_order_json"?str(r[31]):"",discountPercent:headers[29]==="discount_percent"?discountPercent(r[29]):0,discountInvalid:headers[29]==="discount_percent"&&r[29]!==undefined&&r[29]!==""&&!validDiscountPercent(r[29])}:
 {row:i+2,id:str(r[10]),parent:str(r[11]),name:str(r[0]),style:str(r[1]),pack:str(r[2]),spec:str(r[3]),price:effectiveSkuPrice(r[4],r[5]),priceFormulaValue:cell(r[4]),priceOverride:cell(r[5]),stock:cell(r[6]),notes:str(r[9]),weight:cell(r[7]),weightSource:headers[25]==="weight_source"?str(r[25]):"",status:str(r[8]),image:str(r[18]),purchaseRmb:cell(r[13]),packTotal:cell(r[14]),saleQuantity:cell(r[15]),unit:str(r[16]),legacyPriceRef:cell(r[22]),customSplitSourceId:headers[24]==="custom_split_source_id"?str(r[24]):""}
 ).filter(r=>r.id&&(kind==="sku"||r.name));
 const ids=new Set();for(const r of data){if(ids.has(r.id))throw fail(409,"发现重复编号，暂停编辑，请检查表格");ids.add(r.id)}
 return data;
}
// Research candidates are private, opt-in admin data, never part of public sort metadata.
async function getReviewSuggestions(env){
 try{
  const result=await sheets(env,"/values/"+encodeURIComponent("Spec_Review!A1:Q")+"?valueRenderOption=UNFORMATTED_VALUE");
  const [header=[],...rows]=result.values||[];
  const expected=["parent_id","style","sample_spec","full_package","full_spec","evidence","review_note","review_status"];
  const detailHeaders=["material","dimensions","texture","finish","detail_summary","price_rmb","price_kind","price_evidence","detail_evidence"];
  const detailReady=detailHeaders.every((k,i)=>header[i+8]===k);
  if(expected.some((k,i)=>header[i]!==k))throw Error("headers");
  return {reviewAvailable:true,reviewSuggestions:rows.slice(0,5000).filter(r=>str(r[0]).trim()).map(r=>({
   parentId:str(r[0]).trim(),style:str(r[1]),sampleSpec:str(r[2]),fullPackage:str(r[3]),fullSpec:str(r[4]),
   evidence:str(r[5]),reviewNote:str(r[6]),reviewStatus:str(r[7]),...(detailReady?{material:str(r[8]),dimensions:str(r[9]),texture:str(r[10]),finish:str(r[11]),detailSummary:str(r[12]),priceRmb:str(r[13]),priceKind:str(r[14]),priceEvidence:str(r[15]),detailEvidence:str(r[16])}:{})
  }))};
 }catch{return {reviewAvailable:false,reviewSuggestions:[],reviewMessage:"Spec_Review 暂未建立或无法读取；仍可手动维护 MAIN。"};}
}
async function getPricingConfig(env){
 try{
  const result=await sheets(env,"/values/"+encodeURIComponent("PricingConfig!A1:B10")+"?valueRenderOption=UNFORMATTED_VALUE");
  const [head,...rows]=result.values||[];if(head?.[0]!=="parameter"||head?.[1]!=="value")throw Error("header");
  const m=new Map(rows),rate=m.get("exchange_rate"),sample=m.get("sample_multiplier"),full=m.get("full_multiplier");
  if(![rate,sample,full].every(n=>typeof n==="number"&&n>0&&Number.isFinite(n))||m.get("rounding")!=="UP 0 / 0.5 / 0.8")throw Error("config");
  const rawBox=m.get("box_weight_g"),boxWeightG=typeof rawBox==="number"&&Number.isFinite(rawBox)&&rawBox>0?rawBox:250;
  return {pricingConfig:{rate,sample,full,boxWeightG},boxWeightG};
 }catch{return {pricingConfig:null,boxWeightG:250};}
}
async function getCatalog(env,includeReview=false){
 const p=new URLSearchParams();p.append("ranges","MAIN!A1:AF");p.append("ranges","SKU!A1:Z");p.set("valueRenderOption","UNFORMATTED_VALUE");
 const data=await sheets(env,"/values:batchGet?"+p.toString());
 const products=parseGrid(data.valueRanges?.[0]?.values,"main"),skus=parseGrid(data.valueRanges?.[1]?.values,"sku");
 const byId=new Map(products.map(p=>[p.id,p]));
 const groups=new Map();for(const s of skus){if(!groups.has(s.parent))groups.set(s.parent,[]);groups.get(s.parent).push(s);}
 for(const p of products){try{const resolved=serializeOptions(reconcileMainOptions(p,groups.get(p.id)||[]));p.resolvedStyle=resolved.style;p.resolvedSpec=resolved.spec;}catch{p.resolvedStyle=p.style;p.resolvedSpec=p.spec;}}
 for(const s of skus){if(s.customSplitSourceId)s.customSplitValid=currentOption(s,products,skus);const priced=priceForDiscount(s.price,byId.get(s.parent)?.discountPercent);s.salePrice=priced.price;s.originalPrice=priced.originalPrice;s.discountPercent=priced.discountPercent;}
 return {date:new Date().toISOString(),galleryReady:data.valueRanges?.[0]?.values?.[0]?.[31]==="gallery_order_json",discountReady:data.valueRanges?.[0]?.values?.[0]?.[29]==="discount_percent",lastEditedReady:data.valueRanges?.[0]?.values?.[0]?.[30]==="last_edited_at",detailsReady:data.valueRanges?.[0]?.values?.[0]?.[25]==="style_details_json",englishReady:data.valueRanges?.[0]?.values?.[0]?.[27]==="display_name_en"&&data.valueRanges?.[0]?.values?.[0]?.[28]==="english_translation_json",weightReady:data.valueRanges?.[1]?.values?.[0]?.[25]==="weight_source",pricingReady:data.valueRanges?.[0]?.values?.[0]?.[26]==="pending_price_json"&&["purchase_rmb","pack_total","sale_quantity","unit"].every((h,i)=>data.valueRanges?.[1]?.values?.[0]?.[13+i]===h),products,skus,...(includeReview?{...await getReviewSuggestions(env),...await getPricingConfig(env)}:{})};
}
const skuFields={priceOverride:["F",v=>v===""||typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=100000&&Math.abs(v*100-Math.round(v*100))<1e-6],weight:["H",v=>v===""||typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=1000000&&Math.abs(v*10-Math.round(v*10))<1e-6],weightSource:["Z",v=>v===""||["manual","estimated"].includes(v)]};
const mainFields={name:["G",v=>typeof v==="string"&&v.trim().length>0&&v.length<=1000],displayNameEn:["AB",validEnglishTitle],style:["H",v=>typeof v==="string"&&v.length<=2000],spec:["I",v=>typeof v==="string"&&v.length<=5000],status:["M",v=>["Active","Hidden","Pending"].includes(v)],styleDetails:["Z",v=>typeof v==="string"&&v.length<=40000],pendingPricing:["AA",v=>typeof v==="string"&&v.length<=40000]};
const equal=(a,b)=>cell(a)===cell(b);

// Whole-row ordering only. The second read detects row/identity changes before moving;
// Sheets API has no compare-and-swap for dimension movements, so we verify afterward.
const skuOrderSignature=c=>JSON.stringify([c.products.map(p=>[p.row,p.id,p.style,p.spec]),c.skus.map(s=>[s.row,s.id,s.parent,s.style,s.pack,s.spec])]);
async function orderSkuRows(env,initial,includeReview){
 const metadata=await sheets(env,"?fields="+encodeURIComponent("sheets(properties(sheetId,title))"));
 const sheetId=metadata.sheets?.find(s=>s.properties?.title==="SKU")?.properties?.sheetId;
 if(!Number.isInteger(sheetId))throw Error("SKU 工作表未找到");
 const next=await getCatalog(env);
 if(skuOrderSignature(initial)!==skuOrderSignature(next))throw Error("排序前发现并发款式或 SKU 行变化；已暂停");
 const desired=desiredSkuOrder(next.products,next.skus),requests=planRowMoves(next.skus,desired,sheetId);
 if(!requests.length)return {catalog:initial,skuOrdering:{ok:true,moved:0,needsSync:true,message:"现有 SKU 已按 MAIN 排列；新规格随商品保存自动同步。"}};
 if(requests.length>1000)throw Error("排序移动次数过多，请先检查 SKU 表");
 await sheets(env,":batchUpdate",{method:"POST",body:JSON.stringify({requests})});
 const verified=await getCatalog(env,includeReview);
 if(JSON.stringify(verified.skus.map(s=>s.id))!==JSON.stringify(desired))throw Error("已发出行移动，但顺序核对不一致；请刷新并检查 SKU，不要重复提交");
 return {catalog:verified,skuOrdering:{ok:true,moved:requests.length,needsSync:true,message:"现有 SKU 整行排序并回读验证；新规格随商品保存自动同步。"}};
}

async function readSkuSyncRaw(env){
 const q=new URLSearchParams();
 q.append("ranges","MAIN!A:AA");q.append("ranges","SKU");q.set("includeGridData","true");
 q.set("fields","sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,userEnteredFormat,dataValidation,note))))");
 return sheets(env,"?"+q.toString());
}
const syncCatalogAction=createCatalogSyncApi({
 readRaw:readSkuSyncRaw,
 applyBatch:(env,requests)=>sheets(env,":batchUpdate",{method:"POST",body:JSON.stringify({requests})}),
 readCatalog:getCatalog,sortCatalog:orderSkuRows,respond:out
});
async function batchDiscount(b,env,url){
 const catalog=await getCatalog(env);if(!catalog.discountReady)throw fail(409,"折扣列尚未就绪，请刷新后再试");
 const writes=planDiscountBatch(catalog.products,b.targets,b.percent);
 if(writes.length){
  const next=await getCatalog(env);
  if(!next.discountReady)throw fail(409,"折扣列已变化，请刷新");
  const latest=planDiscountBatch(next.products,b.targets,b.percent);
  if(JSON.stringify(writes)!==JSON.stringify(latest))throw fail(409,"商品行或折扣已变化，请刷新");
  await sheets(env,"/values:batchUpdate",{method:"POST",body:JSON.stringify({valueInputOption:"RAW",data:writes.map(w=>({range:"MAIN!AD"+w.row,values:[[w.percent]]}))})});
 }
 const verified=await getCatalog(env,url.searchParams.get("review")==="1"),byId=new Map(verified.products.map(p=>[p.id,p]));
 if(!verified.discountReady||b.targets.some(t=>!byId.has(t.id)||byId.get(t.id).discountPercent!==b.percent||byId.get(t.id).discountInvalid))throw fail(409,"折扣回读不一致，请刷新核实，原价与库存未修改");
 return out({ok:true,changed:writes.length,catalog:verified});
}
async function readDeleteSnapshot(env){
 const params=new URLSearchParams();for(const r of DELETE_RANGES)params.append("ranges",r);params.set("valueRenderOption","UNFORMATTED_VALUE");
 const [meta,values]=await Promise.all([sheets(env,"?fields="+encodeURIComponent("sheets(properties(sheetId,title))")),sheets(env,"/values:batchGet?"+params.toString())]);
 return buildDeleteSnapshot(values.valueRanges||[],meta);
}
async function deleteDigest(s){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");}
async function deleteCatalogProduct(body,env){
 const id=body.id,snapshot=await readDeleteSnapshot(env),plan=planCatalogDeletion(snapshot,id),digest=await deleteDigest(plan.fingerprint);
 if(body.action==="delete_preview")return out({ok:true,digest,id:plan.id,name:plan.name,counts:plan.counts,nonzeroStock:plan.nonzeroStock});
 if(body.confirmId!==id||body.digest!==digest)throw fail(409,"删除确认不匹配或商品已变化，请重新预览。");
 const second=await readDeleteSnapshot(env),next=planCatalogDeletion(second,id);
 if(await deleteDigest(next.fingerprint)!==digest)throw fail(409,"表格在确认期间发生变化，未删除。");
 try{await sheets(env,":batchUpdate",{method:"POST",body:JSON.stringify({requests:next.requests})})}catch{throw fail(502,"删除结果未知，请刷新表格核实，不要重复提交。");}
 const after=await readDeleteSnapshot(env);if(!deletionAbsent(after,id))throw fail(409,"已发送删除但回读不一致，请刷新核实，不要重复删除。");
 return out({ok:true,id,counts:next.counts,catalog:await getCatalog(env,true)});
}
// Runs inside the same authenticated owner Durable Object writer as all admin edits.
// Sheets has no CAS; reread immediately before a scoped RAW batch and verify afterward.
async function visualSnapshot(env){
 const q=new URLSearchParams();for(const range of ["MAIN!A1:AF","SKU!A1:Z","Product_Input!A1:J","drive_links!A1:D"])q.append("ranges",range);q.set("valueRenderOption","UNFORMATTED_VALUE");
 const values=(await sheets(env,"/values:batchGet?"+q.toString())).valueRanges||[];
 const m=values[0]?.values||[],s=values[1]?.values||[],input=values[2]?.values||[],links=values[3]?.values||[];
 if(input[0]?.[0]!=="id"||input[0]?.[9]!=="cover_override"||links[0]?.[0]!=="id"||links[0]?.[3]!=="direct_url")throw fail(409,"图片数据表头已变化，未保存");
 return {catalog:{products:parseGrid(m,"main"),skus:parseGrid(s,"sku"),galleryReady:m[0]?.[31]==="gallery_order_json",lastEditedReady:m[0]?.[30]==="last_edited_at"},input:input.slice(1).map((r,i)=>({row:i+2,id:str(r[0]),image:str(r[9])})).filter(r=>r.id),links:links.slice(1)};
}

async function recordImageVersion(env,productId,fileId,version){
 if(!/^\d{1,24}$/.test(version))throw fail(409,"图片版本无效");
 const snapshot=await visualSnapshot(env),p=snapshot.catalog.products.find(p=>p.id===productId);
 if(!p||!snapshot.catalog.galleryReady||!snapshot.catalog.lastEditedReady||!visualSources(p,snapshot.catalog.skus,snapshot.links).has(fileId))throw fail(409,"图片关联已变化");
 const cfg=parseGalleryConfig(p.galleryOrder);
 // Store only current-product cache metadata, not prices, stock or SKU identities.
 cfg.versions[fileId]=version;
 const raw=serializeGalleryConfig(cfg),editedAt=new Date().toISOString();
 const recheck=await visualSnapshot(env),fresh=recheck.catalog.products.find(x=>x.id===productId);
 if(!fresh||fresh.row!==p.row||fresh.galleryOrder!==p.galleryOrder||fresh.image!==p.image||fresh.lastEditedAt!==p.lastEditedAt||!visualSources(fresh,recheck.catalog.skus,recheck.links).has(fileId))throw fail(409,"图片设置已变化");
 await sheets(env,"/values:batchUpdate",{method:"POST",body:JSON.stringify({valueInputOption:"RAW",data:[{range:"MAIN!AF"+p.row,values:[[raw]]},{range:"MAIN!AE"+p.row,values:[[editedAt]]}]})});
 const after=(await visualSnapshot(env)).catalog.products.find(x=>x.id===productId);
 if(!after||after.galleryOrder!==raw||after.lastEditedAt!==editedAt)throw fail(409,"图片版本缓存标记保存未确认");
}
export const imageStudioRoute=createImageStudioApi({visualSnapshot,recordImageVersion});

async function saveVisualCatalog(body,env){
 const readPlan=async()=>{const snapshot=await visualSnapshot(env);let plan;try{plan=planVisualSave({...snapshot,body,isCurrent:currentOption});}catch(e){throw fail(409,e.message);}return {snapshot,plan};};
 const first=await readPlan(),{plan}=first;
 if(!plan.writes.length)return out({ok:true,noOp:true,id:plan.id});
 const second=await readPlan();
 const signature=x=>JSON.stringify([x.plan.p.row,x.plan.pi.row,x.plan.pi.image,x.plan.p.image,x.plan.p.galleryOrder,x.plan.p.lastEditedAt,x.plan.expectedRows,x.plan.writes]);
 if(signature(first)!==signature(second))throw fail(409,"图片记录在核对期间变化，请刷新后保存");
 const editedAt=new Date().toISOString(),data=[...plan.writes,{range:"MAIN!AE"+plan.p.row,values:[[editedAt]]}];
 await sheets(env,"/values:batchUpdate",{method:"POST",body:JSON.stringify({valueInputOption:"RAW",data})});
 const after=await visualSnapshot(env),p=after.catalog.products.find(r=>r.id===plan.id),pi=after.input.find(r=>r.id===plan.id);
 if(!p||!pi||p.lastEditedAt!==editedAt||(plan.coverChanged&&(p.image!==plan.cover||pi.image!==plan.cover))||p.galleryOrder!==plan.galleryRaw||plan.expectedRows.some(e=>after.catalog.skus.find(s=>s.id===e.id)?.image!==e.value))throw fail(409,"已发出图片保存，但回读未匹配；请刷新核实，不要重复提交");
 return out({ok:true,id:plan.id,updated:plan.writes.length,editedAt});
}
async function editCatalog(request,env,url){
 if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")throw fail(403,"禁止跨站写入");
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))throw fail(415,"需要 JSON");
 const raw=await request.text();if(raw.length>180000)throw fail(413,"请求过大");
 let b;try{b=JSON.parse(raw)}catch{throw fail(400,"无效 JSON")}
 if(b?.action==="delete_preview"||b?.action==="delete_apply")return deleteCatalogProduct(b,env);
 if(b?.action==="discount_batch")return batchDiscount(b,env,url);
 if(b?.action==="visual_save")return saveVisualCatalog(b,env);
 if(b?.action==="sync_preview"||b?.action==="sync_apply"||b?.action==="sync_repair"){if(isOfflineOnlyParent(b.id))throw fail(400,"仅线下尾货是固定单一 SKU，直接修改独立 SKU 售价及库存即可");return syncCatalogAction(b,env,url);}
 const kind=b?.kind, id=b?.id, changes=b?.changes, expected=b?.expected,pricingEdits=b?.pricingEdits||[],discardPendingKeys=b?.discardPendingKeys||[];
 if(!["main","sku"].includes(kind)||typeof id!=="string"||id.length>200||!changes||Array.isArray(changes)||typeof changes!=="object"||!expected||typeof expected!=="object")throw fail(400,"缺少有效编辑参数");
 const rules=kind==="sku"?skuFields:mainFields,keys=Object.keys(changes);
 if((!keys.length&&!pricingEdits.length&&!(kind==="main"&&b.syncSaved===true))||!Array.isArray(pricingEdits)||pricingEdits.length>200||!Array.isArray(discardPendingKeys)||discardPendingKeys.length>200||(kind!=="main"&&(pricingEdits.length||discardPendingKeys.length))||keys.some(k=>!Object.hasOwn(rules,k)||!rules[k][1](changes[k])||!Object.hasOwn(expected,k)))throw fail(400,"字段或输入值无效");
 const catalog=await getCatalog(env),row=(kind==="sku"?catalog.skus:catalog.products).find(r=>r.id===id);
 if(!row)throw fail(404,"编号不存在，请刷新");
 if(kind==="main"&&isOfflineOnlyParent(row)&&(Object.hasOwn(changes,"status")&&changes.status!=="Hidden"||Object.hasOwn(changes,"style")&&changes.style!==row.style||Object.hasOwn(changes,"spec")&&changes.spec!==row.spec))throw fail(400,"仅线下尾货固定为一个独立 SKU，不可修改在线状态或增加款式");
 if(keys.some(k=>!equal(row[k],expected[k])))throw fail(409,"记录已变化，请刷新后再编辑");
 if(kind==="main"&&keys.some(k=>k==="style"||k==="spec")){
  if(!Object.hasOwn(changes,"style")||!Object.hasOwn(changes,"spec"))throw fail(400,"款式及规格须由后台表单一起提交");
  try{validateCanonicalOptions(changes.style,changes.spec)}catch(e){throw fail(400,e.message);}
 }
 if(kind==="main"&&Object.hasOwn(changes,"displayNameEn")&&!catalog.englishReady)throw fail(409,"English 商品名列尚未就绪，请刷新核实 MAIN AB");
 if(kind==="main"&&Object.hasOwn(changes,"styleDetails")){
  if(!catalog.detailsReady)throw fail(409,"详情列尚未建立，请先检查 MAIN Z1");
  if(!Object.hasOwn(expected,"style")||!equal(row.style,expected.style))throw fail(409,"款式已变化，请刷新后编辑详情");
  try{const canonical=serializeDetails(parseDetails(changes.styleDetails),changes.style??row.resolvedStyle??row.style);
   if(canonical!==changes.styleDetails)throw Error("详情数据不规范，请在后台重新保存");}catch(e){throw fail(400,e.message)}
 }
 const pricingWrites=[];
 if(kind==="main"&&(pricingEdits.length||Object.hasOwn(changes,"pendingPricing"))){
  if(!catalog.pricingReady)throw fail(409,"采购定价字段未就绪，请核实 MAIN AA 与 SKU N:Q");
  if(!Object.hasOwn(expected,"style")||!Object.hasOwn(expected,"spec")||!equal(row.style,expected.style)||!equal(row.spec,expected.spec))throw fail(409,"款式或规格已变化，请刷新");
  const parentSkus=catalog.skus.filter(s=>s.parent===id&&!s.customSplitSourceId),nextMain={...row,...changes};
  let options;try{options=plannedOptions(Object.hasOwn(changes,"style")?parseMainOptions(nextMain.style,nextMain.spec,parentSkus):reconcileMainOptions(nextMain,parentSkus));}catch(e){throw fail(400,"暂不能关联价格："+e.message);}
  const opts=new Map(options.map(o=>[priceKey(o),o]));
  if(opts.size!==options.length)throw fail(409,"当前规格存在格式等价的重复选项，请先核实");
  if(discardPendingKeys.some(k=>typeof k!=="string"||!opts.has(k)||!pricingMatch(opts.get(k),options,parentSkus).exact))throw fail(400,"只能明确放弃已匹配 SKU 的待同步定价");
  const cfg=(await getPricingConfig(env)).pricingConfig;
  let oldPending;try{oldPending=parsePending(row.pendingPricing);}catch(e){throw fail(400,e.message);}
  if(Object.hasOwn(changes,"pendingPricing")){
   try{const nextPending=parsePending(changes.pendingPricing);if(serializePending(nextPending)!==changes.pendingPricing)throw Error("待同步价格结构无效");
    // Preserve old pending entries not deliberately applied; no silent deletion or remapping.
    for(const old of oldPending){if(!nextPending.some(n=>priceKey(n)===priceKey(old))&&!pricingEdits.some(e=>e.pendingKey===priceKey(old))&&!discardPendingKeys.includes(priceKey(old)))throw Error("原待同步定价不能静默删除，请先应用或核实");}
    for(const pending of nextPending){if(Object.keys(pending.changes).some(k=>k==="weight"||k==="weightSource")&&!catalog.weightReady)throw Error("重量来源列未就绪");if(!opts.has(priceKey(pending))&&!oldPending.some(o=>priceKey(o)===priceKey(pending)&&JSON.stringify(o)===JSON.stringify(pending)))throw Error("待同步价格与当前规格不一致");validatePriceTuple(pending.changes,pending.pack);}
   }catch(e){throw fail(400,e.message);}
  }
  const seen=new Set();
  for(const edit of pricingEdits){
   if(!edit||typeof edit.id!=="string"||seen.has(edit.id)||!edit.expected||typeof edit.optionKey!=="string")throw fail(400,"SKU 定价标识无效");seen.add(edit.id);
   const o=opts.get(edit.optionKey),match=o&&pricingMatch(o,options,parentSkus),sku=match?.sku;
   if(!o||!match.exact||sku.id!==edit.id)throw fail(409,"SKU 与当前规格尚未完全匹配，请先保存待同步定价");
   // Compare all price inputs, not just changed fields; prevents overwriting newer spreadsheet edits.
   for(const k of Object.keys(PRICE_FIELDS))if(!Object.hasOwn(edit.expected,k)||!equal(sku[k],edit.expected[k]))throw fail(409,"SKU 定价已变化，请刷新核实："+sku.id);
   if(edit.pendingKey){const pending=oldPending.find(p=>priceKey(p)===edit.pendingKey);if(!pending||!pendingCanApply(pending,sku))throw fail(409,"待同步定价与现有手动值冲突，已保留原值："+sku.id);}
   let fields;try{fields=checkedPriceChanges(edit.changes);if(Object.keys(fields).some(k=>k==="weight"||k==="weightSource")&&!catalog.weightReady)throw Error("重量来源列未就绪");if(fields.weightSource==="estimated"&&isManualWeight(sku)&&edit.allowWeightEstimate!==true)throw Error("已有手动重量必须明确确认才可替换为推算");if(!Object.keys(fields).length)throw Error("未提供定价修改");validatePriceTuple({...sku,...fields},sku.pack);}catch(e){throw fail(400,e.message);}
   const next={...sku,...fields};
   if(sku.status==="Active"&&!next.priceOverride&&autoPrice(next,sku.pack,cfg)===null)throw fail(400,"此 SKU 已上架；自动售价所需成本/数量不完整，请保留手动价或先核实");
   pricingWrites.push({sku,fields});
  }
 }
 if(kind==="sku"){
  if(keys.some(k=>k==="weight"||k==="weightSource")){if(!catalog.weightReady||!Object.hasOwn(changes,"weight")||!Object.hasOwn(changes,"weightSource")||changes.weightSource!==(changes.weight===""?"":"manual"))throw fail(400,"单独修改重量必须同时标记为手动录入");}
  const next={...row,...changes};
  if(next.status==="Active"&&(!(typeof next.stock==="number"&&Number.isSafeInteger(next.stock)&&next.stock>=0)||!(typeof (next.priceOverride===""?(Object.hasOwn(changes,"priceOverride")?null:next.price):next.priceOverride)==="number")||(next.priceOverride===""?(Object.hasOwn(changes,"priceOverride")?0:next.price):next.priceOverride)<=0))throw fail(400,"Active 需要已确认库存及有效售价；清除手动价后请先保存为 Draft，再核实自动价");
 }
 const sheet=kind==="sku"?"SKU":"MAIN";
 const changedKeys=keys.filter(k=>!equal(row[k],changes[k]));
 const data=changedKeys.map(k=>({range:sheet+"!"+rules[k][0]+row.row,values:[[changes[k]]]}));
 for(const {sku,fields} of pricingWrites)for(const [k,v] of Object.entries(fields))if(!equal(sku[k],v))data.push({range:"SKU!"+PRICE_FIELDS[k]+sku.row,values:[[v]]});
 // Only a meaningful product-editor write gets an edit timestamp. Sync-only, no-op
 // saves, stock actions, and historical migration never fabricate editing history.
 const editedParent=data.length?(kind==="main"?row:catalog.products.find(p=>p.id===row.parent)):null;
 const editedAt=editedParent&&catalog.lastEditedReady?new Date().toISOString():null;
 if(data.length&&(!editedParent||!catalog.lastEditedReady))throw fail(409,"商品最近编辑时间列 MAIN AE 尚未就绪，或 SKU 主商品不存在；请刷新核实后保存");
 if(editedAt)data.push({range:"MAIN!AE"+editedParent.row,values:[[editedAt]]});
 if(kind==="main"&&changedKeys.some(k=>["name","style","spec"].includes(k)))data.push({range:"MAIN!T"+row.row,values:[["后台修改；自动同步中"]]});
 // Pricing config and planning take time: immediately re-check all owner-provided
 // expectations and row identities before the batch. Sheets has no CAS, so the
 // subsequent external-write race cannot be eliminated, only minimized/detected.
 if(kind==="main"){
  const latest=await getCatalog(env),freshMain=latest.products.find(p=>p.id===id);
  if(((pricingWrites.length||Object.hasOwn(changes,"pendingPricing"))&&!latest.pricingReady)||!freshMain||freshMain.row!==row.row||(editedAt&&(!latest.lastEditedReady||!equal(freshMain.lastEditedAt,editedParent.lastEditedAt)))||Object.keys(expected).some(k=>!equal(freshMain[k],expected[k])))throw fail(409,"商品位置或内容在定价期间已变化，请刷新核实后保存");
  for(const {sku} of pricingWrites){
   const latestSku=latest.skus.find(s=>s.id===sku.id);
   if(!latestSku||latestSku.row!==sku.row||["parent","style","pack","spec","status",...Object.keys(PRICE_FIELDS)].some(k=>!equal(latestSku[k],sku[k])))throw fail(409,"SKU 位置、规格或原价格在保存期间变化，请刷新核实："+sku.id);
  }
 }else if(editedAt){
  const latest=await getCatalog(env),freshSku=latest.skus.find(s=>s.id===id),freshParent=latest.products.find(p=>p.id===editedParent.id);
  if(!latest.lastEditedReady||!freshSku||freshSku.row!==row.row||freshSku.parent!==row.parent||!freshParent||freshParent.row!==editedParent.row||!equal(freshParent.lastEditedAt,editedParent.lastEditedAt)||[...keys,"status","stock","price","priceOverride","weight","weightSource"].some(k=>!equal(freshSku[k],row[k])))throw fail(409,"SKU 或主商品在保存期间变化，请刷新核实："+id);
 }
 // Update only changed, whitelisted cells. RAW preserves text and prevents formula injection.
 if(data.length)await sheets(env,"/values:batchUpdate",{method:"POST",body:JSON.stringify({valueInputOption:"RAW",data})});
 // This is an owner edit, not an atomic inventory transaction. Verify after write; never auto-retry writes.
 const fresh=await getCatalog(env,url.searchParams.get("review")==="1");
 const saved=(kind==="sku"?fresh.skus:fresh.products).find(r=>r.id===id);
 if(!saved||(editedAt&&!equal(fresh.products.find(p=>p.id===editedParent.id)?.lastEditedAt,editedAt))||keys.some(k=>!equal(saved[k],changes[k]))||pricingWrites.some(({sku,fields})=>{const row=fresh.skus.find(s=>s.id===sku.id);return !row||Object.keys(fields).some(k=>!equal(row[k],fields[k]));}))throw fail(409,"已发出写入，但回读未匹配；请到表格核实，不要重复提交");
 if(kind==="main"&&isOfflineOnlyParent(saved))return out({ok:true,catalog:fresh});
 if(kind==="main"){
  // Saving the MAIN editor is explicit authorization to synchronize its uniquely
  // identified sale options. No additional preview/confirmation is needed.
  const explicit=Object.fromEntries(pricingWrites.map(({sku,fields})=>[sku.id,fields]));
  const applySavedSpecs=changedKeys.some(k=>k==="style"||k==="spec");
  let approvedSpecKeys=null;
  if(applySavedSpecs){try{
   const prior=plannedOptions(reconcileMainOptions(row,catalog.skus.filter(s=>s.parent===id)));
   const next=plannedOptions(parseMainOptions(saved.style,saved.spec));
   const key=o=>JSON.stringify([String(o.style||"").trim()==="默认款"?"":String(o.style||"").trim(),String(o.pack||"").trim()]);
   const map=new Map(prior.map(o=>[key(o),o.spec]));
   approvedSpecKeys=next.filter(o=>map.get(key(o))!==o.spec).map(key);
  }catch{approvedSpecKeys=[];}}
  const result=await syncCatalogAction.syncSaved(env,id,fresh,explicit,{applySavedSpecs,approvedSpecKeys});
  const {catalog:syncCatalog,...syncResult}=result;
  return out({ok:true,catalog:syncCatalog||fresh,syncResult,...(result.skuOrdering?{skuOrdering:result.skuOrdering}:{})});
 }
 return out({ok:true,catalog:fresh});
}
export const inventoryRoute=createInventoryApi({sheets,parseGrid,out});
export async function studioCatalog(request,env,url){
 try{
  if(request.method==="GET"){if(url.searchParams.get("pricing")==="1")return out({date:new Date().toISOString(),...await getPricingConfig(env)});return out(await getCatalog(env,url.searchParams.get("review")==="1"));}
  if(request.method==="PATCH")return await editCatalog(request,env,url);
  return out({error:"Method not allowed"},405);
 }catch(e){return out({error:e.status?e.message:"Google Sheets 连接异常，请检查配置或稍后刷新；写入失败时请先核实表格"},e.status||502)}
}


/* Aggregate-only public sorting metadata: no order records or supplier data leave the server. */
let storeSortCache=null;
let storeSortPending=null;
const cleanStatus=v=>String(v??"").trim().toUpperCase().replace(/[\s-]+/g,"_");
const paidStatuses=new Set(["PAID","PAYMENT_CONFIRMED","PACKING","SHIPPED","READY_FOR_PICKUP","COMPLETED","FULFILLED"]);
function listingDate(raw){
 if(typeof raw==="number"&&Number.isFinite(raw)&&raw>=2&&raw<73050){
  const date=new Date(Math.round((raw-25569)*86400000));
  return Number.isFinite(date.getTime())?date.toISOString():null;
 }
 if(typeof raw!=="string")return null;
 const s=raw.trim();
 if(/^\d{4}-\d{2}-\d{2}$/.test(s)){const date=new Date(s+"T00:00:00Z");return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===s?date.toISOString():null}
 if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)&&Number.isFinite(Date.parse(s)))return new Date(s).toISOString();
 return null;
}
export function buildStoreSortMetadata(ranges){
 const values=(i)=>ranges?.[i]?.values||[];
 const ids=values(0),statuses=values(1),dates=values(2),sku=values(3),orderIds=values(4),orderStates=values(5),orderItems=values(6);
 if(ids[0]?.[0]!=="id"||statuses[0]?.[0]!=="status")throw Error("Product columns changed");
 const dateReady=dates[0]?.[0]==="listed_at";
 const entries=new Map();
 for(let i=1;i<ids.length;i++){const id=String(ids[i]?.[0]??"").trim();if(id&&!isOfflineOnlyParent(id)&&cleanStatus(statuses[i]?.[0])==="ACTIVE"&&!entries.has(id))entries.set(id,{id,listedAt:dateReady?listingDate(dates[i]?.[0]):null,salesCount:0})}
 const parentMap=new Map();
 const skuReady=sku[0]?.[0]==="sku_id"&&sku[0]?.[1]==="parent_id";
 if(skuReady)for(const [id,parent] of sku.slice(1)){if(id&&parent&&!parentMap.has(String(id)))parentMap.set(String(id),String(parent))}
 let salesReady=skuReady&&orderIds[0]?.[0]==="order_code"&&orderStates[0]?.[0]==="is_test"&&orderStates[0]?.[1]==="status"&&orderItems[0]?.[0]==="items_json";
 if(salesReady){
  // Last row for each order code wins, so repeated status records never inflate sales.
  const orders=new Map();
  for(let i=1;i<orderIds.length;i++){const code=String(orderIds[i]?.[0]??"").trim();if(code)orders.set(code,i)}
  for(const i of orders.values()){
   const test=orderStates[i]?.[0],status=cleanStatus(orderStates[i]?.[1]);
   if(!(test===false||String(test).toLowerCase()==="false")||!paidStatuses.has(status))continue;
   let rows;try{const parsed=JSON.parse(orderItems[i]?.[0]);rows=Array.isArray(parsed)?parsed:parsed?.items;}catch{salesReady=false;break}
   if(!Array.isArray(rows)||!rows.length){salesReady=false;break}
   for(const line of rows){
    const qty=line?.qty??line?.quantity;
    if(!Number.isSafeInteger(qty)||qty<=0||qty>1000000){salesReady=false;break}
    const keys=[line.sku_id,line.skuId,line.sku,line.id,line.parent_id,line.parentId,line.product_id,line.productId].filter(x=>typeof x==="string"&&x.length);
    if(!keys.length){salesReady=false;break}
    let parent=keys.find(k=>entries.has(k))||keys.map(k=>parentMap.get(k)).find(k=>entries.has(k));
    if(parent){const item=entries.get(parent);if(!Number.isSafeInteger(item.salesCount+qty)){salesReady=false;break}item.salesCount+=qty}
   }
   if(!salesReady)break;
  }
 }
 const items=[...entries.values()].map(x=>({id:x.id,listedAt:x.listedAt,salesCount:salesReady?x.salesCount:null}));
 return {items,salesReady};
}
async function readStoreSort(env){
 if(storeSortCache&&storeSortCache.until>Date.now())return storeSortCache.payload;
 if(storeSortPending)return storeSortPending;
 storeSortPending=(async()=>{
  const params=new URLSearchParams();
  for(const range of ["MAIN!D1:D","MAIN!M1:M","MAIN!Y1:Y","SKU!K1:L","Orders!A1:A","Orders!D1:E","Orders!J1:J"])params.append("ranges",range);
  params.set("valueRenderOption","UNFORMATTED_VALUE");
  const result=await sheets(env,"/values:batchGet?"+params.toString());
  const payload=buildStoreSortMetadata(result.valueRanges);
  storeSortCache={payload,until:Date.now()+60000};return payload;
 })();
 try{return await storeSortPending}finally{storeSortPending=null}
}
export async function storeSortCatalog(request,env){
 if(request.method!=="GET")return Response.json({error:"Method not allowed"},{status:405,headers:{"Cache-Control":"no-store"}});
 try{return Response.json(await readStoreSort(env),{headers:{"Cache-Control":"public, max-age=60","X-Content-Type-Options":"nosniff"}})}
 catch{return Response.json({error:"Sort metadata temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
}

export async function storeCatalogDetails(request,env){
 if(request.method!=="GET")return Response.json({error:"Method not allowed"},{status:405,headers:{"Cache-Control":"no-store"}});
 try{
  const p=new URLSearchParams();p.set("valueRenderOption","UNFORMATTED_VALUE");
  const result=await sheets(env,"/values/"+encodeURIComponent("MAIN!A1:Z")+"?"+p);
  const products=parseGrid(result.values,"main");
  return Response.json({items:publicDetails(products.filter(p=>!isOfflineOnlyParent(p)))},{headers:{"Cache-Control":"public, max-age=30","X-Content-Type-Options":"nosniff"}});
 }catch{return Response.json({error:"Details temporarily unavailable"},{status:503,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
}

export async function storeCatalogLive(request,env,owner=false,transform=null){
 if(request.method!=="GET")return out({error:"Method not allowed"},405);
 try{const catalog=buildLiveCatalog(await getCatalog(env),{owner});return out(transform?await transform(catalog,env):catalog);}
 catch{return out({error:"Live catalog temporarily unavailable"},503);}
}

// Public-safe current options only, private configuration stays on server.
export async function readTestOrderCatalog(env,pos=false){const catalog=buildLiveCatalog(await getCatalog(env),{owner:false,pos});const cfg=await getPricingConfig(env);return {...catalog,boxWeightG:cfg.boxWeightG};}

export async function readTariffOwnerCatalog(env){return buildLiveCatalog(await getCatalog(env),{owner:true});}
