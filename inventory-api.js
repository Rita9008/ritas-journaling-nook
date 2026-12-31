// Google Sheets owner-only inventory transaction adapter.
import {planInventory,skuSignature} from "./inventory-core.js";
import {autoPrice} from "./catalog-pricing.js";
import {desiredSkuOrder,planRowMoves} from "./sku-order.js";
const LOG=["event_id","created_at","sku_id","event_type","qty_delta","stock_before","stock_after","order_code","source","note"];
const HEADER=["product_name","style","package","specs","price_cad","price_override","stock","weight_g","status","notes","sku_id","parent_id","pricing_check","purchase_rmb","pack_total","sale_quantity","unit","material","image_override","auto_price_cad","unit_cost_cad","source","legacy_price_ref","legacy_stock_ref","custom_split_source_id"];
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
export function createInventoryApi({sheets,parseGrid,out}){
 async function read(env){
  const p=new URLSearchParams();p.append("ranges","MAIN!A1:AA");p.append("ranges","SKU!A1:Y");p.append("ranges","Stock_Log!A1:J");p.append("ranges","PricingConfig!A1:B10");p.set("valueRenderOption","UNFORMATTED_VALUE");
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
 function publicOwner(state){
  return {date:new Date().toISOString(),products:state.products,skus:state.skus,pricingConfig:state.pricingConfig,recentLogs:state.logRows.slice(1).filter(r=>r[0]).slice(-100).reverse().map(r=>({eventId:r[0],time:r[1],skuId:r[2],type:r[3],delta:cell(r[4]),before:cell(r[5]),after:cell(r[6]),note:readNote(r[9])}))};
 }
 function signature(s){return JSON.stringify([s.mainRows,s.skuRows,s.logRows,s.pricingRows]);}
 async function checkFormula(env,row){const result=await sheets(env,"/values/"+encodeURIComponent("SKU!E"+row+":U"+row)+"?valueRenderOption=FORMULA"),f=result.values?.[0],known=inventoryFormulaTemplate(row);return [0,8,15,16].every(i=>typeof f?.[i]==="string"&&f[i].trim()===known[i]);}
 async function metadata(env){
  const d=await sheets(env,"?fields="+encodeURIComponent("sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)) )".replace(/ /g,"")));
  const get=t=>d.sheets?.find(x=>x.properties?.title===t)?.properties;
  const sku=get("SKU"),log=get("Stock_Log");
  if(!Number.isInteger(sku?.sheetId)||!Number.isInteger(log?.sheetId)||sku.gridProperties?.columnCount<25||log.gridProperties?.columnCount<10)throw err(409,"工作表结构不完整");
  return {sku,log};
 }
 function build(state,plan,meta,id,fp){
  const req=[],skuSheet=meta.sku.sheetId,logSheet=meta.log.sheetId;
  for(const u of plan.updates){if(Object.hasOwn(u.fields,"stock"))req.push(write(skuSheet,u.sku.row,6,[u.fields.stock]));if(Object.hasOwn(u.fields,"status"))req.push(write(skuSheet,u.sku.row,8,[u.fields.status]));}
  if(plan.created){
   const c=plan.created,r=state.skuRows.length+1,sourceRow=c.template.row;
   if(r>meta.sku.gridProperties.rowCount)req.push({appendDimension:{sheetId:skuSheet,dimension:"ROWS",length:r-meta.sku.gridProperties.rowCount}});
   const source=state.skuRows[sourceRow-1],dest=dim(skuSheet,r-1,r,0,25),src=dim(skuSheet,sourceRow-1,sourceRow,0,25);
   for(const pasteType of ["PASTE_FORMAT","PASTE_DATA_VALIDATION"])req.push({copyPaste:{source:src,destination:dest,pasteType,pasteOrientation:"NORMAL"}});
   const values=[c.name,c.style,c.pack,c.spec,"",c.priceOverride,0,"","Draft","自定义分装；初始库存0，转换/盘点另行审核",c.id,c.parent,"",c.purchaseRmb,c.packTotal,c.saleQuantity,c.unit,cell(source[17]),cell(source[18]),"","","库存与分装自定义","", "",c.customSplitSourceId];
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
   const second=await read(env);if(signature(first)!==signature(second))throw err(409,"表格在操作确认期间变化，请重新读取库存并确认");
   const requests=build(second,plan,meta,id,fp),payload=JSON.stringify({requests});
   if(new TextEncoder().encode(payload).byteLength>1850000)throw err(413,"本次库存变更过多，请减少选择后分批审核；尚未写入库存");
   try{await sheets(env,":batchUpdate",{method:"POST",body:payload});}catch{throw err(502,"写入结果未知，流水编号 "+id+"。请先查流水并刷新核对，不要重试。");}
   let fresh;try{fresh=await read(env)}catch{throw err(502,"操作已发送但回读失败，流水编号 "+id+"。请先查询流水，不要重试。");}
   const receipt=verify(fresh,plan,id,fp);
   if(plan.created){const s=fresh.skus.find(x=>x.id===plan.created.id);let formulasOk=false;try{formulasOk=await checkFormula(env,s.row)}catch{}if(!formulasOk)throw err(409,"已记录新分装，但公式回读不一致或未确认，请核实操作 "+id+"，不要重复创建");}
   return out({ok:true,receipt,catalog:publicOwner(fresh)});
  }catch(e){return out({error:e.status?e.message:"库存接口异常，请检查连接后先查询流水",status:e.status||502},e.status||502);}
 }
}
