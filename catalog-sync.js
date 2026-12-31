// Safe, owner-confirmed single-product SKU synchronization. No I/O in this module.
import {parseMainOptions,plannedOptions,UNKNOWN_SPEC,reconcileMainOptions} from "./catalog-options.js";
import {parsePending,serializePending,priceKey,checkedPriceChanges,validatePriceTuple,PRICE_FIELDS,normalizeSpecIdentity,pendingCanApply} from "./catalog-pricing.js";

import {desiredSkuOrder,planRowMoves} from "./sku-order.js";
const MAIN_COLUMNS=["tab_key","sub_tab_key","kind_key","id","brand",null,"name","variant","specs",null,null,null,"status",null,null,null,null,null,null,"sku_sync_check",null,null,null,null,null,"style_details_json","pending_price_json"];
const SKU_COLUMNS=["product_name","style","package","specs","price_cad","price_override","stock","weight_g","status","notes","sku_id","parent_id","pricing_check","purchase_rmb","pack_total","sale_quantity","unit","material","image_override","auto_price_cad","unit_cost_cad","source","legacy_price_ref","legacy_stock_ref","custom_split_source_id","weight_source"];
const FORMULA_COLUMNS=[4,12,19,20];
function expectedFormula(col,r){
 if(col===4)return `=IF(F${r}<>"",F${r},IF(T${r}="","",T${r}))`;
 if(col===12)return `=IF(N${r}="","缺采购价",IF(OR(O${r}="",P${r}="",C${r}=""),"缺规格或包装",IF(E${r}="","核对参数",IF(G${r}="","待盘点","可审核"))))`;
 if(col===19)return `=IF(OR(N${r}="",O${r}="",P${r}="",C${r}="",O${r}<=0,P${r}<=0,P${r}>O${r}),"",LET(v,ROUND(N${r}/PricingConfig!$B$2*P${r}/O${r}*IF(C${r}="分装",PricingConfig!$B$3,PricingConfig!$B$4),10),b,INT(v),d,ROUND(v-b,10),b+IF(d=0,0,IF(d<=0.5,0.5,IF(d<=0.8,0.8,1)))))`;
 if(col===20)return `=IF(OR(N${r}="",O${r}="",P${r}="",O${r}<=0,P${r}<=0,P${r}>O${r}),"",N${r}/PricingConfig!$B$2*P${r}/O${r})`;
 return "";
}
export const catalogSyncTemplateFormula=expectedFormula;
const PRICE_COLUMNS=Object.fromEntries(Object.entries(PRICE_FIELDS).map(([k,col])=>[k,col.charCodeAt(0)-65]));
const blank=v=>v===""||v==null;
const clean=v=>String(v??"").trim();
const norm=v=>clean(v)==="默认款"?"":clean(v);
const normalized=normalizeSpecIdentity;
const unknown=v=>["","待核实","待确认","规格待核实","规格待确认",UNKNOWN_SPEC,"未能成功识别"].includes(clean(v));
const pair=(style,pack)=>JSON.stringify([norm(style),clean(pack)]);
const cellValue=c=>{const v=c?.userEnteredValue??c?.effectiveValue??{};return v.stringValue??v.numberValue??v.boolValue??v.formulaValue??"";};
const entered=c=>c?.userEnteredValue||{};
function stable(v){if(Array.isArray(v))return v.map(stable);if(v&&typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
function rawFingerprint(row){return row.map(c=>[entered(c),c?.userEnteredFormat??null,c?.dataValidation??null,c?.note??null]);}
function checkHeaders(cells,expected,title){expected.forEach((h,i)=>{if(h&&cellValue(cells[i])!==h)throw Error(title+" 列结构变化："+h);});}
function sheetGrid(raw,title,width){
 const sh=raw?.sheets?.find(s=>s.properties?.title===title);
 const prop=sh?.properties;
 if(!prop||!Number.isInteger(prop.sheetId)||!Number.isInteger(prop.gridProperties?.rowCount)||!Number.isInteger(prop.gridProperties?.columnCount)||prop.gridProperties.columnCount<width)throw Error(title+" 工作表或列数不完整");
 const rows=[];
 // Preserve auxiliary columns supplied by the complete SKU grid, even though only A:Y are writable.
 const actualWidth=Math.max(width,...(sh.data||[]).flatMap(g=>(g.rowData||[]).map(r=>(g.startColumn||0)+(r.values||[]).length)));
 for(const grid of sh.data||[]){
  const sr=grid.startRow||0,sc=grid.startColumn||0;
  for(const [ri,r] of (grid.rowData||[]).entries()){
   if(!rows[sr+ri])rows[sr+ri]=[];
   for(const [ci,c] of (r.values||[]).entries())if(sc+ci<actualWidth)rows[sr+ri][sc+ci]=c;
  }
 }
 for(let i=0;i<rows.length;i++)rows[i]=Array.from({length:actualWidth},(_,j)=>rows[i]?.[j]||{});
 if(!rows.length)throw Error(title+" 缺少 raw GridData");
 const lastUsed=rows.reduce((n,r,i)=>r.some(c=>Object.keys(entered(c)).length||c.note)?i+1:n,1);
 return {sheetId:prop.sheetId,rowCount:prop.gridProperties.rowCount,columnCount:prop.gridProperties.columnCount,rows,lastUsed};
}
const rowValues=r=>r.map(cellValue);
export function parseSyncSnapshot(raw){
 const main=sheetGrid(raw,"MAIN",MAIN_COLUMNS.length),sku=sheetGrid(raw,"SKU",SKU_COLUMNS.length);
 checkHeaders(main.rows[0],MAIN_COLUMNS,"MAIN");checkHeaders(sku.rows[0],SKU_COLUMNS,"SKU");
 const products=[],skus=[],parentIds=new Set(),ids=new Set();
 for(let i=1;i<main.lastUsed;i++){
  const v=rowValues(main.rows[i]);if(blank(v[3]))continue;
  const id=clean(v[3]);if(parentIds.has(id))throw Error("重复 MAIN 编号："+id);parentIds.add(id);
  products.push({row:i+1,id,name:clean(v[6]),style:clean(v[7]),spec:clean(v[8]),status:clean(v[12]),syncCheck:clean(v[19]),pendingPricing:clean(v[26])});
 }
 for(let i=1;i<sku.lastUsed;i++){
  const c=sku.rows[i],v=rowValues(c);
  // A nonempty row without an ID must be preserved, and cannot serve as a new row or template.
  if(blank(v[10]))continue;
  const id=clean(v[10]);if(ids.has(id))throw Error("重复 SKU 编号："+id);ids.add(id);
  skus.push({row:i+1,id,parent:clean(v[11]),name:clean(v[0]),style:clean(v[1]),pack:clean(v[2]),spec:clean(v[3]),stock:v[6],status:clean(v[8]),weight:v[7],weightSource:clean(v[25]),priceOverride:v[5],purchaseRmb:v[13],packTotal:v[14],saleQuantity:v[15],unit:clean(v[16]),customSplitSourceId:clean(v[24]),cells:c});
 }
 const template=skus.find(s=>!s.customSplitSourceId&&FORMULA_COLUMNS.every(j=>entered(s.cells[j]).formulaValue===expectedFormula(j,s.row)));
 return {main,sku,products,skus,templateRow:template?.row??null};
}
export function syncSnapshotFingerprint(s){
 // Includes raw entered data, notes, formatting and validation, but not volatile formula results.
 return JSON.stringify(stable([s.main.sheetId,s.main.rowCount,s.main.columnCount,s.main.rows.map(rawFingerprint),s.sku.sheetId,s.sku.rowCount,s.sku.columnCount,s.sku.rows.map(rawFingerprint)]));
}
function amount(spec){
 const m=normalized(spec).match(/^(\d+(?:\.\d+)?)(cm|mm|m|厘米|毫米|米|枚|张|片|个|页|本|套|盒|包|pcs)$/i);if(!m)return null;
 const n=Number(m[1]);if(!(n>0&&Number.isFinite(n)))return null;
 const u=m[2].toLowerCase(),factor={cm:1,mm:.1,m:100,厘米:1,毫米:.1,米:100};
 return Object.hasOwn(factor,u)?{n:n*factor[u],unit:"cm"}:{n,unit:u};
}
function derived(option,options){
 const full=option.pack==="分装"?options.find(o=>norm(o.style)===norm(option.style)&&o.pack!=="分装"):option;
 const a=amount(option.spec),b=amount(full?.spec);
 if(!a||!b||a.unit!==b.unit||a.n>b.n)return {};
 return {packTotal:b.n,saleQuantity:a.n,unit:a.unit};
}
const inputBox=(v)=>blank(v)?{}:typeof v==="number"?{userEnteredValue:{numberValue:v}}:typeof v==="boolean"?{userEnteredValue:{boolValue:v}}:{userEnteredValue:{stringValue:String(v)}};
function cellWrite(sheetId,row,col,value){return {updateCells:{range:{sheetId,startRowIndex:row-1,endRowIndex:row,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[inputBox(value)]}],fields:"userEnteredValue"}};}
function rowSelection(sheetId,row,start,end){return {sheetId,startRowIndex:row-1,endRowIndex:row,startColumnIndex:start,endColumnIndex:end};}
function copy(sheetId,from,to,start,end,pasteType){return {copyPaste:{source:rowSelection(sheetId,from,start,end),destination:rowSelection(sheetId,to,start,end),pasteType,pasteOrientation:"NORMAL"}};}
function pendingFor(option,entries){return entries.find(e=>priceKey(e)===priceKey(option))||null;}
function applyPending(existing,pending,pack,base={}){
 if(!pending)return {values:base,applied:false};
 const changes=checkedPriceChanges(pending.changes);
 // A previously confirmed pending edit may replace only the exact expected value
 // of its own immutable SKU; a newer/manual conflict is kept for review.
 if((existing&&!pendingCanApply(pending,existing))||(!existing&&pending.previousId))return {values:base,applied:false,conflict:true};
 const combined={...base,...changes};
 try{validatePriceTuple({...existing,...combined},pack);}catch(e){return {values:base,applied:false,conflict:true,message:e.message};}
 return {values:combined,applied:true};
}
export function planCatalogSync(snapshot,parentId,{resolveSpecChanges=[],applySavedSpecs=false,explicitPricingById={},approvedSpecKeys=null}={}){
 const p=snapshot.products.find(x=>x.id===parentId);
 if(!p)throw Error("商品不存在");
 if(!p.name)throw Error("MAIN 商品名称为空");
 const all=snapshot.skus.filter(x=>x.parent===p.id),custom=all.filter(s=>s.customSplitSourceId),standard=all.filter(s=>!s.customSplitSourceId);
 const parsed=applySavedSpecs||resolveSpecChanges.length?parseMainOptions(p.style,p.spec,standard):reconcileMainOptions(p,standard);
 if(parsed.blocked)throw Error("MAIN 款式/规格无法安全解析："+parsed.warning);
 const opts=plannedOptions(parsed),pending=parsePending(p.pendingPricing),used=new Set(),appliedKeys=new Set(),pendingReplacements=new Map(),updates=[],adds=[],warnings=[],conflicts=[];
 const optionPairs=new Set();
 for(const o of opts){const k=pair(o.style,o.pack);if(optionPairs.has(k))throw Error("当前 MAIN 存在重复款式/包装，须先核实："+o.style+"/"+o.pack);optionPairs.add(k);}
 const styles=[...new Set(opts.map(o=>norm(o.style)))],soleRename=styles.length===1&&!!styles[0]&&standard.length>0&&standard.every(s=>!norm(s.style))&&new Set(standard.map(s=>s.pack)).size===standard.length;
 const resolutions=new Map();
 for(const r of resolveSpecChanges){if(!r||typeof r.skuId!=="string"||typeof r.fromSpec!=="string"||typeof r.toSpec!=="string"||resolutions.has(r.skuId))throw Error("规格变更确认无效");resolutions.set(r.skuId,r);}
 const selectedResolutions=new Set();
 for(const o of opts){
  const candidates=standard.filter(s=>!used.has(s.id)&&(pair(s.style,s.pack)===pair(o.style,o.pack)||soleRename&&norm(o.style)===styles[0]&&s.pack===o.pack));
  const exact=candidates.filter(s=>normalized(s.spec)===normalized(o.spec));
  let match=exact.length===1?exact[0]:candidates.length===1?candidates[0]:null;
  if(exact.length>1||(!match&&candidates.length)){conflicts.push({type:"ambiguous",style:o.style,pack:o.pack,skuIds:candidates.map(s=>s.id),message:"同款式与包装有多个旧 SKU，不猜测关联"});continue;}
  if(!match&&norm(o.style)&&standard.some(s=>!norm(s.style)&&s.pack===o.pack)){
   if(styles.length>1){warnings.push({type:"defaultHistory",style:o.style,pack:o.pack,message:"保存的多个明确款式将新增独立草稿；未命名旧默认 SKU 保留历史，不猜材质、不转移库存或售价"});}
   else{conflicts.push({type:"renameAmbiguous",style:o.style,pack:o.pack,message:"旧默认款与其他记录关联不明，不猜测替代 SKU"});continue;}
  }
  let price=pendingFor(o,pending);
  if(match){
   used.add(match.id);
   const fields={},rename=soleRename&&norm(match.style)!==norm(o.style),same=normalized(match.spec)===normalized(o.spec);
   if(rename)fields.style=norm(o.style);
   if(applySavedSpecs&&(approvedSpecKeys===null||approvedSpecKeys.includes(pair(o.style,o.pack)))&&same&&match.spec!==o.spec&&!unknown(o.spec))fields.spec=o.spec;
   if(!same&&!unknown(o.spec)){
    const r=resolutions.get(match.id),approved=applySavedSpecs&&(approvedSpecKeys===null||approvedSpecKeys.includes(pair(o.style,o.pack)))||r&&r.fromSpec===match.spec&&r.toSpec===o.spec;
    if(approved||unknown(match.spec)&&applySavedSpecs){fields.spec=o.spec;if(r&&r.fromSpec===match.spec&&r.toSpec===o.spec)selectedResolutions.add(match.id);warnings.push({type:"specChanged",id:match.id,message:"已按保存的 MAIN 更新独立规格；原库存、价格及数量保留，涉及不同计量单位时请核实转换量"});}
    else conflicts.push({type:"specDifference",id:match.id,style:o.style,pack:o.pack,oldSpec:match.spec,newSpec:o.spec,message:"保留原手动规格；需明确确认才修改（不会改原数量或售价）"});
   }else if(!same)warnings.push({type:"unknownNewSpec",id:match.id,message:"MAIN 规格待核实，原 SKU 规格保留"});
   // A pending price belongs to the confirmed option. Apply only when the
   // existing specification is equal, or the owner explicitly resolved it.
   if(price&&(same||Object.hasOwn(fields,"spec"))){
    // The latest explicit price edit wins over an older pending field for this same option.
    const key=priceKey(price),explicit=explicitPricingById[match.id]||{};
    const remaining=Object.fromEntries(Object.entries(price.changes).filter(([k])=>!(Object.hasOwn(explicit,k)&&explicit[k]===match[k])));
    if(Object.keys(remaining).length!==Object.keys(price.changes).length){if(!Object.keys(remaining).length){appliedKeys.add(key);price=null;}else{price={...price,changes:remaining};pendingReplacements.set(key,price);}}
    const a=price?applyPending(match,price,o.pack):{values:{},applied:false};if(a.applied){for(const [k,v] of Object.entries(a.values))if(match[k]!==v)fields[k]=v;appliedKeys.add(key);pendingReplacements.delete(key);}
    else if(a.conflict)conflicts.push({type:"priceConflict",id:match.id,message:"待同步价格与已有手动价格/数量冲突，原值和草稿均保留"});
   }
   if(Object.keys(fields).length)updates.push({id:match.id,row:match.row,fields});
   continue;
  }
  if(unknown(o.spec)||o.pack==="完整包装（待确认）"){warnings.push({type:"unknownSpec",style:o.style,pack:o.pack,message:"新选项的规格/包装尚不明确，不创建 SKU"});continue;}
  if(!snapshot.templateRow){conflicts.push({type:"noTemplate",style:o.style,pack:o.pack,message:"未找到包含四个公式的标准模板，不创建 SKU"});continue;}
  const a=applyPending(null,price,o.pack,derived(o,opts));
  if(a.applied)appliedKeys.add(priceKey(price));
  else if(a.conflict)conflicts.push({type:"priceConflict",style:o.style,pack:o.pack,message:"待同步数量/成本无效，草稿保留；新 SKU 仍为 Draft"});
  adds.push({style:norm(o.style),pack:o.pack,spec:o.spec,values:a.values});
 }
 for(const r of resolutions.values())if(!selectedResolutions.has(r.skuId))throw Error("规格明确确认与当前预检不一致："+r.skuId);
 const history=standard.filter(s=>!used.has(s.id)).map(s=>({id:s.id,status:s.status,stock:s.stock,style:s.style,pack:s.pack}));
 if(history.length)warnings.push({type:"history",count:history.length,message:"未匹配历史记录全部保留，不停用、不扣库存"});
 const nextPending=pending.filter(e=>!appliedKeys.has(priceKey(e))).map(e=>pendingReplacements.get(priceKey(e))||e);
 const summary={added:adds.length,updated:updates.length,appliedPending:appliedKeys.size,pendingRemaining:nextPending.length,historyRetained:history.length,customRetained:custom.length,conflicts:conflicts.length};
 return {parentId:p.id,parentRow:p.row,productName:p.name,options:opts,updates,adds,history,customRetained:custom.map(s=>s.id),warnings,conflicts,summary,statusChanged:applySavedSpecs&&/后台修改|待.*同步|自动同步中/.test(p.syncCheck),pendingChanged:appliedKeys.size>0||pendingReplacements.size>0,pendingBefore:p.pendingPricing,pendingAfter:serializePending(nextPending),fingerprint:syncSnapshotFingerprint(snapshot)};
}
export function syncPlanDescriptor(plan){
 // Compact deterministic data for server-side preview digest. Never expose fingerprint/raw grid.
 return {parentId:plan.parentId,options:plan.options,updates:plan.updates,adds:plan.adds,history:plan.history,customRetained:plan.customRetained,warnings:plan.warnings,conflicts:plan.conflicts,summary:plan.summary,pendingChanged:plan.pendingChanged,pendingAfter:plan.pendingAfter};
}
export function buildSyncBatch(snapshot,plan,idFactory){
 if(syncSnapshotFingerprint(snapshot)!==plan.fingerprint)throw Error("预检后表格已变化，请重新预检");
 const req=[],created=[],expectedChanges=[],sheet=snapshot.sku.sheetId,mainId=snapshot.main.sheetId,allIds=new Set(snapshot.skus.map(s=>s.id));
 const nextLast=snapshot.sku.lastUsed+plan.adds.length;
 if(nextLast>snapshot.sku.rowCount)req.push({appendDimension:{sheetId:sheet,dimension:"ROWS",length:nextLast-snapshot.sku.rowCount}});
 for(const u of plan.updates){
  const existing=snapshot.skus.find(s=>s.id===u.id);if(!existing||existing.row!==u.row||existing.customSplitSourceId)throw Error("SKU 身份变化");
  for(const [k,v] of Object.entries(u.fields)){const col=k==="style"?1:k==="spec"?3:PRICE_COLUMNS[k];if(col===undefined)throw Error("非法写字段");req.push(cellWrite(sheet,u.row,col,v));}
  expectedChanges.push(u);
 }
 for(const [i,a] of plan.adds.entries()){
  const row=snapshot.sku.lastUsed+i+1,existing=snapshot.sku.rows[row-1];
  if(existing?.some(c=>Object.keys(entered(c)).length||c.note))throw Error("新 SKU 目标行存在人工内容");
  if(!snapshot.templateRow)throw Error("公式模板缺失");
  let id;for(let n=0;n<10;n++){const suffix=String(idFactory()).replace(/-/g,"").toUpperCase();if(!/^[A-Z0-9]{12,}$/.test(suffix))throw Error("SKU ID 生成器无效");id=plan.parentId+"-N"+suffix.slice(0,12);if(!allIds.has(id))break;id=null;}
  if(!id)throw Error("SKU ID 生成冲突");allIds.add(id);
  req.push(copy(sheet,snapshot.templateRow,row,0,SKU_COLUMNS.length,"PASTE_FORMAT"));
  req.push(copy(sheet,snapshot.templateRow,row,0,SKU_COLUMNS.length,"PASTE_DATA_VALIDATION"));
  const fields={0:plan.productName,1:a.style,2:a.pack,3:a.spec,8:"Draft",9:"后台安全同步新增；库存、售价待核实",10:id,11:plan.parentId,21:"MAIN 后台预检同步"};
  for(const [k,v] of Object.entries(a.values))if(PRICE_COLUMNS[k]!==undefined)fields[PRICE_COLUMNS[k]]=v;else throw Error("非法定价输入字段");
  for(const [col,val] of Object.entries(fields))req.push(cellWrite(sheet,row,+col,val));
  for(const col of FORMULA_COLUMNS)req.push(copy(sheet,snapshot.templateRow,row,col,col+1,"PASTE_FORMULA"));
  created.push({id,row,fields});
 }
 if(plan.pendingChanged)req.push(cellWrite(mainId,plan.parentRow,26,plan.pendingAfter));
 if(req.length||plan.statusChanged)req.push(cellWrite(mainId,plan.parentRow,19,"后台安全同步；新增 "+plan.summary.added+"；更新 "+plan.summary.updated+"；冲突 "+plan.summary.conflicts+"；历史保留 "+plan.summary.historyRetained));
 // Creation and placement are a single Sheets transaction. A later verification
 // failure can no longer leave newly created rows appended below other series.
 let expectedRows=null,sortMoves=0;
 if(created.length){
  const updatesById=new Map(expectedChanges.map(u=>[u.id,u.fields]));
  const virtual=[...snapshot.skus.map(s=>({...s,...updatesById.get(s.id)})),...created.map(n=>({id:n.id,row:n.row,parent:plan.parentId,style:n.fields[1],pack:n.fields[2],spec:n.fields[3],customSplitSourceId:""}))];
  const desired=desiredSkuOrder(snapshot.products,virtual),moves=planRowMoves(virtual,desired,sheet);
  expectedRows=Object.fromEntries(desired.map((id,i)=>[id,i+2]));sortMoves=moves.length;req.push(...moves);
  for(const n of created)n.row=expectedRows[n.id];
 }
 return {requests:req,created,expectedChanges,expectedRows,sortMoves};
}
export function verifyCatalogSync(before,after,plan,batch){
 const errors=[],byId=new Map(after.skus.map(s=>[s.id,s])),changed=new Map(batch.expectedChanges.map(s=>[s.id,s]));
 if(after.skus.length!==before.skus.length+batch.created.length)errors.push("SKU 数量在同步期间变化");
 const styleMeta=c=>JSON.stringify(stable([c?.userEnteredFormat??null,c?.dataValidation??null,c?.note??null]));
 for(const old of before.skus){
  const now=byId.get(old.id);if(!now||now.row!==(batch.expectedRows?.[old.id]??old.row)){errors.push("旧 SKU 缺失或位置变化："+old.id);continue;}
  const updates=changed.get(old.id)?.fields||{};
  const columns=new Map(Object.entries(updates).map(([k,v])=>[k==="style"?1:k==="spec"?3:PRICE_COLUMNS[k],v]));
  for(let j=0;j<Math.max(old.cells.length,now.cells.length);j++){
   if(columns.has(j)){if(cellValue(now.cells[j])!==columns.get(j))errors.push("SKU 修改回读不符："+old.id+"/"+SKU_COLUMNS[j]);}
   else if(FORMULA_COLUMNS.includes(j)&&entered(old.cells[j]).formulaValue===expectedFormula(j,old.row)&&old.row!==now.row){if(entered(now.cells[j]).formulaValue!==expectedFormula(j,now.row))errors.push("旧 SKU 移位后公式引用异常："+old.id+"/"+SKU_COLUMNS[j]);}
   else if(JSON.stringify(stable(entered(now.cells[j])))!==JSON.stringify(stable(entered(old.cells[j]))))errors.push("旧 SKU 未修改字段变化："+old.id+"/"+SKU_COLUMNS[j]);
   if(styleMeta(now.cells[j])!==styleMeta(old.cells[j]))errors.push("旧 SKU 格式、校验或备注变化："+old.id+"/"+SKU_COLUMNS[j]);
  }
 }
 for(const n of batch.created){const actual=byId.get(n.id);if(!actual||actual.row!==n.row){errors.push("新增 SKU 回读缺失："+n.id);continue;}
  for(const [j,value] of Object.entries(n.fields))if(cellValue(actual.cells[+j])!==value)errors.push("新增 SKU 回读不匹配："+n.id+"/"+SKU_COLUMNS[+j]);
  for(const j of FORMULA_COLUMNS)if(entered(actual.cells[j]).formulaValue!==expectedFormula(j,n.row))errors.push("新增 SKU 公式缺失："+n.id+"/"+SKU_COLUMNS[j]);
  if(!blank(actual.stock))errors.push("新 SKU 未保持库存待盘点："+n.id);
  const template=before.sku.rows[before.templateRow-1];for(let j=0;j<SKU_COLUMNS.length;j++){const t=template[j],r=actual.cells[j];if(JSON.stringify(stable(t?.userEnteredFormat??null))!==JSON.stringify(stable(r?.userEnteredFormat??null))||JSON.stringify(stable(t?.dataValidation??null))!==JSON.stringify(stable(r?.dataValidation??null)))errors.push("新增 SKU 格式/校验未复制："+n.id+"/"+SKU_COLUMNS[j]);if(r?.note)errors.push("新增 SKU 出现未授权模板备注："+n.id+"/"+SKU_COLUMNS[j]);}
 }
 const parent=after.products.find(p=>p.id===plan.parentId);
 if(!parent||parent.row!==plan.parentRow||parent.style!==before.products.find(p=>p.id===plan.parentId)?.style||parent.spec!==before.products.find(p=>p.id===plan.parentId)?.spec)errors.push("MAIN 款式或位置在同步期间变化");
 if(plan.pendingChanged&&parent?.pendingPricing!==plan.pendingAfter)errors.push("MAIN 待同步定价回读不一致");
 return {ok:errors.length===0,errors};
}
