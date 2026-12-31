import {parseSyncSnapshot,planCatalogSync,syncPlanDescriptor,buildSyncBatch,verifyCatalogSync,catalogSyncTemplateFormula} from "./catalog-sync.js";

// Private catalog PATCH handler. The caller has already validated Access owner JWT,
// Origin, request body and entered the shared catalog/inventory Durable Object queue.
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,"0")).join("");
const signatureRows=c=>JSON.stringify(c.skus.map(s=>[s.id,s.parent,s.style,s.pack,s.spec,s.status,s.stock,s.priceOverride,s.purchaseRmb,s.packTotal,s.saleQuantity,s.unit,s.weight,s.weightSource,s.customSplitSourceId]).sort((a,b)=>a[0].localeCompare(b[0])));
export function createCatalogSyncApi({readRaw,applyBatch,readCatalog,sortCatalog,respond,digestText=digest,makeId=()=>crypto.randomUUID()}){
 const reply=(error,status=400,extra={})=>respond({error,...extra},status);
 const fail=(message,writeUncertain=false)=>Object.assign(Error(message),{writeUncertain});
 async function executePlan(env,snapshot,plan){
  // The owner writer serializes all app writes. Re-read raw cells immediately before
  // batch execution as external Sheet edits cannot share that queue.
  const latest=parseSyncSnapshot(await readRaw(env));
  let batch;
  try{batch=buildSyncBatch(latest,plan,makeId);}catch(e){throw fail("保存后发现 SKU 表变化，未执行同步："+e.message);}
  if(batch.requests.length){
   try{await applyBatch(env,batch.requests);}catch(e){throw fail("同步写入结果未确认，请先刷新核实 SKU，不要重复提交。",true);}
   try{
    const after=parseSyncSnapshot(await readRaw(env)),verified=verifyCatalogSync(snapshot,after,plan,batch);
    if(!verified.ok)throw fail("同步已发出，但回读未确认："+verified.errors.slice(0,5).join("；")+"。不要重复提交。",true);
   }catch(e){if(e.writeUncertain)throw e;throw fail("同步已发出，回读失败。请刷新核实，不要重复提交。",true);}
  }
  let catalog;
  try{catalog=await readCatalog(env,true);}catch(e){throw fail("SKU 同步已核对，但商品列表暂时无法刷新；请重新打开管理页面。",true);}
  let ordering;
  try{
   const before=signatureRows(catalog),sorted=await sortCatalog(env,catalog,true);
   if(signatureRows(sorted.catalog)!==before)throw Error("排序期间发现 SKU 内容变化");
   if(batch.created.length){
    const sortedRaw=parseSyncSnapshot(await readRaw(env));
    for(const n of batch.created){const r=sortedRaw.skus.find(s=>s.id===n.id);if(!r||[4,12,19,20].some(j=>r.cells[j]?.userEnteredValue?.formulaValue!==catalogSyncTemplateFormula(j,r.row)))throw Error("新 SKU 排序后公式回读不符："+n.id);}
   }
   catalog=sorted.catalog;ordering={ok:true,moved:sorted.skuOrdering?.moved??0,message:"SKU 已整行归位并回读核对。"};
  }catch(e){
   ordering={ok:false,message:"SKU 同步已核对；排序未确认，请刷新核实，不要重复同步："+(e.message||"排序错误")};
   try{catalog=await readCatalog(env,true);}catch{}
  }
  const needsReview=plan.conflicts.length>0||plan.summary.pendingRemaining>0||plan.warnings.some(w=>w.type==="unknownSpec"||w.type==="unknownNewSpec");
  return {ok:true,catalog,summary:plan.summary,conflicts:plan.conflicts,warnings:plan.warnings,createdIds:batch.created.map(n=>n.id),noOp:batch.requests.length===0,needsReview,skuOrdering:ordering};
 }
 const trim=v=>String(v??"").trim(),same=(a,b)=>a===b||trim(a)===trim(b);
 function assertSaved(snapshot,id,catalog){
  const main=catalog.products.find(p=>p.id===id),actual=snapshot.products.find(p=>p.id===id);
  if(!main||!actual||main.row!==actual.row||["name","style","spec","status","pendingPricing"].some(k=>!same(main[k],actual[k])))throw fail("商品在保存后又被修改；已保留已保存记录，暂停自动同步。");
  const before=catalog.skus.filter(s=>s.parent===id),now=snapshot.skus.filter(s=>s.parent===id);
  if(before.length!==now.length||before.some(s=>{const r=now.find(x=>x.id===s.id);return !r||s.row!==r.row||["style","pack","spec","status","stock","priceOverride","purchaseRmb","packTotal","saleQuantity","unit","weight","weightSource","customSplitSourceId"].some(k=>!same(s[k],r[k]));}))throw fail("此商品的 SKU 在保存后发生变化；为保护手动数据已暂停自动同步。");
 }
 async function syncSaved(env,id,savedCatalog,explicitPricingById={}){
  try{
   const snapshot=parseSyncSnapshot(await readRaw(env));assertSaved(snapshot,id,savedCatalog);
   const plan=planCatalogSync(snapshot,id,{applySavedSpecs:true,explicitPricingById});
   return await executePlan(env,snapshot,plan);
  }catch(e){
   let catalog=savedCatalog;try{catalog=await readCatalog(env,true)}catch{}
   return {ok:false,catalog,error:e.message||"SKU 自动同步未确认",writeUncertain:!!e.writeUncertain};
  }
 }
 async function syncAction(body,env,url){
  const id=body?.id,action=body?.action,resolutions=body?.resolveSpecChanges??[];
  if(!["sync_preview","sync_apply","sync_repair"].includes(action)||typeof id!=="string"||!id.trim()||id.length>200||!Array.isArray(resolutions)||resolutions.length>100||resolutions.some(r=>!r||typeof r.skuId!=="string"||r.skuId.length>200||typeof r.fromSpec!=="string"||r.fromSpec.length>500||typeof r.toSpec!=="string"||r.toSpec.length>500))return reply("SKU 同步请求无效");
  if(action==="sync_repair"){
   if(body.confirmed!==true)return reply("请明确发起补同步");
   let saved;try{saved=await readCatalog(env,true);}catch(e){return reply("无法读取当前已保存商品",409);}
   const result=await syncSaved(env,id,saved);
   return respond(result,result.ok?200:409);
  }
  if(action==="sync_apply"&&(body.confirmed!==true||typeof body.previewDigest!=="string"||!/^[a-f0-9]{64}$/.test(body.previewDigest)))return reply("请先完成预检并明确确认同步");
  let snapshot,plan,descriptor,hash;
  try{snapshot=parseSyncSnapshot(await readRaw(env));plan=planCatalogSync(snapshot,id,{resolveSpecChanges:resolutions});descriptor=syncPlanDescriptor(plan);hash=await digestText(plan.fingerprint+JSON.stringify(descriptor));}
  catch(e){return reply("无法安全预检："+(e.message||"表格格式异常"),409);}
  if(action==="sync_preview")return respond({ok:true,previewDigest:hash,plan:descriptor});
  if(hash!==body.previewDigest)return reply("预检后表格已变化，请重新预检；未执行同步。",409);
  try{return respond(await executePlan(env,snapshot,plan));}catch(e){return reply(e.message||"同步未确认",409,{writeUncertain:!!e.writeUncertain});}
 }
 syncAction.syncSaved=syncSaved;
 return syncAction;
}
