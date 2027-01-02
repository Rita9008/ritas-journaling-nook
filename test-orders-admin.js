// Protected owner dashboard. Every mutation is explicitly test-only.
import {carrierOptions,detectCarriers,trackingInfo,safeTrackingUrl} from "./tracking-carriers.js";
const endpoint="/api/admin/test-orders";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cash=v=>typeof v==="number"&&Number.isFinite(v)?"CAD $"+v.toFixed(2):"—";
const statusNames={PAYMENT_PENDING:"待付款",PAYMENT_OVERDUE:"付款逾期",CANCELLED:"已取消",PAID:"已收款",SHIPPED:"已发货",READY_FOR_PICKUP:"待领取",COMPLETED:"已完成"};
const methodNames={cash:"现金",emt:"EMT",other:"其他方式",pickup:"自提",letter:"信件",courier:"快递"};
const pending=o=>["PAYMENT_PENDING","PAYMENT_OVERDUE"].includes(o.status);
const paidStatuses=new Set(["PAID","SHIPPED","READY_FOR_PICKUP","COMPLETED"]);
export function testOrderTypeLabel(o){
 return o?.orderType==="POS"?"POS · 线下销售":o?.orderType==="ONLINE"?"ONLINE · 网上订单":"历史测试订单 · 类型未记录";
}
export function testOrderInventorySummary(o){
 if(o?.isTest!==true)return "非测试订单 · 不显示库存模拟状态";
 const mode=o.reservationMode;
 if(mode!=="overlay-v1")return mode==="legacy-unreserved"||mode==null?"历史 TEST · 未预留、未扣减；不影响库存":"未知库存模拟模式 · 请刷新核实";
 const lines=Array.isArray(o.lines)?o.lines:[];
 const count=lines.length&&lines.every(l=>Number.isSafeInteger(l.qty)&&l.qty>0)&&Number.isSafeInteger(lines.reduce((n,l)=>n+l.qty,0))?lines.reduce((n,l)=>n+l.qty,0):null;
 const units=count===null?"（数量见明细）":" "+count+" 件";
 if(pending(o))return "TEST 已预留"+units+" · 等待付款";
 if(paidStatuses.has(o.status))return "TEST 已扣减"+units+" · 已付款，不释放";
 if(o.status==="CANCELLED")return "TEST 已释放"+units+" · 已取消，不重复回库";
 return "TEST 库存模拟状态未知 · 请刷新核实";
}
export function testOrderCountry(o){
 const c=o?.delivery?.country;
 return c==="US"?"US · 美国":c==="CA"?"CA · 加拿大":c==null||c===""?"CA · 加拿大（历史默认）":"国家未识别 · 请核实";
}
export function testOrderAddressValidation(o){
 if(o?.delivery?.addressValidation==="format-only")return "仅格式检查通过 · 尚未验证实际地址，请人工核对";
 if(o?.delivery?.addressValidation==="not-required"||o?.delivery?.method==="pickup")return "自提 · 无需邮寄地址";
 return "历史订单 · 未记录地址验证，请人工核对";
}
export function testOrderDutyLabel(o){
 return typeof o?.duty==="number"&&Number.isFinite(o.duty)&&o.duty>=0?cash(o.duty):"未单列（历史订单）";
}
const time=v=>{const d=new Date(v);return v&&!Number.isNaN(d.getTime())?d.toLocaleString("zh-CN",{timeZone:"America/Toronto",hour12:false}):"—"};
export function estimateTestDue(o,p){
 const original=Math.round(Number(o.submittedTotal)*100),shipping=Math.round(Number(o.shipping)*100),duty=o.duty==null?0:typeof o.duty==="number"?Math.round(o.duty*100):NaN;
 if(!Number.isSafeInteger(original)||!Number.isSafeInteger(shipping)||shipping<0||!Number.isSafeInteger(duty)||duty<0||original<shipping+duty||!Number.isFinite(p)||p<0||p>100)return null;
 return (original-Math.round((original-shipping-duty)*p/100))/100;
}
export function testOrderActions(o){
 if(!o||o.isTest!==true)return [];
 if(pending(o))return ["discount","payment","cancel"];
 if(o.status==="PAID")return [o.delivery?.method==="pickup"?"READY_FOR_PICKUP":"SHIPPED"];
 if(["SHIPPED","READY_FOR_PICKUP"].includes(o.status))return ["COMPLETED"];
 return [];
}
const css=`
.test-orders-banner{border:1px solid #e4b95f;background:#fffae9;color:#704b09;border-radius:10px;padding:10px 12px;margin:8px 0;font-weight:650}
.test-orders-top,.test-orders-buttons{display:flex;flex-wrap:wrap;align-items:center;gap:7px;margin:8px 0}.test-orders-top input{flex:1;min-width:120px}
.test-orders-table{width:100%;border-collapse:collapse;text-align:left;font-size:12px}.test-orders-table th,.test-orders-table td{padding:5px 6px;border-bottom:1px solid #e8dfe8;vertical-align:middle}
.test-orders-table td:first-child{overflow-wrap:anywhere}.test-orders-table th{white-space:nowrap}.test-orders-scroll{overflow-x:auto}
.test-orders-badge{display:inline-flex;border-radius:6px;background:#ffe7be;color:#764803;font-size:10px;font-weight:750;padding:2px 5px;margin-right:4px}
.test-orders-detail{border:1px solid #e3d7eb;background:#fffdfd;border-radius:10px;padding:10px;margin-top:10px}.test-orders-detail h3{margin:3px 0 8px}
.test-orders-detail dl{display:grid;grid-template-columns:minmax(85px,auto) 1fr;gap:5px 10px;margin:6px 0}.test-orders-detail dt{font-size:12px;color:#67586d}.test-orders-detail dd{margin:0;overflow-wrap:anywhere}
.test-orders-columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.test-orders-card{border:1px solid #e8dfe9;border-radius:8px;padding:8px;min-width:0}.test-orders-card h4{margin:0 0 7px;font-size:13px}
.test-orders-card [hidden]{display:none!important}.test-orders-card label{display:grid;gap:4px;font-size:12px;min-width:0}.test-orders-card input,.test-orders-card select{width:100%;box-sizing:border-box}.test-orders-card form{display:grid;gap:6px;margin:0}
.test-orders-shipping{margin-top:8px}.test-orders-shipping h4{margin:0 0 6px}.test-orders-shipping textarea{width:100%;box-sizing:border-box;resize:vertical;min-height:84px;font:inherit;font-size:12px}.test-orders-shipping [data-copy]{white-space:nowrap}.test-orders-shipping .tracking-link{overflow-wrap:anywhere}.test-orders-shipping input[type=checkbox]{width:auto!important}.test-orders-shipping label.proof-check{display:flex;align-items:center;gap:6px}.test-orders-error{color:#a22036;white-space:pre-wrap}.test-orders-msg{min-height:20px;overflow-wrap:anywhere}.test-orders-danger{color:#9c2336;border-color:#e9bcc6}.test-orders-muted{font-size:11px;color:#706375}
@media(max-width:650px){.test-orders-columns{grid-template-columns:minmax(0,1fr)}.test-orders-table td,.test-orders-table th{padding:5px 4px}.test-orders-table .test-orders-date{display:none}.test-orders-table{font-size:11px}.test-orders-top input{min-width:140px}}
`;
const validProofTypes=new Set(["image/jpeg","image/png","application/pdf"]);
const maxProofBytes=2*1024*1024;
export function proofFileInfo(file){
 if(!file||!validProofTypes.has(file.type))throw Error("仅支持 JPEG、PNG 或 PDF 收据。");
 if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>maxProofBytes)throw Error("收据必须小于或等于 2 MB。");
 const name=String(file.name||"receipt").slice(0,160);return {name,mime:file.type};
}
async function proofBase64(file){
 const data=new Uint8Array(await file.arrayBuffer());let str="";for(let i=0;i<data.length;i+=8192)str+=String.fromCharCode(...data.subarray(i,i+8192));return btoa(str);
}
export function trackingMessage(o,t){
 const label=carrierOptions[t.carrier]||t.carrier;
 return ["TEST · Dispatch information (simulation only)","Order: "+o.id,"Carrier: "+label,"Tracking number: "+t.number,"Tracking: "+t.url,t.pasteRequired?"Please paste the tracking number into the carrier's tracking page.":"", "Status: "+(o.status==="COMPLETED"?"Completed (simulated)":o.status==="SHIPPED"?"Dispatched (simulated)":"Not marked dispatched (simulation only)")].filter(Boolean).join("\n");
}
function linkSafe(value){try{return safeTrackingUrl(value)}catch{return ""}}
// Owner-only TEST customs export reads the submitted snapshot, never today's SKU fields.
const customsFields=["skuId","name","classificationStatus","origin","hts","estimatedOrigin","estimatedHts","estimateReason","legacyOrigin","legacyHts","composition","rate","qty","declaredValue","duty"];
const customsHeaders=["SKU","商品名称","分类状态","已核实原产地","已核实 HTS","估计原产地","暂定 HTS（可能为 8 / 10 位）","估计依据","历史原产地（未标注核实）","历史 HTS（未标注核实）","材质","税率 (%)","数量","申报价值 (CAD)","预收关税 (CAD)"];
export function testOrderCustomsRows(o){
 if(o?.isTest!==true||o.delivery?.country!=="US"||!Array.isArray(o.customsLines)||!o.customsLines.length)return [];
 return o.customsLines.map(line=>{const value=k=>typeof line?.[k]==="string"||typeof line?.[k]==="number"&&Number.isFinite(line[k])?line[k]:null,status=line?.classificationStatus==="verified"?"verified":line?.classificationStatus==="estimated"?"estimated":"legacy_unclassified";const row=Object.fromEntries(customsFields.map(k=>[k,value(k)]));return {...row,classificationStatus:status,origin:status==="verified"?value("origin"):null,hts:status==="verified"?value("hts"):null,legacyOrigin:status==="legacy_unclassified"?value("origin"):null,legacyHts:status==="legacy_unclassified"?value("hts"):null};});
}
// Prevent spreadsheet formula injection while retaining textual snapshot values.
function customsCsvCell(v){
 let text=String(v??"");
 if(typeof v!=="number"&&(/^[\s]*[=+@-]/.test(text)||/^[\t\r\n]/.test(text)))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
export function testOrderCustomsCsv(o){
 const rows=testOrderCustomsRows(o);if(!rows.length)return "";
 const header=["Order code","Record mode","SKU","Item","Classification status","Verified origin","Verified HTS","Estimated origin","Provisional HTS (8 or 10 digits possible)","Estimate reason","Legacy origin (verification unrecorded)","Legacy HTS (verification unrecorded)","Composition","Duty rate (%)","Quantity","Declared value (CAD)","Prepaid duty (CAD)"];
 return [header,...rows.map(row=>[o.id,"TEST ESTIMATE - NOT AN OFFICIAL CUSTOMS DECLARATION",...customsFields.map(k=>row[k])])].map(x=>x.map(customsCsvCell).join(",")).join("\r\n");
}
function customsMarkup(o){
 if(o?.delivery?.country!=="US"||o.isTest!==true)return "";
 const rows=testOrderCustomsRows(o);
 if(!rows.length)return '<section class="test-orders-card" style="margin-top:8px"><h4>美国申报快照（TEST）</h4><p class="test-orders-muted">历史美国订单未保存申报明细。无法导出或重新计算；请勿使用当前商品资料替换原记录。</p></section>';
 const display=(v,k)=>k==="classificationStatus"?({verified:"已核实",estimated:"估计 / 暂定",legacy_unclassified:"历史 · 核实状态未记录"}[v]||"未核实"):v==null||v===""?"—":(k==="declaredValue"||k==="duty")&&typeof v==="number"?cash(v):k==="rate"&&typeof v==="number"?v+"%":String(v);
 return '<section class="test-orders-card" style="margin-top:8px"><h4>美国关税估算快照（下单时保存 · TEST ESTIMATE）</h4><p class="test-orders-muted">按原订单快照显示，不随商品资料、价格及后台折扣变化。已核实字段与估计 / 暂定字段分列，未核实的原产地和 HTS 不得当作已核实信息。仅供 TEST 关税估算核对，不是正式报关文件。</p><div class="test-orders-scroll"><table class="test-orders-table"><thead><tr>'+customsHeaders.map(h=>'<th>'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+customsFields.map(k=>'<td>'+esc(display(row[k],k))+'</td>').join("")+'</tr>').join("")+'</tbody></table></div><div class="test-orders-buttons"><button type="button" id="testOrderCustomsCsv">下载 TEST ESTIMATE CSV</button></div></section>';
}
function downloadCustomsCsv(o){
 const csv=testOrderCustomsCsv(o);if(!csv)return false;
 const blob=new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download="TEST-ESTIMATE-customs-"+String(o.id).replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,80)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return true;
}
function shippingMarkup(o){
 if(!["courier","letter"].includes(o.delivery?.method))return "";
 const t=o.tracking,proof=o.proof,trackingUrl=linkSafe(t?.url),checked=proof?.share?' checked':'';
 const options=Object.entries(carrierOptions).map(([k,v])=>'<option value="'+esc(k)+'"'+(t?.carrier===k?' selected':'')+'>'+esc(v)+'</option>').join("");
 return '<div class="test-orders-columns test-orders-shipping"><section class="test-orders-card"><h4>物流 · 运单号（TEST）</h4><p class="test-orders-muted">根据号码格式提供候选承运商。数字格式可能重叠，需手动确认。不会连接快递公司，不提供虚构物流轨迹。</p><form id="testTrackingForm"><label>运单号<input id="testTrackingNumber" maxlength="128" value="'+esc(t?.number||"")+'" required placeholder="输入完整运单号"></label><small id="testTrackingCandidates" class="test-orders-muted" role="status"></small><label>承运商（手动确认）<select id="testTrackingCarrier" required><option value="">请选择承运商</option>'+options+'</select></label><label id="testTrackingCustomRow" hidden>自定义 HTTPS 查询网址<input id="testTrackingCustomUrl" type="url" maxlength="2048" value="'+esc(t?.carrier==="other"?trackingUrl:"")+'"></label><small id="testTrackingPreview" class="test-orders-muted tracking-link"></small><button type="submit" class="primary">保存测试物流信息</button></form>'+
  (t&&trackingUrl?'<p class="tracking-link"><b>已保存：</b> '+esc(carrierOptions[t.carrier]||t.carrier)+' · '+esc(t.number)+'<br><a href="'+esc(trackingUrl)+'" target="_blank" rel="noopener noreferrer external nofollow">打开查询页面</a> '+(t.pasteRequired?'（需粘贴运单号）':'')+'</p><label>手动分享文案（仅复制，不会发送）<textarea id="testTrackingMessage" readonly>'+esc(trackingMessage(o,{...t,url:trackingUrl}))+'</textarea></label><div class="test-orders-buttons"><button type="button" data-copy="url">复制链接</button><button type="button" data-copy="number">复制运单号</button><button type="button" data-copy="message">复制文案</button></div>':'')+'</section>'+
  '<section class="test-orders-card"><h4>邮寄 / 派送凭证（TEST）</h4><p class="test-orders-muted">快递或无追踪信件均可上传收据，默认仅管理员可见。请使用虚拟收据，避免真实地址或其他隐私。</p>'+
  (proof?'<p><b>已上传：</b> '+esc(proof.name)+' · '+esc(Math.max(0,Number(proof.bytes)||0))+' 字节</p><a href="'+endpoint+'?proof='+encodeURIComponent(o.id)+'" target="_blank" rel="noopener noreferrer">下载当前凭证（管理员）</a><label class="proof-check"><input id="testProofShareExisting" type="checkbox"'+checked+'>通过订单号及联系信息核验后，允许该订单顾客查看此凭证</label><button id="testProofSaveShare" type="button">保存凭证可见性</button>':"")+
  '<form id="testProofForm"><label>'+(proof?'更换邮寄凭证':'上传邮寄凭证')+'<input id="testProofFile" type="file" accept="image/jpeg,image/png,application/pdf" required></label><small class="test-orders-muted">JPEG / PNG / PDF，最大 2 MB</small><label class="proof-check"><input id="testProofShare" type="checkbox">允许该订单顾客核验身份后查看新凭证（可选）</label><button type="submit" class="primary">上传测试凭证</button></form></section></div>';
}
export async function mountTestOrders(root){
 let orders=[],selected="",filter="",query="",busy=false,loaded=false;
 root.innerHTML='<style>'+css+'</style><div class="test-orders-banner">TEST · 测试订单管理：库存预留、付款扣减和取消释放仅发生在测试库存（TEST overlay）；不会更改真实库存、实际收款、发货或联系客户。</div><div class="test-orders-top"><input id="testOrderSearch" placeholder="搜索订单号 / 测试客户"><select id="testOrderFilter"><option value="">全部状态</option>'+Object.entries(statusNames).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select><button id="testOrderRefresh" type="button">刷新</button><button id="testOrderClear" type="button" class="test-orders-danger">清空所有测试订单</button><span id="testOrderCount"></span></div><p id="testOrderMsg" class="test-orders-msg" role="status"></p><div class="test-orders-scroll" id="testOrderList"></div><div id="testOrderDetail"></div>';
 const $=id=>root.querySelector("#"+id),message=(s,error=false)=>{const el=$("testOrderMsg");if(el){el.textContent=s;el.classList.toggle("test-orders-error",error)}};
 const api=async(method="GET",body)=>{const r=await fetch(endpoint,{method,credentials:"same-origin",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},...(body?{body:JSON.stringify(body)}:{})});let d;try{d=await r.json()}catch{throw Error("订单服务未返回有效 JSON，请检查管理员登录。")}if(!r.ok||d?.ok===false){const e=Error(typeof d?.error==="string"?d.error:"请求失败 ("+r.status+")");e.status=r.status;throw e}return d};
 function disable(v){busy=v;root.querySelectorAll("button").forEach(b=>b.disabled=v);if(!v){$("testOrderClear").disabled=!loaded||orders.length===0}}
 function list(){
  const q=query.toLowerCase().trim(),rows=orders.filter(o=>(!filter||o.status===filter)&&(!q||[o.id,o.customer?.name,o.customer?.email].some(v=>String(v??"").toLowerCase().includes(q))));
  $("testOrderCount").textContent=rows.length+" / "+orders.length+" 条 TEST";
  $("testOrderList").innerHTML=rows.length?'<table class="test-orders-table"><thead><tr><th>订单</th><th>状态 / TEST 库存</th><th>顾客 / 方式</th><th>应付</th><th class="test-orders-date">提交时间</th><th>操作</th></tr></thead><tbody>'+rows.map(o=>'<tr><td><span class="test-orders-badge">TEST</span><b>'+esc(o.id)+'</b><small class="test-orders-muted" style="display:block">'+esc(testOrderTypeLabel(o))+'</small></td><td>'+esc(statusNames[o.status]||o.status)+'<small class="test-orders-muted" style="display:block">'+esc(testOrderInventorySummary(o))+'</small></td><td>'+esc(o.customer?.name||"")+'<small class="test-orders-muted" style="display:block">'+esc(methodNames[o.delivery?.method]||o.delivery?.method||"")+' · '+esc(testOrderCountry(o))+'</small></td><td>'+cash(o.due)+'<small class="test-orders-muted" style="display:block">运费 '+cash(o.shipping)+'<br>DDP '+esc(testOrderDutyLabel(o))+'</small></td><td class="test-orders-date">'+esc(time(o.createdAt))+'</td><td><button type="button" data-order="'+esc(o.id)+'">详情</button></td></tr>').join("")+'</tbody></table>':'<p class="test-orders-muted">'+(loaded?"没有符合条件的测试订单。":"正在读取…")+'</p>';
  $("testOrderList").querySelectorAll("[data-order]").forEach(b=>b.onclick=()=>{selected=b.dataset.order;detail();$("testOrderDetail").scrollIntoView({block:"nearest"})});
 }
 function detail(){
  const o=orders.find(x=>x.id===selected),el=$("testOrderDetail");if(!o){el.innerHTML="";return}
  const actions=testOrderActions(o),allow=actions.includes("discount"),dl=(entries)=>'<dl>'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v??"—")+'</dd>').join("")+'</dl>';
  const lineRows=Array.isArray(o.lines)?o.lines:[];
  el.innerHTML='<section class="test-orders-detail"><h3><span class="test-orders-badge">TEST</span>'+esc(o.id)+' · '+esc(statusNames[o.status]||o.status)+'</h3><div class="test-orders-card"><h4>订单类型与 TEST 库存</h4>'+dl([["类型",testOrderTypeLabel(o)],["库存状态",testOrderInventorySummary(o)],["付款截止",time(o.paymentDueAt)],["未付自动取消",time(o.autoCancelAt)]])+'<small class="test-orders-muted">'+esc(o.reservationMode==="overlay-v1"?"付款截止为下单后 12 小时，逾期未付款不等于取消；下单后 24 小时才自动取消未付款订单并释放预留。已付款订单保持 TEST 扣减。":"历史测试订单未纳入新 TEST 库存预留机制；上方时间以该订单保存的记录为准。")+'</small></div><div class="test-orders-columns"><section class="test-orders-card"><h4>顾客与交付</h4>'+dl([["顾客",o.customer?.name],["Email",o.customer?.email],["国家",testOrderCountry(o)],["地址",o.delivery?.method==="pickup"?"自提":o.customer?.address||"—"],...(o.delivery?.method==="pickup"?[]:[["街道",o.customer?.street||"—"],["城市",o.customer?.city||"—"],["省 / 州",o.customer?.region||"—"],["邮编",o.customer?.postalCode||"—"]]),["地址核对",testOrderAddressValidation(o)],["备注",o.customer?.note||"—"],["方式",methodNames[o.delivery?.method]||o.delivery?.method],["自提",o.delivery?.date?o.delivery.date+" "+String(o.delivery?.hour??"")+":00":"—"],["提交",time(o.createdAt)],["顾客选择付款",methodNames[o.paymentPreferred]||o.paymentPreferred]])+'</section><section class="test-orders-card"><h4>金额（提交价格锁定）</h4>'+dl([["商品小计",cash(o.subtotal)],["原订单优惠",cash(o.discount)],["运费",cash(o.shipping)],["预收 DDP 关税费用（提交时锁定）",testOrderDutyLabel(o)],["原订单应付",cash(o.submittedTotal)],["后台折扣金额",cash(o.adminDiscount)],["调整后商品小计",cash(o.adjustedSubtotal)],["后台折扣",Number(o.adminDiscountPercent||0).toFixed(2)+"%"],["最新应付",cash(o.due)],["模拟实收",cash(o.received)],...(o.receiptMode==="mobile"?[["实收差额（实收 − 应付）",cash(o.paymentDifference)]]:[]),["支付方式",o.paymentMethod?(methodNames[o.paymentMethod]||o.paymentMethod)+(o.paymentPlatform?" · "+o.paymentPlatform:""):"—"],["确认收款",time(o.paidAt)],["履约",time(o.fulfilledAt)],["商品已知重量",o.orderWeight?o.orderWeight.knownG+" g":"—"],["邮寄箱",o.orderWeight?o.orderWeight.boxG+" g":"—"],["预估总重",o.orderWeight?(o.orderWeight.totalG===null?"至少 "+o.orderWeight.minimumG+" g · "+o.orderWeight.unknownUnits+" 件重量未知":o.orderWeight.totalG+" g"):"—"]])+'</section></div><h4>商品明细（下单快照）</h4><div class="test-orders-scroll"><table class="test-orders-table"><thead><tr><th>SKU / 商品</th><th>规格</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>'+lineRows.map(l=>'<tr><td><b>'+esc(l.name||l.skuId)+'</b><small class="test-orders-muted" style="display:block">'+esc(l.skuId)+'</small></td><td>'+esc([l.style,l.pack,l.spec].filter(Boolean).join(" · "))+'</td><td>'+esc(l.qty)+'</td><td>'+cash(l.unitPrice)+'</td><td>'+cash(Number.isFinite(l.unitPrice)&&Number.isFinite(l.qty)?l.unitPrice*l.qty:null)+'</td></tr>').join("")+'</tbody></table></div>'+
  customsMarkup(o)+shippingMarkup(o)+
  (allow?'<div class="test-orders-columns"><section class="test-orders-card"><h4>调整折扣（仅本测试单）</h4><form id="testOrderDiscount"><label>额外折扣 %<input id="testOrderPercent" type="number" min="0" max="100" step="0.01" required value="'+esc(o.adminDiscountPercent||0)+'"></label><small class="test-orders-muted">按原订单商品优惠后金额计算，不调整运费或提交时锁定的 DDP 预收费用；舍入至分，不修改提交价格。</small><b id="testOrderDuePreview"></b><button class="primary" type="submit">保存折扣</button></form></section><section class="test-orders-card"><h4>确认模拟收款</h4><form id="testOrderPayment"><label>付款方式<select id="testOrderMethod"><option value="emt">EMT</option>'+(o.delivery?.country==="US"?"":'<option value="cash">现金</option>')+'<option value="other">其他方式</option></select></label><label id="testOrderPlatformRow" hidden>平台<select id="testOrderPlatform"><option value="Xiaohongshu">小红书</option><option value="Idle Fish">闲鱼</option><option value="Facebook">Facebook</option><option value="other">其他</option></select></label><label>实收金额（CAD）<input id="testOrderReceived" type="number" min="0" step="0.01" required value="'+esc(Number.isFinite(o.due)?o.due.toFixed(2):"")+'"></label><button class="primary" type="submit">确认模拟收款</button></form></section></div>':'')+
  '<div class="test-orders-buttons">'+(actions.includes("cancel")?'<button id="testOrderCancel" type="button" class="test-orders-danger">作废未付款测试单</button>':'')+actions.filter(a=>["SHIPPED","READY_FOR_PICKUP","COMPLETED"].includes(a)).map(a=>'<button data-fulfill="'+a+'" type="button" class="primary">'+({SHIPPED:"模拟发货",READY_FOR_PICKUP:"模拟备好自提",COMPLETED:"模拟完成"}[a])+'</button>').join("")+'</div></section>';
  if($("testOrderCustomsCsv"))$("testOrderCustomsCsv").onclick=()=>{if(!busy&&downloadCustomsCsv(o))message("已下载 TEST ESTIMATE 关税估算快照 CSV（不是正式报关文件）。")};
  if(allow){
   const percent=$("testOrderPercent"),preview=$("testOrderDuePreview"),update=()=>{const raw=percent.value.trim(),n=raw===""?null:estimateTestDue(o,Number(raw));preview.textContent="预计应付："+cash(n)};percent.oninput=update;update();
   $("testOrderDiscount").onsubmit=e=>{e.preventDefault();const n=Number(percent.value);if(percent.value.trim()===""||estimateTestDue(o,n)==null)return message("请输入 0–100 的有效百分比。",true);void mutate(o,{action:"discount",percent:n})};
   const method=$("testOrderMethod"),platform=$("testOrderPlatformRow");method.value=(o.delivery?.country==="US"?["emt","other"]:["emt","cash","other"]).includes(o.paymentPreferred)?o.paymentPreferred:"emt";const paymentType=()=>{platform.hidden=method.value!=="other"};method.onchange=paymentType;paymentType();
   $("testOrderPayment").onsubmit=e=>{e.preventDefault();const raw=$("testOrderReceived").value.trim(),received=Number(raw);if(!raw||!Number.isFinite(received)||received<0)return message("请输入有效实收金额。",true);if(!confirm("确认仅模拟收款 "+cash(received)+"？"+(o.reservationMode==="overlay-v1"?"该订单预留将转为 TEST 扣减；已付款不会自动释放。":"该历史 TEST 订单不扣减库存。")+" 不会实际收款。"))return;void mutate(o,{action:"payment",method:method.value,platform:method.value==="other"?$("testOrderPlatform").value:"",received})};
  }
  if($("testTrackingForm")){
   const number=$("testTrackingNumber"),carrier=$("testTrackingCarrier"),custom=$("testTrackingCustomUrl");
   const updateTracking=()=>{
    const candidates=detectCarriers(number.value);$("testTrackingCandidates").textContent=number.value.trim()?(candidates.length?"格式候选（非验证结果）： "+candidates.map(k=>carrierOptions[k]).join(" / ")+"。请手动确认。":"无法仅凭格式识别；可手动选择任一承运商。"):"";
    const other=carrier.value==="other";$("testTrackingCustomRow").hidden=!other;custom.required=other;custom.disabled=!other;
    try{const t=trackingInfo(number.value,carrier.value,custom.value);$("testTrackingPreview").textContent=t.url+(t.pasteRequired?" · 打开页面后粘贴运单号":" · 预填运单号")}catch{$("testTrackingPreview").textContent=""}
   };number.oninput=carrier.onchange=custom.oninput=updateTracking;updateTracking();
   $("testTrackingForm").onsubmit=e=>{e.preventDefault();try{const t=trackingInfo(number.value,carrier.value,custom.value);void mutate(o,{action:"tracking",trackingNumber:t.number,carrier:t.carrier,customUrl:t.carrier==="other"?t.url:""})}catch(err){message(err.message,true)}};
   const saved=o.tracking,savedUrl=linkSafe(saved?.url);
   el.querySelectorAll("[data-copy]").forEach(b=>b.onclick=async()=>{if(!savedUrl)return;const value=b.dataset.copy==="url"?savedUrl:b.dataset.copy==="number"?saved.number:trackingMessage(o,{...saved,url:savedUrl});try{await navigator.clipboard.writeText(value);message("已复制；请自行发送，系统未发送信息。")}catch{message("剪贴板不可用，请在已保存的物流信息或文案中手动复制。",true);if(b.dataset.copy==="message")$("testTrackingMessage")?.select()}});
   $("testProofForm").onsubmit=async e=>{e.preventDefault();if(busy)return;const file=$("testProofFile").files?.[0],share=$("testProofShare").checked;let info;try{info=proofFileInfo(file)}catch(err){message(err.message,true);return}if(share&&!confirm("确认该凭证只包含此测试订单的资料，并允许核验身份后的顾客查看？"))return;disable(true);let data;try{data=await proofBase64(file)}catch{message("读取凭证失败，请重新选择文件。",true);disable(false);return}disable(false);void mutate(o,{action:"proof",...info,data,share})};
   if($("testProofSaveShare"))$("testProofSaveShare").onclick=()=>{const share=$("testProofShareExisting").checked;if(share&&!confirm("确认该凭证只包含此测试订单的资料，并允许核验身份后的顾客查看？"))return;void mutate(o,{action:"proof_share",share})};
  }
  if(actions.includes("cancel"))$("testOrderCancel").onclick=()=>{if(confirm("确定作废此未付款测试单？"+(o.reservationMode==="overlay-v1"?" 将释放该订单的 TEST 预留；不会改动真实库存。":" 该历史测试订单无库存预留。")+""))void mutate(o,{action:"cancel"})};
  el.querySelectorAll("[data-fulfill]").forEach(b=>b.onclick=()=>{if(confirm(b.textContent+"？仅测试，不会实际发货或联系客户。"))void mutate(o,{action:"fulfill",fulfillment:b.dataset.fulfill})});
 }
 async function refresh(silent=false){
  try{const d=await api();if(!Array.isArray(d.orders))throw Error("订单列表格式无效");if(d.orders.some(o=>o.isTest!==true))throw Error("发现非测试订单；为安全起见停止显示。");orders=d.orders.slice().sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));loaded=true;list();detail();if(!silent)message("已读取 "+orders.length+" 条测试订单。");}
  catch(e){message(e.message,true);throw e}
 }
 async function mutate(o,body){
  if(busy||o.isTest!==true||!loaded)return;disable(true);
  try{await api("PATCH",{id:o.id,revision:o.revision,...body});await refresh(true);message("测试操作已保存。")}
  catch(e){if(e.status===409)try{await refresh(true)}catch{}message(e.message+"（如已提交，请刷新核实。）",true)}finally{disable(false)}
 }
 $("testOrderSearch").oninput=e=>{query=e.target.value;list()};$("testOrderFilter").onchange=e=>{filter=e.target.value;list()};$("testOrderRefresh").onclick=async()=>{if(busy)return;disable(true);try{await refresh()}catch{}finally{disable(false)}};
 $("testOrderClear").onclick=async()=>{if(busy||!loaded||!orders.length)return;const typed=prompt("此操作会永久清除全部测试订单（不触及正式订单）。请键入 CLEAR TEST ORDERS 确认：");if(typed!=="CLEAR TEST ORDERS"){message("已取消，未清除任何记录。");return}disable(true);try{await api("POST",{action:"clear",confirm:typed});selected="";await refresh(true);message("测试订单已清空。")}catch(e){message(e.message+" 请刷新核实。",true)}finally{disable(false)}};
 disable(true);try{await refresh()}catch{}finally{disable(false)}
}
