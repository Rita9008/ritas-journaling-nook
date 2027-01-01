// TEST-only order state. Real Orders/Stock_Log, money, reservations, email, shipping are not touched.
const H=3600000, CENTS_MAX=100000000, MAX_ROWS=2000;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const out=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const clean=(v,max,required=false)=>{if(typeof v!=="string"||v.length>max||required&&!v.trim())fail(400,"Invalid test order field");return v.trim()};
const cents=v=>{if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>CENTS_MAX/100||Math.abs(v*100-Math.round(v*100))>1e-6)fail(400,"Invalid currency amount");return Math.round(v*100)};
const dollars=n=>n/100;
const knownWeight=n=>typeof n==="number"&&Number.isFinite(n)&&n>0&&n<=100000;
const portion=s=>/^(?:分装|体验装|小包装|loop|small pack|sample)/i.test(String(s||""));
const toronto=d=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(d).map(x=>[x.type,x.value]));return {date:p.year+"-"+p.month+"-"+p.day,second:+p.hour*3600+ +p.minute*60+ +p.second}};
export function pickupValid(date,hour,now){
 if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isInteger(hour)||hour<10||hour>16)return false;
 const parsed=new Date(date+"T12:00:00Z");if(!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date||+parsed-now>366*24*H)return false;
 const t=toronto(new Date(now+2*H));return date>t.date||date===t.date&&hour*3600>t.second;
}
export function normalizedSubmission(body,now){
 if(!body||!UUID.test(body.requestId)||!Array.isArray(body.lines)||!body.lines.length||body.lines.length>100)fail(400,"Invalid test order basket");
 const seen=new Set(),lines=body.lines.map(x=>{const skuId=clean(x?.skuId,200,true),qty=x?.qty,unitPrice=dollars(cents(x?.unitPrice));if(seen.has(skuId)||!Number.isSafeInteger(qty)||qty<1||qty>99||unitPrice<=0)fail(400,"Invalid or duplicate SKU quantity");seen.add(skuId);return {skuId,qty,unitPrice};}).sort((a,b)=>a.skuId.localeCompare(b.skuId));
 const c=body.customer||{},d=body.delivery||{},method=d.method;
 if(!["pickup","letter","courier"].includes(method)||!["emt","cash"].includes(body.payment)||body.payment==="cash"&&method!=="pickup")fail(400,"Invalid delivery or payment preference");
 const customer={name:clean(c.name,100,true),email:clean(c.email,150,true),address:method==="pickup"?"":clean(c.address,300,true),note:clean(c.note??"",500)};
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))fail(400,"Invalid test email");
 const delivery={method,date:method==="pickup"?clean(d.date,10,true):"",hour:method==="pickup"?Number(d.hour):null};
 if(method==="pickup"&&!pickupValid(delivery.date,delivery.hour,now))fail(400,"Pickup slot no longer available");
 if(typeof body.portionAcknowledged!=="boolean")fail(400,"Test acknowledgement required");
 return {requestId:body.requestId.toLowerCase(),lines,customer,delivery,payment:body.payment,portionAcknowledged:body.portionAcknowledged};
}
export function createTestOrder(input,catalog,now,id){
 const opts=new Map();for(const p of catalog.items||[])for(const o of p.options||[]){if(opts.has(o.id))fail(503,"Catalog integrity error");opts.set(o.id,{p,o})}
 const lines=input.lines.map(x=>{const match=opts.get(x.skuId),p=match?.p,o=match?.o;if(!o||!Number.isSafeInteger(o.stock)||o.stock<x.qty||o.stock<=0)fail(409,"An item is unavailable or stock has changed");
  if(cents(o.price)!==cents(x.unitPrice))fail(409,"An item price changed; refresh the cart");
  if(portion(o.pack)&&!input.portionAcknowledged)fail(400,"Confirm the repackaged portion notice");
  return {...x,name:String(p.nameEn||p.name||p.id),style:String(o.styleEn||o.style||""),pack:String(o.pack||""),spec:String(o.specEn||o.spec||""),weight:knownWeight(o.weight)?o.weight:null};
 });
 const subtotal=lines.reduce((n,x)=>n+cents(x.unitPrice)*x.qty,0);if(subtotal>CENTS_MAX)fail(400,"Test order amount too large");
 const discount=subtotal>=5000?Math.round(subtotal*.05):0;
 const method=input.delivery.method,shipping=method==="pickup"||subtotal>=9900?0:method==="letter"?399+300*Math.max(0,Math.ceil(lines.reduce((n,x)=>n+(knownWeight(x.weight)?x.weight*6:80)*x.qty,0)/480)-1):1000;
 const knownG=lines.reduce((n,x)=>n+(knownWeight(x.weight)?x.weight*x.qty:0),0),unknownUnits=lines.reduce((n,x)=>n+(knownWeight(x.weight)?0:x.qty),0),boxG=method==="pickup"?0:knownWeight(catalog.boxWeightG)?catalog.boxWeightG:250;
 const orderWeight={knownG,unknownUnits,boxG,totalG:unknownUnits?null:knownG+boxG,minimumG:knownG+boxG};
 const total=dollars(subtotal-discount+shipping);
 return {id,revision:1,isTest:true,createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString(),paymentDueAt:new Date(now+12*H).toISOString(),autoCancelAt:new Date(now+48*H).toISOString(),status:"PAYMENT_PENDING",customer:input.customer,delivery:input.delivery,paymentPreferred:input.payment,portionAcknowledged:input.portionAcknowledged,lines,orderWeight,subtotal:dollars(subtotal),discount:dollars(discount),shipping:dollars(shipping),submittedTotal:total,adminDiscountPercent:0,adminDiscount:0,adjustedSubtotal:dollars(subtotal-discount),due:total,received:null,paymentMethod:null,paymentPlatform:null,paidAt:null,fulfilledAt:null,events:[{at:new Date(now).toISOString(),action:"TEST_SUBMITTED"}]};
}
const pending=o=>["PAYMENT_PENDING","PAYMENT_OVERDUE"].includes(o.status);
export function advanceTestOrder(o,now){
 if(!pending(o))return o;
 const age=now-Date.parse(o.createdAt),status=age>=48*H?"CANCELLED":age>=12*H?"PAYMENT_OVERDUE":o.status;
 if(status===o.status)return o;
 const at=new Date(now).toISOString();return {...o,status,revision:o.revision+1,updatedAt:at,events:[...o.events,{at,action:status==="CANCELLED"?"AUTO_CANCEL_TEST":"PAYMENT_OVERDUE_TEST"}]};
}
export function changeTestOrder(o,b,now){
 if(!o?.isTest||!o.id.startsWith("TEST-"))fail(404,"Test order not found");
 if(b.revision!==o.revision)fail(409,"Test order changed. Refresh before editing.");
 const at=new Date(now).toISOString();let next={...o};
 if(b.action==="discount"){
  if(!pending(o)||typeof b.percent!=="number"||!Number.isFinite(b.percent)||b.percent<0||b.percent>100||Math.abs(b.percent*100-Math.round(b.percent*100))>1e-6)fail(400,"Discount requires an unpaid order and 0–100 percent");
  const net=cents(o.subtotal)-cents(o.discount),saving=Math.round(net*b.percent/100);
  Object.assign(next,{adminDiscountPercent:b.percent,adminDiscount:dollars(saving),adjustedSubtotal:dollars(net-saving),due:dollars(net-saving+cents(o.shipping))});
 }else if(b.action==="payment"){
  if(!pending(o)||!["cash","emt","other"].includes(b.method))fail(400,"Only unpaid test orders can confirm payment");
  const platform=b.method==="other"?clean(b.platform,100,true):null;if(platform&&!["Xiaohongshu","Idle Fish","Facebook","other"].includes(platform))fail(400,"Invalid test payment platform");
  const received=b.received==null?o.due:dollars(cents(b.received));Object.assign(next,{status:"PAID",paymentMethod:b.method,paymentPlatform:platform,received,paidAt:at});
 }else if(b.action==="fulfill"){
  const allowed=o.status==="PAID"?(o.delivery.method==="pickup"?"READY_FOR_PICKUP":"SHIPPED"):["READY_FOR_PICKUP","SHIPPED"].includes(o.status)?"COMPLETED":"";
  if(!allowed||b.fulfillment!==allowed)fail(400,"Invalid fulfillment status for test order");Object.assign(next,{status:allowed,fulfilledAt:at});
 }else if(b.action==="cancel"){
  if(!pending(o))fail(400,"Only unpaid test orders can cancel");next.status="CANCELLED";
 }else fail(400,"Invalid test order action");
 return {...next,revision:o.revision+1,updatedAt:at,events:[...o.events,{at,action:b.action,status:next.status,adminDiscountPercent:next.adminDiscountPercent,received:next.received}]};
}
const table="test_orders_v1";
function initialize(ctx){ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS "+table+" (id TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, request_json TEXT NOT NULL, data TEXT NOT NULL)");}
function readRows(ctx){return ctx.storage.sql.exec("SELECT id,data FROM "+table).toArray().map(r=>JSON.parse(r.data));}
function put(ctx,o){ctx.storage.sql.exec("UPDATE "+table+" SET data=? WHERE id=?",JSON.stringify(o),o.id);}
function expire(ctx,now){for(const o of readRows(ctx)){const next=advanceTestOrder(o,now);if(next!==o)put(ctx,next);}}
async function schedule(ctx,now){
 const times=readRows(ctx).filter(pending).map(o=>Date.parse(o.createdAt)+(o.status==="PAYMENT_PENDING"?12:48)*H).filter(t=>t>now);
 if(times.length)await ctx.storage.setAlarm(Math.min(...times));else await ctx.storage.deleteAlarm();
}
export async function testOrdersAlarm(ctx){const has=ctx.storage.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?",table).toArray().length;if(!has)return false;const now=Date.now();ctx.storage.transactionSync(()=>expire(ctx,now));await schedule(ctx,now);return true;}
async function parseBody(request){if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))fail(415,"JSON required");if(Number(request.headers.get("Content-Length")||0)>65536)fail(413,"Request too large");const raw=await request.text();if(raw.length>65536)fail(413,"Request too large");try{return JSON.parse(raw)}catch{fail(400,"Invalid JSON")}}
export async function testOrdersStorage(ctx,request,readCatalog){
 initialize(ctx);const path=new URL(request.url).pathname,now=Date.now();
 try{
  if(path==="/internal/test-orders/submit"&&request.method==="POST"){
   const body=await parseBody(request);
   if(!UUID.test(body?.requestId))fail(400,"Invalid request ID");
   // Use exact request content (excluding property order) for deduplication.
   const existing=ctx.storage.sql.exec("SELECT request_json,data FROM "+table+" WHERE request_id=?",body.requestId.toLowerCase()).toArray()[0];
   const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;const canonical=JSON.stringify(stable(body));if(existing){if(existing.request_json!==canonical)fail(409,"Request ID already used for another test order");return out({ok:true,order:JSON.parse(existing.data),replayed:true});}
   const input=normalizedSubmission(body,now),catalog=await readCatalog();
   if(input.delivery.method==="pickup"&&!pickupValid(input.delivery.date,input.delivery.hour,Date.now()))fail(409,"Pickup slot no longer available");const order=createTestOrder(input,catalog,Date.now(),"TEST-"+crypto.randomUUID().toUpperCase());
   const result=ctx.storage.transactionSync(()=>{
    const again=ctx.storage.sql.exec("SELECT request_json,data FROM "+table+" WHERE request_id=?",input.requestId).toArray()[0];if(again){if(again.request_json!==canonical)fail(409,"Request ID already used");return {order:JSON.parse(again.data),replayed:true};}
    if(ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM "+table).toArray()[0].n>=MAX_ROWS)fail(503,"Test order storage full; contact the shop owner");
    ctx.storage.sql.exec("INSERT INTO "+table+"(id,request_id,request_json,data) VALUES(?,?,?,?)",order.id,input.requestId,canonical,JSON.stringify(order));return {order};
   });await schedule(ctx,Date.now());return out({ok:true,...result});
  }
  if(path!=="/internal/test-orders/admin")return out({error:"Not found"},404);
  const b=request.method==="GET"?null:await parseBody(request);
  const result=ctx.storage.transactionSync(()=>{
   expire(ctx,now);
   if(request.method==="GET")return {orders:readRows(ctx).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))};
   if(request.method==="POST"&&b?.action==="clear"&&b.confirm==="CLEAR TEST ORDERS"){const cleared=readRows(ctx).length;ctx.storage.sql.exec("DELETE FROM "+table);return {ok:true,cleared};}
   if(request.method==="PATCH"){
    if(typeof b?.id!=="string"||!b.id.startsWith("TEST-"))fail(404,"Test order not found");
    const row=ctx.storage.sql.exec("SELECT data FROM "+table+" WHERE id=?",b.id).toArray()[0];if(!row)fail(404,"Test order not found");
    const order=changeTestOrder(JSON.parse(row.data),b,now);put(ctx,order);return {ok:true,order};
   }
   fail(400,"Invalid test order operation");
  });await schedule(ctx,now);return out(result);
 }catch(e){return out({error:e.status?e.message:"Test order service temporarily unavailable",isTest:true},e.status||503)}
}
export function testOrderRoute(request,env,admin=false){
 const url=new URL(request.url);
 if(!(admin?["GET","PATCH","POST"]:["POST"]).includes(request.method))return out({error:"Method not allowed"},405);
 if(request.method!=="GET"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"))return out({error:"Invalid origin"},403);
 const ns=env.SURPRISE_QUOTA,stub=ns.get(ns.idFromName("isolated-test-orders-v1"));
 const target="https://orders.internal/internal/test-orders/"+(admin?"admin":"submit");
 return stub.fetch(new Request(target,{method:request.method,headers:{"Content-Type":request.headers.get("Content-Type")||"application/json"},...(request.method==="GET"?{}:{body:request.body})}));
}
