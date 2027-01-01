// Private preorder records. No inventory, order fulfillment, payment collection, or outbound messages.
const endpoint="/api/admin/preorders";
const stages=Object.freeze({PLANNED:"计划采购",ORDERED:"已订购",IN_TRANSIT:"运输中",ARRIVED:"已到货",READY:"待交付",COMPLETED:"已完成",CANCELLED:"已取消"});
const payment=Object.freeze({UNKNOWN:"未确认",UNPAID:"未付款",PARTIAL:"部分付款",PAID:"已付款"});
const escape=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const own=(o,k)=>Object.hasOwn(o,k);
const blankLine=()=>({name:"",sku:"",spec:"",qty:null,unitPrice:null});
const newRecord=()=>({customerName:"",orderDate:null,lines:[blankLine()],currency:"CAD",etaDate:null,reminderDate:null,paymentStatus:"UNKNOWN",paidAmount:null,status:"PLANNED",notes:""});
const validNumber=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const validQty=v=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const clean=v=>String(v??"").trim();
const displayRef=o=>clean(o?.reference||o?.ref||o?.id);
const money=(v,c)=>validNumber(v)?(c?c+" ":"")+v.toFixed(2):"未填写";
export function preorderTotal(o){
 const l=o?.lines;if(!Array.isArray(l)||!l.length||!l.every(x=>validQty(x.qty)&&validNumber(x.unitPrice)))return null;
 const cents=l.reduce((sum,x)=>sum+Math.round(x.qty*x.unitPrice*100),0);
 return Number.isSafeInteger(cents)?cents/100:null;
}
const parseDate=v=>{const s=clean(v);if(!s)return null;if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s+"T00:00:00Z"))||new Date(s+"T00:00:00Z").toISOString().slice(0,10)!==s)throw Error("请输入有效日期。");return s};
const parseNumber=(value,{quantity=false}={})=>{
 const s=clean(value);if(!s)return null;if(!(quantity?/^\d+(?:\.\d+)?$/:/^\d+(?:\.\d{1,2})?$/).test(s))throw Error(quantity?"数量须为大于 0 的数字。":"金额须为非负数字，最多两位小数。");
 const n=Number(s);if(quantity?!validQty(n):!validNumber(n)||!Number.isSafeInteger(Math.round(n*100)))throw Error(quantity?"数量须为大于 0 的数字。":"金额无效。");return n;
};
export function validatePreorder(input){
 const customerName=clean(input.customerName);if(!customerName)throw Error("请填写客户姓名或客户代称。");
 const currency=clean(input.currency).toUpperCase();if(currency&&!/^[A-Z]{3}$/.test(currency))throw Error("币种须为三位字母，例如 CAD。");
 if(!own(stages,input.status)||!own(payment,input.paymentStatus))throw Error("请选择有效的预订及付款状态。");
 const lines=(input.lines||[]).map(l=>({name:clean(l.name),sku:clean(l.sku),spec:clean(l.spec),qty:parseNumber(l.qty,{quantity:true}),unitPrice:parseNumber(l.unitPrice)}));
 if(lines.length===0||lines.some(l=>!l.name))throw Error("请为每项商品填写名称；没有内容的行请移除。");
 const paidAmount=parseNumber(input.paidAmount);
 return {customerName,orderDate:parseDate(input.orderDate),lines,currency:currency||"",etaDate:parseDate(input.etaDate),reminderDate:parseDate(input.reminderDate),paymentStatus:input.paymentStatus,paidAmount,status:input.status,notes:clean(input.notes)};
}
// Only the explicit allowlist is copied into a customer receipt. It is generated locally.
export function preorderReceiptData(record,includeName=false){
 const total=preorderTotal(record);
 return {ref:displayRef(record),name:includeName?clean(record.customerName):"",orderDate:record.orderDate||null,etaDate:record.etaDate||null,currency:clean(record.currency),status:stages[record.status]||"",
  lines:(record.lines||[]).map(l=>({name:clean(l.name),spec:clean(l.spec),qty:validQty(l.qty)?l.qty:null,unitPrice:validNumber(l.unitPrice)?l.unitPrice:null})),total,
  paymentStatus:payment[record.paymentStatus]||"",paidAmount:validNumber(record.paidAmount)&&["PARTIAL","PAID"].includes(record.paymentStatus)?record.paidAmount:null};
}
const safeFile=v=>String(v||"preorder").replace(/[^a-zA-Z0-9_-]/g,"-").slice(0,64);
const css=`
.preorders-title{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.preorders-title h2{margin:0}
.preorders-note{border:1px solid #c9ded7;background:#f5fbf8;color:#326450;border-radius:9px;padding:9px 12px;margin:8px 0;font-size:12px}
.preorders-bar,.preorders-buttons{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0}.preorders-bar input{flex:1;min-width:140px}
.preorders-card{border:1px solid #e4d8e9;background:#fffdfd;border-radius:10px;padding:12px;margin:9px 0}
.preorders-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.preorders-card label{display:grid;font-size:12px;gap:4px;min-width:0}
.preorders-card input,.preorders-card select,.preorders-card textarea{box-sizing:border-box;width:100%;min-width:0}.preorders-card textarea{min-height:70px;resize:vertical}
.preorders-lines{display:grid;gap:8px;margin:8px 0}.preorder-line{display:grid;grid-template-columns:2fr 1fr 1.5fr .55fr .75fr auto;gap:6px;align-items:end;padding:8px;border:1px solid #ece2ef;border-radius:8px}
.preorder-line button{white-space:nowrap}.preorders-scroll{overflow-x:auto}.preorders-table{border-collapse:collapse;width:100%;font-size:12px;text-align:left}.preorders-table th,.preorders-table td{padding:6px 7px;border-bottom:1px solid #e9deec;white-space:nowrap}.preorders-table td:first-child{white-space:normal;overflow-wrap:anywhere}.preorders-table .current{background:#f4eff8}
.preorders-msg{min-height:18px;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}.preorders-error{color:#ad2035}.preorders-muted{font-size:11px;color:#6d6071}.preorders-preview canvas{display:block;max-width:100%;height:auto;border:1px solid #dfd7e4;border-radius:8px;margin:8px 0}.preorders-preview label{display:flex;gap:6px;align-items:center}.preorders-preview input[type=checkbox]{width:auto!important}
@media(max-width:780px){.preorders-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.preorder-line{grid-template-columns:repeat(2,minmax(0,1fr))}.preorders-table td,.preorders-table th{padding:5px}}
`;
function receiptCanvas(record,includeName){
 const data=preorderReceiptData(record,includeName),canvas=document.createElement("canvas");let ctx=canvas.getContext("2d");
 if(!ctx)throw Error("此浏览器无法生成图片。");
 const width=960,pad=60,inner=width-pad*2;
 const titleFont="bold 38px Arial, 'Noto Sans SC', sans-serif",headingFont="bold 26px Arial, 'Noto Sans SC', sans-serif",bodyFont="25px Arial, 'Noto Sans SC', sans-serif",smallFont="21px Arial, 'Noto Sans SC', sans-serif";
 const rows=[];
 function row(text,font=bodyFont,color="#45354f",gap=13){
  ctx.font=font;const parts=[];let line="";
  for(const char of String(text??"")){if(char==="\n"){parts.push(line);line="";continue}if(line&&ctx.measureText(line+char).width>inner){parts.push(line);line=char}else line+=char}
  if(line||!parts.length)parts.push(line);const height=Number(font.match(/\d+px/)?.[0]?.slice(0,-2)||25)+9;
  for(const part of parts)rows.push({text:part,font,color,height});
  rows.push({text:"",font,color,height:gap});
 }
 row("Rita’s Journaling Nook",titleFont,"#614573",8);row("PREORDER RECORD  ·  预订记录",headingFont,"#466b5d",23);
 row("预订编号  /  "+data.ref,bodyFont);
 if(data.name)row("客户  /  "+data.name);
 if(data.orderDate)row("预订日期  /  "+data.orderDate);
 if(data.status)row("进度  /  "+data.status);
 if(data.etaDate)row("预计到货（非保证日期） / "+data.etaDate);
 row("商品明细  /  ITEMS",headingFont,"#466b5d",10);
 data.lines.forEach((l,i)=>{row((i+1)+". "+l.name,headingFont,"#45354f",3);if(l.spec)row(l.spec,smallFont,"#6d6071",3);const facts=[];if(l.qty!==null)facts.push("数量 "+l.qty);if(l.unitPrice!==null)facts.push("单价 "+money(l.unitPrice,data.currency)+(data.currency?"":"（币种未记录）"));if(facts.length)row(facts.join("  ·  "),bodyFont,"#45354f",14)});
 if(data.total!==null&&data.currency)row("商品合计（不含未列费用）  /  "+money(data.total,data.currency),headingFont,"#466b5d",10);
 if(data.paymentStatus)row("付款记录  /  "+data.paymentStatus);
 if(data.paidAmount!==null&&data.currency)row("记录已收  /  "+money(data.paidAmount,data.currency));
 row("仅为当前预订记录；预计到货日期可能调整。",smallFont,"#6d6071");
 const height=pad*2+rows.reduce((a,r)=>a+r.height,0)+16;
 if(height>16000)throw Error("明细过长，请拆分后再生成图片。");
 canvas.width=width;canvas.height=height;ctx=canvas.getContext("2d");
 ctx.fillStyle="#fdfbff";ctx.fillRect(0,0,width,height);ctx.fillStyle="#d8c7e4";ctx.fillRect(0,0,width,13);ctx.fillStyle="#c6e0d3";ctx.fillRect(0,height-13,width,13);
 let y=pad;ctx.textBaseline="top";for(const r of rows){ctx.font=r.font;ctx.fillStyle=r.color;if(r.text)ctx.fillText(r.text,pad,y);y+=r.height}
 return canvas;
}
function options(map,current){return Object.entries(map).map(([k,v])=>'<option value="'+escape(k)+'"'+(k===current?' selected':'')+'>'+escape(v)+'</option>').join("")}
const orderFields=["customerName","orderDate","currency","etaDate","reminderDate","paymentStatus","paidAmount","status","notes"];
export async function mountPreorders(root){
 let records=[],selected=null,saved=null,draft=newRecord(),dirty=false,busy=false,requestId=null,query="",filter="";
 root.innerHTML='<style>'+css+'</style><div class="preorders-title"><h2>预订管理</h2><span class="preorders-muted">仅管理员 · 独立记录</span></div><p class="preorders-note">记录客户预订、采购进度、预计到货、付款及提醒日期。不会生成网站订单、占用或扣减库存、收款或自动联系客户。图片请审核后自行发送。</p><div class="preorders-bar"><input id="preorderSearch" placeholder="搜索姓名 / 编号 / 商品"><select id="preorderFilter"><option value="">全部进度</option>'+options(stages,"")+'</select><button id="preorderNew" type="button">新增预订</button><button id="preorderRefresh" type="button">刷新</button><span id="preorderCount"></span></div><p class="preorders-msg" role="status" id="preorderMsg"></p><div class="preorders-scroll" id="preorderList"></div><section class="preorders-card" id="preorderEditor"></section><section class="preorders-card preorders-preview" id="preorderPreview" hidden></section>';
 const $=id=>root.querySelector("#"+id),msg=(m,error=false)=>{const e=$("preorderMsg");e.textContent=m;e.classList.toggle("preorders-error",error)};
 const api=async(method="GET",body)=>{const r=await fetch(endpoint,{method,credentials:"same-origin",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},...(body?{body:JSON.stringify(body)}:{})});let d;try{d=await r.json()}catch{throw Error("无法读取预订服务，请检查管理员登录。")}if(!r.ok||d?.ok===false){const e=Error(typeof d?.error==="string"?d.error:"请求失败 ("+r.status+")");e.status=r.status;throw e}return d};
 const lock=v=>{busy=v;root.querySelectorAll("button").forEach(b=>b.disabled=v)};
 const canLeave=()=>!dirty||confirm("尚有未保存的预订修改，确定放弃？");
 function list(){const q=query.toLowerCase().trim(),rows=records.filter(o=>(!filter||o.status===filter)&&(!q||[displayRef(o),o.customerName,...(o.lines||[]).flatMap(l=>[l.name,l.sku,l.spec])].some(x=>String(x??"").toLowerCase().includes(q))));$("preorderCount").textContent=rows.length+" / "+records.length+" 条";
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const date=Object.fromEntries(today.map(x=>[x.type,x.value]));const day=date.year+"-"+date.month+"-"+date.day;
 $("preorderList").innerHTML=rows.length?'<table class="preorders-table"><thead><tr><th>编号 / 客户</th><th>预订日期</th><th>进度 / 付款</th><th>预计到货</th><th>提醒日期</th><th>操作</th></tr></thead><tbody>'+rows.map(o=>'<tr class="'+(o.id===selected?"current":"")+'"><td><b>'+escape(displayRef(o))+'</b><br>'+escape(o.customerName)+'</td><td>'+escape(o.orderDate||"—")+'</td><td>'+escape(stages[o.status]||"—")+' · '+escape(payment[o.paymentStatus]||"—")+'</td><td>'+escape(o.etaDate||"—")+'</td><td>'+escape(o.reminderDate||"—")+(o.reminderDate&&o.reminderDate<=day&&!["COMPLETED","CANCELLED"].includes(o.status)?' <b class="preorders-error">待跟进</b>':'')+'</td><td><button type="button" data-preorder="'+escape(o.id)+'">编辑 / 查看</button></td></tr>').join("")+'</tbody></table>':'<p class="preorders-muted">没有符合条件的预订记录。</p>';
 $("preorderList").querySelectorAll("[data-preorder]").forEach(b=>b.onclick=()=>{if(!busy&&canLeave())open(records.find(o=>o.id===b.dataset.preorder))})}
 function open(record){selected=record?.id||null;saved=record||null;draft=record?{...record,lines:(record.lines||[]).map(l=>({...l}))}:newRecord();if(!draft.lines.length)draft.lines=[blankLine()];dirty=false;requestId=null;editor();list();$("preorderPreview").hidden=true}
 function takeDraft(){for(const k of orderFields){const e=$("preorder-"+k);if(e)draft[k]=e.value}
 draft.lines=[...$("preorderLines").querySelectorAll("[data-line]")].map(e=>Object.fromEntries(["name","sku","spec","qty","unitPrice"].map(k=>[k,e.querySelector('[data-field="'+k+'"]').value])))}
 function markDirty(){if(!dirty){dirty=true;$("preorderPreview").hidden=true}if(saved)$("preorderReceipt").disabled=true}
 function totalPreview(){try{const input={...draft,lines:draft.lines.map(l=>({...l,qty:parseNumber(l.qty,{quantity:true}),unitPrice:parseNumber(l.unitPrice)}))};const total=preorderTotal(input);$("preorderSum").textContent=total===null?"商品合计：数量或价格未填全":!clean(draft.currency)?"商品合计：币种未填写":"商品合计："+money(total,clean(draft.currency).toUpperCase())}catch{$("preorderSum").textContent="商品合计：请检查数量或金额"}}
 function paintLines(){$("preorderLines").innerHTML=draft.lines.map((l,i)=>'<div class="preorder-line" data-line="'+i+'"><label>商品名称 *<input data-field="name" required value="'+escape(l.name)+'"></label><label>SKU（可选）<input data-field="sku" value="'+escape(l.sku)+'"></label><label>规格（可选）<input data-field="spec" value="'+escape(l.spec)+'"></label><label>数量<input data-field="qty" type="number" min="0" step="any" value="'+escape(l.qty)+'" placeholder="—"></label><label>单价<input data-field="unitPrice" type="number" min="0" step="0.01" value="'+escape(l.unitPrice)+'" placeholder="—"></label><button type="button" data-remove="'+i+'">移除</button></div>').join("");
 $("preorderLines").querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{takeDraft();if(draft.lines.length<=1){msg("至少保留一项商品。",true);return}draft.lines.splice(Number(b.dataset.remove),1);markDirty();paintLines();totalPreview()})}
 function editor(){const d=draft,f=(k,label,type="text",extra="")=>'<label>'+label+'<input id="preorder-'+k+'" type="'+type+'" value="'+escape(d[k])+'" '+extra+'></label>';
 $("preorderEditor").innerHTML='<h3>'+escape(saved?displayRef(saved)+" · 编辑预订":"新增预订")+'</h3><form id="preorderForm"><div class="preorders-grid">'+f("customerName","客户姓名 / 代称 *","text","required maxlength=160")+f("orderDate","预订日期","date")+f("currency","币种（可选）","text","maxlength=3 placeholder=CAD")+f("etaDate","预计到货日期（估计）","date")+f("reminderDate","提醒日期","date")+'<label>采购与交付进度<select id="preorder-status">'+options(stages,d.status)+'</select></label><label>付款状态<select id="preorder-paymentStatus">'+options(payment,d.paymentStatus)+'</select></label>'+f("paidAmount","手工记录已收金额","number","min=0 step=0.01 placeholder=未填写")+'</div><h4>商品明细</h4><div class="preorders-lines" id="preorderLines"></div><button type="button" id="preorderAddLine">＋ 添加商品</button><p id="preorderSum" class="preorders-muted"></p><label>内部备注（不出现在客户图片中）<textarea id="preorder-notes">'+escape(d.notes)+'</textarea></label><div class="preorders-buttons"><button class="primary" id="preorderSave" type="submit">保存预订</button><button id="preorderReceipt" type="button"'+(!saved?" disabled":"")+'>生成客户图片</button>'+(saved&&saved.status!=="CANCELLED"?'<button type="button" id="preorderCancel">标记已取消</button>':'')+'</div></form>';
 paintLines();totalPreview();$("preorderForm").oninput=()=>{takeDraft();markDirty();totalPreview()};$("preorderForm").onchange=()=>{takeDraft();markDirty();totalPreview()};
 $("preorderAddLine").onclick=()=>{takeDraft();draft.lines.push(blankLine());markDirty();paintLines();totalPreview()};
 $("preorderForm").onsubmit=async e=>{e.preventDefault();if(busy)return;takeDraft();await persist()};
 $("preorderReceipt").onclick=()=>{if(saved&&!dirty)preview(saved)};
 if($("preorderCancel"))$("preorderCancel").onclick=()=>{if(!busy&&confirm("标记此预订为已取消？记录会保留，不会处理退款或库存。")){takeDraft();draft.status="CANCELLED";$("preorder-status").value="CANCELLED";markDirty();void persist()}};
 }
 function preview(o){
 const p=$("preorderPreview");p.hidden=false;p.innerHTML='<h4>客户可见图片预览</h4><label><input type="checkbox" id="preorderIncludeName"> 包含客户姓名（默认不包含）</label><p class="preorders-muted">图片只包含已经保存的预订信息；不包含内部备注、联系信息、提醒日期或内部成本。审核后可下载并自行发送。</p><div id="preorderCanvas"></div><button type="button" id="preorderDownload">下载 PNG</button>';
 let canvas;const draw=()=>{try{canvas=receiptCanvas(o,$("preorderIncludeName").checked);$("preorderCanvas").replaceChildren(canvas);$("preorderDownload").disabled=false}catch(e){canvas=null;$("preorderDownload").disabled=true;msg(e.message,true)}};draw();$("preorderIncludeName").onchange=draw;$("preorderDownload").onclick=()=>{if(!canvas)return;canvas.toBlob(blob=>{if(!blob){msg("图片生成失败。",true);return}const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="Preorder-"+safeFile(displayRef(o))+".png";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)},"image/png")};p.scrollIntoView({block:"nearest"});
 }
 async function persist(){let rec;try{rec=validatePreorder(draft)}catch(e){msg(e.message,true);return}lock(true);try{if(!selected)requestId=requestId||crypto.randomUUID();const d=selected?await api("PATCH",{id:selected,revision:saved.revision,changes:rec}):await api("POST",{requestId,record:rec});if(!d.record?.id)throw Error("保存未确认，请刷新核实。");const i=records.findIndex(o=>o.id===d.record.id);if(i<0)records.unshift(d.record);else records[i]=d.record;open(d.record);msg("预订已保存。")}catch(e){msg(e.message+(e.status===409?" 请刷新核实新版本；当前输入仍保留。":""),true)}finally{lock(false);if(!saved||dirty)$("preorderReceipt").disabled=true}}
 async function refresh(){if(busy||!canLeave())return;lock(true);try{const d=await api();if(!Array.isArray(d.records))throw Error("预订列表格式无效。");records=d.records.slice();open(records.find(o=>o.id===selected)||null);msg("已读取 "+records.length+" 条私有预订记录。")}catch(e){msg(e.message,true)}finally{lock(false);if(!saved||dirty)$("preorderReceipt").disabled=true}}
 $("preorderNew").onclick=()=>{if(!busy&&canLeave())open(null)};$("preorderRefresh").onclick=refresh;$("preorderSearch").oninput=e=>{query=e.target.value;list()};$("preorderFilter").onchange=e=>{filter=e.target.value;list()};
 editor();await refresh();
}
