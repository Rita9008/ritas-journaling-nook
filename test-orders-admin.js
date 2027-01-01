// Protected owner dashboard. Every mutation is explicitly test-only.
const endpoint="/api/admin/test-orders";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const cash=v=>typeof v==="number"&&Number.isFinite(v)?"CAD $"+v.toFixed(2):"—";
const statusNames={PAYMENT_PENDING:"待付款",PAYMENT_OVERDUE:"付款逾期",CANCELLED:"已取消",PAID:"已收款",SHIPPED:"已发货",READY_FOR_PICKUP:"待领取",COMPLETED:"已完成"};
const methodNames={cash:"现金",emt:"EMT",other:"其他方式",pickup:"自提",letter:"信件",courier:"快递"};
const pending=o=>["PAYMENT_PENDING","PAYMENT_OVERDUE"].includes(o.status);
const time=v=>{const d=new Date(v);return v&&!Number.isNaN(d.getTime())?d.toLocaleString("zh-CN",{timeZone:"America/Toronto",hour12:false}):"—"};
export function estimateTestDue(o,p){
 const original=Math.round(Number(o.submittedTotal)*100),shipping=Math.round(Number(o.shipping)*100);
 if(!Number.isSafeInteger(original)||!Number.isSafeInteger(shipping)||original<shipping||!Number.isFinite(p)||p<0||p>100)return null;
 return (original-Math.round((original-shipping)*p/100))/100;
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
.test-orders-error{color:#a22036;white-space:pre-wrap}.test-orders-msg{min-height:20px;overflow-wrap:anywhere}.test-orders-danger{color:#9c2336;border-color:#e9bcc6}.test-orders-muted{font-size:11px;color:#706375}
@media(max-width:650px){.test-orders-columns{grid-template-columns:minmax(0,1fr)}.test-orders-table td,.test-orders-table th{padding:5px 4px}.test-orders-table .test-orders-date{display:none}.test-orders-table{font-size:11px}.test-orders-top input{min-width:140px}}
`;
export async function mountTestOrders(root){
 let orders=[],selected="",filter="",query="",busy=false,loaded=false;
 root.innerHTML='<style>'+css+'</style><div class="test-orders-banner">TEST · 测试订单管理：所有操作仅模拟，不会扣减真实库存、实际收款、发货或联系客户。</div><div class="test-orders-top"><input id="testOrderSearch" placeholder="搜索订单号 / 测试客户"><select id="testOrderFilter"><option value="">全部状态</option>'+Object.entries(statusNames).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join("")+'</select><button id="testOrderRefresh" type="button">刷新</button><button id="testOrderClear" type="button" class="test-orders-danger">清空所有测试订单</button><span id="testOrderCount"></span></div><p id="testOrderMsg" class="test-orders-msg" role="status"></p><div class="test-orders-scroll" id="testOrderList"></div><div id="testOrderDetail"></div>';
 const $=id=>root.querySelector("#"+id),message=(s,error=false)=>{const el=$("testOrderMsg");if(el){el.textContent=s;el.classList.toggle("test-orders-error",error)}};
 const api=async(method="GET",body)=>{const r=await fetch(endpoint,{method,credentials:"same-origin",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},...(body?{body:JSON.stringify(body)}:{})});let d;try{d=await r.json()}catch{throw Error("订单服务未返回有效 JSON，请检查管理员登录。")}if(!r.ok||d?.ok===false){const e=Error(typeof d?.error==="string"?d.error:"请求失败 ("+r.status+")");e.status=r.status;throw e}return d};
 function disable(v){busy=v;root.querySelectorAll("button").forEach(b=>b.disabled=v);if(!v){$("testOrderClear").disabled=!loaded||orders.length===0}}
 function list(){
  const q=query.toLowerCase().trim(),rows=orders.filter(o=>(!filter||o.status===filter)&&(!q||[o.id,o.customer?.name,o.customer?.email].some(v=>String(v??"").toLowerCase().includes(q))));
  $("testOrderCount").textContent=rows.length+" / "+orders.length+" 条 TEST";
  $("testOrderList").innerHTML=rows.length?'<table class="test-orders-table"><thead><tr><th>订单</th><th>状态</th><th>顾客 / 方式</th><th>应付</th><th class="test-orders-date">提交时间</th><th>操作</th></tr></thead><tbody>'+rows.map(o=>'<tr><td><span class="test-orders-badge">TEST</span><b>'+esc(o.id)+'</b></td><td>'+esc(statusNames[o.status]||o.status)+'</td><td>'+esc(o.customer?.name||"")+'<small class="test-orders-muted" style="display:block">'+esc(methodNames[o.delivery?.method]||o.delivery?.method||"")+'</small></td><td>'+cash(o.due)+'</td><td class="test-orders-date">'+esc(time(o.createdAt))+'</td><td><button type="button" data-order="'+esc(o.id)+'">详情</button></td></tr>').join("")+'</tbody></table>':'<p class="test-orders-muted">'+(loaded?"没有符合条件的测试订单。":"正在读取…")+'</p>';
  $("testOrderList").querySelectorAll("[data-order]").forEach(b=>b.onclick=()=>{selected=b.dataset.order;detail();$("testOrderDetail").scrollIntoView({block:"nearest"})});
 }
 function detail(){
  const o=orders.find(x=>x.id===selected),el=$("testOrderDetail");if(!o){el.innerHTML="";return}
  const actions=testOrderActions(o),allow=actions.includes("discount"),dl=(entries)=>'<dl>'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v??"—")+'</dd>').join("")+'</dl>';
  const lineRows=Array.isArray(o.lines)?o.lines:[];
  el.innerHTML='<section class="test-orders-detail"><h3><span class="test-orders-badge">TEST</span>'+esc(o.id)+' · '+esc(statusNames[o.status]||o.status)+'</h3><div class="test-orders-columns"><section class="test-orders-card"><h4>顾客与交付</h4>'+dl([["顾客",o.customer?.name],["Email",o.customer?.email],["地址",o.customer?.address||"自提"],["备注",o.customer?.note||"—"],["方式",methodNames[o.delivery?.method]||o.delivery?.method],["自提",o.delivery?.date?o.delivery.date+" "+String(o.delivery?.hour??"")+":00":"—"],["提交",time(o.createdAt)],["顾客选择付款",methodNames[o.paymentPreferred]||o.paymentPreferred]])+'</section><section class="test-orders-card"><h4>金额（提交价格锁定）</h4>'+dl([["商品小计",cash(o.subtotal)],["原订单优惠",cash(o.discount)],["运费",cash(o.shipping)],["原订单应付",cash(o.submittedTotal)],["后台折扣金额",cash(o.adminDiscount)],["调整后商品小计",cash(o.adjustedSubtotal)],["后台折扣",Number(o.adminDiscountPercent||0).toFixed(2)+"%"],["最新应付",cash(o.due)],["模拟实收",cash(o.received)],["支付方式",o.paymentMethod?(methodNames[o.paymentMethod]||o.paymentMethod)+(o.paymentPlatform?" · "+o.paymentPlatform:""):"—"],["确认收款",time(o.paidAt)],["履约",time(o.fulfilledAt)],["商品已知重量",o.orderWeight?o.orderWeight.knownG+" g":"—"],["邮寄箱",o.orderWeight?o.orderWeight.boxG+" g":"—"],["预估总重",o.orderWeight?(o.orderWeight.totalG===null?"至少 "+o.orderWeight.minimumG+" g · "+o.orderWeight.unknownUnits+" 件重量未知":o.orderWeight.totalG+" g"):"—"]])+'</section></div><h4>商品明细（下单快照）</h4><div class="test-orders-scroll"><table class="test-orders-table"><thead><tr><th>SKU / 商品</th><th>规格</th><th>数量</th><th>单价</th><th>小计</th></tr></thead><tbody>'+lineRows.map(l=>'<tr><td><b>'+esc(l.name||l.skuId)+'</b><small class="test-orders-muted" style="display:block">'+esc(l.skuId)+'</small></td><td>'+esc([l.style,l.pack,l.spec].filter(Boolean).join(" · "))+'</td><td>'+esc(l.qty)+'</td><td>'+cash(l.unitPrice)+'</td><td>'+cash(Number.isFinite(l.unitPrice)&&Number.isFinite(l.qty)?l.unitPrice*l.qty:null)+'</td></tr>').join("")+'</tbody></table></div>'+
  (allow?'<div class="test-orders-columns"><section class="test-orders-card"><h4>调整折扣（仅本测试单）</h4><form id="testOrderDiscount"><label>额外折扣 %<input id="testOrderPercent" type="number" min="0" max="100" step="0.01" required value="'+esc(o.adminDiscountPercent||0)+'"></label><small class="test-orders-muted">按原订单商品优惠后金额计算，不调整运费；舍入至分，不修改提交价格。</small><b id="testOrderDuePreview"></b><button class="primary" type="submit">保存折扣</button></form></section><section class="test-orders-card"><h4>确认模拟收款</h4><form id="testOrderPayment"><label>付款方式<select id="testOrderMethod"><option value="emt">EMT</option><option value="cash">现金</option><option value="other">其他方式</option></select></label><label id="testOrderPlatformRow" hidden>平台<select id="testOrderPlatform"><option value="Xiaohongshu">小红书</option><option value="Idle Fish">闲鱼</option><option value="Facebook">Facebook</option><option value="other">其他</option></select></label><label>实收金额（CAD）<input id="testOrderReceived" type="number" min="0" step="0.01" required value="'+esc(Number.isFinite(o.due)?o.due.toFixed(2):"")+'"></label><button class="primary" type="submit">确认模拟收款</button></form></section></div>':'')+
  '<div class="test-orders-buttons">'+(actions.includes("cancel")?'<button id="testOrderCancel" type="button" class="test-orders-danger">取消未付款测试单</button>':'')+actions.filter(a=>["SHIPPED","READY_FOR_PICKUP","COMPLETED"].includes(a)).map(a=>'<button data-fulfill="'+a+'" type="button" class="primary">'+({SHIPPED:"模拟发货",READY_FOR_PICKUP:"模拟备好自提",COMPLETED:"模拟完成"}[a])+'</button>').join("")+'</div></section>';
  if(allow){
   const percent=$("testOrderPercent"),preview=$("testOrderDuePreview"),update=()=>{const raw=percent.value.trim(),n=raw===""?null:estimateTestDue(o,Number(raw));preview.textContent="预计应付："+cash(n)};percent.oninput=update;update();
   $("testOrderDiscount").onsubmit=e=>{e.preventDefault();const n=Number(percent.value);if(percent.value.trim()===""||estimateTestDue(o,n)==null)return message("请输入 0–100 的有效百分比。",true);void mutate(o,{action:"discount",percent:n})};
   const method=$("testOrderMethod"),platform=$("testOrderPlatformRow");method.value=["emt","cash"].includes(o.paymentPreferred)?o.paymentPreferred:"emt";const paymentType=()=>{platform.hidden=method.value!=="other"};method.onchange=paymentType;paymentType();
   $("testOrderPayment").onsubmit=e=>{e.preventDefault();const raw=$("testOrderReceived").value.trim(),received=Number(raw);if(!raw||!Number.isFinite(received)||received<0)return message("请输入有效实收金额。",true);if(!confirm("确认仅模拟收款 "+cash(received)+"？不会实际收款。"))return;void mutate(o,{action:"payment",method:method.value,platform:method.value==="other"?$("testOrderPlatform").value:"",received})};
  }
  if(actions.includes("cancel"))$("testOrderCancel").onclick=()=>{if(confirm("确定取消此未付款测试单？"))void mutate(o,{action:"cancel"})};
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
