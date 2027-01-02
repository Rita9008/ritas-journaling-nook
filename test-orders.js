import {calculateCustoms} from "./tariff-rules.js";
import {trackingInfo} from "./tracking-carriers.js";
// TEST-only order state and simulated inventory ledger. Real Sheets/Stock_Log, money, shipments and messages are never touched.
const H=3600000, HOLD_HOURS=24, CENTS_MAX=100000000, MAX_ROWS=2000, CART_TTL=7*24*H, MAX_CARTS=5000, PROOF_MAX=2*1024*1024;
const CART_CODE=/^RJN(?=[A-Z0-9]{0,3}[A-Z])(?=[A-Z0-9]{0,3}\d)[A-Z0-9]{4}\d{4}$/;
const LEGACY_CODE=/^TEST-[A-F0-9]{8}(?:-[A-F0-9]{4}){3}-[A-F0-9]{12}$/;
const orderCodeValid=id=>typeof id==="string"&&(CART_CODE.test(id)||LEGACY_CODE.test(id));
const internalCode=id=>typeof id==="string"&&(CART_CODE.test(id)||id.startsWith("TEST-"));
const normalizeCode=v=>String(v??"").trim().toUpperCase();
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
function normalizeLines(lines){
 if(!Array.isArray(lines)||!lines.length||lines.length>100)fail(400,"Invalid test order basket");
 const seen=new Set();return lines.map(x=>{const skuId=clean(x?.skuId,200,true),qty=x?.qty,unitPrice=dollars(cents(x?.unitPrice));if(seen.has(skuId)||!Number.isSafeInteger(qty)||qty<1||qty>99||unitPrice<=0)fail(400,"Invalid or duplicate SKU quantity");seen.add(skuId);return {skuId,qty,unitPrice};}).sort((a,b)=>a.skuId.localeCompare(b.skuId));
}
const CA_REGIONS=new Set("AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "));
const US_REGIONS=new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
const addressText=(v,max,label)=>{const s=clean(v,max,true);if(/[\u0000-\u001f\u007f]/.test(s)||!/[\p{L}\p{N}]/u.test(s))fail(400,"Invalid "+label);return s.replace(/\s+/g," ");};
export function normalizeShippingAddress(c,country){
 const street=addressText(c.street,180,"street address"),city=addressText(c.city,100,"city"),region=clean(c.region,2,true).toUpperCase();
 if(!(country==="CA"?CA_REGIONS:US_REGIONS).has(region))fail(400,"Select a valid province or state");
 const raw=clean(c.postalCode,12,true).toUpperCase().replace(/\s+/g,"");let postalCode;
 if(country==="CA"){if(!/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTVWXYZ]\d[ABCEGHJ-NPRSTVWXYZ]\d$/.test(raw))fail(400,"Enter a valid Canadian postal code (A1A 1A1)");postalCode=raw.slice(0,3)+" "+raw.slice(3);}
 else if(country==="US"){if(!/^\d{5}(?:-?\d{4})?$/.test(raw))fail(400,"Enter a valid US ZIP code (12345 or 12345-6789)");const digits=raw.replace("-","");postalCode=digits.length===9?digits.slice(0,5)+"-"+digits.slice(5):digits;}
 else fail(400,"Only Canada and the US are supported");
 return {street,city,region,postalCode,address:street+", "+city+", "+region+" "+postalCode+", "+(country==="CA"?"Canada":"United States")};
}
export function deliveryFees({country,method,subtotal,discount,lines=[]}){
 if(country==="US"){if(method!=="courier")fail(400,"US orders require DDP express courier");const net=subtotal-discount;return {shipping:net>=20000?0:2000,...calculateCustoms(lines,subtotal,discount)};}
 if(country!=="CA")fail(400,"Only Canada and the US are supported");
 return {shipping:method==="pickup"||subtotal>=9900?0:method==="letter"?399+300*Math.max(0,Math.ceil(lines.reduce((n,x)=>n+(knownWeight(x.weight)?x.weight*6:80)*x.qty,0)/480)-1):1000,duty:0};
}
export function normalizedSubmission(body,now){
 if(!body||!UUID.test(body.requestId))fail(400,"Invalid test order basket");const lines=normalizeLines(body.lines),cartCode=body.cartCode?normalizeCode(body.cartCode):null;if(cartCode&&!CART_CODE.test(cartCode))fail(400,"Invalid saved cart code");
 const c=body.customer||{},d=body.delivery||{},method=d.method,country=d.country??(method==="pickup"?"CA":null);
 if(!["CA","US"].includes(country))fail(400,"Select Canada or United States");if(country==="US"&&method!=="courier")fail(400,"US orders require DDP express courier");
 if(!["pickup","letter","courier"].includes(method)||!["emt","cash"].includes(body.payment)||body.payment==="cash"&&method!=="pickup")fail(400,"Invalid delivery or payment preference");
 const customer={name:clean(c.name,100,true),email:clean(c.email,150,true),...(method==="pickup"?{address:"",street:"",city:"",region:"",postalCode:""}:normalizeShippingAddress(c,country)),note:clean(c.note??"",500)};
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))fail(400,"Invalid test email");
 const delivery={method,country,addressValidation:method==="pickup"?"not-required":"format-only",date:method==="pickup"?clean(d.date,10,true):"",hour:method==="pickup"?Number(d.hour):null};
 if(method==="pickup"&&!pickupValid(delivery.date,delivery.hour,now))fail(400,"Pickup slot no longer available");
 if(typeof body.portionAcknowledged!=="boolean")fail(400,"Test acknowledgement required");
 return {requestId:body.requestId.toLowerCase(),cartCode,lines,customer,delivery,payment:body.payment,portionAcknowledged:body.portionAcknowledged};
}
export function normalizedPosSubmission(body){
 if(!body||!UUID.test(body.requestId)||typeof body.paid!=="boolean"||!["emt","cash"].includes(body.payment)||typeof body.portionAcknowledged!=="boolean")fail(400,"Invalid TEST POS submission");
 const mobileReceipt=body.mobileReceipt===true;if(body.mobileReceipt!=null&&typeof body.mobileReceipt!=="boolean"||mobileReceipt&&(!body.paid||body.received==null||(typeof body.customer?.name!=="string"||!body.customer.name.trim())))fail(400,"Mobile receipt requires customer name and recorded test payment");
 const c=body.customer||{},customer={name:clean(c.name||"TEST Walk-in",100,true),email:clean(c.email||"pos@example.invalid",150,true),address:"",note:clean(c.note??"",500)};
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))fail(400,"Invalid test email");
 const manualDiscountPercent=body.manualDiscountPercent??0;if(typeof manualDiscountPercent!=="number"||!Number.isFinite(manualDiscountPercent)||manualDiscountPercent<0||manualDiscountPercent>100||Math.abs(manualDiscountPercent*100-Math.round(manualDiscountPercent*100))>1e-6)fail(400,"Invalid POS discount percent");
 if(!body.paid&&body.received!=null)fail(400,"Unpaid POS orders cannot record a received payment");
 const received=body.received==null?null:dollars(cents(body.received));
 return {requestId:body.requestId.toLowerCase(),cartCode:null,orderType:"POS",lines:normalizeLines(body.lines),customer,delivery:{method:"pickup",date:"",hour:null},payment:body.payment,paid:body.paid,manualDiscountPercent,received,...(mobileReceipt?{mobileReceipt:true}:{}),portionAcknowledged:body.portionAcknowledged};
}
function authoritativeLines(requested,catalog,portionAcknowledged=true,allowOffline=false){
 const opts=new Map();for(const p of catalog.items||[])for(const o of p.options||[]){if(opts.has(o.id))fail(503,"Catalog integrity error");opts.set(o.id,{p,o})}
 return requested.map(x=>{const match=opts.get(x.skuId),p=match?.p,o=match?.o;if(!o||o.offlineOnly&&!allowOffline||!Number.isSafeInteger(o.stock)||o.stock<x.qty||o.stock<=0)fail(409,"An item is unavailable or stock has changed");
  if(cents(o.price)!==cents(x.unitPrice))fail(409,"An item price changed; refresh the cart");
  if(portion(o.pack)&&!portionAcknowledged)fail(400,"Confirm the repackaged portion notice");
  return {...x,name:String(p.nameEn||p.name||p.id),style:String(o.styleEn||o.style||""),pack:String(o.pack||""),spec:String(o.specEn||o.spec||""),weight:knownWeight(o.weight)?o.weight:null,...(o.customsClassification?{customsClassification:o.customsClassification}:{})};
 });
}
export function createTestOrder(input,catalog,now,id){
 const lines=authoritativeLines(input.lines,catalog,input.portionAcknowledged,input.orderType==="POS");
 const subtotal=lines.reduce((n,x)=>n+cents(x.unitPrice)*x.qty,0);if(subtotal>CENTS_MAX)fail(400,"Test order amount too large");
 const pos=input.orderType==="POS",discount=subtotal>=5000?Math.round(subtotal*(pos ? .10 : .05)):0;
 const method=input.delivery.method,{shipping,duty,customsLines}=deliveryFees({country:input.delivery.country||"CA",method,subtotal,discount,lines});
 const knownG=lines.reduce((n,x)=>n+(knownWeight(x.weight)?x.weight*x.qty:0),0),unknownUnits=lines.reduce((n,x)=>n+(knownWeight(x.weight)?0:x.qty),0),boxG=method==="pickup"?0:knownWeight(catalog.boxWeightG)?catalog.boxWeightG:250;
 const orderWeight={knownG,unknownUnits,boxG,totalG:unknownUnits?null:knownG+boxG,minimumG:knownG+boxG};
 const total=dollars(subtotal-discount+shipping+duty),manual=pos?input.manualDiscountPercent:0,adminDiscount=Math.round((subtotal-discount)*manual/100),adjustedSubtotal=dollars(subtotal-discount-adminDiscount),due=dollars(subtotal-discount-adminDiscount+shipping+duty),paid=pos&&input.paid;
 return {id,internalId:crypto.randomUUID(),revision:1,isTest:true,orderType:pos?"POS":"ONLINE",reservationMode:"overlay-v1",createdAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString(),paymentDueAt:new Date(now+12*H).toISOString(),autoCancelAt:new Date(now+HOLD_HOURS*H).toISOString(),status:paid?"PAID":"PAYMENT_PENDING",customer:input.customer,delivery:input.delivery,paymentPreferred:input.payment,portionAcknowledged:input.portionAcknowledged,lines:lines.map(({customsClassification,...line})=>line),...(customsLines?{customsLines}:{}),orderWeight,subtotal:dollars(subtotal),discount:dollars(discount),shipping:dollars(shipping),duty:dollars(duty),submittedTotal:total,adminDiscountPercent:manual,adminDiscount:dollars(adminDiscount),adjustedSubtotal,due,received:paid?(input.received??due):null,...(pos&&input.mobileReceipt?{receiptMode:"mobile",paymentDifference:dollars(cents(input.received)-cents(due))}:{}),paymentMethod:paid?input.payment:null,paymentPlatform:null,paidAt:paid?new Date(now).toISOString():null,fulfilledAt:null,events:[{at:new Date(now).toISOString(),action:"TEST_SUBMITTED",status:paid?"PAID":"PAYMENT_PENDING"}]};
}
const pending=o=>["PAYMENT_PENDING","PAYMENT_OVERDUE"].includes(o.status);
const cancelDeadline=o=>Number.isFinite(Date.parse(o.autoCancelAt))?Date.parse(o.autoCancelAt):Date.parse(o.createdAt)+(o.reservationMode==="overlay-v1"?HOLD_HOURS:48)*H;
const paymentDeadline=o=>Number.isFinite(Date.parse(o.paymentDueAt))?Date.parse(o.paymentDueAt):Date.parse(o.createdAt)+12*H;
export function advanceTestOrder(o,now){
 if(!pending(o))return o;
 const deadline=cancelDeadline(o),dueDeadline=paymentDeadline(o),status=now>=deadline?"CANCELLED":now>=dueDeadline?"PAYMENT_OVERDUE":o.status;
 if(status===o.status)return o;
 const at=new Date(now).toISOString();return {...o,status,revision:o.revision+1,updatedAt:at,events:[...o.events,{at,action:status==="CANCELLED"?"AUTO_CANCEL_TEST":"PAYMENT_OVERDUE_TEST"}]};
}
export function changeTestOrder(o,b,now){
 if(!o?.isTest||!internalCode(o.id))fail(404,"Test order not found");
 if(b.revision!==o.revision)fail(409,"Test order changed. Refresh before editing.");
 const at=new Date(now).toISOString();let next={...o};
 if(b.action==="discount"){
  if(!pending(o)||typeof b.percent!=="number"||!Number.isFinite(b.percent)||b.percent<0||b.percent>100||Math.abs(b.percent*100-Math.round(b.percent*100))>1e-6)fail(400,"Discount requires an unpaid order and 0–100 percent");
  const net=cents(o.subtotal)-cents(o.discount),saving=Math.round(net*b.percent/100);
  Object.assign(next,{adminDiscountPercent:b.percent,adminDiscount:dollars(saving),adjustedSubtotal:dollars(net-saving),due:dollars(net-saving+cents(o.shipping)+cents(o.duty??0))});
 }else if(b.action==="payment"){
  if(!pending(o)||!["cash","emt","other"].includes(b.method)||o.delivery?.country==="US"&&b.method==="cash")fail(400,"Only unpaid test orders can confirm payment");
  const platform=b.method==="other"?clean(b.platform,100,true):null;if(platform&&!["Xiaohongshu","Idle Fish","Facebook","other"].includes(platform))fail(400,"Invalid test payment platform");
  const received=b.received==null?o.due:dollars(cents(b.received));Object.assign(next,{status:"PAID",paymentMethod:b.method,paymentPlatform:platform,received,paidAt:at});
 }else if(b.action==="fulfill"){
  const allowed=o.status==="PAID"?(o.delivery.method==="pickup"?"READY_FOR_PICKUP":"SHIPPED"):["READY_FOR_PICKUP","SHIPPED"].includes(o.status)?"COMPLETED":"";
  if(!allowed||b.fulfillment!==allowed)fail(400,"Invalid fulfillment status for test order");Object.assign(next,{status:allowed,fulfilledAt:at});
 }else if(b.action==="tracking"){
  if(o.delivery.method==="pickup"||o.status==="CANCELLED")fail(400,"Tracking is only available for non-cancelled mail orders");try{next.tracking=trackingInfo(b.trackingNumber,b.carrier,b.customUrl)}catch(e){fail(400,e.message)}
 }else if(b.action==="proof_share"){
  if(!o.proof||typeof b.share!=="boolean")fail(400,"No upload to share");next.proof={...o.proof,share:b.share};
 }else if(b.action==="proof"){
  if(o.delivery.method==="pickup"||o.status==="CANCELLED")fail(400,"Dispatch evidence is only available for mail");next.proof=proofMetadata(b);
 }else if(b.action==="cancel"){
  if(!pending(o))fail(400,"Only unpaid test orders can cancel");next.status="CANCELLED";
 }else fail(400,"Invalid test order action");
 return {...next,revision:o.revision+1,updatedAt:at,events:[...o.events,{at,action:b.action,status:next.status,adminDiscountPercent:next.adminDiscountPercent,received:next.received}]};
}
const table="test_orders_v1", carts="test_carts_v1", proofs="test_proofs_v1", limits="test_order_rate_v1",holds="test_inventory_holds_v1";
function initialize(ctx){ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS "+table+" (id TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, request_json TEXT NOT NULL, data TEXT NOT NULL)");ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS "+carts+" (code TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL, request_json TEXT NOT NULL, data TEXT NOT NULL, expires INTEGER NOT NULL, consumed INTEGER NOT NULL DEFAULT 0)");ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS "+proofs+" (order_id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(order_id,part))");ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS "+limits+" (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, n INTEGER NOT NULL)");ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS "+holds+" (order_id TEXT NOT NULL, sku_id TEXT NOT NULL, qty INTEGER NOT NULL CHECK(qty>0), kind TEXT NOT NULL CHECK(kind IN ('pending','paid','released')), expires INTEGER NOT NULL, PRIMARY KEY(order_id,sku_id))");ctx.storage.sql.exec("CREATE INDEX IF NOT EXISTS test_hold_expiry ON "+holds+" (kind,expires)");}
function readRows(ctx){return ctx.storage.sql.exec("SELECT id,data FROM "+table).toArray().map(r=>JSON.parse(r.data));}
function put(ctx,o){
 ctx.storage.sql.exec("UPDATE "+table+" SET data=? WHERE id=?",JSON.stringify(o),o.id);
 // Conditional transitions are idempotent; paid rows can never become released.
 if(o.reservationMode==="overlay-v1"&&o.status==="CANCELLED")ctx.storage.sql.exec("UPDATE "+holds+" SET kind='released' WHERE order_id=? AND kind='pending'",o.id);
 else if(o.reservationMode==="overlay-v1"&&["PAID","READY_FOR_PICKUP","SHIPPED","COMPLETED"].includes(o.status))ctx.storage.sql.exec("UPDATE "+holds+" SET kind='paid' WHERE order_id=? AND kind='pending'",o.id);
}
function reserveOrder(ctx,o){
 const kind=o.status==="PAID"?"paid":"pending",expires=cancelDeadline(o);
 for(const l of o.lines)ctx.storage.sql.exec("INSERT INTO "+holds+"(order_id,sku_id,qty,kind,expires) VALUES(?,?,?,?,?)",o.id,l.skuId,l.qty,kind,expires);
}
function expireHolds(ctx,now){
 const due=ctx.storage.sql.exec("SELECT DISTINCT order_id FROM "+holds+" WHERE kind='pending' AND expires<=?",now).toArray();
 for(const {order_id:id} of due){const o=byCode(ctx,id);if(!o||o.reservationMode!=="overlay-v1")fail(503,"TEST inventory ledger requires review");
  const next=advanceTestOrder(o,now);if(next.status!=="CANCELLED")fail(503,"TEST inventory hold requires review");put(ctx,next);
 }
}
function ledger(ctx){
 return ctx.storage.sql.exec("SELECT sku_id,SUM(CASE WHEN kind='pending' THEN qty ELSE 0 END) AS pendingQty,SUM(CASE WHEN kind='paid' THEN qty ELSE 0 END) AS paidTestQty,MIN(CASE WHEN kind='pending' THEN expires ELSE NULL END) AS earliest FROM "+holds+" WHERE kind IN ('pending','paid') GROUP BY sku_id").toArray().map(x=>({skuId:x.sku_id,pendingQty:x.pendingQty,paidTestQty:x.paidTestQty,pendingExpiresAt:x.earliest==null?null:new Date(x.earliest).toISOString()}));
}
// Temporary owner-authorized link-review stock baseline. TEST orders only;
// never write these quantities to Sheets or use them in protected POS physical-stock view.
export function molintaTestBaseline(p,o){
 if(!/^Molinta_/i.test(String(p?.id||"")))return null;
 if(o?.pack!=="分装")return 0;
 const kind=String(p.kind||"").toLowerCase(),style=String(o.style||""),details=(p.details||[]).filter(d=>String(d.style||"")===style),material=details.length===1?String(details[0].material||""):"",spec=String(o.spec||"");
 if(kind==="stickers")return 0;
 if(kind==="tapes"||kind==="memos")return 5;
 if(/贴纸|sticker|邮票|布贴|转印|不干胶/i.test(style+" "+material)&&!/胶带|tape|卷/i.test(style))return 0;
 if(/\d(?:\s*[-–]\s*\d+)?\s*(?:cm|mm|m)\b/i.test(spec)||/胶带|tape|便签|memo/i.test(style)||/欧纯棉纸|蒙肯纸|书写纸|特种纸|牛皮纸/i.test(material))return 5;
 return 0;
}
export function applyTestOverlay(catalog,rows,onlineLinkReview=false){
 const map=new Map((rows||[]).map(x=>[x.skuId,x]));
 return {...catalog,isTest:true,testAvailability:true,...(onlineLinkReview?{testInventoryBaseline:true}:{}),items:(catalog.items||[]).map(p=>({...p,options:(p.options||[]).map(o=>{
  const state=map.get(o.id)||{},realStock=Number.isSafeInteger(o.stock)&&o.stock>=0?o.stock:null,pendingQty=state.pendingQty||0,paidTestQty=state.paidTestQty||0;
  const defaultStock=onlineLinkReview?molintaTestBaseline(p,o):null,base=defaultStock===null?realStock:defaultStock;
  return {...o,realStock,...(defaultStock===null?{}:{testBaselineStock:defaultStock}),pendingQty,paidTestQty,pendingExpiresAt:state.pendingExpiresAt||null,stock:base===null?null:Math.max(0,base-pendingQty-paidTestQty)};
 })}))};
}
function posCatalog(catalog){
 const key=v=>String(v||"").trim().replace(/^默认款$/,"");
 return {...catalog,items:catalog.items.map(p=>({...p,options:p.options.map(o=>{
  const details=(p.details||[]).filter(d=>key(d.style)===key(o.style)),d=details.length===1?details[0]:null;
  return {...o,portion:portion(o.pack),material:d?.material||"",dimensions:d?.dimensions||""};
 })}))};
}

