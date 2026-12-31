// Admin-only inventory workspace. All writes require explicit local review.
import {autoPrice} from "./catalog-pricing.js";
import {skuSignature,parentSignature,splitPreview,customPreview,scanCode,currentOption} from "./inventory-core.js";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=v=>Number.isFinite(v)?"CAD "+v.toFixed(2):"待定";
const amount=v=>v===""||v==null?"未盘点":String(v);
const label=s=>s.id+" · "+(s.style||"默认款")+" / "+s.pack+" / "+s.spec;
const states={Active:"已上架",Draft:"待审核（草稿）",Hidden:"已下架／隐藏"};
const types={stock_receive:"入库",stock_reduce:"减库存",stock_count:"实物盘点",split_source:"拆分整件",split_target:"新增分装",custom_split_create:"自定义规格创建",sku_status:"上下架"};
export async function mountInventory(root,focusId=""){
 let state=null,busy=false,uncertain="",selected=focusId,queue=new Map(),choiceMode="add",splitSource="",splitTarget="",customSource="",filter="";
 const q=id=>root.querySelector("#"+id);
 root.innerHTML='<div class="note">库存按独立 SKU 记账。商品管理先审核规格和价格，点击「预检并同步当前商品 SKU」生成草稿，无需表格宏。库存与分装处理盘点、调整、拆分、自定义规格和 SKU 上下架。正式商城下单及扣库存尚未启用；这里的写入是实际表格库存，不是测试。</div><div class="row toolbar"><button id="invRefresh">刷新实际库存</button><span id="invState" role="status">读取中…</span></div><div id="invRecovery"></div><div id="invMain"></div>';
 const api=async(method="GET",body,path="")=>{
  const r=await fetch("/api/admin/inventory"+path,{method,credentials:"same-origin",cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
  const d=await r.json().catch(()=>({error:"无法读取库存接口；需要重新登录或检查部署"}));if(!r.ok)throw Error(d.error||"库存接口异常");return d;
 };
 const message=s=>{if(q("invState"))q("invState").textContent=s;};
 const lookup=id=>state?.skus.find(s=>s.id===id);
 const parent=s=>state?.products.find(p=>p.id===s.parent);
 const valid=s=>currentOption(s,state.products,state.skus);
 const stockList=(items,value,placeholder="选择独立 SKU")=>'<option value="">'+esc(placeholder)+'</option>'+items.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===value?"selected":"")+'>'+esc(label(s)+" · 库存 "+amount(s.stock))+'</option>').join("");
 const selectedHtml=s=>s?'<div class="inv-facts"><span><b>'+esc(s.name)+'</b><br>'+esc(label(s))+'</span><span>库存 <b>'+esc(amount(s.stock))+'</b></span><span>售价 <b>'+esc(money(s.price))+'</b></span><span>'+esc(states[s.status]||"状态未知")+' · '+esc(parent(s)?.status==="Active"?"主商品已启用":"主商品未启用")+'</span><span>'+esc(valid(s)?"当前规格":"未匹配当前 MAIN，请先审核同步")+'</span>'+(s.customSplitSourceId?'<span>自定义分装 · 源 '+esc(s.customSplitSourceId)+'</span>':'')+'</div>':'<p class="muted">请通过搜索、列表或扫码选择 SKU。</p>';
 function disabled(){return busy||!!uncertain||!state}
 function panel(title,body){return '<section class="panel"><h2>'+title+'</h2>'+body+'</section>'}
 function render(){
  if(!root.isConnected||!q("invMain"))return;
  if(!state){q("invMain").innerHTML='<p class="note">无法取得实时库存。禁止调整，刷新后再试。</p>';return;}
  const skus=state.skus, sel=lookup(selected),pending=state.products.filter(p=>/待|未同步|未确认/.test(p.syncCheck||"")).length;
  const whole=skus.filter(s=>!s.customSplitSourceId&&["整卷","整本","整盒","整包"].includes(s.pack)&&valid(s));
  const source=lookup(splitSource),targets=source?skus.filter(s=>s.parent===source.parent&&String(s.style||"").trim().replace(/^默认款$/,"")===String(source.style||"").trim().replace(/^默认款$/,"")&&s.pack==="分装"&&valid(s)&&(!s.customSplitSourceId||s.customSplitSourceId===source.id)):[];
  q("invMain").innerHTML=(pending?'<p class="note">'+pending+' 个主商品仍可能待规格同步。请先完成 <a href="#products" id="invProductLink">商品管理</a> 审核后使用「预检并同步当前商品 SKU」；未匹配的 SKU 不可上架或用作拆分。</p>':"")+
   panel("1 · 扫码 / 手工盘点与增减",'<p class="muted">连接蓝牙或 USB 扫码枪（键盘输入模式），光标放在扫码框，扫一次计 1 件。旧主商品二维码可能包含多个 SKU，请先选择具体款式和规格，绝不猜测。</p><form id="invScanForm" class="row"><input class="grow" id="invScan" autocomplete="off" placeholder="扫描二维码、SKU 编号或旧商品编号"><button type="submit">扫码识别／加入</button></form><div id="invScanChoices"></div><div class="fields inv-adjust-fields" style="margin-top:10px"><label>选择操作<select id="invMode"><option value="add" '+(choiceMode==="add"?"selected":"")+'>增加库存</option><option value="remove" '+(choiceMode==="remove"?"selected":"")+'>减少库存</option><option value="count" '+(choiceMode==="count"?"selected":"")+'>实际库存盘点（设为实物总数）</option></select></label><label>手工选择 SKU<select id="invSelect">'+stockList(skus,selected)+'</select></label><label>数量（每次扫码为 1）<input id="invManualQty" type="number" min="0" max="1000000" step="1" value="1"></label></div><div id="invSelected">'+selectedHtml(sel)+'</div><div class="actions"><button id="invQueueAdd">加入待确认记录</button><button id="invClear">清空未提交</button></div><div id="invQueue"></div><div class="actions"><button class="primary" id="invApply">审核并写入库存</button></div>')+
   panel("2 · 整件转换为分装",'<p class="muted">按已审核的整卷／本／盒／包数量计算。同系列同款式才可拆分；每个完整包装单独计算，不拼接不同卷余料。扣减整件可售库存，增加目标分装库存，有余料则单独写入库存流水。</p><div class="fields inv-split-fields"><label>源 · 完整包装 SKU<select id="invSplitSource">'+stockList(whole,splitSource)+'</select></label><label>目标 · 分装 SKU<select id="invSplitTarget">'+stockList(targets,splitTarget,source?"选择同款分装":"先选整件")+'</select></label><label>拆开整件数量<input id="invSplitCount" type="number" min="1" step="1" value="1"></label><label>实际产出份数（默认最大）<input id="invSplitOutput" type="number" min="1" step="1" placeholder="自动计算"></label></div><div id="invSplitPreview" class="inv-facts"></div><div class="actions"><button class="primary" id="invSplitApply">审核并执行转换</button></div>')+
   panel("3 · 新增自定义分装 SKU",'<p class="muted">同款式新增三级售卖规格（例如 50cm）。独立 ID、售价、库存及上架状态，保留原标准分装。仅创建草稿且库存为 0；之后在工具 2 拆分，或在工具 1 盘点才能有库存。</p><div class="fields inv-custom-fields"><label>基于完整包装 SKU<select id="invCustomSource">'+stockList(whole,customSource)+'</select></label><label>每份自定义数量<input id="invCustomQty" type="number" min="0.000001" step="any" value="50"></label><label>单位<select id="invCustomUnit">'+["cm","mm","m","枚","页","张","个","片","套","本","盒","包","pcs"].map(u=>'<option>'+u+'</option>').join("")+'</select></label><label>手动售价 CAD（留空按已核实采购价自动计算）<input id="invCustomPrice" type="number" min=".01" step=".01" placeholder="例如 1.8"></label></div><div id="invCustomPreview" class="inv-facts"></div><div class="actions"><button class="primary" id="invCustomApply">审核并创建草稿 SKU</button></div>')+
   panel("4 · 库存审核 / SKU 上下架",'<p class="muted">已上架要求当前规格、有效售价和实际库存已盘点；库存 0 可保留售罄状态。草稿与隐藏不表示已删除，不更改售价。主商品状态还需在商品管理核实。正式顾客下单尚未启用。</p><div class="row"><input id="invFilter" class="grow" value="'+esc(filter)+'" placeholder="搜索商品编号、款式、规格"><select id="invStatus" style="max-width:180px"><option value="">所有状态</option><option value="Draft">待审核</option><option value="Active">已上架</option><option value="Hidden">已下架</option><option value="unreviewed">库存未盘点</option></select></div><div class="scroll" id="invAudit"></div>')+
   panel("5 · 最近库存流水（最多 100 条）",'<p class="muted">拆分产生的剩余量只作为待处理余料记录，不计入整件或分装可售库存。库存记录编号可用于查证重复提交。</p><div class="scroll" id="invLogs"></div>');
  bind();drawQueue();drawAudit();drawLogs();refreshSplit(true);refreshCustom();
 }
 function drawQueue(){
  let html=queue.size?'<div class="scroll"><table><thead><tr><th>SKU</th><th>操作</th><th>当前 → 预计</th><th>数量</th><th></th></tr></thead><tbody>'+[...queue].map(([id,item])=>{
   const s=lookup(id),before=s?.stock,after=item.mode==="count"?item.quantity:item.mode==="add"?Number.isInteger(before)?before+item.quantity:"待盘点":Number.isInteger(before)?before-item.quantity:"待盘点";
   return '<tr><td>'+esc(id)+'</td><td>'+esc({add:"增加",remove:"减少",count:"盘点总数"}[item.mode])+'</td><td>'+esc(amount(before))+' → '+esc(after)+'</td><td><input type="number" min="'+(item.mode==="count"?0:1)+'" max="1000000" step="1" style="width:84px" data-queue-qty="'+esc(id)+'" value="'+item.quantity+'"></td><td><button data-queue-remove="'+esc(id)+'">删除</button></td></tr>';
  }).join("")+'</tbody></table></div>':'<p class="muted">尚未加入待确认记录。</p>';q("invQueue").innerHTML=html;
  q("invApply").disabled=disabled()||!queue.size;
  q("invQueue").onchange=e=>{const id=e.target.dataset.queueQty;if(!id)return;const v=e.target.valueAsNumber,item=queue.get(id);if(Number.isSafeInteger(v)&&v>=(item.mode==="count"?0:1)&&v<=1000000)item.quantity=v;else message("数量无效，请输入整数");drawQueue()};
  q("invQueue").onclick=e=>{const b=e.target.closest("[data-queue-remove]");if(b){queue.delete(b.dataset.queueRemove);drawQueue()}};
 }
 function drawAudit(){
  const status=q("invStatus")?.value||"",f=filter.toLowerCase(),items=state.skus.filter(s=>(!status||(status==="unreviewed"?!Number.isSafeInteger(s.stock):s.status===status))&&[s.id,s.name,s.style,s.spec,s.pack].join(" ").toLowerCase().includes(f));
  q("invAudit").innerHTML='<p class="muted">'+items.length+' 条 SKU</p><table><thead><tr><th>SKU / 款式 / 规格</th><th>实际库存</th><th>售价</th><th>状态</th><th>审核操作</th></tr></thead><tbody>'+items.map(s=>'<tr><td><b>'+esc(s.id)+'</b><br>'+esc((s.style||"默认款")+" · "+s.pack+" · "+s.spec)+(s.customSplitSourceId?'<br>自定义分装':'')+'</td><td>'+esc(amount(s.stock))+'</td><td>'+esc(money(s.price))+'</td><td>'+esc(states[s.status]||"未知")+'<br><small>'+esc(!valid(s)?"资料待同步":parent(s)?.status!=="Active"?"主商品未启用":s.stock===0?"售罄":"")+'</small></td><td><select data-status="'+esc(s.id)+'" '+(disabled()?"disabled":"")+'>'+["Draft","Active","Hidden"].map(v=>'<option value="'+v+'" '+(s.status===v?"selected":"")+'>'+esc(states[v])+'</option>').join("")+'</select><button data-pick="'+esc(s.id)+'">盘点</button></td></tr>').join("")+'</tbody></table>';
 }
 function drawLogs(){q("invLogs").innerHTML=state.recentLogs.length?'<table><thead><tr><th>时间 / 操作号</th><th>SKU</th><th>操作与库存</th><th>备注</th></tr></thead><tbody>'+state.recentLogs.map(r=>{const d=r.note?.details;return '<tr><td>'+esc(new Date(r.time).toLocaleString())+'<br><small>'+esc(r.eventId)+'</small></td><td>'+esc(r.skuId)+'</td><td>'+esc(types[r.type]||r.type)+' · '+esc(amount(r.before))+' → '+esc(amount(r.after))+'</td><td>'+esc(d?.leftover!=null&&r.type==="split_source"?"余料 "+d.leftover+" "+d.leftoverUnit+"（未计入库存）":r.type==="sku_status"?((states[d?.from]||d?.from)+" → "+(states[d?.to]||d?.to)):d?.spec||"")+'</td></tr>'}).join("")+'</tbody></table>':'<p class="muted">暂无库存工具流水。</p>';}
 function enqueue(id,n,scan=false){
  if(disabled()||!lookup(id)){message("请先选择有效 SKU");return}
  if(!Number.isSafeInteger(n)||n<(choiceMode==="count"?0:1)||n>1000000){message("数量必须是有效非负整数");return}
  const s=lookup(id),old=queue.get(id);
  if(old&&old.mode!==choiceMode){message("同一 SKU 已有不同操作，请先移除该记录或完成现有调整。");return}
  if(choiceMode!=="count"&&!Number.isSafeInteger(s.stock)){message("该 SKU 未盘点，请选实际库存盘点，空库存不等于零。");return}
  const quantity=old?(choiceMode==="count"&&!scan?n:old.quantity+n):n;
  if(quantity>1000000){message("数量过大");return}
  queue.set(id,{id,mode:choiceMode,quantity});selected=id;q("invSelect").value=id;q("invSelected").innerHTML=selectedHtml(s);drawQueue();message("已加入待审核数量，尚未写入："+id);
 }
 function parseScan(){
  const b=q("invScan"),matches=scanCode(b.value,state.skus);b.value="";
  if(!matches.length){message("未找到匹配 SKU 或商品编号");b.focus();return}
  if(matches.length===1){enqueue(matches[0].id,1,true);q("invScanChoices").innerHTML="";b.focus();return}
  q("invScanChoices").innerHTML='<div class="note">旧二维码对应 '+matches.length+' 个 SKU。请选择具体款式和分装规格：<div class="row"><select id="invCodeChoice">'+stockList(matches,"")+'</select><button id="invCodeAdd">确认加入 1 件</button></div></div>';
  q("invCodeAdd").onclick=()=>{const id=q("invCodeChoice").value;if(!id){message("请先选择具体 SKU");return}enqueue(id,1,true);q("invScanChoices").innerHTML="";b.focus()};
 }
 function refreshSplit(reset=false){
  const src=lookup(q("invSplitSource").value),target=lookup(q("invSplitTarget").value),n=q("invSplitCount").valueAsNumber,out=q("invSplitOutput");
  q("invSplitApply").disabled=true;
  try{if(!src||!target)throw Error("请选择源整件及目标分装");
   const amount=splitPreview(src,target,n,null);out.max=amount.max;if(reset||out.value==="")out.value=amount.max;
   const p=splitPreview(src,target,n,out.valueAsNumber);
   q("invSplitPreview").innerHTML='<span>整件库存 '+p.sourceBefore+' → <b>'+p.sourceAfter+'</b></span><span>分装库存 '+p.targetBefore+' → <b>'+p.targetAfter+'</b></span><span>每件最多 '+p.per+' 份 · 总计最多 '+p.max+'</span><span>余料 <b>'+p.leftover+' '+esc(p.leftoverUnit)+'</b>（不计入可售库存）</span>';
   q("invSplitApply").disabled=disabled();return {src,target,p};
  }catch(e){q("invSplitPreview").textContent=e.message;return null}
 }
 function refreshCustom(){
  const src=lookup(q("invCustomSource").value),quantity=q("invCustomQty").valueAsNumber,unit=q("invCustomUnit").value,input=q("invCustomPrice"),price=input.value===""?"":input.valueAsNumber;
  q("invCustomApply").disabled=true;
  try{if(!src)throw Error("请选择已审核整件");
   const p=customPreview(src,quantity,unit,price,state.skus);
   const estimate=price===""?autoPrice(p,"分装",state.pricingConfig):price;if(estimate===null)throw Error("当前定价公式无法计算，请填写手动价或核实采购价与定价配置");
   q("invCustomPreview").innerHTML='<span><b>'+esc(p.spec)+'</b> · 同款式新增三级规格</span><span>包装总量 '+esc(p.packTotal+" "+p.unit)+'</span><span>售价 '+esc(price===""?money(estimate)+"（自动）":money(price)+"（手动）")+'</span><span>初始库存 0 · 草稿</span>';
   q("invCustomApply").disabled=disabled();return {src,quantity,unit,price,estimate};
  }catch(e){q("invCustomPreview").textContent=e.message;return null;}
 }
 function expected(...ss){return Object.fromEntries(ss.map(s=>[s.id,skuSignature(s)]))}
 async function submit(body,review){
  if(disabled())return;if(body.kind!=="adjust"&&queue.size&&!confirm("还有未提交扫码／手工调整记录。执行另一项操作会清空这些记录，继续吗？"))return;
  if(!confirm(review+"\n\n确认执行实际表格库存操作？"))return;
  const opId=crypto.randomUUID();body={...body,operationId:opId};busy=true;message("提交中，请勿刷新…");for(const x of root.querySelectorAll("button,select,input"))x.disabled=true;
  try{const d=await api("POST",body);if(!d.ok||!d.receipt)throw Error("操作结果未确认");queue.clear();if(d.catalog){state=d.catalog}else state=await api();
   if(d.receipt.summary.kind==="custom"){selected=d.receipt.summary.id;splitSource=body.sourceId;splitTarget=selected}
   message(d.duplicate?"已找到原操作流水 · "+opId+"（未再次写入，已刷新最新库存）":"已写入并回读 · 操作 "+opId);busy=false;if(q("invRefresh"))q("invRefresh").disabled=false;render();
  }catch(e){busy=false;uncertain=opId;message("结果需核实："+e.message);if(!root.isConnected||!q("invRecovery"))return;q("invRecovery").innerHTML='<div class="note">操作编号 '+esc(opId)+' · 未确认时禁止重复写入。<button id="invCheck">查询流水并重新读取</button></div>';q("invCheck").onclick=check; q("invRefresh").disabled=true;}
 }
 async function check(){
  if(!uncertain||busy)return;busy=true;q("invCheck").disabled=true;
  try{const d=await api("GET",null,"?operation="+encodeURIComponent(uncertain));const fresh=await api();state=fresh;queue.clear();message(d.receipt?"已找到原流水，已刷新，勿重复操作。":"未查到该流水；请核对最新库存与表格后再操作。系统不会自动重试。");uncertain="";q("invRecovery").innerHTML="";q("invRefresh").disabled=false;busy=false;render();}
  catch(e){busy=false;message("仍无法核实："+e.message);q("invCheck").disabled=false;}
 }
 function bind(){
  const go=q("invProductLink");if(go)go.onclick=e=>{if(queue.size&&!confirm("有未提交库存记录，仍返回商品管理？"))e.preventDefault()};
  q("invScanForm").onsubmit=e=>{e.preventDefault();parseScan()};
  q("invMode").onchange=e=>choiceMode=e.target.value;
  q("invSelect").onchange=e=>{selected=e.target.value;q("invSelected").innerHTML=selectedHtml(lookup(selected))};
  q("invQueueAdd").onclick=()=>enqueue(q("invSelect").value,q("invManualQty").valueAsNumber);
  q("invClear").onclick=()=>{queue.clear();drawQueue();message("未提交内容已清空")};
  q("invApply").onclick=()=>{if(!queue.size)return;const items=[...queue.values()],ss=items.map(i=>lookup(i.id));if(ss.some(s=>!s))return message("SKU 不存在，请刷新");const rows=items.map((i,k)=>{const s=ss[k],a=i.mode==="count"?i.quantity:i.mode==="add"?s.stock+i.quantity:s.stock-i.quantity;return s.id+": "+amount(s.stock)+" → "+a});submit({kind:"adjust",items,expected:expected(...ss)},"库存调整：\n"+rows.join("\n"))};
  const updateTargets=()=>{splitSource=q("invSplitSource").value;const s=lookup(splitSource);splitTarget="";const items=s?state.skus.filter(x=>x.parent===s.parent&&String(x.style||"").trim().replace(/^默认款$/,"")===String(s.style||"").trim().replace(/^默认款$/,"")&&x.pack==="分装"&&valid(x)&&(!x.customSplitSourceId||x.customSplitSourceId===s.id)):[];q("invSplitTarget").innerHTML=stockList(items,"",s?"选择同款分装":"先选整件");refreshSplit(true)};
  q("invSplitSource").onchange=updateTargets;q("invSplitTarget").onchange=()=>{splitTarget=q("invSplitTarget").value;refreshSplit(true)};
  q("invSplitCount").oninput=()=>refreshSplit(true);q("invSplitOutput").oninput=()=>refreshSplit(false);
  q("invSplitApply").onclick=()=>{const x=refreshSplit();if(!x)return;const {src,target,p}=x;submit({kind:"convert",sourceId:src.id,targetId:target.id,sourceCount:p.sourceCount,outputCount:p.outputCount,expected:expected(src,target),parentExpected:parentSignature(parent(src))},src.id+" 整件 "+p.sourceBefore+" → "+p.sourceAfter+"\n"+target.id+" 分装 "+p.targetBefore+" → "+p.targetAfter+"\n余料 "+p.leftover+" "+p.leftoverUnit+"；不计入可售库存。")};
  q("invCustomSource").onchange=()=>{customSource=q("invCustomSource").value;const s=lookup(customSource);if(s&&[...q("invCustomUnit").options].some(o=>o.value===s.unit))q("invCustomUnit").value=s.unit;refreshCustom()};
  ["invCustomQty","invCustomUnit","invCustomPrice"].forEach(id=>q(id).oninput=refreshCustom);
  q("invCustomApply").onclick=()=>{const x=refreshCustom();if(!x)return;submit({kind:"custom",sourceId:x.src.id,quantity:x.quantity,unit:x.unit,priceOverride:x.price,expected:expected(x.src),parentExpected:parentSignature(parent(x.src))},x.src.id+" 新增 "+x.quantity+x.unit+" 分装；售价 "+(x.price===""?money(x.estimate)+"（自动）":money(x.price))+"；创建草稿库存 0，不扣整件。")};
  q("invFilter").oninput=e=>{filter=e.target.value;drawAudit()};q("invStatus").onchange=drawAudit;
  q("invAudit").onchange=e=>{const id=e.target.dataset.status;if(!id||disabled())return;const s=lookup(id),status=e.target.value;if(!s)return;const before=s.status;e.target.value=before;if(status===before)return;submit({kind:"status",id,status,expected:expected(s),parentExpected:parentSignature(parent(s))},id+"："+states[before]+" → "+states[status])};
  q("invAudit").onclick=e=>{const b=e.target.closest("[data-pick]");if(!b)return;selected=b.dataset.pick;choiceMode="count";q("invSelect").value=selected;q("invMode").value="count";q("invSelected").innerHTML=selectedHtml(lookup(selected));q("invScanForm").scrollIntoView({block:"center"});q("invManualQty").focus()};
  if(disabled())for(const b of root.querySelectorAll("#invMain button,#invMain input,#invMain select"))b.disabled=true;
 }
 async function refresh(){
  if(busy||uncertain)return;if(queue.size&&!confirm("刷新会清空未提交扫码数量，是否继续？"))return;
  busy=true;q("invRefresh").disabled=true;message("读取实时数据…");
  try{const d=await api();if(!Array.isArray(d.skus)||!Array.isArray(d.products)||!Array.isArray(d.recentLogs))throw Error("数据格式无效");state=d;queue.clear();message("实时库存 · "+new Date(d.date).toLocaleString())}
  catch(e){state=null;message("无法连接库存："+e.message)}
  finally{busy=false;if(root.isConnected&&q("invRefresh")){q("invRefresh").disabled=false;render()}}
 }
 q("invRefresh").onclick=refresh;await refresh();
}
