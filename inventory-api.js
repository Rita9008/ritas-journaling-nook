// Google Sheets owner-only inventory transaction adapter.
import {planInventory,skuSignature,parentSignature} from "./inventory-core.js";
import {autoPrice} from "./catalog-pricing.js";
import {desiredSkuOrder,planRowMoves} from "./sku-order.js";
const LOG=["event_id","created_at","sku_id","event_type","qty_delta","stock_before","stock_after","order_code","source","note"];
const HEADER=["product_name","style","package","specs","price_cad","price_override","stock","weight_g","status","notes","sku_id","parent_id","pricing_check","purchase_rmb","pack_total","sale_quantity","unit","material","image_override","auto_price_cad","unit_cost_cad","source","legacy_price_ref","legacy_stock_ref","custom_split_source_id","weight_source"];
const err=(status,m)=>Object.assign(Error(m),{status});
const cell=v=>v??"";
const rowData=v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:typeof v==="string"&&v!==""?{stringValue:v}:undefined});
const write=(sheetId,row,col,values)=>({updateCells:{range:{sheetId,startRowIndex:row-1,endRowIndex:row,startColumnIndex:col,endColumnIndex:col+values.length},rows:[{values:values.map(rowData)}],fields:"userEnteredValue"}});
const dim=(sheetId,r1,r2,c1,c2)=>({sheetId,startRowIndex:r1,endRowIndex:r2,startColumnIndex:c1,endColumnIndex:c2});
const sortJson=v=>Array.isArray(v)?v.map(sortJson):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sortJson(v[k])])):v;
const readNote=s=>{try{return JSON.parse(s||"")}catch{return null}};
const uuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
async function fingerprint(body){const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(sortJson(body))));return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("")}
function logsFor(state,id){return state.logRows.slice(1).filter(r=>typeof r[0]==="string"&&r[0].startsWith(id+":"))}
function getReceipt(state,id,fp){
 const rows=logsFor(state,id).sort((a,b)=>Number(a[0].slice(id.length+1))-Number(b[0].slice(id.length+1)));if(!rows.length)return null;
 const notes=rows.map(r=>readNote(r[9]));
 if(notes.some(n=>!n||n.operationId!==id||typeof n.fingerprint!=="string"||n.eventCount!==rows.length)||new Set(notes.map(n=>n.fingerprint)).size!==1||!notes[0].summary||rows.some((r,i)=>r[0]!==id+":"+i))throw err(409,"库存流水不完整，请核实 Stock_Log；不要重复提交");
 if(fp&&notes[0].fingerprint!==fp)throw err(409,"该操作编号已用于其他调整，请先核实原流水");
 return {operationId:id,summary:notes[0].summary,events:rows.map(r=>({id:r[2],event:r[3],delta:cell(r[4]),before:cell(r[5]),after:cell(r[6])})),status:"recorded"};
}
// Only the workbook's verified canonical formulas may be copied to an independent new SKU.
export function inventoryFormulaTemplate(r){
 const f=Array(17).fill("");
 f[0]='=IF(F'+r+'<>"",F'+r+',IF(T'+r+'="","",T'+r+'))';
 f[8]='=IF(N'+r+'="","缺采购价",IF(OR(O'+r+'="",P'+r+'="",C'+r+'=""),"缺规格或包装",IF(E'+r+'="","核对参数",IF(G'+r+'="","待盘点","可审核"))))';
 f[15]='=IF(OR(N'+r+'="",O'+r+'="",P'+r+'="",C'+r+'="",O'+r+'<=0,P'+r+'<=0,P'+r+'>O'+r+'),"",LET(v,ROUND(N'+r+'/PricingConfig!$B$2*P'+r+'/O'+r+'*IF(C'+r+'="分装",PricingConfig!$B$3,PricingConfig!$B$4),10),b,INT(v),d,ROUND(v-b,10),b+IF(d=0,0,IF(d<=0.5,0.5,IF(d<=0.8,0.8,1)))))';
 f[16]='=IF(OR(N'+r+'="",O'+r+'="",P'+r+'="",O'+r+'<=0,P'+r+'<=0,P'+r+'>O'+r+'),"",N'+r+'/PricingConfig!$B$2*P'+r+'/O'+r+')';
 return f;
}
// Stock/status transactions may write G/I on exact SKU rows, plus M on an\n// explicitly selected Pending parent and the audit log. Whole-row movement is exclusively the new custom
// SKU path, never an inventory count/activation.
export function assertStockOnlyRequests(requests,plan,meta){
 if(plan.created)throw Error("stock-only scope requires no creation");
 const expected=new Map();
 for(const u of plan.parentUpdates||[]){if(u.parent.status!=="Pending"||u.status!=="Active"||!Number.isInteger(u.parent.row)||u.parent.row<2||!Number.isInteger(meta.main?.sheetId))throw Error("非法主商品启用");expected.set(meta.main.sheetId+":"+(u.parent.row-1)+":12","Active");}
 for(const u of plan.updates)for(const [k,v] of Object.entries(u.fields)){
  if(!["stock","status","notes"].includes(k))throw Error("非法库存修改字段");
  expected.set(meta.sku.sheetId+":"+(u.sku.row-1)+":"+(k==="stock"?6:k==="status"?8:9),v);
 }
 for(const req of requests){
  const r=req.updateCells?.range;if(req.appendDimension?.sheetId===meta.log.sheetId&&req.appendDimension.dimension==="ROWS")continue;
  if(r?.sheetId===meta.log.sheetId&&r.startColumnIndex===0&&r.endColumnIndex===10)continue;
  if(!r||!(r.sheetId===meta.sku.sheetId&&[6,8,9].includes(r.startColumnIndex)||r.sheetId===meta.main?.sheetId&&r.startColumnIndex===12)||r.endRowIndex!==r.startRowIndex+1||r.endColumnIndex!==r.startColumnIndex+1||req.updateCells.fields!=="userEnteredValue")throw Error("库存事务存在越界请求");
  const key=r.sheetId+":"+r.startRowIndex+":"+r.startColumnIndex,val=req.updateCells.rows?.[0]?.values?.[0]?.userEnteredValue;
  if(!expected.has(key)||(val?.numberValue??val?.stringValue??"")!==expected.get(key))throw Error("库存事务目标或值不匹配");
  expected.delete(key);
 }
 if(expected.size)throw Error("库存事务缺少预期写入");
}
export function verifyStockOnlyRaw(before,after,plan){
 const normRows=(rows,width)=>rows.map(r=>Array.from({length:width},(_,i)=>cell(r[i])));
 const main=normRows(before.main,31);
 for(const u of plan.parentUpdates||[]){const row=main[u.parent.row-1];if(!row||row[3]!==u.parent.id||row[12]!=="Pending"||u.status!=="Active")throw err(409,"主商品启用原记录不符");row[12]="Active";}
 if(JSON.stringify(main)!==JSON.stringify(normRows(after.main,31)))throw err(409,"库存操作已发出，但主商品表在期间发生外部变化；请核对，不要重复提交");
 const prev=new Map(before.sku.slice(1).filter(r=>r[10]).map(r=>[r[10],Array.from({length:26},(_,i)=>cell(r[i]))]));
 const now=new Map(after.sku.slice(1).filter(r=>r[10]).map(r=>[r[10],Array.from({length:26},(_,i)=>cell(r[i]))]));
 if(prev.size!==now.size)throw err(409,"库存操作已发出，但 SKU 数量同时发生变化，请核对");
 for(const u of plan.updates){const row=prev.get(u.sku.id);if(!row)throw err(409,"原 SKU 未找到");if(Object.hasOwn(u.fields,"stock"))row[6]=u.fields.stock;if(Object.hasOwn(u.fields,"status"))row[8]=u.fields.status;if(Object.hasOwn(u.fields,"notes"))row[9]=u.fields.notes;}
 for(const [id,row] of prev)if(JSON.stringify(now.get(id))!==JSON.stringify(row))throw err(409,"库存操作已发出，但 SKU "+id+" 其它字段或公式同时变化；请核实，不要重复提交");
}
export function createInventoryApi({sheets,parseGrid,out}){
 async function read(env){
  const p=new URLSearchParams();p.append("ranges","MAIN!A1:AE");p.append("ranges","SKU!A1:Z");p.append("ranges","Stock_Log!A1:J");p.append("ranges","PricingConfig!A1:B10");p.set("valueRenderOption","UNFORMATTED_VALUE");
  const d=await sheets(env,"/values:batchGet?"+p.toString());
  const [main=[],sku=[],log=[],pricing=[]]=(d.valueRanges||[]).map(x=>x.values||[]);
  if(HEADER.some((h,i)=>sku[0]?.[i]!==h)||LOG.some((h,i)=>log[0]?.[i]!==h))throw err(409,"SKU 或 Stock_Log 列结构不一致，请在表格核实（包含 Y1 自定义分装源）");
  // Reject records without SKU IDs, even in a non-empty tail, so new rows cannot overwrite them.
  if(sku.slice(1).some(r=>r.some(v=>v!==""&&v!=null)&&!r[10]))throw err(409,"SKU 存在无编号记录，请先整理");
  if(log.slice(1).some(r=>r.some(v=>v!==""&&v!=null)&&!r[0]))throw err(409,"Stock_Log 存在无事件编号记录，请核实");
  const products=parseGrid(main,"main"),skus=parseGrid(sku,"sku");
  const m=new Map(pricing.slice(1));const rate=m.get("exchange_rate"),sample=m.get("sample_multiplier"),full=m.get("full_multiplier");const pricingConfig=pricing[0]?.[0]==="parameter"&&pricing[0]?.[1]==="value"&&[rate,sample,full].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>0)&&m.get("rounding")==="UP 0 / 0.5 / 0.8"?{rate,sample,full}:null;
  return {products,skus,mainRows:main,skuRows:sku,logRows:log,pricingConfig,pricingRows:pricing};
 }
 async function readRawFormulas(env){const p=new URLSearchParams();p.append("ranges","MAIN!A1:AE");p.append("ranges","SKU!A1:Z");p.set("valueRenderOption","FORMULA");const d=await sheets(env,"/values:batchGet?"+p.toString());return {main:d.valueRanges?.[0]?.values||[],sku:d.valueRanges?.[1]?.values||[]};}
 function publicOwner(state){
  return {date:new Date().toISOString(),products:state.products,skus:state.skus,pricingConfig:state.pricingConfig,recentLogs:state.logRows.slice(1).filter(r=>r[0]).slice(-100).reverse().map(r=>({eventId:r[0],time:r[1],skuId:r[2],type:r[3],delta:cell(r[4]),before:cell(r[5]),after:cell(r[6]),note:readNote(r[9])}))};
 }
 function signature(s){return JSON.stringify([s.mainRows,s.skuRows,s.logRows,s.pricingRows]);}
 async function checkFormula(env,row){const result=await sheets(env,"/values/"+encodeURIComponent("SKU!E"+row+":U"+row)+"?valueRenderOption=FORMULA"),f=result.values?.[0],known=inventoryFormulaTemplate(row);return [0,8,15,16].every(i=>typeof f?.[i]==="string"&&f[i].trim()===known[i]);}
 async function metadata(env){
  const d=await sheets(env,"?fields="+encodeURIComponent("sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)) )".replace(/ /g,"")));
  const get=t=>d.sheets?.find(x=>x.properties?.title===t)?.properties;
  const sku=get("SKU"),log=get("Stock_Log");
  if(!Number.isInteger(sku?.sheetId)||!Number.isInteger(log?.sheetId)||sku.gridProperties?.columnCount<26||log.gridProperties?.columnCount<10)throw err(409,"工作表结构不完整");
  return {sku,log,main:get("MAIN")};
 }
 function build(state,plan,meta,id,fp){
  const req=[],skuSheet=meta.sku.sheetId,logSheet=meta.log.sheetId;
  for(const u of plan.updates){const actual=state.skus.find(s=>s.id===u.sku.id);if(!actual||actual.row!==u.sku.row||Object.keys(u.fields).some(k=>k!=="stock"&&k!=="status"&&k!=="notes"))throw err(409,"库存目标行或字段已变化；未执行写入");if(Object.hasOwn(u.fields,"stock"))req.push(write(skuSheet,actual.row,6,[u.fields.stock]));if(Object.hasOwn(u.fields,"status"))req.push(write(skuSheet,actual.row,8,[u.fields.status]));if(Object.hasOwn(u.fields,"notes"))req.push(write(skuSheet,actual.row,9,[u.fields.notes]));}
  for(const u of plan.parentUpdates||[]){const p=state.products.find(x=>x.id===u.parent.id);if(!p||p.row!==u.parent.row||p.status!=="Pending"||u.status!=="Active"||state.mainRows[0]?.[12]!=="status"||state.mainRows[p.row-1]?.[3]!==p.id||!Number.isInteger(meta.main?.sheetId)||meta.main.gridProperties?.columnCount<13)throw err(409,"主商品启用目标或列结构已变化；未执行写入");req.push(write(meta.main.sheetId,p.row,12,["Active"]));}
  if(plan.created){
   const c=plan.created,r=state.skuRows.length+1,sourceRow=c.template.row;
   if(r>meta.sku.gridProperties.rowCount)req.push({appendDimension:{sheetId:skuSheet,dimension:"ROWS",length:r-meta.sku.gridProperties.rowCount}});
   const source=state.skuRows[sourceRow-1],dest=dim(skuSheet,r-1,r,0,26),src=dim(skuSheet,sourceRow-1,sourceRow,0,26);
   for(const pasteType of ["PASTE_FORMAT","PASTE_DATA_VALIDATION"])req.push({copyPaste:{source:src,destination:dest,pasteType,pasteOrientation:"NORMAL"}});
   const values=[c.name,c.style,c.pack,c.spec,"",c.priceOverride,0,"","Draft","自定义分装；初始库存0，转换/盘点另行审核",c.id,c.parent,"",c.purchaseRmb,c.packTotal,c.saleQuantity,c.unit,cell(source[17]),cell(source[18]),"","","库存与分装自定义","", "",c.customSplitSourceId,""];
   req.push(write(skuSheet,r,0,values));
   for(const col of [4,12,19,20])req.push({copyPaste:{source:dim(skuSheet,sourceRow-1,sourceRow,col,col+1),destination:dim(skuSheet,r-1,r,col,col+1),pasteType:"PASTE_FORMULA",pasteOrientation:"NORMAL"}});
   const next=[...state.skus,{...c,row:r,price:""}],desired=desiredSkuOrder(state.products,next);
   req.push(...planRowMoves(next,desired,skuSheet));
  }
  const start=state.logRows.length+1,end=start+plan.events.length-1;
  if(end>meta.log.gridProperties.rowCount)req.push({appendDimension:{sheetId:logSheet,dimension:"ROWS",length:end-meta.log.gridProperties.rowCount}});
  const now=new Date().toISOString();
  const logRows=plan.events.map((e,i)=>{
   const note=JSON.stringify({operationId:id,fingerprint:fp,eventCount:plan.events.length,...(i===0?{summary:plan.summary}:{}),details:e.note});
   if(note.length>45000)throw err(413,"库存流水单条备注过大；请减少本次记录数量");
   return {values:[id+":"+i,now,e.skuId,e.type,e.delta,e.before,e.after,"","inventory_admin",note].map(rowData)};
  });
  req.push({updateCells:{range:{sheetId:logSheet,startRowIndex:start-1,endRowIndex:end,startColumnIndex:0,endColumnIndex:10},rows:logRows,fields:"userEnteredValue"}});
  return req;
 }
 function verify(state,plan,id,fp){
  const receipt=getReceipt(state,id,fp);if(!receipt||receipt.events.length!==plan.events.length)throw err(409,"写入结果未确认，先检查 Stock_Log 操作编号："+id+"，不要重复提交");
  for(const u of plan.updates){const s=state.skus.find(x=>x.id===u.sku.id);if(!s||skuSignature(s)!==skuSignature({...u.sku,...u.fields}))throw err(409,"流水已记录但 SKU 回读不同，请暂停核对操作："+id);}
  for(const u of plan.parentUpdates||[]){const p=state.products.find(x=>x.id===u.parent.id);if(parentSignature(p)!==parentSignature({...u.parent,status:"Active"}))throw err(409,"主商品启用回读失败；请核实流水："+id);}
  if(plan.created){const c=plan.created,s=state.skus.find(x=>x.id===c.id);if(!s||["parent","style","pack","spec","stock","status","customSplitSourceId","purchaseRmb","packTotal","saleQuantity","unit","priceOverride"].some(k=>s[k]!==c[k])||typeof s.price!=="number"||Math.abs(s.price-c.expectedPrice)>1e-8)throw err(409,"新分装已记录但售价或规格回读不同，请核对："+id);}
  return receipt;
 }
 return async function inventoryRoute(request,env,url){
  try{
   if(request.method==="GET"){const state=await read(env),id=url.searchParams.get("operation");if(id){if(!uuid(id))throw err(400,"无效操作编号");return out({ok:true,receipt:getReceipt(state,id,null)});}return out(publicOwner(state));}
   if(request.method!=="POST")throw err(405,"Method not allowed");
   if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")throw err(403,"禁止跨站写入");
   if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))throw err(415,"需要 JSON");
   const raw=await request.text();if(new TextEncoder().encode(raw).byteLength>1700000)throw err(413,"批量审核数据过大，请分组（每次最多 1000 个 SKU）");
   let body;try{body=JSON.parse(raw)}catch{throw err(400,"无效 JSON")}
   const id=body?.operationId;if(!uuid(id))throw err(400,"缺少有效的操作编号");
   const fp=await fingerprint(body),first=await read(env),duplicate=getReceipt(first,id,fp);
   if(duplicate)return out({ok:true,duplicate:true,receipt:duplicate});
   const plan=planInventory(first,body),meta=await metadata(env);
   // One serialized Worker writer; direct Sheet / macro editors are not locked by this queue.
   // Re-read before committing. Sheets provides no atomic compare-and-swap across external editors.
   if(plan.created){const c=plan.created;if(!await checkFormula(env,c.template.row))throw err(409,"源 SKU 的 E/M/T/U 定价公式与已核实模板不一致，先核实原公式；未创建新规格");c.expectedPrice=c.priceOverride===""?autoPrice(c,"分装",first.pricingConfig):c.priceOverride;if(typeof c.expectedPrice!=="number"||!Number.isFinite(c.expectedPrice)||c.expectedPrice<=0)throw err(409,"自动定价配置未核实；请先审核配置或填写手动售价");}
   const rawBefore=plan.created?null:await readRawFormulas(env);
   const second=await read(env);if(signature(first)!==signature(second))throw err(409,"表格在操作确认期间变化，请重新读取库存并确认");
   const requests=build(second,plan,meta,id,fp);if(!plan.created){try{assertStockOnlyRequests(requests,plan,meta);}catch(e){throw err(409,"库存写入范围核对失败，未执行："+e.message);}}
   const payload=JSON.stringify({requests});
   if(new TextEncoder().encode(payload).byteLength>1850000)throw err(413,"本次库存变更过多，请减少选择后分批审核；尚未写入库存");
   try{await sheets(env,":batchUpdate",{method:"POST",body:payload});}catch{throw err(502,"写入结果未知，流水编号 "+id+"。请先查流水并刷新核对，不要重试。");}
   let fresh;try{fresh=await read(env)}catch{throw err(502,"操作已发送但回读失败，流水编号 "+id+"。请先查询流水，不要重试。");}
   const receipt=verify(fresh,plan,id,fp);
   if(!plan.created){let rawAfter;try{rawAfter=await readRawFormulas(env);}catch{throw err(409,"库存流水已记，但完整公式复核未确认。请核对操作 "+id+"，不要重复提交。");}verifyStockOnlyRaw(rawBefore,rawAfter,plan);}
   else{const expected=new Map(plan.updates.map(u=>[u.sku.id,{...u.sku,...u.fields}]));for(const old of first.skus){const now=fresh.skus.find(x=>x.id===old.id);if(!now||skuSignature(now)!==skuSignature(expected.get(old.id)||old))throw err(409,"新分装已记，但其它 SKU 内容同时发生变化："+old.id+"，请核实。");}}
   if(plan.created){const s=fresh.skus.find(x=>x.id===plan.created.id);let formulasOk=false;try{formulasOk=await checkFormula(env,s.row)}catch{}if(!formulasOk)throw err(409,"已记录新分装，但公式回读不一致或未确认，请核实操作 "+id+"，不要重复创建");}
   return out({ok:true,receipt,catalog:publicOwner(fresh)});
  }catch(e){return out({error:e.status?e.message:"库存接口异常，请检查连接后先查询流水",status:e.status||502},e.status||502);}
 }
}
