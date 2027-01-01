// Private historical sales and preorder records. Isolated from TEST orders, physical inventory, and sales APIs.
const HISTORY="historical_sales_v1",IMPORTS="historical_import_receipts_v1",PRE="preorders_v1",VERSIONS="preorder_versions_v1";
const FIELDS=["date","externalOrderId","customerName","contact","product","sku","spec","qty","unitPrice","lineAmount","orderTotal","currency","payment","delivery","status","notes"];
const LENGTH={date:120,externalOrderId:160,customerName:180,contact:300,product:500,sku:200,spec:500,qty:100,unitPrice:100,lineAmount:100,orderTotal:100,currency:30,payment:200,delivery:200,status:150,notes:2000};
const STATUSES=["PLANNED","ORDERED","IN_TRANSIT","ARRIVED","READY","COMPLETED","CANCELLED"],PAYMENTS=["UNKNOWN","UNPAID","PARTIAL","PAID"];
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PREID=/^PRE-[0-9A-F]{12}$/;
const MAX_BATCH=500, MAX_HISTORY=10000, MAX_PRE=3000, MAX_BODY=2*1024*1024;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const out=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
const text=(v,max,required=false)=>{
 if(v==null)v="";if(typeof v==="number"&&Number.isFinite(v))v=String(v);
 if(typeof v!=="string"||v.length>max||required&&!v.trim())fail(400,"字段缺失或长度超出限制");
 return v.trim()?v:"";
};
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const canonical=x=>JSON.stringify(stable(x));
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonical(x)))),n=>n.toString(16).padStart(2,"0")).join("");
const key=v=>String(v??"").normalize("NFKC").trim().toLowerCase();
export function historicalDate(v){
 const m=String(v??"").trim().match(/^(\d{4})(?:[-/.年])(\d{1,2})(?:[-/.月])(\d{1,2})(?:日)?(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/);
 if(!m)return null;const d=m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0"),parsed=new Date(d+"T12:00:00Z");
 return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===d?d:null;
}
const currencyCode=v=>{const s=String(v??"").trim().toUpperCase();return s==="RMB"?"CNY":/^[A-Z]{3}$/.test(s)?s:null};
export function historicalMoney(v,currency){
 let raw=String(v??"").trim(),negative=false;if(!raw)return null;
 if(raw.startsWith("(")&&raw.endsWith(")")){negative=true;raw=raw.slice(1,-1).trim();}
 const mark=raw.match(/^(CAD|USD|CNY|RMB|EUR|GBP|JPY|AUD|HKD)\s*\$?\s*|\s*(CAD|USD|CNY|RMB|EUR|GBP|JPY|AUD|HKD)$/i);
 const explicit=mark?currencyCode(mark[1]||mark[2]):null,declared=currencyCode(currency);
 if(explicit&&declared&&explicit!==declared)return null;
 if(mark)raw=raw.replace(mark[0],"").trim();
 raw=raw.replace(/^[$¥€£]\s*/,"").replace(/\s*[$¥€£]$/,"").trim();
 if(!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw))return null;
 let n=Number(raw.replace(/,/g,""));if(negative){if(n<0)return null;n=-n;}if(!Number.isFinite(n)||Math.abs(n)>100000000)return null;
 return {cents:Math.round(n*100),currency:declared||explicit||"UNKNOWN"};
}
function historicalQty(v){const s=String(v??"").trim();if(!s||!/^[-+]?\d+(?:\.\d+)?$/.test(s))return null;const n=Number(s);return Number.isFinite(n)&&Math.abs(n)<=1000000?n:null;}
export function normalizeHistoricalFields(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).some(k=>!FIELDS.includes(k)))fail(400,"历史记录字段无效");
 const fields=Object.fromEntries(FIELDS.map(k=>[k,text(raw[k],LENGTH[k])]));
 if(!Object.values(fields).some(v=>v.trim()))fail(400,"空白行不会导入");
 const parsed={dateISO:historicalDate(fields.date),qty:historicalQty(fields.qty),unitPrice:historicalMoney(fields.unitPrice,fields.currency),lineAmount:historicalMoney(fields.lineAmount,fields.currency),orderTotal:historicalMoney(fields.orderTotal,fields.currency)};
 return {fields,parsed};
}
function normalizeSource(sourceName,row){
 if(!row||typeof row!=="object"||Array.isArray(row))fail(400,"历史记录行无效");
 const file=text(sourceName,200,true).trim(),sheet=text(row.sheet,160,true).trim(),n=row.row;
 if(!Number.isSafeInteger(n)||n<1||n>1048576)fail(400,"来源行号无效");
 const sourceId=text(row.sourceId,160).trim();
 if(sourceId&&file!=="Manual historical entry")fail(400,"自定义来源编号仅供手工录入");
 if(file==="Manual historical entry"&&!sourceId)fail(400,"手工记录需要唯一来源编号");
 if(sourceId&&!/^[A-Za-z0-9_-]{16,160}$/.test(sourceId))fail(400,"手工来源编号无效");
 return {file,sheet,row:n,...(sourceId?{sourceId}:{})};
}
const sourceKey=s=>canonical(s.sourceId?["manual",s.sourceId]:[key(s.file),key(s.sheet),s.row]);
function amountMap(map){return Object.fromEntries([...map.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,n])=>[k,n/100]));}
export function historicalSummary(records,{totalRows=records.length,duplicates=0,errors=0}={}){
 const lines=new Map(),orders=new Map(),orderGroups=new Map();let unpricedRows=0,unparsedDateRows=0,invalidNumericRows=0,unlinkedOrderTotalRows=0,conflictingOrderTotals=0,knownLineRows=0,knownOrderRows=0;
 for(const r of records){const f=r.fields,p=r.parsed||normalizeHistoricalFields(f).parsed;
  if(f.date.trim()&&!p.dateISO)unparsedDateRows++;
  if([["qty",p.qty],["unitPrice",p.unitPrice],["lineAmount",p.lineAmount],["orderTotal",p.orderTotal]].some(([k,v])=>f[k].trim()&&v===null))invalidNumericRows++;
  if(!p.lineAmount&&!p.orderTotal&&!p.unitPrice)unpricedRows++;
  if(p.lineAmount){knownLineRows++;lines.set(p.lineAmount.currency,(lines.get(p.lineAmount.currency)||0)+p.lineAmount.cents);}
  if(p.orderTotal){knownOrderRows++;const id=key(f.externalOrderId);if(!id){unlinkedOrderTotalRows++;continue;}const prior=orderGroups.get(id)||[];prior.push(p.orderTotal);orderGroups.set(id,prior);}
 }
 for(const values of orderGroups.values()){const a=values[0];if(values.some(v=>v.cents!==a.cents||v.currency!==a.currency)){conflictingOrderTotals++;continue;}orders.set(a.currency,(orders.get(a.currency)||0)+a.cents);}
 return {totalRows,acceptedRows:records.length,duplicateRows:duplicates,errorRows:errors,knownLineRows,knownOrderRows,knownLineAmountByCurrency:amountMap(lines),knownOrderTotalByCurrency:amountMap(orders),unpricedRows,unparsedDateRows,invalidNumericRows,unlinkedOrderTotalRows,conflictingOrderTotals,warning:"行金额与订单合计为不同口径，不能相加；无订单号或有冲突的订单合计不计入去重汇总。"};
}
function dates(v){if(v==null||v==="")return null;if(typeof v!=="string"||historicalDate(v)!==v)fail(400,"日期必须为 YYYY-MM-DD 或留空");return v;}
function number(v,max,min=0){if(v==null||v==="")return null;if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)fail(400,"数值无效，请填写合理数值或留空");return v;}
export function normalizePreorder(raw){
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).some(k=>!["customerName","orderDate","lines","currency","etaDate","reminderDate","paymentStatus","paidAmount","status","notes"].includes(k)))fail(400,"预订单字段无效");
 const customerName=text(raw.customerName,180,true).trim(),currency=text(raw.currency,3).trim().toUpperCase();
 if(currency&&!/^[A-Z]{3}$/.test(currency))fail(400,"货币须为三位代码或留空");
 if(!Array.isArray(raw.lines)||!raw.lines.length||raw.lines.length>100)fail(400,"请输入 1–100 项预订商品");
 const lines=raw.lines.map(l=>{if(!l||Object.keys(l).some(k=>!["name","sku","spec","qty","unitPrice"].includes(k)))fail(400,"预订商品字段无效");
  return {name:text(l.name,500,true).trim(),sku:text(l.sku,200).trim(),spec:text(l.spec,500),qty:number(l.qty,1000000,0.000001),unitPrice:number(l.unitPrice,100000000)};
 });
 if(!PAYMENTS.includes(raw.paymentStatus)||!STATUSES.includes(raw.status))fail(400,"预订单状态无效");
 return {customerName,orderDate:dates(raw.orderDate),lines,currency,etaDate:dates(raw.etaDate),reminderDate:dates(raw.reminderDate),paymentStatus:raw.paymentStatus,paidAmount:number(raw.paidAmount,100000000),status:raw.status,notes:text(raw.notes,4000)};
}
async function requestBody(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))fail(415,"请求必须是 JSON");
 if(Number(request.headers.get("Content-Length")||0)>MAX_BODY)fail(413,"本批数据过大，请拆分导入");
 const reader=request.body?.getReader(),chunks=[];let size=0;if(reader){try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_BODY){await reader.cancel();fail(413,"本批数据过大，请拆分导入")}chunks.push(value);}}finally{reader.releaseLock()}}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 try{return JSON.parse(new TextDecoder().decode(bytes))}catch{fail(400,"JSON 无效")}
}
function init(ctx){
 const sql=ctx.storage.sql;
 sql.exec("CREATE TABLE IF NOT EXISTS "+HISTORY+" (id TEXT PRIMARY KEY,source_key TEXT UNIQUE NOT NULL,fingerprint TEXT NOT NULL,source_name TEXT NOT NULL,sheet TEXT NOT NULL,row_no INTEGER NOT NULL,external_order_id TEXT NOT NULL,data TEXT NOT NULL,created_at TEXT NOT NULL)");
 sql.exec("CREATE INDEX IF NOT EXISTS history_fingerprint ON "+HISTORY+"(fingerprint,sheet,row_no,external_order_id)");
 sql.exec("CREATE TABLE IF NOT EXISTS "+IMPORTS+" (import_id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,data TEXT NOT NULL)");
 sql.exec("CREATE TABLE IF NOT EXISTS "+PRE+" (id TEXT PRIMARY KEY,request_id TEXT UNIQUE NOT NULL,fingerprint TEXT NOT NULL,data TEXT NOT NULL)");
 sql.exec("CREATE TABLE IF NOT EXISTS "+VERSIONS+" (id TEXT NOT NULL,revision INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(id,revision))");
}
const rows=(ctx,table)=>ctx.storage.sql.exec("SELECT data FROM "+table).toArray().map(r=>JSON.parse(r.data));
async function prepareImport(body){
 if(!UUID.test(body?.importId)||!["preview","import"].includes(body?.action)||!Array.isArray(body.rows)||!body.rows.length||body.rows.length>MAX_BATCH)fail(400,"一次请提供 1–500 行和有效导入编号");
 const sourceName=text(body.sourceName,200,true).trim();
 const prepared=await Promise.all(body.rows.map(async(r,i)=>{try{
  const source=normalizeSource(sourceName,r),{fields,parsed}=normalizeHistoricalFields(r.fields);
  return {source,fields,parsed,sourceKey:sourceKey(source),fingerprint:await digest(fields)};
 }catch(e){return {error:e.status?e.message:"无法解析该行",row:Number.isSafeInteger(r?.row)?r.row:i+1,sheet:typeof r?.sheet==="string"?r.sheet.slice(0,160):""};}}));
 const hash=await digest({sourceName,rows:body.rows});return {id:body.importId.toLowerCase(),prepared,hash,total:body.rows.length};
}
function planImport(ctx,b){
 const accepted=[],duplicates=[],errors=[],seen=new Map(),sql=ctx.storage.sql;
 for(const r of b.prepared){
  if(r.error){errors.push({row:r.row,sheet:r.sheet,reason:r.error});continue;}
  const {source,fields}=r,label={row:source.row,sheet:source.sheet};
  const same=seen.get(r.sourceKey);if(same){(same===r.fingerprint?duplicates:errors).push({...label,reason:same===r.fingerprint?"同一来源行重复":"同一来源行内容不一致"});continue;}seen.set(r.sourceKey,r.fingerprint);
  const old=sql.exec("SELECT id,fingerprint FROM "+HISTORY+" WHERE source_key=?",r.sourceKey).toArray()[0];
  if(old){(old.fingerprint===r.fingerprint?duplicates:errors).push({...label,id:old.id,reason:old.fingerprint===r.fingerprint?"已导入相同来源行":"来源行已存在但内容不同，需人工核实"});continue;}
  if(fields.externalOrderId.trim()&&!source.sourceId){
   const match=sql.exec("SELECT id FROM "+HISTORY+" WHERE fingerprint=? AND sheet=? AND row_no=? AND external_order_id=?",r.fingerprint,key(source.sheet),source.row,key(fields.externalOrderId)).toArray()[0];
   if(match){duplicates.push({...label,id:match.id,reason:"已有相同订单、来源页行与字段（可能为改名文件）"});continue;}
  }
  accepted.push(r);
 }
 const summary=historicalSummary(accepted,{totalRows:b.total,duplicates:duplicates.length,errors:errors.length});return {accepted,duplicates,errors,summary};
}
function viewPlan(p){return {accepted:p.accepted.map(r=>({row:r.source.row,sheet:r.source.sheet,fields:r.fields,parsed:r.parsed,...(r.id?{id:r.id}:{})})),duplicates:p.duplicates,errors:p.errors,summary:p.summary};}
function historyImport(ctx,b,action){
 const sql=ctx.storage.sql;
 if(action==="import"){
  const old=sql.exec("SELECT fingerprint,data FROM "+IMPORTS+" WHERE import_id=?",b.id).toArray()[0];
  if(old){if(old.fingerprint!==b.hash)fail(409,"此导入编号已用于不同数据，不能重复写入");return {...JSON.parse(old.data),replayed:true};}
 }
 const p=planImport(ctx,b);
 if(action==="preview")return {ok:true,importId:b.id,...viewPlan(p)};
 if(p.errors.length)return {ok:false,importId:b.id,...viewPlan(p),error:"存在冲突或无效行，请修正；本批未写入"};
 const count=sql.exec("SELECT COUNT(*) AS n FROM "+HISTORY).toArray()[0].n;
 if(count+p.accepted.length>MAX_HISTORY)fail(413,"历史记录已达容量上限，请分期归档");
 const at=new Date().toISOString();
 for(const r of p.accepted){r.id="HIST-"+crypto.randomUUID().toUpperCase();const record={id:r.id,source:r.source,fields:r.fields,parsed:r.parsed,createdAt:at};sql.exec("INSERT INTO "+HISTORY+"(id,source_key,fingerprint,source_name,sheet,row_no,external_order_id,data,created_at) VALUES(?,?,?,?,?,?,?,?,?)",r.id,r.sourceKey,r.fingerprint,r.source.file,key(r.source.sheet),r.source.row,key(r.fields.externalOrderId),JSON.stringify(record),at);}
 const verify=p.accepted.every(r=>{const x=sql.exec("SELECT fingerprint,data FROM "+HISTORY+" WHERE id=?",r.id).toArray()[0];return x?.fingerprint===r.fingerprint&&canonical(JSON.parse(x.data).fields)===canonical(r.fields);});
 if(!verify)fail(500,"导入回读校验未通过，事务已取消");
 const receipt={ok:true,importId:b.id,...viewPlan(p),storedCount:count+p.accepted.length};
 // Keep the receipt compact: no duplicate raw customer records inside the receipt.
 const compact={...receipt,accepted:receipt.accepted.map(({row,sheet,id})=>({row,sheet,id}))};
 sql.exec("INSERT INTO "+IMPORTS+"(import_id,fingerprint,data) VALUES(?,?,?)",b.id,b.hash,JSON.stringify(compact));return receipt;
}
function newPreId(ctx){
 for(let n=0;n<20;n++){const id="PRE-"+Array.from(crypto.getRandomValues(new Uint8Array(6)),x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();if(!ctx.storage.sql.exec("SELECT id FROM "+PRE+" WHERE id=?",id).toArray().length)return id;}
 fail(503,"无法分配预订单号");
}
function saveVersion(ctx,record){ctx.storage.sql.exec("INSERT INTO "+VERSIONS+"(id,revision,data) VALUES(?,?,?)",record.id,record.revision,JSON.stringify(record));}
function stripPreMetadata(record){const {id,revision,createdAt,updatedAt,...fields}=record;return fields;}
export async function operationsStorage(ctx,request){
 try{
  init(ctx);const url=new URL(request.url),path=url.pathname,method=request.method;
  if(path==="/internal/operations/history-sales"){
   if(method==="GET"){const records=rows(ctx,HISTORY).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||a.source.file.localeCompare(b.source.file)||a.source.sheet.localeCompare(b.source.sheet)||a.source.row-b.source.row);return out({records,summary:historicalSummary(records)});}
   if(method!=="POST")return out({error:"不支持的请求"},405);
   const body=await requestBody(request),b=await prepareImport(body),result=ctx.storage.transactionSync(()=>historyImport(ctx,b,body.action));return out(result,result.ok?200:409);
  }
  if(path!=="/internal/operations/preorders")return out({error:"Not found"},404);
  if(method==="GET"){
   let records=rows(ctx,PRE).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
   const due=url.searchParams.get("dueBefore");if(due){const d=dates(due);records=records.filter(o=>o.reminderDate&&o.reminderDate<=d&&!["COMPLETED","CANCELLED"].includes(o.status));}
   return out({records});
  }
  if(!["POST","PATCH"].includes(method))return out({error:"不支持的请求"},405);
  const body=await requestBody(request),at=new Date().toISOString(),sql=ctx.storage.sql;
  if(method==="POST"){
   if(!UUID.test(body?.requestId))fail(400,"缺少有效操作编号");const fields=normalizePreorder(body.record),fp=await digest(fields),requestId=body.requestId.toLowerCase();
   return out(ctx.storage.transactionSync(()=>{const old=sql.exec("SELECT fingerprint,data FROM "+PRE+" WHERE request_id=?",requestId).toArray()[0];if(old){if(old.fingerprint!==fp)fail(409,"操作编号已用于不同预订单");return {ok:true,record:JSON.parse(old.data),replayed:true};}
    if(sql.exec("SELECT COUNT(*) AS n FROM "+PRE).toArray()[0].n>=MAX_PRE)fail(413,"预订单存储已达上限");
    const record={id:newPreId(ctx),revision:1,createdAt:at,updatedAt:at,...fields};sql.exec("INSERT INTO "+PRE+"(id,request_id,fingerprint,data) VALUES(?,?,?,?)",record.id,requestId,fp,JSON.stringify(record));saveVersion(ctx,record);return {ok:true,record};}));
  }
  return out(ctx.storage.transactionSync(()=>{if(!PREID.test(body?.id)||!Number.isSafeInteger(body?.revision)||!body.changes||typeof body.changes!=="object"||Array.isArray(body.changes))fail(400,"预订单修改请求无效");
   const row=sql.exec("SELECT data FROM "+PRE+" WHERE id=?",body.id).toArray()[0];if(!row)fail(404,"预订单不存在");const old=JSON.parse(row.data);if(old.revision!==body.revision)fail(409,"预订单已修改，请刷新重试");
   const fields=normalizePreorder({...stripPreMetadata(old),...body.changes}),record={id:old.id,revision:old.revision+1,createdAt:old.createdAt,updatedAt:at,...fields};sql.exec("UPDATE "+PRE+" SET data=? WHERE id=?",JSON.stringify(record),record.id);saveVersion(ctx,record);return {ok:true,record};}));
 }catch(e){return out({error:e.status?e.message:"私有记录服务暂不可用，请重试"},e.status||503);}
}
export async function operationsRoute(request,env){
 const url=new URL(request.url),routes={"/api/admin/history-sales":["history-sales",["GET","POST"]],"/api/admin/preorders":["preorders",["GET","POST","PATCH"]]};const route=routes[url.pathname];
 if(!route||!route[1].includes(request.method))return out({error:"Method not allowed"},405);
 if(request.method!=="GET"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"))return out({error:"Invalid origin"},403);
 const ns=env.SURPRISE_QUOTA,stub=ns.get(ns.idFromName("owner-operations-records-v1")),target=new URL("https://operations.internal/internal/operations/"+route[0]);
 if(route[0]==="preorders"&&url.searchParams.has("dueBefore"))target.searchParams.set("dueBefore",url.searchParams.get("dueBefore"));
 return stub.fetch(new Request(target,{method:request.method,headers:{"Content-Type":request.headers.get("Content-Type")||"application/json"},...(request.method==="GET"?{}:{body:request.body})}));
}
