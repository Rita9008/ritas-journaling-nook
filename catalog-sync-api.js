import {parseSyncSnapshot,planCatalogSync,syncPlanDescriptor,buildSyncBatch,verifyCatalogSync,catalogSyncTemplateFormula} from "./catalog-sync.js";

// Private catalog PATCH handler. The caller has already validated Access owner JWT,
// Origin, request body and entered the shared catalog/inventory Durable Object queue.
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,"0")).join("");
const signatureRows=c=>JSON.stringify(c.skus.map(s=>[s.id,s.parent,s.style,s.pack,s.spec,s.status,s.stock,s.priceOverride,s.purchaseRmb,s.packTotal,s.saleQuantity,s.unit,s.customSplitSourceId]).sort((a,b)=>a[0].localeCompare(b[0])));
export function createCatalogSyncApi({readRaw,applyBatch,readCatalog,sortCatalog,respond,digestText=digest,makeId=()=>crypto.randomUUID()}){
 const reply=(error,status=400,extra={})=>respond({error,...extra},status);
 return async function syncAction(body,env,url){
  const id=body?.id,action=body?.action,resolutions=body?.resolveSpecChanges??[];
  if(!["sync_preview","sync_apply"].includes(action)||typeof id!=="string"||!id.trim()||id.length>200||!Array.isArray(resolutions)||resolutions.length>100||resolutions.some(r=>!r||typeof r.skuId!=="string"||r.skuId.length>200||typeof r.fromSpec!=="string"||r.fromSpec.length>500||typeof r.toSpec!=="string"||r.toSpec.length>500))return reply("SKU 同步请求无效");
  if(action==="sync_apply"&&(body.confirmed!==true||typeof body.previewDigest!=="string"||!/^[a-f0-9]{64}$/.test(body.previewDigest)))return reply("请先完成预检并明确确认同步");
  let snapshot,plan,descriptor,hash;
  try{
   snapshot=parseSyncSnapshot(await readRaw(env));
   plan=planCatalogSync(snapshot,id,{resolveSpecChanges:resolutions});
   descriptor=syncPlanDescriptor(plan);
   hash=await digestText(plan.fingerprint+JSON.stringify(descriptor));
  }catch(e){return reply("无法安全预检："+(e.message||"表格格式异常"),409);}
  if(action==="sync_preview")return respond({ok:true,previewDigest:hash,plan:descriptor});
  if(hash!==body.previewDigest)return reply("预检后表格已变化，请重新预检；未执行同步。",409);
  let batch;
  try{batch=buildSyncBatch(snapshot,plan,makeId);}catch(e){return reply("同步计划无法安全执行："+e.message,409);}
  if(batch.requests.length){
   try{await applyBatch(env,batch.requests);}catch(e){return reply("同步写入结果未确认。请先刷新核实 SKU，不要重复提交。",409,{writeUncertain:true});}
   try{
    const after=parseSyncSnapshot(await readRaw(env)),verified=verifyCatalogSync(snapshot,after,plan,batch);
    if(!verified.ok)return reply("同步已发出，但回读未确认："+verified.errors.slice(0,5).join("；")+"。不要重复提交。",409,{writeUncertain:true});
   }catch(e){return reply("同步已发出，回读失败。请刷新核实，不要重复提交。",409,{writeUncertain:true});}
  }
  let catalog;
  try{catalog=await readCatalog(env,true);}catch(e){return reply("同步已核对，但商品列表暂时无法刷新；请重新打开管理页面，不要重复提交。",409,{writeUncertain:true});}
  let ordering;
  try{
   const before=signatureRows(catalog),sorted=await sortCatalog(env,catalog,true);
   if(signatureRows(sorted.catalog)!==before)throw Error("排序期间发现 SKU 内容变化");
   if(batch.created.length){
    const sortedRaw=parseSyncSnapshot(await readRaw(env));
    for(const n of batch.created){
     const r=sortedRaw.skus.find(s=>s.id===n.id);
     if(!r||[4,12,19,20].some(j=>r.cells[j]?.userEnteredValue?.formulaValue!==catalogSyncTemplateFormula(j,r.row)))throw Error("新 SKU 排序后公式回读不符："+n.id);
    }
   }
   catalog=sorted.catalog;ordering={ok:true,moved:sorted.skuOrdering?.moved??0,message:"SKU 已整行归位并回读核对。"};
  }catch(e){
   ordering={ok:false,message:"SKU 同步已核对；排序未确认，请刷新核实，不要重复同步："+(e.message||"排序错误")};
   try{catalog=await readCatalog(env,true);}catch{}
  }
  const needsReview=plan.conflicts.length>0||plan.summary.pendingRemaining>0||plan.warnings.some(w=>w.type==="unknownSpec"||w.type==="unknownNewSpec"||w.type==="specChanged");
  return respond({ok:true,catalog,summary:plan.summary,conflicts:plan.conflicts,warnings:plan.warnings,createdIds:batch.created.map(n=>n.id),noOp:batch.requests.length===0,needsReview,skuOrdering:ordering});
 };
}
