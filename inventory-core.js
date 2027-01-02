// Pure validated inventory rules. No spreadsheet or network writes here.
import {parseMainOptions,plannedOptions,reconcileMainOptions,isEditionPack} from "./catalog-options.js";
import {sameSpecIdentity} from "./catalog-pricing.js";
const clean=v=>String(v??"").trim(), norm=v=>clean(v)==="默认款"?"":clean(v);
const FULL=new Set(["整卷","整本","整盒","整包"]), LENGTH={mm:1,cm:10,m:1000,"毫米":1,"厘米":10,"米":1000};
const COUNT=new Set(["枚","张","页","个","片","套","本","盒","包","pcs"]);
export const LIMIT=1000000;
const bad=m=>{throw Object.assign(Error(m),{status:400})};
const conflict=m=>{throw Object.assign(Error(m),{status:409})};
const finiteQty=v=>typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=LIMIT;
const integer=(v,min=0)=>Number.isSafeInteger(v)&&v>=min&&v<=LIMIT;
const stock=v=>integer(v);
const missingStock=v=>v===""||v==null;
export const stockForActivation=v=>missingStock(v)?0:v;
export const OFFLINE_PARENT_ID="Pack_05_Other_01",OFFLINE_SKU_ID="Other-001";
export const isOfflineOnlyParent=p=>(typeof p==="string"?p:p?.id)===OFFLINE_PARENT_ID;
export const isOfflineOnlySku=s=>!!s&&(s.id===OFFLINE_SKU_ID||s.parent===OFFLINE_PARENT_ID);
// A single owner-authorized aggregate SKU; no other hidden or historical SKU can be sold by POS.
export function isOfflinePosSku(s,products,skus){return s?.id===OFFLINE_SKU_ID&&s.parent===OFFLINE_PARENT_ID&&currentOption(s,products,skus)&&!!saleSpecification(s,products,skus)&&stock(s.stock)&&finiteQty(s.price)&&!s.customSplitSourceId;}
export const MANUAL_HIDDEN_MARKER="[RJN_MANUAL_HIDDEN]";
const hasManualHidden=s=>String(s.notes??"").split(/\r?\n/).includes(MANUAL_HIDDEN_MARKER);
const manualNote=(notes,on)=>{const lines=String(notes??"").split(/\r?\n/).filter(x=>x!==MANUAL_HIDDEN_MARKER);if(on)lines.push(MANUAL_HIDDEN_MARKER);return lines.join("\n").replace(/^\n/,"")};
export const STOCK_PENDING_MARKER="[RJN_STOCK_PENDING_ZERO]";
const markerPresent=s=>String(s.notes??"").split(/\r?\n/).includes(STOCK_PENDING_MARKER);
export const stockPending=s=>missingStock(s.stock)||(s.stock===0&&markerPresent(s));
const setMarker=(s,on)=>{const notes=String(s.notes??"");if(on)return markerPresent(s)?notes:notes+(notes?"\n":"")+STOCK_PENDING_MARKER;return notes.replace(/\r?\n\[RJN_STOCK_PENDING_ZERO\]$/,"").replace(/^\[RJN_STOCK_PENDING_ZERO\](?:\r?\n|$)/gm,"");};
const idMatch=(s)=>typeof s==="string"&&s.length>0&&s.length<=200;
export const skuSignature=s=>JSON.stringify([s.id,s.parent,s.style,s.pack,s.spec,s.stock,s.status,s.price,s.priceOverride,s.purchaseRmb,s.packTotal,s.saleQuantity,s.unit,s.weight??"",s.weightSource||"",s.customSplitSourceId||"",s.notes??""]);
export const parentSignature=p=>p?JSON.stringify([p.id,p.name,p.style,p.spec,p.status]):"";
export function canonicalQuantity(n,u){
 u=clean(u).toLowerCase();if(!finiteQty(n))bad("包装数量、分装数量必须为已核实的正数");
 if(!Object.hasOwn(LENGTH,u)&&!COUNT.has(u))bad("计量单位未核实；请在商品管理设置 cm / mm / m、枚、页、张等一致单位");
 if(COUNT.has(u)&&!Number.isSafeInteger(n))bad("计数类单位必须是整数");
 const factor=LENGTH[u]||1, scaled=n*factor*1000000;
 if(!Number.isSafeInteger(Math.round(scaled))||Math.abs(scaled-Math.round(scaled))>1e-3)bad("数量精度或范围超出支持");
 return {ticks:Math.round(scaled),family:LENGTH[u]?"length":u,unit:u,factor};
}
function physicalEqual(a,b){return a.family===b.family&&a.ticks===b.ticks}
function quantityIn(ticks,q){return Number((ticks/1000000/q.factor).toFixed(6))}
function fullQty(s){
 if(!FULL.has(s.pack)||s.customSplitSourceId)bad("源 SKU 必须为明确整卷、整本、整盒或整包");
 const a=canonicalQuantity(s.packTotal,s.unit),b=canonicalQuantity(s.saleQuantity,s.unit);
 if(!physicalEqual(a,b))bad("完整包装售卖量必须等于包装总量；先核实商品规格");
 return a;
}
function sampleQty(s){
 if(s.pack!=="分装")bad("目标 SKU 必须为分装");
 return {total:canonicalQuantity(s.packTotal,s.unit),each:canonicalQuantity(s.saleQuantity,s.unit)};
}
export function currentOption(s,products,skus){
 const parent=products.find(p=>p.id===s.parent);if(!parent)return false;
 let opts;
 try{const d=reconcileMainOptions(parent,skus);if(d.blocked)return false;opts=plannedOptions(d)}catch{return false}
 if(s.customSplitSourceId){
  const src=skus.find(x=>x.id===s.customSplitSourceId);
  if(!src||src.customSplitSourceId||src.parent!==s.parent||norm(src.style)!==norm(s.style)||s.pack!=="分装"||!currentOption(src,products,skus))return false;
  try{const a=fullQty(src),b=sampleQty(s);return physicalEqual(a,b.total)&&a.family===b.each.family&&b.each.ticks<a.ticks&&
   skus.filter(x=>x.parent===s.parent&&norm(x.style)===norm(s.style)&&x.pack==="分装").filter(x=>{try{return physicalEqual(sampleQty(x).each,b.each)}catch{return sameSpecIdentity(x.spec,s.spec)}}).length===1;}catch{return false}
 }
 const same=o=>norm(o.style)===norm(s.style)&&o.pack===s.pack&&sameSpecIdentity(o.spec,s.spec);
 return opts.filter(same).length===1&&skus.filter(x=>!x.customSplitSourceId&&x.parent===s.parent&&norm(x.style)===norm(s.style)&&x.pack===s.pack&&sameSpecIdentity(x.spec,s.spec)).length===1;
}
// Distinguish genuinely obsolete rows from unresolved current options. Never infer
// historical from status/stock/price: a current Hidden full roll is still current.
export function inventorySkuState(s,products,skus){
 const parent=products.find(p=>p.id===s.parent);
 if(!parent)return "history";
 if(currentOption(s,products,skus))return "current";
 let opts;
 try{const d=reconcileMainOptions(parent,skus);if(d.blocked)return "review";opts=plannedOptions(d);}catch{return "review";}
 const hasPair=x=>opts.some(o=>norm(o.style)===norm(x.style)&&o.pack===x.pack);
 if(s.customSplitSourceId){
  const src=skus.find(x=>x.id===s.customSplitSourceId);
  if(!src||src.parent!==s.parent||src.customSplitSourceId||!hasPair(src))return "history";
  return "review";
 }
 // Same style/package but wrong spec or duplicate remains visible for review;
 // no matching current pair is a preserved historical record, not a new sale option.
 return hasPair(s)?"review":"history";
}
export function partitionInventorySkus(products,skus){
 const result={current:[],review:[],history:[]};
 const parents=new Map(products.map(p=>[p.id,p])),groups=new Map();
 for(const s of skus){if(!groups.has(s.parent))groups.set(s.parent,[]);groups.get(s.parent).push(s);}
 for(const s of skus){const p=parents.get(s.parent);result[inventorySkuState(s,p?[p]:[],groups.get(s.parent)||[])].push(s);}
 return result;
}
export function splitPreview(source,target,sourceCount,outputCount){
 const full=fullQty(source),part=sampleQty(target);
 if(source.id===target.id||source.parent!==target.parent||norm(source.style)!==norm(target.style))bad("只能将同一系列、同一二级款式的整件转换为分装");
 if(target.customSplitSourceId&&target.customSplitSourceId!==source.id)bad("该自定义分装绑定了其他整件 SKU");
 if(!physicalEqual(full,part.total)||full.family!==part.each.family||part.each.ticks>full.ticks)bad("整件总量与目标分装原包装不一致，或单位不同；请先核实");
 if(!integer(sourceCount,1))bad("拆分整件数量必须为正整数");
 if(!stock(source.stock)||!stock(target.stock))bad("源或目标库存尚未盘点，请先录入实际库存（空值不是 0）");
 if(sourceCount>source.stock)bad("整件库存不足");
 const per=Math.floor(full.ticks/part.each.ticks), max=per*sourceCount;
 if(!integer(max,1))bad("可分装总数超出范围，或每件不足一份");
 const output=outputCount===null||outputCount===undefined?max:outputCount;
 if(!integer(output,1)||output>max)bad("分装数量需为 1 到 "+max+" 的整数，不能跨卷拼接余料");
 if(!stock(target.stock+output))bad("分装库存超出范围");
 const totalTicks=full.ticks*sourceCount,usedTicks=part.each.ticks*output,remain=totalTicks-usedTicks;if(!Number.isSafeInteger(totalTicks)||!Number.isSafeInteger(usedTicks)||!Number.isSafeInteger(remain)||remain<0)bad("余料计算超出安全范围");
 return {sourceBefore:source.stock,sourceAfter:source.stock-sourceCount,targetBefore:target.stock,targetAfter:target.stock+output,sourceCount,outputCount:output,max,per,leftover:quantityIn(remain,full),leftoverUnit:full.unit};
}
export function scanCode(raw,skus){
 let v=clean(raw);if(!v)return [];
 try{const u=new URL(v);v=u.searchParams.get("sku")||v}catch{}
 if(/^\d{1,3}$/.test(v))v="Molinta_"+v.padStart(3,"0");
 const exact=skus.filter(x=>x.id.toLowerCase()===v.toLowerCase());
 if(exact.length)return exact;
 return skus.filter(x=>x.parent.toLowerCase()===v.toLowerCase());
}
export function customPreview(source,quantity,unit,priceOverride,skus){
 const f=fullQty(source), q=canonicalQuantity(quantity,unit);
 if(f.family!==q.family||q.ticks>=f.ticks)bad("自定义分装量须短于/少于完整包装且计量单位一致");
 const sibling=skus.find(x=>x.parent===source.parent&&norm(x.style)===norm(source.style)&&x.pack==="分装"&&(()=>{try{return physicalEqual(sampleQty(x).each,q)}catch{return sameSpecIdentity(x.spec,String(quantity)+clean(unit))}})());
 if(sibling)bad("相同分装量已存在："+sibling.id+"，请使用原 SKU");
 if(priceOverride!==""&&(!finiteQty(priceOverride)||Math.abs(priceOverride*100-Math.round(priceOverride*100))>1e-6))bad("自定义售价需为正数，最多两位小数");
 const purchase=finiteQty(source.purchaseRmb)?source.purchaseRmb:"";
 if(priceOverride===""&&purchase==="")bad("整件采购价未核实，请为新分装填写手动售价，或先录入采购价");
 const total=quantityIn(f.ticks,q);
 if(!physicalEqual(canonicalQuantity(total,q.unit),f))bad("无法准确转换包装单位，请选择与整件相同单位");
 return {spec:String(quantity)+q.unit,packTotal:total,saleQuantity:quantity,unit:q.unit,purchaseRmb:purchase,priceOverride};
}
// One publication rule for inventory and public catalogue. A verified sale quantity
// can describe a sellable unit even when its physical artwork dimensions are unknown.
export function saleSpecification(s,products,skus){
 if(!currentOption(s,products,skus)||!(s.pack==="分装"||FULL.has(s.pack)||isEditionPack(s.pack)))return null;
 const raw=clean(s.spec),uncertain=!raw||/待确认|待核实|未能|未知|pending|unknown|尺寸见图|对应款式见图/i.test(raw);
 if(!uncertain)return {text:raw,source:"recorded"};
 // No guessed dimension/length. A recorded O/P/Q must establish an unambiguous
 // independently sold quantity. Never replace an explicitly different/uncertain
 // count appearing in the original spec with a possibly conflicting value.
 try{
  const total=canonicalQuantity(s.packTotal,s.unit),each=canonicalQuantity(s.saleQuantity,s.unit);
  if(total.family!==each.family||each.ticks>total.ticks||s.pack!=="分装"&&!physicalEqual(total,each))return null;
  const quantities=[...raw.matchAll(/(\d+(?:\.\d+)?)\s*(厘米|毫米|cm|mm|米|m|枚|张|页|个|片|套|本|盒|包|pcs)(?![A-Za-z])/gi)];
  if(quantities.length){
   // A suffix about dimensions is not a missing sale amount; where an explicit
   // sale amount exists, it must exactly match P/Q and not be separately uncertain.
   if(!/尺寸|宽度|dimensions|width/i.test(raw)||quantities.length!==1||!physicalEqual(canonicalQuantity(Number(quantities[0][1]),quantities[0][2]),each))return null;
  }
  return {text:String(s.saleQuantity)+each.unit,source:"quantity",rawSpec:raw};
 }catch{return null;}
}
// A SKU may be activated only from a current parent and an actual confirmed stock number.
export function activationIssues(s,products,skus,proposedStock=s.stock){
 const items=[],parent=products.find(p=>p.id===s.parent);if(isOfflineOnlySku(s))items.push("仅线下 · 永不公开上架");if(/未确认已购/.test(String(s.notes||"")))items.push("采购尚未确认");
 if(!parent)items.push("主链接不存在");else if(parent.status!=="Active")items.push("主链接未上架");
 if(!currentOption(s,products,skus))items.push(inventorySkuState(s,products,skus)==="history"?"历史 SKU 不参与当前上架":"规格待确认／同步");
 else if(!saleSpecification(s,products,skus))items.push("售卖规格或数量待确认");
 if(!stock(proposedStock))items.push(proposedStock===""||proposedStock==null?"库存未盘点":"库存数量无效");
 if(!finiteQty(s.price))items.push("售价待确认");
 return items;
}
// A deliberate owner activation can enable a Pending series in the same transaction.
export function listingActivationIssues(s,products,skus,proposedStock=s.stock){
 const parent=products.find(p=>p.id===s.parent);
 return activationIssues(s,parent?.status==="Pending"?products.map(p=>p.id===parent.id?{...p,status:"Active"}:p):products,skus,stockForActivation(proposedStock));
}
// Single listing predicate shared by public projection and both admin views.
export function isPublicSku(s,products,skus){
 return !isOfflineOnlySku(s)&&s.status==="Active"&&activationIssues(s,products,skus).length===0;
}
export function seriesListingState(parent,skus){
 const siblings=skus.filter(s=>s.parent===parent?.id),products=parent?[parent]:[];
 const working=siblings.filter(s=>inventorySkuState(s,products,siblings)!=="history");
 const published=working.filter(s=>isPublicSku(s,products,siblings)).length;
 const ready=working.filter(s=>listingActivationIssues(s,products,siblings).length===0).length;
 const total=working.length;
 const label=isOfflineOnlyParent(parent)?"仅线下":parent?.status!=="Active"?(parent?.status==="Hidden"?"已下架":parent?.status==="Draft"?"草稿":parent?.status==="Pending"?"待上架":"未启用"):published===0?"待上架":published<total?"部分上架":"已上架";
 return {published,ready,total,label};
}
function planInventoryAtomic({products,skus},body){
 const kind=body?.kind, expected=body?.expected, updates=[], events=[], parentUpdates=[];let created=null,summary;
 const skuById=new Map(skus.map(s=>[s.id,s])),productById=new Map(products.map(p=>[p.id,p])),byParent=new Map();for(const s of skus){if(!byParent.has(s.parent))byParent.set(s.parent,[]);byParent.get(s.parent).push(s);}
 const requireSku=id=>{if(!idMatch(id))bad("SKU 编号无效");const x=skuById.get(id);if(!x)conflict("SKU 已不存在，重新读取");if(!expected||expected[id]!==skuSignature(x))conflict("SKU "+id+" 已变化，请刷新并重新核对");return x};
 const requireParent=x=>{const p=products.find(p=>p.id===x.parent);if(!p||body.parentExpected!==parentSignature(p))conflict("主商品已变化，请刷新确认");return p};
 const event=(sku,type,before,after,note)=>events.push({skuId:sku.id,type,before,after,delta:stock(before)&&stock(after)?after-before:"",note});
 if(kind==="adjust"){
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>100)bad("请选择 1–100 个唯一 SKU");
  const ids=new Set();for(const item of body.items){
   const s=requireSku(item.id);if(ids.has(s.id))bad("同一 SKU 请合并数量后提交");ids.add(s.id);
   const p=productById.get(s.parent);if(inventorySkuState(s,p?[p]:[],byParent.get(s.parent)||[])==="history")bad("历史 SKU 不参与当前扫码库存调整："+s.id+"；原记录保留");
   const mode=item.mode,q=item.quantity;if(!["add","remove","count"].includes(mode)||!integer(q,mode==="count"?0:1))bad("库存调整数量必须为非负整数；增减必须大于零");
   if(!stock(s.stock)&&mode!=="count")bad("未盘点 SKU 必须先使用实际盘点功能："+s.id);
   const after=mode==="count"?q:mode==="add"?s.stock+q:s.stock-q;
   if(!stock(after))bad("库存不足或超出上限："+s.id);
   updates.push({sku:s,fields:{stock:after,...(markerPresent(s)?{notes:setMarker(s,false)}:{})}});event(s,mode==="count"?"stock_count":mode==="add"?"stock_receive":"stock_reduce",s.stock,after,{mode,quantity:q});
  }summary={kind,items:events.map(e=>({id:e.skuId,before:e.before,after:e.after}))};
 }else if(kind==="batch_review"){
  if(!Array.isArray(body.items)||!body.items.length||body.items.length>1000)bad("一次审核请选择 1–1000 个独立 SKU");
  const ids=new Set();let counts=0,statuses=0,active=0,draft=0,hidden=0;const skippedHistory=[],activationIds=new Set();
  for(const item of body.items){
   if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).some(k=>!["id","stock","status"].includes(k)))bad("批量审核字段无效");
   if(!idMatch(item.id))bad("SKU 编号无效");const candidate=skuById.get(item.id);if(!candidate)conflict("SKU 已不存在，重新读取");if(ids.has(candidate.id))bad("同一 SKU 只能出现一次");ids.add(candidate.id);
   const parent=productById.get(candidate.parent);if(inventorySkuState(candidate,parent?[parent]:[],byParent.get(candidate.parent)||[])==="history"){skippedHistory.push(candidate.id);continue;}
   const s=requireSku(item.id);
   const fields={},hasStock=Object.hasOwn(item,"stock"),hasStatus=Object.hasOwn(item,"status"),defaultZero=!hasStock&&item.status==="Active"&&missingStock(s.stock),after=hasStock?item.stock:defaultZero?0:s.stock;
   if(!hasStock&&!hasStatus)bad("没有要修改的库存或状态："+s.id);
   if(hasStock&&!stock(after))bad(s.id+"：实物库存必须填写 0–1000000 的整数；空库存不能自动填 0");
   if(hasStatus&&isOfflineOnlySku(s)&&item.status!=="Hidden")bad(s.id+"：仅线下 SKU 不可修改为在线状态");
   if(hasStatus&&!["Draft","Active","Hidden"].includes(item.status))bad(s.id+"：上架状态无效");
   if((hasStock||defaultZero)&&(after!==s.stock||hasStock&&markerPresent(s))){fields.stock=after;if(defaultZero||markerPresent(s))fields.notes=setMarker(s,defaultZero);counts++;event(s,"stock_count",s.stock,after,{mode:defaultZero?"default_zero":"count",quantity:after,batchReview:true});}
   if(hasStatus&&(item.status!==s.status||item.status==="Active"&&(parent?.status==="Pending"||defaultZero)||item.status==="Hidden"&&!isOfflineOnlySku(s)&&!hasManualHidden(s))){
    const p=productById.get(s.parent);if(body.parentExpected?.[s.parent]!==parentSignature(p))conflict(s.id+"：主商品已变化，请刷新确认");
    if(item.status==="Active"){
     const issue=listingActivationIssues(s,p?[p]:[],byParent.get(s.parent)||[],after);
     if(issue.length)bad(s.id+"：不能上架："+issue.join("、"));active++;activationIds.add(s.id);
     if(p?.status==="Pending"&&!parentUpdates.some(x=>x.parent.id===p.id)){
      parentUpdates.push({parent:p,status:"Active"});
      event(s,"parent_publish",after,after,{parentId:p.id,from:"Pending",to:"Active"});
     }
    }else if(item.status==="Draft")draft++;else hidden++;
    if(item.status!==s.status){fields.status=item.status;statuses++;event(s,"sku_status",after,after,{from:s.status,to:item.status,parentStatus:p?.status??"",batchReview:true});}else if(item.status==="Hidden"&&!hasManualHidden(s)&&!isOfflineOnlySku(s))event(s,"sku_status",after,after,{from:s.status,to:s.status,manualHidden:true,batchReview:true});
    if(!isOfflineOnlySku(s)&&(item.status==="Hidden"||item.status==="Active")&&hasManualHidden(s)!==(item.status==="Hidden")){fields.notes=manualNote(fields.notes??s.notes,item.status==="Hidden");}
   }
   if(!Object.keys(fields).length)continue;
   updates.push({sku:s,fields});
  }
  // A pending parent must not expose a previously Active unselected sibling.
  for(const {parent:p} of parentUpdates){
   const siblings=byParent.get(p.id)||[],next=siblings.map(s=>({...s,...updates.find(u=>u.sku.id===s.id)?.fields}));
   for(const s of next)if(!activationIds.has(s.id)&&isPublicSku(s,[{...p,status:"Active"}],next))bad(p.id+"：另有未选择的已启用 SKU "+s.id+"，请选择该款一起确认，或明确下架该款");
  }
  if(!updates.length&&!parentUpdates.length)bad(skippedHistory.length?"所选记录均为历史 SKU 或无实际改动；未修改库存或状态":"选中的 SKU 没有实际改动");
  summary={kind,skuCount:updates.length,stockCount:counts,statusCount:statuses,activeCount:active,draftCount:draft,hiddenCount:hidden,parentCount:parentUpdates.length,skippedHistory};
 }else if(kind==="convert"){
  const source=requireSku(body.sourceId),target=requireSku(body.targetId);requireParent(source);if(isOfflineOnlySku(source)||isOfflineOnlySku(target))bad("尾货整包按包计数，不参与拆分");
  if(!currentOption(source,products,skus)||!currentOption(target,products,skus))bad("源或目标不是当前有效的主商品规格，先审核并同步 SKU");
  const p=splitPreview(source,target,body.sourceCount,body.outputCount);
  updates.push({sku:source,fields:{stock:p.sourceAfter}},{sku:target,fields:{stock:p.targetAfter}});
  const note={source:source.id,target:target.id,sourceCount:p.sourceCount,outputCount:p.outputCount,leftover:p.leftover,leftoverUnit:p.leftoverUnit,notSaleableRemainder:true};
  event(source,"split_source",source.stock,p.sourceAfter,note);event(target,"split_target",target.stock,p.targetAfter,note);summary={kind,...p,sourceId:source.id,targetId:target.id};
 }else if(kind==="status"){
  const s=requireSku(body.id),p=requireParent(s);const status=body.status;
  if(isOfflineOnlySku(s)&&status!=="Hidden")bad("仅线下 SKU 不可修改为在线状态");
  if(!["Draft","Active","Hidden"].includes(status))bad("库存显示状态无效");
  const defaultZero=status==="Active"&&missingStock(s.stock),after=defaultZero?0:s.stock;
  if(status==="Active"){const issue=activationIssues(s,products,skus,after);if(issue.length)bad("不能上架："+issue.join("、")+"；库存 0 可售罄显示");}
  if(status===s.status&&!defaultZero)bad("状态未改变");
  const nextNotes=defaultZero?setMarker(s,true):String(s.notes??"");const mark=!isOfflineOnlySku(s)&&(status==="Hidden"||status==="Active")?manualNote(nextNotes,status==="Hidden"):nextNotes;updates.push({sku:s,fields:{status,...(defaultZero?{stock:0}:{}),...(mark!==String(s.notes??"")?{notes:mark}:{})}});if(defaultZero)event(s,"stock_count",s.stock,0,{mode:"default_zero",quantity:0});event(s,"sku_status",after,after,{from:s.status,to:status,parentStatus:p.status});summary={kind,id:s.id,from:s.status,to:status,parentStatus:p.status};
 }else if(kind==="custom"){
  const source=requireSku(body.sourceId),p=requireParent(source);if(isOfflineOnlySku(source))bad("尾货仅有一个独立 SKU，不可新增分装");
  if(!currentOption(source,products,skus))bad("先完成整件规格和 SKU 同步");
  const d=customPreview(source,body.quantity,body.unit,body.priceOverride,skus);
  const id=source.parent+"-C"+String(body.operationId).replace(/-/g,"").slice(0,16).toUpperCase();
  if(!idMatch(id)||skus.some(s=>s.id===id))conflict("新 SKU 唯一编号冲突，请核对流水");
  created={id,parent:source.parent,name:p.name,style:source.style,pack:"分装",spec:d.spec,stock:0,status:"Draft",customSplitSourceId:source.id,...d,template:source};
  event(created,"custom_split_create",0,0,{source:source.id,spec:d.spec,draft:true});summary={kind,id,spec:d.spec,stock:0,status:"Draft"};
 }else bad("未知库存操作");
 return {updates,events,created,summary,parentUpdates};
}