function expire(ctx,now){ctx.storage.sql.exec("DELETE FROM "+carts+" WHERE expires<=?",now);ctx.storage.sql.exec("DELETE FROM "+limits+" WHERE expires<=?",now);expireHolds(ctx,now);for(const o of readRows(ctx)){const next=advanceTestOrder(o,now);if(next!==o)put(ctx,next);}}
async function schedule(ctx,now){
 const times=readRows(ctx).filter(pending).flatMap(o=>[cancelDeadline(o),...(o.status==="PAYMENT_PENDING"?[paymentDeadline(o)]:[])]).filter(t=>t>now);
 const nextCart=ctx.storage.sql.exec("SELECT MIN(expires) AS next FROM "+carts+" WHERE expires>?",now).toArray()[0]?.next;if(typeof nextCart==="number")times.push(nextCart);if(times.length)await ctx.storage.setAlarm(Math.min(...times));else await ctx.storage.deleteAlarm();
}
export async function testOrdersAlarm(ctx){const has=ctx.storage.sql.exec("SELECT name FROM sqlite_master WHERE type='table' AND name=?",table).toArray().length;if(!has)return false;initialize(ctx);const now=Date.now();ctx.storage.transactionSync(()=>expire(ctx,now));await schedule(ctx,now);return true;}
async function parseBody(request,max=65536){if(!/^application\/json(?:;|$)/i.test(request.headers.get("Content-Type")||""))fail(415,"JSON required");if(Number(request.headers.get("Content-Length")||0)>max)fail(413,"Request too large");const reader=request.body?.getReader(),chunks=[];let size=0;if(reader){try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();fail(413,"Request too large")}chunks.push(value);}}finally{reader.releaseLock()}}const bytes=new Uint8Array(size);let i=0;for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length;}const raw=new TextDecoder().decode(bytes);try{return JSON.parse(raw)}catch{fail(400,"Invalid JSON")}}
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const jsonStable=x=>JSON.stringify(stable(x));
const byCode=(ctx,id)=>{const row=ctx.storage.sql.exec("SELECT data FROM "+table+" WHERE id=?",id).toArray()[0];return row?JSON.parse(row.data):null;};
const cartRow=(ctx,code)=>ctx.storage.sql.exec("SELECT data,expires,consumed FROM "+carts+" WHERE code=?",code).toArray()[0];
function randomChar(alphabet){const range=256-256%alphabet.length;let n;do{n=crypto.getRandomValues(new Uint8Array(1))[0]}while(n>=range);return alphabet[n%alphabet.length];}
export function newOrderCode(){let code;do{code="RJN"+Array.from({length:4},()=>randomChar("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")).join("")+Array.from({length:4},()=>randomChar("0123456789")).join("")}while(!CART_CODE.test(code));return code;}
function allocateCode(ctx){for(let i=0;i<30;i++){const id=newOrderCode();if(!byCode(ctx,id)&&!cartRow(ctx,id))return id}fail(503,"Unable to allocate a test code")}
function rate(ctx,request,kind,now,code=""){
 const client=request.headers.get("X-Test-Client")||"fixture";const cap={submit:30,cartSave:20,cartRead:60,lookup:30,proof:20}[kind];
 const keys=[[kind+":"+client,cap],[kind+":global",1000]];if(code&&orderCodeValid(code))keys.push([kind+":code:"+code,20]);
 ctx.storage.transactionSync(()=>{ctx.storage.sql.exec("DELETE FROM "+limits+" WHERE expires<=?",now);for(const [key,max] of keys){
  const row=ctx.storage.sql.exec("SELECT expires,n FROM "+limits+" WHERE key=?",key).toArray()[0];if(row?.n>=max)fail(429,"Too many test requests. Try again later.");
  ctx.storage.sql.exec("INSERT INTO "+limits+"(key,expires,n) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET n=excluded.n",key,row?.expires||now+H,(row?.n||0)+1);
 }});
}
function proofMetadata(b){
 const name=clean(b.name,120,true).replace(/[\/\\\x00-\x1f\x7f]/g,"_");
 if(!["image/jpeg","image/png","application/pdf"].includes(b.mime)||typeof b.data!=="string"||b.data.length>Math.ceil(PROOF_MAX/3)*4||b.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data))fail(400,"Upload a JPEG, PNG or PDF receipt up to 2 MB");
 let content;try{content=atob(b.data)}catch{fail(400,"Invalid receipt encoding")}
 if(!content.length||content.length>PROOF_MAX)fail(400,"Receipt exceeds 2 MB");
 const magic=b.mime==="application/pdf"?content.startsWith("%PDF-"):b.mime==="image/png"?content.startsWith("\x89PNG\r\n\x1a\n"):content.startsWith("\xff\xd8\xff");
 if(!magic)fail(400,"Receipt contents do not match the declared type");
 if(b.share!==undefined&&typeof b.share!=="boolean")fail(400,"Invalid sharing setting");
 return {name,mime:b.mime,bytes:content.length,share:b.share===true};
}
function writeProof(ctx,id,b){
 const size=ctx.storage.sql.exec("SELECT COALESCE(SUM(length(data)),0) AS n FROM "+proofs+" WHERE order_id<>?",id).toArray()[0].n;
 if(size+b.data.length>64*1024*1024)fail(413,"Test receipt storage full; clear obsolete test orders first");
 ctx.storage.sql.exec("DELETE FROM "+proofs+" WHERE order_id=?",id);
 for(let i=0,part=0;i<b.data.length;i+=192*1024,part++)ctx.storage.sql.exec("INSERT INTO "+proofs+"(order_id,part,data) VALUES(?,?,?)",id,part,b.data.slice(i,i+192*1024));
}
function proofResponse(ctx,o){
 if(!o?.proof)fail(404,"Receipt unavailable");
 const data=ctx.storage.sql.exec("SELECT data FROM "+proofs+" WHERE order_id=? ORDER BY part",o.id).toArray().map(r=>r.data).join("");
 const raw=atob(data);if(raw.length!==o.proof.bytes)fail(503,"Receipt unavailable");
 const filename=o.proof.name.replace(/[^A-Za-z0-9._-]/g,"_").slice(0,100)||"dispatch-receipt";
 return new Response(Uint8Array.from(raw,c=>c.charCodeAt(0)),{headers:{"Content-Type":o.proof.mime,"Content-Length":String(raw.length),"Content-Disposition":'attachment; filename="'+filename+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox; default-src 'none'","Cross-Origin-Resource-Policy":"same-origin"}});
}
export function customerOrder(o){
 if(!o?.isTest)fail(404,"Test order unavailable");
 const keys=["id","isTest","orderType","reservationMode","createdAt","status","lines","subtotal","discount","shipping","duty","submittedTotal","adminDiscountPercent","adminDiscount","adjustedSubtotal","due","received","receiptMode","paymentDifference","paymentMethod","orderWeight","paymentDueAt","autoCancelAt","paidAt","fulfilledAt","tracking"];
 const result=Object.fromEntries(keys.filter(k=>Object.hasOwn(o,k)).map(k=>[k,o[k]]));
 result.orderType=o.orderType||"ONLINE";result.reservationMode=o.reservationMode||"legacy-unreserved";result.delivery={method:o.delivery.method,country:o.delivery.country||"CA",region:o.delivery.addressValidation==="format-only"?o.customer?.region||"":"",addressValidation:o.delivery.addressValidation||(o.delivery.method==="pickup"?"not-required":"legacy-unverified"),date:o.delivery.date,hour:o.delivery.hour};result.addressValidation=result.delivery.addressValidation;result.proof=o.proof?.share?o.proof:null;return result;
}
function verifiedOrder(ctx,b,now){
 const code=normalizeCode(b?.code),email=typeof b?.email==="string"&&b.email.length<=150?b.email.trim().toLowerCase():"";
 const o=orderCodeValid(code)?byCode(ctx,code):null;
 if(!o?.isTest||!email||email!==String(o.customer?.email||"").trim().toLowerCase())fail(404,"Test order not found or details do not match");
 const next=advanceTestOrder(o,now);if(next!==o)put(ctx,next);return next;
}
const safeCart=o=>({code:o.code,lines:o.lines,expiresAt:o.expiresAt});
export async function testOrdersStorage(ctx,request,readCatalog){
 initialize(ctx);const url=new URL(request.url),path=url.pathname,now=Date.now();
 try{
  if(path==="/internal/test-orders/ledger"&&request.method==="GET")return out(ctx.storage.transactionSync(()=>{expireHolds(ctx,now);return {rows:ledger(ctx)}}));
  if(path==="/internal/test-orders/pos-catalog"&&request.method==="GET"){const catalog=await readCatalog();return out(ctx.storage.transactionSync(()=>{expireHolds(ctx,Date.now());return posCatalog(applyTestOverlay(catalog,ledger(ctx)))}));}
  if(path==="/internal/test-orders/cart-save"&&request.method==="POST"){
   rate(ctx,request,"cartSave",now);const body=await parseBody(request);if(!UUID.test(body?.requestId))fail(400,"Invalid request ID");const id=body.requestId.toLowerCase(),lines=normalizeLines(body.lines),canonical=jsonStable(lines);
   const get=()=>ctx.storage.sql.exec("SELECT request_json,data,expires,consumed FROM "+carts+" WHERE request_id=?",id).toArray()[0];
   const replay=row=>{if(row.request_json!==canonical||row.consumed||row.expires<=now)fail(409,"Saved cart no longer available");return out({ok:true,...safeCart(JSON.parse(row.data)),replayed:true})};
   const prior=get();if(prior)return replay(prior);const catalog=await readCatalog();
   const result=ctx.storage.transactionSync(()=>{const again=get();if(again)return replay(again);expireHolds(ctx,Date.now());const checked=authoritativeLines(lines,applyTestOverlay(catalog,ledger(ctx),true));
    ctx.storage.sql.exec("DELETE FROM "+carts+" WHERE expires<=?",Date.now());if(ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM "+carts).toArray()[0].n>=MAX_CARTS)fail(503,"Test cart storage full");
    const code=allocateCode(ctx),expires=Date.now()+CART_TTL,data={code,lines:checked.map(({skuId,qty,unitPrice,name,style,pack,spec})=>({skuId,qty,unitPrice,name,style,pack,spec})),expiresAt:new Date(expires).toISOString()};
    ctx.storage.sql.exec("INSERT INTO "+carts+"(code,request_id,request_json,data,expires,consumed) VALUES(?,?,?,?,?,0)",code,id,canonical,JSON.stringify(data),expires);return out({ok:true,...safeCart(data)});
   });await schedule(ctx,Date.now());return result;
  }
  if(path==="/internal/test-orders/cart-read"&&request.method==="GET"){
   rate(ctx,request,"cartRead",now);const code=normalizeCode(url.searchParams.get("code")),row=CART_CODE.test(code)?cartRow(ctx,code):null;
   if(!row||row.consumed||row.expires<=now)fail(404,"Saved test cart not found or already submitted");
   return out({ok:true,cart:safeCart(JSON.parse(row.data))});
  }
  if((path==="/internal/test-orders/lookup"||path==="/internal/test-orders/customer-proof")&&request.method==="POST"){
   const proof=path.endsWith("customer-proof");const b=await parseBody(request);rate(ctx,request,proof?"proof":"lookup",now,normalizeCode(b?.code));const o=ctx.storage.transactionSync(()=>verifiedOrder(ctx,b,now));
   if(proof){if(!o.proof?.share)fail(404,"Test order not found or receipt not shared");return proofResponse(ctx,o);}
   return out({ok:true,order:customerOrder(o)});
  }
  if(["/internal/test-orders/submit","/internal/test-orders/pos-submit"].includes(path)&&request.method==="POST"){
   const pos=path.endsWith("pos-submit");if(!pos)rate(ctx,request,"submit",now);const body=await parseBody(request);if(!UUID.test(body?.requestId))fail(400,"Invalid request ID");
   const existing=ctx.storage.sql.exec("SELECT request_json,data FROM "+table+" WHERE request_id=?",body.requestId.toLowerCase()).toArray()[0],canonical=jsonStable(pos?{orderType:"POS",body}:body);
   if(existing){if(existing.request_json!==canonical)fail(409,"Request ID already used for another test order");return out({ok:true,order:customerOrder(JSON.parse(existing.data)),replayed:true});}
   const input=pos?normalizedPosSubmission(body):normalizedSubmission(body,now),catalog=await readCatalog();
   if(!pos&&input.delivery.method==="pickup"&&!pickupValid(input.delivery.date,input.delivery.hour,Date.now()))fail(409,"Pickup slot no longer available");
   const result=ctx.storage.transactionSync(()=>{
    const again=ctx.storage.sql.exec("SELECT request_json,data FROM "+table+" WHERE request_id=?",input.requestId).toArray()[0];if(again){if(again.request_json!==canonical)fail(409,"Request ID already used");return {order:customerOrder(JSON.parse(again.data)),replayed:true};}
    if(ctx.storage.sql.exec("SELECT COUNT(*) AS n FROM "+table).toArray()[0].n>=MAX_ROWS)fail(503,"Test order storage full; contact the shop owner");
    let id=input.cartCode||allocateCode(ctx);
    if(input.cartCode){const row=cartRow(ctx,id);if(!row||row.consumed||row.expires<=Date.now()||byCode(ctx,id))fail(409,"Saved cart no longer available; use a new cart");
     const identity=a=>jsonStable(a.map(({skuId,qty})=>({skuId,qty})).sort((a,b)=>a.skuId.localeCompare(b.skuId)));
     if(identity(JSON.parse(row.data).lines)!==identity(input.lines))fail(409,"Saved cart contents changed; save a new cart");
    }
    expireHolds(ctx,Date.now());const order=createTestOrder(input,applyTestOverlay(catalog,ledger(ctx),!pos),Date.now(),id);
    ctx.storage.sql.exec("INSERT INTO "+table+"(id,request_id,request_json,data) VALUES(?,?,?,?)",order.id,input.requestId,canonical,JSON.stringify(order));reserveOrder(ctx,order);
    if(input.cartCode)ctx.storage.sql.exec("UPDATE "+carts+" SET consumed=1 WHERE code=?",id);
    return {order:customerOrder(order)};
   });await schedule(ctx,Date.now());return out({ok:true,...result});
  }
  if(path!=="/internal/test-orders/admin")return out({error:"Not found"},404);
  if(request.method==="GET"&&url.searchParams.has("proof")){
   const id=normalizeCode(url.searchParams.get("proof")),o=orderCodeValid(id)?byCode(ctx,id):null;if(!o?.isTest)fail(404,"Receipt unavailable");return proofResponse(ctx,o);
  }
  const b=request.method==="GET"?null:await parseBody(request,request.method==="PATCH"?3*1024*1024:65536);
  const result=ctx.storage.transactionSync(()=>{
   expire(ctx,now);
   if(request.method==="GET")return {orders:readRows(ctx).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))};
   if(request.method==="POST"&&b?.action==="clear"&&b.confirm==="CLEAR TEST ORDERS"){const cleared=readRows(ctx).length;ctx.storage.sql.exec("DELETE FROM "+proofs);ctx.storage.sql.exec("DELETE FROM "+holds);ctx.storage.sql.exec("DELETE FROM "+table);return {ok:true,cleared};}
   if(request.method==="PATCH"){
    if(typeof b?.id!=="string"||!internalCode(b.id))fail(404,"Test order not found");
    const old=byCode(ctx,b.id);if(!old)fail(404,"Test order not found");
    const order=changeTestOrder(old,b,now);if(b.action==="proof")writeProof(ctx,order.id,b);put(ctx,order);return {ok:true,order};
   }
   fail(400,"Invalid test order operation");
  });await schedule(ctx,now);return out(result);
 }catch(e){return out({error:e.status?e.message:"Test order service temporarily unavailable",isTest:true},e.status||503)}
}
export async function testOrderRoute(request,env,admin=false){
 const url=new URL(request.url),routes={"/api/test-orders":["submit",["POST"]],"/api/test-carts":["cart",["GET","POST"]],"/api/test-order-lookup":["lookup",["POST"]],"/api/test-order-proof":["customer-proof",["POST"]]};
 const adminRoutes={"/api/admin/test-orders":["admin",["GET","PATCH","POST"]],"/api/admin/pos-catalog":["pos-catalog",["GET"]],"/api/admin/pos-order":["pos-submit",["POST"]]};const route=admin?adminRoutes[url.pathname]:routes[url.pathname];
 if(!route||!route[1].includes(request.method))return out({error:"Method not allowed"},405);
 if(request.method!=="GET"&&(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site"))return out({error:"Invalid origin"},403);
 const headers={"Content-Type":request.headers.get("Content-Type")||"application/json"};
 if(!admin){const ip=request.headers.get("CF-Connecting-IP");if(!ip)return out({error:"Test request unavailable"},503);headers["X-Test-Client"]=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip))),n=>n.toString(16).padStart(2,"0")).join("");}
 const ns=env.SURPRISE_QUOTA,stub=ns.get(ns.idFromName("isolated-test-orders-v1"));
 const endpoint=route[0]==="cart"?request.method==="GET"?"cart-read":"cart-save":route[0];
 const target=new URL("https://orders.internal/internal/test-orders/"+endpoint);
 if(endpoint==="cart-read")target.searchParams.set("code",url.searchParams.get("code")||"");
 if(admin&&url.searchParams.has("proof"))target.searchParams.set("proof",url.searchParams.get("proof"));
 return stub.fetch(new Request(target,{method:request.method,headers,...(request.method==="GET"?{}:{body:request.body})}));
}

// Public catalog retains current Sheets metadata, while a private DO supplies only aggregate TEST quantities.
export async function testCatalogOverlay(catalog,env){
 const ns=env.SURPRISE_QUOTA,stub=ns.get(ns.idFromName("isolated-test-orders-v1"));
 const r=await stub.fetch(new Request("https://orders.internal/internal/test-orders/ledger"));if(!r.ok)throw Error("TEST ledger unavailable");const d=await r.json();if(!Array.isArray(d.rows))throw Error("TEST ledger malformed");return applyTestOverlay(catalog,d.rows,true);
}
