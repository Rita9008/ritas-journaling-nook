import {armScanSound,bindScanSound,scanCue,bindQrCamera} from "./scan-feedback.js?v=20270102-mobilepos1";
// Admin-only inventory workspace. All writes require explicit local review.
import {autoPrice} from "./catalog-pricing.js";
import {skuSignature,parentSignature,splitPreview,customPreview,scanCode,currentOption,listingActivationIssues,inventorySkuState,saleSpecification,seriesListingState,isPublicSku,stockPending,isOfflineOnlySku} from "./inventory-core.js?v=20270104-partial1";
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=v=>Number.isFinite(v)?"CAD "+v.toFixed(2):"待定";
const amount=v=>v===""||v==null?"未盘点":String(v);
const label=s=>s.id+" · "+(s.style||"默认款")+" / "+s.pack+" / "+s.spec;
const states={Active:"已上架",Draft:"待审核（草稿）",Hidden:"已下架／隐藏"};
export function inventoryStockInput(raw){
 const v=String(raw??"").trim();if(v==="")return {kind:"empty"};
 if(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)>1000000)return {kind:"invalid"};
 return {kind:"valid",value:String(Number(v))};
}
const types={stock_receive:"入库",stock_reduce:"减库存",stock_count:"实物盘点",split_source:"拆分整件",split_target:"新增分装",custom_split_create:"自定义规格创建",sku_status:"上下架"};
export async function mountInventory(root,focusId=""){
 let state=null,busy=false,uncertain="",selected=focusId,queue=new Map(),choiceMode="count",splitSource="",splitTarget="",customSource="",filter="",auditStatus="",reviewSelection=new Set(),explicitNonActive=new Set(),reviewEdits=new Map(),reviewNotes=new Map(),parentGroups=new Map(),productMap=new Map(),skuStates=new Map(),listingStates=new Map(),publicSkuIds=new Set(),lastAttempt=null,activeStock=null;
 const stockSessions=new WeakMap();
 const q=id=>root.querySelector("#"+id);
 root.innerHTML='<style>'+
 '.inv-top,.inv-batch-controls,.inv-review-bottom,.inv-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.inv-top{margin:0 0 4px;padding:0;align-items:center}.inv-top #invState{font-size:11px;line-height:1.25;max-width:100%;overflow-wrap:anywhere}.inv-top #invFilter{flex:1;min-width:130px;max-width:340px;height:31px;min-height:31px}.inv-top #invStatus{width:112px;min-width:92px;height:31px;min-height:31px}.inv-top #invState:empty,.inv-batch-controls #invBulkNotice:empty{display:none}.inv-batch-controls #invSelectedSummary{font-size:11px;white-space:nowrap}.inv-batch-controls .inv-toolbar-divider{width:1px;height:22px;background:#ddd2e7;margin:0 1px}.inv-toolbar-summary{font-size:11px;white-space:nowrap}.inv-batch-controls{margin:4px 0}.inv-batch-controls .grow{flex:1;min-width:145px}.inv-metrics{display:flex;flex-wrap:wrap;gap:5px 13px;font-size:12px;line-height:1.4;margin:0 0 7px}.inv-metrics span{white-space:nowrap}.inv-metrics b{font-size:13px}.inv-section-head{margin:0 0 6px!important;font-size:15px!important}.inv-panel{padding:5px 7px!important;margin:4px 0!important}.inv-help{display:block;font-size:11px;line-height:1.25;font-weight:400;opacity:.72;margin:2px 0 0}.inv-inline-note{font-size:12px;margin:4px 0;line-height:1.3}.inv-inline-warning{color:#804f19;font-size:12px;line-height:1.3;margin:4px 0}.admin-hide-hints .inv-help.admin-help,body.admin-hide-hints #invMain .admin-help{display:none!important}'+
 '#invMain button,#invMain input:not([type=checkbox]),#invMain select,.inv-top button{box-sizing:border-box;min-height:31px;height:31px;padding:4px 7px;font-size:12px;line-height:1.2;border-radius:6px;max-width:100%}#invMain input:not([type=checkbox]),#invMain select{width:100%}#invMain .inv-batch-controls input,#invMain .inv-batch-controls select{width:auto}#invMain .inv-batch-controls .grow{width:220px;max-width:100%}#invMain button,#invMain select{white-space:nowrap}#invMain button:disabled{opacity:.55}#invMain input[type=checkbox]{width:15px;height:15px;margin:0;vertical-align:middle}#invMain .inv-compact-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(148px,1fr));gap:5px 8px;margin:4px 0}#invMain .inv-compact-fields label{display:grid;gap:2px;min-width:0;align-content:start;font-size:12px;line-height:1.25;font-weight:500;margin:0}#invMain .inv-compact-fields label select,#invMain .inv-compact-fields label input{min-width:0}#invMain .inv-actions{margin:5px 0}#invMain .inv-actions button{margin:0}'+
 '#invAudit{max-height:max(240px,calc(100dvh - 155px));overflow:auto;border:1px solid #e6ddeb;border-radius:6px;margin-top:5px}.inv-batch-table,.inv-mini-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px;line-height:1.25}.inv-batch-table{min-width:675px}.inv-mini-table{min-width:490px}.inv-batch-table thead th,.inv-mini-table thead th{position:sticky;top:0;background:#fcfafe;z-index:2;text-align:left;white-space:nowrap;font-size:11px;padding:5px 6px}.inv-batch-table td,.inv-mini-table td{padding:4px 6px;vertical-align:middle;line-height:1.25}.inv-batch-table td:first-child,.inv-batch-table th:first-child{text-align:center}#inventoryWorkspace #invAudit .inv-batch-table [data-review-row] td{height:43px;padding:4px 5px;vertical-align:middle;min-width:0;overflow:hidden}#inventoryWorkspace #invAudit .inv-batch-table [data-review-stock]{display:block;width:100%!important;max-width:68px!important;min-width:0!important;height:27px!important;min-height:27px!important;padding:3px 4px!important;margin:0 auto!important;text-align:center;font-variant-numeric:tabular-nums;transition:none!important}#inventoryWorkspace #invAudit .inv-batch-table [data-review-status]{display:block;box-sizing:border-box;width:100%!important;max-width:80px!important;min-width:0!important;height:27px!important;min-height:27px!important;padding:3px 5px!important;margin:0 auto!important;font-size:12px!important;transition:none!important;overflow:hidden;text-overflow:ellipsis}#inventoryWorkspace #invAudit .inv-batch-table th:nth-child(3),#inventoryWorkspace #invAudit .inv-batch-table th:nth-child(4),#inventoryWorkspace #invAudit .inv-batch-table th:nth-child(5),#inventoryWorkspace #invAudit .inv-batch-table td:nth-child(3),#inventoryWorkspace #invAudit .inv-batch-table td:nth-child(4),#inventoryWorkspace #invAudit .inv-batch-table td:nth-child(5){text-align:center;white-space:nowrap}#inventoryWorkspace #invAudit .inv-batch-table [data-review-row]:not(.inv-dirty):hover{background:#fff!important}#inventoryWorkspace #invAudit .inv-batch-table .inv-dirty:hover{background:#fff7df!important}#inventoryWorkspace #invAudit .inv-batch-table .inv-main-row:hover{background:#f1edf6!important}#inventoryWorkspace #invAudit .inv-batch-table [data-review-stock]:focus,#inventoryWorkspace #invAudit .inv-batch-table [data-review-status]:focus{outline:1px solid #8f75b0!important;outline-offset:0!important;box-shadow:none!important}#inventoryWorkspace #invAudit .inv-batch-table td:nth-child(6){white-space:normal;overflow-wrap:anywhere;word-break:normal;text-align:left}.inv-main-row{background:#f1edf6;color:#4a355d}.inv-main-row td{font-weight:600;padding:5px 6px}.inv-main-title,.inv-ellipsis{display:block;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.inv-main-line{display:flex;align-items:center;gap:7px;min-width:0}.inv-main-line .inv-main-title{flex:1;min-width:0;white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}.inv-tag{white-space:nowrap;font-size:11px;flex:none}.inv-main-ref{display:block;font-size:11px;font-weight:400;opacity:.85;line-height:1.25}.inv-sku-id{display:block;font-weight:600;font-size:12px;max-width:100%;white-space:normal;overflow-wrap:anywhere;line-height:1.15}.inv-sku-spec{display:block;font-size:11px;max-width:100%;white-space:normal;overflow-wrap:anywhere;color:inherit;opacity:.85;line-height:1.2}.inv-stock-delta{font-size:10px;line-height:1.1;white-space:nowrap;text-align:center}.inv-stock-delta:empty{display:none!important}.inv-dirty{background:#fff7df}.inv-blocked{color:#a05b1a}.inv-review-note{display:block;font-size:11px;line-height:1.3;white-space:normal;overflow-wrap:anywhere;word-break:normal;max-width:100%;min-height:0}.inv-tools{padding:0!important;overflow:hidden;margin:6px 0!important}.inv-tools summary{padding:9px 10px;cursor:pointer;font-weight:650;font-size:13px;line-height:1.3}.inv-tools-body{padding:0 10px 9px}.inv-tools[open] summary{border-bottom:1px solid #eee7f2;margin-bottom:6px}.inv-facts{display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:5px 12px!important;padding:6px 8px!important;margin:5px 0!important;font-size:12px!important;line-height:1.3!important}.inv-facts span{margin:0!important;min-width:0}.inv-fact-name{flex:1 1 100%}.inv-review-bottom{position:sticky;bottom:0;padding:5px 0 2px;margin-top:3px;background:#fcfafe;border-top:1px solid #ddd2e7;z-index:3;font-size:12px}.inv-review-bottom #invReviewDiff{flex:1;min-width:130px}'+
 '@media(max-width:700px){.inv-panel{padding:5px!important}#invAudit{max-height:max(220px,calc(100dvh - 215px))}.inv-top #invFilter{max-width:none;flex:1 1 130px}.inv-top #invStatus{font-size:16px;height:36px;min-height:36px;max-width:116px}.inv-top #invFilter{font-size:16px;height:36px;min-height:36px}.inv-batch-controls .inv-toolbar-divider{display:none}.inv-metrics{gap:4px 9px;font-size:11px}.inv-batch-table{min-width:620px}.inv-batch-table td,.inv-batch-table th,.inv-mini-table td,.inv-mini-table th{padding:4px}#inventoryWorkspace #invAudit .inv-batch-table [data-review-stock],#inventoryWorkspace #invAudit .inv-batch-table [data-review-status]{font-size:16px!important}#invMain input:not([type=checkbox]),#invMain select{height:36px;min-height:36px;font-size:16px}#invMain button,.inv-top button{height:34px;min-height:34px;padding:4px 6px;font-size:12px}#invMain .inv-compact-fields{grid-template-columns:repeat(auto-fit,minmax(128px,1fr))}.inv-review-bottom{align-items:center;gap:4px}.inv-main-ref{font-size:10px}.inv-main-line .inv-main-title{max-width:370px}}'+
 '</style><div class="inv-top inv-batch-controls"><input id="invFilter" class="grow" autocomplete="off" placeholder="搜索商品 / SKU / 规格（如 001-019）" disabled><select id="invStatus" aria-label="库存状态筛选" disabled><option value="">全部状态</option><option value="Draft">草稿</option><option value="Active">已上架</option><option value="ready">可上架（未上架）</option><option value="Hidden">已下架</option><option value="offline">仅线下</option><option value="unreviewed">库存未盘点</option><option value="issues">待处理问题</option><option value="selected">仅选中</option><option value="changed">仅已改动</option></select><button id="invRefresh">刷新</button><span id="invState" role="status">读取中…</span></div><div id="invRecovery"></div><div id="invMain"></div>';
 const api=async(method="GET",body,path="")=>{
  const r=await fetch("/api/admin/inventory"+path,{method,credentials:"same-origin",cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
  const d=await r.json().catch(()=>({error:"无法读取库存接口；需要重新登录或检查部署"}));if(!r.ok)throw Object.assign(Error(d.error||"库存接口异常"),{status:r.status});return d;
 };
 const message=s=>{if(q("invState"))q("invState").textContent=s;};
 const lookup=id=>state?.skus.find(s=>s.id===id);
 const parent=s=>productMap.get(s.parent);
 const classification=s=>skuStates.get(s?.id)||"review";
 const offline=s=>!!s&&isOfflineOnlySku(s);
 const historical=s=>!offline(s)&&classification(s)==="history";
 const valid=s=>classification(s)==="current";
 const workingSkus=()=>state?.skus.filter(s=>!historical(s))||[];
 function indexState(){productMap=new Map(state.products.map(p=>[p.id,p]));parentGroups=new Map();for(const s of state.skus){if(!parentGroups.has(s.parent))parentGroups.set(s.parent,[]);parentGroups.get(s.parent).push(s);}skuStates=new Map();for(const s of state.skus)skuStates.set(s.id,inventorySkuState(s,parent(s)?[parent(s)]:[],parentGroups.get(s.parent)||[]));listingStates=new Map(state.products.map(p=>[p.id,seriesListingState(p,parentGroups.get(p.id)||[])]));publicSkuIds=new Set(state.skus.filter(s=>isPublicSku(s,parent(s)?[parent(s)]:[],parentGroups.get(s.parent)||[])).map(s=>s.id));for(const id of reviewSelection)if(historical(lookup(id)))reviewSelection.delete(id);if(historical(lookup(selected)))selected="";}
 const stockList=(items,value,placeholder="选择独立 SKU")=>'<option value="">'+esc(placeholder)+'</option>'+items.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===value?"selected":"")+'>'+esc(label(s)+" · 库存 "+amount(s.stock))+'</option>').join("");
 const activeLabel=s=>s.status==="Active"?(publicSkuIds.has(s.id)?"已上架":"待核实"):(desiredStatus(s)==="Active"?"待上架":"上架");
 const selectedHtml=s=>s?'<div class="inv-facts"><span class="inv-fact-name inv-ellipsis" title="'+esc(label(s))+'"><b>'+esc(label(s))+'</b></span><span>库存 <b>'+esc(amount(s.stock))+'</b></span><span>售价 <b>'+esc(money(s.price))+'</b></span><span>'+esc(offline(s)?"仅线下":s.status==="Active"?activeLabel(s):states[s.status]||"状态未知")+'</span><span class="'+(valid(s)?"":"inv-blocked")+'">'+esc(valid(s)?"当前规格":"规格待核实")+'</span>'+(s.customSplitSourceId?'<span>自定义 · 源 '+esc(s.customSplitSourceId)+'</span>':'')+'</div>':'';
 function disabled(){return busy||!!uncertain||!state}
 function panel(title,body){return '<section class="panel inv-panel">'+(title?'<h2 class="inv-section-head">'+title+'</h2>':"")+body+'</section>'}
 function tool(title,body){return '<details class="panel inv-tools"><summary>'+title+'</summary><div class="inv-tools-body">'+body+'</div></details>'}
 function render(){
  if(!root.isConnected||!q("invMain"))return;
  const previousAudit=q("invAudit"),previousTop=previousAudit?.scrollTop||0,previousLeft=previousAudit?.scrollLeft||0;
  if(!state){q("invFilter").disabled=q("invStatus").disabled=true;q("invMain").innerHTML='<p class="note">无法取得实时库存。禁止调整，刷新后再试。</p>';return;}
  const skus=workingSkus(),historyCount=state.skus.length-skus.length, sel=lookup(selected),pending=state.products.filter(p=>/待|未同步|未确认/.test(p.syncCheck||"")).length;
  const whole=skus.filter(s=>!s.customSplitSourceId&&["整卷","整本","整盒","整包"].includes(s.pack)&&valid(s));
  const source=lookup(splitSource),targets=source?skus.filter(s=>s.parent===source.parent&&String(s.style||"").trim().replace(/^默认款$/,"")===String(source.style||"").trim().replace(/^默认款$/,"")&&s.pack==="分装"&&valid(s)&&(!s.customSplitSourceId||s.customSplitSourceId===source.id)):[];
  const unknown=skus.filter(s=>stockPending(s)||!Number.isSafeInteger(s.stock)||s.stock<0).length,unpriced=skus.filter(s=>!Number.isFinite(s.price)||s.price<=0).length;
  const overview='<span class="inv-toolbar-summary">待盘点 '+unknown+' · 待价 '+unpriced+'</span>'+(pending?'<span class="inv-inline-warning">待同步 '+pending+' · <a href="#products" id="invProductLink">商品管理</a></span>':"");
  q("invMain").innerHTML=panel("",'<div class="inv-batch-controls"><button id="invSelectAll">全选</button><button id="invSelect20">前20</button><button id="invSelectClear">清除</button><span class="inv-toolbar-divider" aria-hidden="true"></span><button id="invBulkHidden">批量下架</button><button id="invBulkDraft">设为草稿</button><button id="invReviewSaveOnly">仅保存</button><button id="invReviewSaveTop" class="primary">保存并上架</button><span id="invSelectedSummary" role="status"></span>'+overview+'<span id="invBulkNotice" class="inv-inline-note" role="status"></span></div><div class="scroll" id="invAudit"></div><div class="inv-review-bottom" id="invReviewBottom" hidden><span id="invReviewDiff"></span><button id="invReviewSave">仅保存改动</button><button id="invReviewReset">撤销草稿</button></div>')+
   tool("历史 SKU · "+historyCount+" 条（只读核对，不参与上架）",'<p class="inv-inline-warning">历史记录仅供核对；不参与上架、扫码、盘点或拆分，库存不转移。</p><div class="scroll" id="invHistory"></div>')+
   tool("扫码 / 手工增减库存",'<form id="invScanForm" class="inv-batch-controls"><input class="grow" id="invScan" autocomplete="off" placeholder="扫描二维码 / SKU / 旧商品号"><button type="submit">扫码加入</button><button type="button" id="invSound">开启扫码音</button><button type="button" id="invCamera">相机扫码</button><small class="admin-help inv-help">扫码枪键盘模式，每扫1次计1件；相机同一码需移开后再扫。</small></form><div class="scan-camera-status"><video id="invCameraVideo" playsinline muted hidden></video><small id="invCameraStatus" role="status"></small></div><div id="invScanChoices"></div><div class="inv-compact-fields inv-adjust-fields"><label>选择操作<select id="invMode"><option value="add" '+(choiceMode==="add"?"selected":"")+'>增加库存</option><option value="remove" '+(choiceMode==="remove"?"selected":"")+'>减少库存</option><option value="count" '+(choiceMode==="count"?"selected":"")+'>实物盘点</option></select></label><label>手工选择 SKU<select id="invSelect">'+stockList(skus,selected)+'</select></label><label>数量<input id="invManualQty" type="number" min="0" max="1000000" step="1" value="0"></label></div><div id="invSelected">'+selectedHtml(sel)+'</div><div class="inv-actions"><button id="invQueueAdd">加入待确认记录</button><button id="invClear">清空未提交</button></div><div id="invQueue"></div><div class="inv-actions"><button class="primary" id="invApply">审核并写入库存</button></div>')+
   tool("整件转换为分装",'<div class="inv-compact-fields inv-split-fields"><label>完整包装 SKU<select id="invSplitSource">'+stockList(whole,splitSource)+'</select></label><label>目标分装 SKU<select id="invSplitTarget">'+stockList(targets,splitTarget,source?"选择同款分装":"先选整件")+'</select></label><label>拆开整件数<input id="invSplitCount" type="number" min="1" step="1" value="1"></label><label>产出份数<input id="invSplitOutput" type="number" min="1" step="1" placeholder="自动计算"><small class="admin-help inv-help">默认最大产出；可手改。</small></label></div><p class="inv-inline-warning">仅同款转换；每卷独立计算，余料不计入可售库存。</p><div id="invSplitPreview" class="inv-facts"></div><div class="inv-actions"><button class="primary" id="invSplitApply">审核并执行转换</button></div>')+
   tool("新增自定义分装 SKU",'<div class="inv-compact-fields inv-custom-fields"><label>完整包装 SKU<select id="invCustomSource">'+stockList(whole,customSource)+'</select></label><label>每份数量<input id="invCustomQty" type="number" min="0.000001" step="any" value="50"></label><label>单位<select id="invCustomUnit">'+["cm","mm","m","枚","页","张","个","片","套","本","盒","包","pcs"].map(u=>'<option>'+u+'</option>').join("")+'</select></label><label>售价 CAD<input id="invCustomPrice" type="number" min=".01" step=".01" placeholder="留空自动价"><small class="admin-help inv-help">已核实采购价自动计算。</small></label></div><p class="inv-inline-warning">新增独立草稿 SKU，库存 0，不影响标准规格。</p><div id="invCustomPreview" class="inv-facts"></div><div class="inv-actions"><button class="primary" id="invCustomApply">审核并创建草稿 SKU</button></div>')+
   tool("最近库存流水（最多 100 条）",'<small class="admin-help inv-help">流水编号可用于查证重复提交。</small><div class="scroll" id="invLogs"></div>');
  q("invFilter").value=filter;q("invStatus").value=auditStatus;q("invFilter").disabled=q("invStatus").disabled=disabled();bind();drawQueue();drawAudit();drawLogs();refreshSplit(true);refreshCustom();if(previousAudit){q("invAudit").scrollTop=previousTop;q("invAudit").scrollLeft=previousLeft;}
 }
 function drawQueue(){
  let html=queue.size?'<div class="scroll"><table class="inv-mini-table"><thead><tr><th>SKU</th><th>操作</th><th>当前 → 预计</th><th>数量</th><th></th></tr></thead><tbody>'+[...queue].map(([id,item])=>{
   const s=lookup(id),before=s?.stock,after=item.mode==="count"?item.quantity:item.mode==="add"?Number.isInteger(before)?before+item.quantity:"待盘点":Number.isInteger(before)?before-item.quantity:"待盘点";
   return '<tr><td><span class="inv-ellipsis" title="'+esc(id)+'">'+esc(id)+'</span></td><td>'+esc({add:"增加",remove:"减少",count:"盘点总数"}[item.mode])+'</td><td>'+esc(amount(before))+' → '+esc(after)+'</td><td><input type="number" min="'+(item.mode==="count"?0:1)+'" max="1000000" step="1" style="width:84px" data-queue-qty="'+esc(id)+'" value="'+item.quantity+'"></td><td><button data-queue-remove="'+esc(id)+'">删除</button></td></tr>';
  }).join("")+'</tbody></table></div>':'<small class="admin-help inv-help">暂无待确认记录。</small>';q("invQueue").innerHTML=html;
  q("invApply").disabled=disabled()||!queue.size;
  q("invQueue").onchange=e=>{const id=e.target.dataset.queueQty;if(!id)return;const v=e.target.valueAsNumber,item=queue.get(id);if(Number.isSafeInteger(v)&&v>=(item.mode==="count"?0:1)&&v<=1000000)item.quantity=v;else message("数量无效，请输入整数");drawQueue()};
  q("invQueue").onclick=e=>{const b=e.target.closest("[data-queue-remove]");if(b){queue.delete(b.dataset.queueRemove);drawQueue()}};
 }
 function groupsShown(){
  const f=filter.trim().toLowerCase(),range=f.match(/^(?:(.+?)_)?(\d+)\s*[-–—~至]\s*(\d+)$/);
  const queryMatch=(s,p)=>{if(range){const id=String(p?.id||s.parent||"").toLowerCase().match(/^(.*)_(\d+)$/);if(!id||range[1]&&id[1]!==range[1])return false;const n=Number(id[2]),lo=Math.min(Number(range[2]),Number(range[3])),hi=Math.max(Number(range[2]),Number(range[3]));return n>=lo&&n<=hi;}return [p?.id,p?.name,s.id,s.name,s.style,s.spec,s.pack].join(" ").toLowerCase().includes(f);};
  const match=(s,p)=> (!auditStatus||(auditStatus==="unreviewed"?(stockPending(s)||!Number.isSafeInteger(s.stock)||s.stock<0):auditStatus==="issues"?(stockPending(s)||readiness(s).length>0):auditStatus==="selected"?reviewSelection.has(s.id):auditStatus==="changed"?reviewEdits.has(s.id):auditStatus==="offline"?offline(s):auditStatus==="ready"?!offline(s)&&!publicSkuIds.has(s.id)&&!readiness(s).length:!offline(s)&&s.status===auditStatus))&&queryMatch(s,p);
  const out=[];
  for(const p of state.products){
   const full=parentGroups.get(p.id)||[],all=full.filter(s=>!historical(s)),items=all.filter(s=>match(s,p));
   if(items.length||(!all.length&&(!auditStatus||auditStatus==="unreviewed")&&[p.id,p.name].join(" ").toLowerCase().includes(f)))out.push({id:p.id,p,items,historyCount:full.length-all.length});
  }
  // Rows with no parent are historical; they appear only in the separate history view.
  return out;
 }
 function proposed(s){const e=reviewEdits.get(s.id)||{};if(!Object.hasOwn(e,"stockRaw"))return s.stock;const result=inventoryStockInput(e.stockRaw);return result.kind==="valid"?Number(result.value):null}
 function shownStock(s){const e=reviewEdits.get(s.id)||{};return String(Object.hasOwn(e,"stockRaw")?e.stockRaw:s.stock??"")}
 function beginStockEdit(el,clear=true){
  const s=lookup(el?.dataset?.reviewStock);if(!s||disabled())return null;
  if(activeStock&&activeStock!==el)finishStockEdit(activeStock);
  let session=stockSessions.get(el);if(session)return session;
  const e=reviewEdits.get(s.id);
  session={id:s.id,start:shownStock(s),edit:e?{...e}:null,selected:reviewSelection.has(s.id),note:reviewNotes.get(s.id),hadNote:reviewNotes.has(s.id),placeholder:el.placeholder||"",mutated:false};
  stockSessions.set(el,session);activeStock=el;
  if(clear){el.value="";el.placeholder="";}
  return session;
 }
 function restoreStockSession(session){
  if(!session.mutated)return false;
  if(session.edit)reviewEdits.set(session.id,{...session.edit});else reviewEdits.delete(session.id);
  if(session.selected)reviewSelection.add(session.id);else reviewSelection.delete(session.id);
  if(session.hadNote)reviewNotes.set(session.id,session.note);else reviewNotes.delete(session.id);
  session.mutated=false;return true;
 }
 function updateStockEdit(el){
  const session=stockSessions.get(el)||beginStockEdit(el,false);if(!session)return;
  const s=lookup(session.id);if(!s)return;
  const parsed=inventoryStockInput(el.value);
  let changed=false;
  if(parsed.kind==="valid"){
   const previous=shownStock(s),wasSelected=reviewSelection.has(s.id);
   // Typing the same stock number is an intentional count, not an accidental focus.
   // Select it for one-step publishing even though the numeric cell needs no write.
   const restored=parsed.value===session.start?restoreStockSession(session):false;
   if(parsed.value!==session.start||stockPending(s))cleanEdit(s,"stockRaw",parsed.value);
   reviewSelection.add(s.id);reviewNotes.delete(s.id);session.mutated=true;changed=previous!==parsed.value||!wasSelected||restored||stockPending(s);
  }else changed=restoreStockSession(session);
  if(changed){repaint(s,el.closest?.("[data-review-row]"));reviewSummary();}
 }
 function finishStockEdit(el,cancel=false){
  const session=stockSessions.get(el);if(!session)return;
  const s=lookup(session.id),parsed=inventoryStockInput(el.value);
  if(cancel||parsed.kind!=="valid"){const changed=restoreStockSession(session);el.value=session.start;if(changed&&s){repaint(s,el.closest?.("[data-review-row]"));reviewSummary();}if(!cancel&&parsed.kind==="invalid")message("库存须为 0–1,000,000 的整数，原值已保留。");}
  else {updateStockEdit(el);el.value=shownStock(s);}
  el.placeholder=session.placeholder;stockSessions.delete(el);if(activeStock===el)activeStock=null;
 }
 function desiredStatus(s){return offline(s)?"Hidden":reviewEdits.get(s.id)?.status??s.status}
 function readiness(s){const p=proposed(s);if(reviewEdits.get(s.id)&&Object.hasOwn(reviewEdits.get(s.id),"stockRaw")&&p===null)return ["库存请输入 0 或正整数"];return listingActivationIssues(s,parent(s)?[parent(s)]:[],parentGroups.get(s.parent)||[],p)}
 function defaultZero(s){return !Object.hasOwn(reviewEdits.get(s.id)||{},"stockRaw")&&(s.stock===""||s.stock==null)}
 function cleanEdit(s,key,value){
  const e=reviewEdits.get(s.id)||{base:skuSignature(s)};if(key==="stockRaw"){if((s.stock===""||s.stock==null)&&value===""||String(s.stock)===value&&!stockPending(s))delete e.stockRaw;else e.stockRaw=value;}
  if(key==="status"){if(offline(s))delete e.status;else if(s.status===value&&!["Hidden","Draft"].includes(value)&&!(value==="Active"&&(parent(s)?.status==="Pending"||defaultZero(s))))delete e.status;else e.status=value;}
  if(!Object.hasOwn(e,"stockRaw")&&!Object.hasOwn(e,"status"))reviewEdits.delete(s.id);else reviewEdits.set(s.id,e);
 }
 function rowMeta(s){const e=reviewEdits.get(s.id),x=proposed(s),ready=readiness(s),status=desiredStatus(s),out=[];
  if(e?.base&&e.base!==skuSignature(s))out.push("原记录已变化，撤销该草稿并重新填");
  if(e&&Object.hasOwn(e,"stockRaw")&&x===null)out.push("库存请输入 0 或正整数");
  if(offline(s)){out.push("仅线下 · 永不在商城上架");if(stockPending(s)&&!Object.hasOwn(e||{},"stockRaw"))out.push("未盘点");else if(x===0)out.push("库存0");}else if(ready.length)out.push(...ready);else if(x===0)out.push(stockPending(s)&&!Object.hasOwn(e||{},"stockRaw")?"系统预设0 · 未盘点":"库存0 · 售罄");else if(defaultZero(s))out.push("上架时默认0 · 售罄（未盘点）");
  const sale=saleSpecification(s,parent(s)?[parent(s)]:[],parentGroups.get(s.parent)||[]);if(sale?.source==="quantity")out.push("尺寸另待核实");
  if(reviewNotes.has(s.id))out.push(reviewNotes.get(s.id));
  return {text:[...new Set(out)].join(" · "),dirty:!!e,invalid:!!(e?.base&&e.base!==skuSignature(s)||e&&Object.hasOwn(e,"stockRaw")&&x===null),status};
 }
 function changedItems({publish=false}={}){
  const items=[],invalid=[],blocked=[],desc=[],ss=[],parentExpected={},counts={stock:0,active:0,hidden:0,draft:0};
  for(const id of reviewSelection){const s=lookup(id),e=reviewEdits.get(id)||{};if(!s||historical(s))continue;
   const p=proposed(s),meta=rowMeta(s),stockEdited=Object.hasOwn(e,"stockRaw")&&(p!==s.stock||stockPending(s)),manualHidden=String(s.notes??"").includes("[RJN_MANUAL_HIDDEN]"),sessionHidden=explicitNonActive.has(id)||["Hidden","Draft"].includes(e.status);
   if(meta.invalid){invalid.push(id+"："+meta.text);continue}
   let status=offline(s)?undefined:e.status;
   if(!offline(s)&&sessionHidden&&!status&&["Hidden","Draft"].includes(s.status))status=s.status;
   const shouldPublish=!offline(s)&&!sessionHidden&&(publish||stockEdited&&p>0&&!manualHidden)&&(desiredStatus(s)!=="Active"||parent(s)?.status==="Pending"||defaultZero(s));
   if(shouldPublish||status==="Active"){const issues=readiness(s);if(issues.length){blocked.push(id+"："+issues.join("、"));status=undefined;}else status="Active";}
   const item={id};
   if(stockEdited){item.stock=p;counts.stock++;}
   if(status&&(status!==s.status||status==="Active"&&(parent(s)?.status==="Pending"||defaultZero(s))||["Hidden","Draft"].includes(status)&&sessionHidden)){item.status=status;counts[status.toLowerCase()]++;if(status==="Active"&&defaultZero(s))counts.stock++;}
   if(Object.keys(item).length>1){const par=parent(s);if(par)parentExpected[s.parent]=parentSignature(par);items.push(item);ss.push(s);desc.push(id+"："+(Object.hasOwn(item,"stock")?"库存 "+amount(s.stock)+" → "+item.stock:item.status==="Active"&&defaultZero(s)?"未盘点 → 系统预设0（售罄）":"")+(item.status?" · "+(states[s.status]||s.status)+" → "+states[item.status]:""))}
  }
  return {items,invalid,blocked,desc,ss,parentExpected,counts};
 }
 function reviewSummary(){
  const d=changedItems(),groups=groupsShown(),shown=groups.flatMap(g=>g.items);
  setText(q("invSelectedSummary"),"选中 "+reviewSelection.size+" / "+shown.length);
  const hiddenEdits=[...reviewEdits.keys()].filter(id=>!reviewSelection.has(id)).length;
  q("invReviewBottom").hidden=reviewEdits.size===0;setText(q("invReviewDiff"),"待保存 "+d.items.length+" 个 SKU"+(d.invalid.length?" · "+d.invalid.length+" 条需核实":"")+(hiddenEdits?" · "+hiddenEdits+" 条未选草稿":""));
  const publishPlan=changedItems({publish:true}),publishable=publishPlan.counts.active;
  q("invReviewSave").disabled=q("invReviewSaveOnly").disabled=disabled()||!d.items.length||d.items.length>1000;
  q("invReviewSaveTop").disabled=disabled()||!publishPlan.items.length||publishPlan.items.length>1000;
  q("invBulkHidden").disabled=q("invBulkDraft").disabled=disabled()||![...reviewSelection].some(id=>lookup(id)&&!offline(lookup(id)));
  if(publishable)setText(q("invSelectedSummary"),"选中 "+reviewSelection.size+" / "+shown.length+" · 可上架 "+publishable);
  for(const el of q("invAudit").querySelectorAll("[data-review-check]")){const checked=reviewSelection.has(el.dataset.reviewCheck);if(el.checked!==checked)el.checked=checked;}
  for(const el of q("invAudit").querySelectorAll("[data-review-group]")){const items=groups.find(g=>g.id===el.dataset.reviewGroup)?.items||[];const n=items.filter(s=>reviewSelection.has(s.id)).length;const checked=!!items.length&&n===items.length,indeterminate=n>0&&n<items.length;if(el.checked!==checked)el.checked=checked;if(el.indeterminate!==indeterminate)el.indeterminate=indeterminate;}
 }
 const setText=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value;};
 function repaint(s,row){
  if(!row)return;const m=rowMeta(s),e=reviewEdits.get(s.id);
  row.classList.toggle("inv-dirty",m.dirty);row.querySelector("[data-review-check]").checked=reviewSelection.has(s.id);
  const note=row.querySelector(".inv-review-note");setText(note,m.text);note.classList.toggle("inv-blocked",m.invalid||readiness(s).length>0);
  const status=row.querySelector("[data-review-status]");if(status&&status.value!==desiredStatus(s))status.value=desiredStatus(s);const activeOption=status?.querySelector?.('option[value="Active"]');if(activeOption)setText(activeOption,activeLabel(s));
  const delta=row.querySelector(".inv-stock-delta");setText(delta,e&&Object.hasOwn(e,"stockRaw")?"原："+amount(s.stock):"");
 }
 function redrawSelections(){if(auditStatus==="selected"||auditStatus==="changed")drawAudit();else reviewSummary();}
 function drawAudit(reset=false){
  if(activeStock)finishStockEdit(activeStock);
  const audit=q("invAudit"),top=reset?0:audit.scrollTop||0,left=reset?0:audit.scrollLeft||0;
  const groups=groupsShown(),items=groups.flatMap(g=>g.items);
  const renderRow=s=>{const e=reviewEdits.get(s.id)||{},m=rowMeta(s),raw=Object.hasOwn(e,"stockRaw")?e.stockRaw:s.stock??"",status=desiredStatus(s),sale=saleSpecification(s,parent(s)?[parent(s)]:[],parentGroups.get(s.parent)||[]),spec=(s.style||"默认款")+" · "+s.pack+" · "+(sale?.text||s.spec||"待核实")+(s.customSplitSourceId?" · 自定义":"");
   return '<tr data-review-row="'+esc(s.id)+'" class="'+(m.dirty?"inv-dirty":"")+'"><td><input aria-label="选择 '+esc(s.id)+'" type="checkbox" data-review-check="'+esc(s.id)+'" '+(reviewSelection.has(s.id)?"checked":"")+'></td><td><span class="inv-sku-id">'+esc(s.id)+(offline(s)?'':' <a href="/wisteria?preview=live&amp;lang=zh&amp;product='+encodeURIComponent(s.parent)+'&amp;sku='+encodeURIComponent(s.id)+'" target="_blank" rel="noopener" title="店主视觉调试">调试 ↗</a>')+'</span><span class="inv-sku-spec">'+esc(spec)+'</span></td><td><input aria-label="实物库存 '+esc(s.id)+'" type="text" inputmode="numeric" autocomplete="off" data-review-stock="'+esc(s.id)+'" value="'+esc(raw)+'" placeholder="0（未盘点）"><small class="inv-stock-delta" style="display:block">'+esc(Object.hasOwn(e,"stockRaw")?"原："+amount(s.stock):"")+'</small></td><td>'+esc(Number.isFinite(s.price)?"$"+s.price.toFixed(2):"待定")+'</td><td>'+(offline(s)?'<span class="inv-tag" title="仅可线下销售，不能在线上上架">仅线下</span>':'<select aria-label="状态 '+esc(s.id)+'" data-review-status="'+esc(s.id)+'">'+["Draft","Active","Hidden"].map(v=>'<option value="'+v+'" '+(status===v?"selected":"")+'>'+esc(v==="Active"?activeLabel(s):v==="Hidden"?"已下架":"草稿")+'</option>').join("")+'</select>')+'</td><td><small class="inv-review-note '+(m.invalid||readiness(s).length?"inv-blocked":"")+'">'+esc(m.text)+'</small></td></tr>';
  };
  const groupRows=groups.map(g=>{const p=g.p,title=(p?.id||g.id)+" · "+(p?.name||"历史 SKU"),actual=listingStates.get(g.id)||{published:0,total:0,label:"待上架"};
   const all=(parentGroups.get(g.id)||[]).filter(s=>!historical(s)),pending=all.filter(stockPending).length,unpriced=all.filter(s=>!(Number.isFinite(s.price)&&s.price>0)).length,badSpec=all.filter(s=>!saleSpecification(s,p?[p]:[],parentGroups.get(g.id)||[])).length;
   return '<tr class="inv-main-row"><td><input aria-label="选择本组 '+esc(g.id)+'" type="checkbox" data-review-group="'+esc(g.id)+'" '+(!g.items.length?"disabled":"")+'></td><td colspan="5"><div class="inv-main-line"><span class="inv-main-title">'+esc(title)+'</span><span class="inv-tag">'+(g.items.length&&g.items.every(offline)?'仅线下 · 永久不在商城展示':esc(actual.label)+' · 商城 '+actual.published+'/'+actual.total)+(g.items.length!==actual.total?' · 筛选 '+g.items.length:'')+(g.historyCount?' · 历史 '+g.historyCount:'')+(pending?' · 待盘点 '+pending:'')+(unpriced?' · 缺价 '+unpriced:'')+(badSpec?' · 缺规格 '+badSpec:'')+'</span></div></td></tr>'+(g.items.length?g.items.map(renderRow).join(""):'<tr><td></td><td colspan="5" class="inv-inline-warning">暂无当前 SKU · 请先审核同步商品</td></tr>');
  }).join("");
  q("invAudit").innerHTML='<table class="inv-batch-table"><colgroup><col style="width:32px"><col style="width:42%"><col style="width:78px"><col style="width:76px"><col style="width:90px"><col></colgroup><thead><tr><th>选</th><th>SKU / 款式·规格</th><th>实物库存</th><th>售价 CAD</th><th>状态</th><th>审核提示</th></tr></thead><tbody>'+groupRows+'</tbody></table>';
  audit.scrollTop=top;audit.scrollLeft=left;reviewSummary();drawHistory();
 }
 function drawHistory(){const box=q("invHistory");if(!box)return;const f=filter.trim().toLowerCase(),rows=state.skus.filter(s=>historical(s)&&[s.id,s.parent,s.name,s.style,s.pack,s.spec,parent(s)?.name].join(" ").toLowerCase().includes(f));box.innerHTML=rows.length?'<table class="inv-mini-table"><colgroup><col style="width:27%"><col><col style="width:76px"><col style="width:84px"><col style="width:84px"></colgroup><thead><tr><th>历史 SKU</th><th>原款式 / 规格</th><th>原库存</th><th>原售价</th><th>原状态</th></tr></thead><tbody>'+rows.map(s=>{const spec=(s.style&&s.style!=="默认款"?s.style:"原未指定款式")+" · "+s.pack+" · "+s.spec;return '<tr><td><span class="inv-ellipsis" title="'+esc(s.id)+'">'+esc(s.id)+'</span></td><td><span class="inv-ellipsis" title="'+esc(spec)+'">'+esc(spec)+'</span></td><td>'+esc(amount(s.stock))+'</td><td>'+esc(money(s.price))+'</td><td>'+esc(states[s.status]||s.status)+'</td></tr>'}).join("")+'</tbody></table>':'<p class="inv-inline-note">当前筛选没有历史记录。</p>';if(f&&rows.length&&!groupsShown().some(g=>g.items.length))box.closest("details").open=true;}
 function selectShown(limit=null){if(activeStock)finishStockEdit(activeStock);const rows=groupsShown().flatMap(g=>g.items);for(const s of limit?rows.slice(0,limit):rows)reviewSelection.add(s.id);redrawSelections();}
 function bulkStatus(status,{preserveManual=false}={}){
  if(disabled())return;if(activeStock)finishStockEdit(activeStock);let ok=0,skipped=0,offlineSkipped=0;const all=[];
  for(const id of reviewSelection){const s=lookup(id),edit=reviewEdits.get(id);if(!s||historical(s))continue;if(offline(s)){offlineSkipped++;continue}if(preserveManual&&(explicitNonActive.has(id)||["Hidden","Draft"].includes(edit?.status)))continue;if(status==="Hidden"||status==="Draft")explicitNonActive.add(id);else explicitNonActive.delete(id);if(status==="Active"&&desiredStatus(s)==="Active"&&parent(s)?.status!=="Pending"&&!defaultZero(s))continue;const issues=status==="Active"?readiness(s):[];
   if(issues.length){skipped++;reviewNotes.set(id,"未自动上架："+issues.join("、"));all.push(id+"："+issues.join("、"));continue}
   reviewNotes.delete(id);if(desiredStatus(s)!==status||["Hidden","Draft"].includes(status)){cleanEdit(s,"status",status);ok++;}
  }
  q("invBulkNotice").textContent="已设 "+ok+" 条"+(skipped?"；"+skipped+" 条未满足上架要求，保留原状态（见审核提示）":"")+(offlineSkipped?"；"+offlineSkipped+" 条仅线下，保留状态":"")+"，尚未保存";
  q("invBulkNotice").title=all.join("\n");if(auditStatus==="changed")drawAudit();else{for(const row of q("invAudit").querySelectorAll("[data-review-row]")){const s=lookup(row.dataset.reviewRow);if(s)repaint(s,row)}reviewSummary();}return {ok,skipped,all};
 }
 function drawLogs(){q("invLogs").innerHTML=state.recentLogs.length?'<table class="inv-mini-table"><thead><tr><th>时间 / 操作号</th><th>SKU</th><th>操作与库存</th><th>备注</th></tr></thead><tbody>'+state.recentLogs.map(r=>{const d=r.note?.details;return '<tr><td>'+esc(new Date(r.time).toLocaleString())+'<small class="inv-ellipsis" title="'+esc(r.eventId)+'">'+esc(r.eventId)+'</small></td><td><span class="inv-ellipsis" title="'+esc(r.skuId)+'">'+esc(r.skuId)+'</span>'+'</td><td>'+esc(types[r.type]||r.type)+' · '+esc(amount(r.before))+' → '+esc(amount(r.after))+'</td><td>'+esc(d?.leftover!=null&&r.type==="split_source"?"余料 "+d.leftover+" "+d.leftoverUnit+"（未计入库存）":r.type==="sku_status"?((states[d?.from]||d?.from)+" → "+(states[d?.to]||d?.to)):d?.mode==="default_zero"?"上架默认0（未盘点）":d?.spec||"")+'</td></tr>'}).join("")+'</tbody></table>':'<p class="muted">暂无库存工具流水。</p>';}
 function enqueue(id,n,scan=false){
  const reject=t=>{message(t);if(scan)void scanCue(false);return false;};
  if(disabled()||!lookup(id)||historical(lookup(id)))return reject("请选择当前 SKU；历史记录仅在历史区核对。");
  if(!Number.isSafeInteger(n)||n<(choiceMode==="count"?0:1)||n>1000000)return reject("数量必须是有效非负整数");
  const s=lookup(id),old=queue.get(id);
  if(old&&old.mode!==choiceMode)return reject("同一 SKU 已有不同操作，请先移除该记录或完成现有调整。");
  if(choiceMode!=="count"&&!Number.isSafeInteger(s.stock))return reject("该 SKU 未盘点，请选实际库存盘点，空库存不等于零。");
  const quantity=old?(choiceMode==="count"&&!scan?n:old.quantity+n):n;
  if(quantity>1000000)return reject("数量过大");
  queue.set(id,{id,mode:choiceMode,quantity});selected=id;q("invSelect").value=id;q("invSelected").innerHTML=selectedHtml(s);drawQueue();message("已加入待审核数量，尚未写入："+id);if(scan)void scanCue(true);return true;
 }
 function parseScan(cameraRaw=null){
  const b=q("invScan"),fromCamera=typeof cameraRaw==="string",raw=fromCamera?cameraRaw:b.value,matches=scanCode(raw,workingSkus());if(!fromCamera)b.value="";
  const focus=()=>{if(!fromCamera)b.focus();};
  if(!matches.length){message(scanCode(raw,state.skus).some(historical)?"历史 SKU 不参与当前扫码；请在历史区核对原记录。":"未找到匹配 SKU 或商品编号");void scanCue(false);focus();return false;}
  if(matches.length===1){const ok=enqueue(matches[0].id,1,true);q("invScanChoices").innerHTML="";focus();return ok;}
  message("旧商品号对应多个 SKU，请先选择具体款式。");void scanCue(false);
  q("invScanChoices").innerHTML='<div class="note">旧二维码对应 '+matches.length+' 个 SKU。请选择具体款式和分装规格：<div class="row"><select id="invCodeChoice">'+stockList(matches,"")+'</select><button id="invCodeAdd">确认加入 1 件</button></div></div>';
  q("invCodeAdd").onclick=()=>{void armScanSound();const id=q("invCodeChoice").value;if(!id){message("请先选择具体 SKU");void scanCue(false);return;}if(enqueue(id,1,true)){q("invScanChoices").innerHTML="";focus();}};return false;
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
 async function submit(body,review,blockedCount=0){
  if(disabled())return;if(activeStock)finishStockEdit(activeStock);
  const warning=(body.kind!=="adjust"&&queue.size?"\n还有未提交扫码记录，本次操作后将清空。":"")+(body.kind!=="batch_review"&&reviewEdits.size?"\n还有未提交批量库存草稿，本次操作后将清空。":"");
  if(!confirm(review+warning+"\n\n确认执行实际表格库存操作？"))return;
  const opId=crypto.randomUUID();body={...body,operationId:opId};lastAttempt=body;busy=true;message("提交中，请勿刷新…");for(const x of root.querySelectorAll("button,select,input"))x.disabled=true;
  try{const d=await api("POST",body);if(!d.ok||!d.receipt)throw Error("操作结果未确认");queue.clear();if(d.catalog){state=d.catalog}else state=await api();indexState();
   if(body.kind==="batch_review"){for(const item of body.items){reviewEdits.delete(item.id);reviewNotes.delete(item.id);reviewSelection.delete(item.id);explicitNonActive.delete(item.id)}}else{reviewEdits.clear();reviewNotes.clear();reviewSelection.clear();explicitNonActive.clear();}
   if(d.receipt.summary.kind==="custom"){selected=d.receipt.summary.id;splitSource=body.sourceId;splitTarget=selected}lastAttempt=null;
   const summary=d.receipt.summary||{};for(const entry of summary.skipped||[]){if(entry?.id)reviewNotes.set(entry.id,"部分跳过："+String(entry.reason||"需核实"));}const counts=body.kind==="batch_review"?" · 库存 "+(summary.stockCount??body.items.filter(i=>Object.hasOwn(i,"stock")).length)+" · 上架 "+(summary.activeCount??body.items.filter(i=>i.status==="Active").length)+" · 下架 "+(summary.hiddenCount??body.items.filter(i=>i.status==="Hidden").length):"";
   message((d.duplicate?"已找到原流水，未重复写入":"已保存并核对")+counts+(blockedCount?" · "+blockedCount+" 条仍待上架":"")+(summary.skipped?.length?" · 部分跳过 "+summary.skipped.length+" 条，见审核提示："+summary.skipped.slice(0,3).map(x=>x.id+" "+x.reason).join("；"):"")+(summary.skippedHistory?.length?" · 跳过 "+summary.skippedHistory.length+" 条历史 SKU（原值保留）":""));busy=false;if(q("invRefresh"))q("invRefresh").disabled=false;render();
  }catch(e){busy=false;if([400,403,413,415].includes(e.status)){lastAttempt=null;message("本次未提交："+e.message);if(q("invRefresh"))q("invRefresh").disabled=false;render();return;}uncertain=opId;message("结果需核实："+e.message);if(!root.isConnected||!q("invRecovery"))return;q("invRecovery").innerHTML='<div class="note">操作编号 '+esc(opId)+' · 未确认时禁止重复写入。<button id="invCheck">查询流水并重新读取</button></div>';q("invCheck").onclick=check; q("invRefresh").disabled=true;}
 }
 async function check(){
  if(!uncertain||busy)return;busy=true;q("invCheck").disabled=true;
  try{const d=await api("GET",null,"?operation="+encodeURIComponent(uncertain));const fresh=await api();state=fresh;indexState();if(d.receipt){queue.clear();if(lastAttempt?.kind==="batch_review"){for(const item of lastAttempt.items){reviewEdits.delete(item.id);reviewNotes.delete(item.id);reviewSelection.delete(item.id);explicitNonActive.delete(item.id)}}else{reviewEdits.clear();reviewNotes.clear();reviewSelection.clear();explicitNonActive.clear();}}lastAttempt=null;message(d.receipt?"已找到原流水，已刷新，勿重复操作。":"未查到该流水；请核对最新库存与表格后再操作。系统不会自动重试。");uncertain="";q("invRecovery").innerHTML="";q("invRefresh").disabled=false;busy=false;render();}
  catch(e){busy=false;message("仍无法核实："+e.message);q("invCheck").disabled=false;}
 }
 function bind(){
  const go=q("invProductLink");if(go)go.onclick=e=>{if((queue.size||reviewEdits.size)&&!confirm("有未提交库存记录，仍返回商品管理？"))e.preventDefault()};
  bindScanSound(q("invSound"),q("invScan"));bindQrCamera({button:q("invCamera"),video:q("invCameraVideo"),status:q("invCameraStatus"),onScan:raw=>parseScan(raw),onDuplicate:()=>message("同一码仍在相机画面，请移开再扫；未重复计数。"),onError:message});q("invScanForm").onsubmit=e=>{e.preventDefault();void armScanSound();parseScan()};
  q("invMode").onchange=e=>{choiceMode=e.target.value;q("invManualQty").value=choiceMode==="count"?"0":"1";};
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
  q("invFilter").oninput=e=>{filter=e.target.value;drawAudit(true)};q("invStatus").onchange=e=>{auditStatus=e.target.value;drawAudit(true)};
  q("invSelectAll").onclick=()=>selectShown();q("invSelect20").onclick=()=>selectShown(20);q("invSelectClear").onclick=()=>{if(activeStock)finishStockEdit(activeStock);reviewSelection.clear();explicitNonActive.clear();redrawSelections()};
  q("invBulkHidden").onclick=()=>bulkStatus("Hidden");q("invBulkDraft").onclick=()=>bulkStatus("Draft");
  q("invReviewReset").onclick=()=>{if(activeStock)finishStockEdit(activeStock);if(reviewEdits.size&&!confirm("撤销所有未提交的批量库存及状态改动？"))return;reviewEdits.clear();reviewNotes.clear();explicitNonActive.clear();q("invBulkNotice").textContent="";drawAudit()};
  q("invAudit").onfocusin=e=>{if(e.target.dataset.reviewStock&&!disabled())beginStockEdit(e.target)};
  q("invAudit").oninput=e=>{if(e.target.dataset.reviewStock&&!disabled())updateStockEdit(e.target)};
  q("invAudit").onfocusout=e=>{if(e.target.dataset.reviewStock)finishStockEdit(e.target)};
  q("invAudit").onkeydown=e=>{if(!e.target.dataset.reviewStock)return;if(e.key==="Escape"||e.key==="Enter"){e.preventDefault();finishStockEdit(e.target,e.key==="Escape");e.target.blur?.()}};
  q("invAudit").onchange=e=>{if(disabled())return;const el=e.target;
   if(el.dataset.reviewCheck){if(activeStock)finishStockEdit(activeStock);if(el.checked)reviewSelection.add(el.dataset.reviewCheck);else reviewSelection.delete(el.dataset.reviewCheck);if(auditStatus==="selected")drawAudit();else reviewSummary();return}
   if(el.dataset.reviewGroup){if(activeStock)finishStockEdit(activeStock);const group=groupsShown().find(g=>g.id===el.dataset.reviewGroup);if(group)for(const s of group.items){if(el.checked)reviewSelection.add(s.id);else reviewSelection.delete(s.id)}redrawSelections();return}
   const id=el.dataset.reviewStatus;if(!id)return;const s=lookup(id),status=el.value;if(!s||offline(s))return;reviewSelection.add(id);if(status==="Hidden"||status==="Draft")explicitNonActive.add(id);else explicitNonActive.delete(id);
   if(status==="Active"){const issue=readiness(s);if(issue.length){reviewNotes.set(id,"未自动上架："+issue.join("、"));el.value=desiredStatus(s);repaint(s,el.closest("[data-review-row]"));reviewSummary();return}}
   reviewNotes.delete(id);cleanEdit(s,"status",status);repaint(s,el.closest("[data-review-row]"));reviewSummary();
  };
  const saveReview=(publish)=>{if(activeStock)finishStockEdit(activeStock);const d=changedItems({publish});if(!d.items.length)return message(d.invalid.length?"没有可保存的改动；"+d.invalid.length+" 条仍需核实："+d.invalid.slice(0,3).join("；"):d.blocked.length?"没有可上架的改动；"+d.blocked.length+" 条仍需核实":"所选 SKU 无实际变化");if(d.items.length>1000)return message("一次最多提交1000个SKU，请分组");
   const count=d.counts,enabledParents=new Set(d.items.filter(i=>i.status==="Active"&&parent(lookup(i.id))?.status==="Pending").map(i=>lookup(i.id).parent)),summary="确认 "+d.items.length+" 个 SKU 的改动：库存 "+count.stock+"；上架 "+count.active+"；下架 "+count.hidden+"；草稿 "+count.draft+"。"+(enabledParents.size?" 同时启用 "+enabledParents.size+" 个待审核主商品（仅选中且符合条件的 SKU）。":"")+"\n"+d.desc.slice(0,12).join("\n")+(d.desc.length>12?"\n另 "+(d.desc.length-12)+" 条选中记录同时保存；未选择的改动不保存。":"")+(d.blocked.length?"\n"+d.blocked.length+" 条未满足上架条件，库存可保存；不会上架。\n"+d.blocked.slice(0,4).join("\n"):"")+(d.invalid.length?"\n"+d.invalid.length+" 条无效改动将跳过并保留草稿。\n"+d.invalid.slice(0,4).join("\n"):"");
   submit({kind:"batch_review",partial:true,items:d.items,expected:expected(...d.ss),parentExpected:d.parentExpected},summary,d.blocked.length);
  };
  q("invReviewSaveTop").onclick=()=>saveReview(true);
  q("invReviewSaveOnly").onclick=q("invReviewSave").onclick=()=>saveReview(false);
  if(disabled())for(const b of root.querySelectorAll("#invMain button,#invMain input,#invMain select"))b.disabled=true;
 }
 async function refresh(){
  if(busy||uncertain)return;if(activeStock)finishStockEdit(activeStock);if((queue.size||reviewEdits.size)&&!confirm("刷新会清空未提交库存草稿，是否继续？"))return;
  busy=true;q("invRefresh").disabled=true;message("读取实时数据…");
  try{const d=await api();if(!Array.isArray(d.skus)||!Array.isArray(d.products)||!Array.isArray(d.recentLogs))throw Error("数据格式无效");state=d;indexState();queue.clear();reviewEdits.clear();reviewNotes.clear();reviewSelection.clear();explicitNonActive.clear();if(focusId){if(lookup(focusId)&&!historical(lookup(focusId)))reviewSelection.add(focusId);if(lookup(focusId)||productMap.has(focusId))filter=focusId;focusId="";}const when=new Date(d.date);message("同步 "+when.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}));q("invState").title=when.toLocaleString()}
  catch(e){state=null;message("无法连接库存："+e.message)}
  finally{busy=false;if(root.isConnected&&q("invRefresh")){q("invRefresh").disabled=false;render()}}
 }
 // A sheet edit is a read-only live update, not a new sync/price write. Don't
 // redraw or discard anything while the owner is entering inventory or selecting rows.
 let polling=false;
 const idle=()=>root.isConnected&&state&&!busy&&!uncertain&&!activeStock&&!queue.size&&!reviewEdits.size&&!reviewSelection.size&&!(typeof document!=="undefined"&&(document.hidden||root.contains?.(document.activeElement)&&document.activeElement?.matches?.("input,select,textarea")));
 const fingerprint=x=>JSON.stringify([x.products,x.skus,x.pricingConfig,x.recentLogs]);
 async function poll(){
  if(polling||!idle())return;polling=true;try{const fresh=await api();if(!idle())return;if(!Array.isArray(fresh.products)||!Array.isArray(fresh.skus)||!Array.isArray(fresh.recentLogs))throw Error("数据格式无效");
   const changed=fingerprint(state)!==fingerprint(fresh);if(changed){state=fresh;indexState();render();message("表格最新数据已读取 · "+new Date(fresh.date).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}));}
  }catch(e){if(idle())message("最新表格暂未读到，请刷新核对。");}finally{polling=false;}
 }
 q("invRefresh").onclick=refresh;await refresh();
 const timer=setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}void poll();},15000);timer.unref?.();
}