// Partial inventory review is still a single atomic Sheets batch for the safe subset.
// Each SKU gets independent compare-and-validate; an invalid activation cannot lose a valid count.
export function planInventory(snapshot,body){
 if(body?.kind!=="batch_review"||body.partial!==true)return planInventoryAtomic(snapshot,body);
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>1000)bad("一次审核请选择 1–1000 个独立 SKU");
 const ids=new Set(),updates=[],events=[],parentUpdates=[],skipped=[],summary={kind:"batch_review",skuCount:0,stockCount:0,statusCount:0,activeCount:0,draftCount:0,hiddenCount:0,parentCount:0,skippedHistory:[],skipped};
 const products=new Map(snapshot.products.map(p=>[p.id,p])),skus=new Map(snapshot.skus.map(s=>[s.id,s]));
 const add=p=>{updates.push(...p.updates);for(const e of p.events){if(e.type==="parent_publish"&&events.some(x=>x.type==="parent_publish"&&x.note.parentId===e.note.parentId))continue;events.push(e);}for(const x of p.parentUpdates)if(!parentUpdates.some(y=>y.parent.id===x.parent.id))parentUpdates.push(x);for(const k of ["stockCount","statusCount","activeCount","draftCount","hiddenCount"])summary[k]+=p.summary[k]||0;summary.skippedHistory.push(...p.summary.skippedHistory||[]);};
 const run=(item,auto=false)=>planInventoryAtomic(snapshot,{...body,partial:false,items:[item],parentExpected:auto?{...body.parentExpected,[skus.get(item.id)?.parent]:parentSignature(products.get(skus.get(item.id)?.parent))}:body.parentExpected});
 for(const raw of body.items){
  if(!raw||!idMatch(raw.id)||ids.has(raw.id))bad("批量审核编号无效或重复");ids.add(raw.id);
  const s=skus.get(raw.id);let item=raw,auto=false;
  if(s&&body.autoActivatePositive===true&&Object.hasOwn(raw,"stock")&&raw.stock>0&&!Object.hasOwn(raw,"status")&&!isOfflineOnlySku(s)&&!hasManualHidden(s)&&s.status!=="Active"){item={...raw,status:"Active"};auto=true;}
  try{add(run(item,auto));}
  catch(e){if(!e.status)throw e;const reason=e.message;let countSaved=false;
   if(Object.hasOwn(item,"stock")&&Object.hasOwn(item,"status")){try{add(run({id:item.id,stock:item.stock}));countSaved=true;}catch(other){if(!other.status)throw other;}}
   skipped.push({id:item.id,reason:reason.slice(0,180),countSaved});
  }
 }
 summary.skuCount=updates.length;summary.parentCount=parentUpdates.length;summary.skippedCount=skipped.length;summary.skipped=skipped.slice(0,100);summary.skippedTruncated=skipped.length>100;
 if(!updates.length)bad("没有可保存的改动："+skipped.slice(0,4).map(x=>x.id+" "+x.reason).join("；"));
 return {updates,events,created:null,parentUpdates,summary};
}
