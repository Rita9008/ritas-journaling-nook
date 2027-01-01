import {partitionInventorySkus,saleSpecification} from "./inventory-core.js";
import {parseDetails,detailStyle} from "./style-details.js";
import {priceForDiscount} from "./catalog-discount.js";
const txt=v=>String(v??"").trim(),esc=v=>txt(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=v=>txt(v).normalize("NFKC").toLowerCase().replace(/\s+/g," ");
const labels={hot:"热销",craft_pack:"手账 / 手工素材包",jp:"日本文具",tw:"台湾文具",other:"其他",molinta:"卓大王 / Molinta",nature:"自然",modern:"现代",food:"美食",fairy:"童话",sanrio:"Sanrio",yohaku:"Yohaku",jp_other:"其他",tw_other:"其他",ours:"Ours",fern:"fern",pion:"pion",tapes:"胶带",memos:"便签",stickers:"贴纸",mixed:"混合","stamp impression":"盖印"};
const label=v=>labels[v]||v||"未分类";
const statusLabel={Active:"已上架",Draft:"草稿",Hidden:"隐藏",Pending:"待审核"};
const formatMoney=v=>Number.isFinite(v)&&v>0?"$"+v.toFixed(2):"待定";
const columns=[
 {key:"photo",name:"图片",width:15,default:true},{key:"parent",name:"商品编号",width:16,required:true},{key:"sku",name:"SKU 编号",width:17,required:true},{key:"name",name:"商品名称",width:34,default:true},{key:"style",name:"款式",width:22,default:true},{key:"dimensions",name:"尺寸 / 宽度",width:17,default:true},{key:"pack",name:"售卖单位 / 规格",width:25,default:true},{key:"price",name:"售价 CAD",width:15,default:true},{key:"stock",name:"库存",width:12,default:true},{key:"status",name:"状态",width:13,default:false},{key:"brand",name:"品牌",width:16,default:false},{key:"category",name:"分类",width:18,default:false},{key:"material",name:"材质",width:18,default:false},{key:"weight",name:"重量 g",width:13,default:false},{key:"english",name:"English 名称",width:25,default:false}
];
export function printRows(catalog){
 const products=catalog.products||[],skus=catalog.skus||[],parts=partitionInventorySkus(products,skus),state=new Map();
 for(const key of ["current","review","history"])for(const s of parts[key])state.set(s.id,key);
 const byId=new Map(products.map(p=>[p.id,p])),parents=new Map(),details=new Map();
 for(const s of skus){if(!parents.has(s.parent))parents.set(s.parent,[]);parents.get(s.parent).push(s);}
 for(const p of products){try{details.set(p.id,new Map(parseDetails(p.styleDetails).map(d=>[norm(detailStyle(d.style)),d])));}catch{details.set(p.id,new Map());}}
 return skus.flatMap(s=>{const p=byId.get(s.parent);if(!p||!s.id||!p.id)return [];
  const siblings=parents.get(p.id)||[],same=siblings.filter(r=>state.get(r.id)!=="history"&&norm(detailStyle(r.style))===norm(detailStyle(s.style))),d=details.get(p.id)?.get(norm(detailStyle(s.style)))||{};
  const spec=saleSpecification(s,[p],siblings)?.text||txt(s.spec)||"待核实",pricing=priceForDiscount(s.price,p.discountPercent);
  return [{p,s,classification:state.get(s.id)||"review",same,detail:d,spec,pricing,search:norm([p.id,s.id,p.name,p.displayNameEn,p.brand,s.style,s.pack,s.spec,spec,d.dimensions,d.material,label(p.tab),label(p.sub),label(p.kind)].join(" "))}];
 });
}
export function filterPrintRows(rows,f={}){
 const q=norm(f.query),tokens=q.match(/\d+(?:\.\d+)?\s*(?:cm|mm|m|枚|张|页|厘米|毫米|米)\b|\S+/g)||[];
 return rows.filter(r=>(f.history||r.classification!=="history")&&(!f.tab||r.p.tab===f.tab)&&(!f.sub||r.p.sub===f.sub)&&(!f.kind||r.p.kind===f.kind)&&(!f.status||(f.status==="soldout"?r.s.stock===0:f.status==="review"?r.classification==="review":r.s.status===f.status))&&tokens.every(x=>r.search.includes(x)));
}
export function driveImageId(value){
 const raw=txt(value);try{
  const origin=typeof location!=="undefined"?location.origin:"https://ritas-journaling-nook.ritazhou9008.workers.dev",u=new URL(raw,origin);if(u.protocol!=="https:"||u.username||u.password)return "";
  const id=u.hostname==="drive.google.com"?(u.searchParams.get("id")||u.pathname.match(/\/d\/([^/]+)/)?.[1]):u.origin===origin?u.pathname.match(/^\/media\/([A-Za-z0-9_-]+)$/)?.[1]:"";
  return /^[A-Za-z0-9_-]{15,100}$/.test(id||"")?id:"";
 }catch{return "";}
}
export function printImageURL(value,size=360){
 const id=driveImageId(value);if(id)return "https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w"+(size===160?160:360);
 try{const u=new URL(txt(value));return u.protocol==="https:"&&!u.username&&!u.password&&/^(?:[a-z0-9-]+\.)*googleusercontent\.com$/i.test(u.hostname)?u.href:"";}catch{return "";}
}
export function selectPrintVisual(row,media){
 const {p,s,same}=row,raw=txt(s.image);
 if(!media){const src=printImageURL(raw);return src?{url:src,label:/#rjnref=official$/.test(raw)?"官方参考图":"SKU 指定图"}:null;}
 if(raw){const src=printImageURL(raw)||media.imageURL(raw,360);if(!src)return null;const crop=media.photoCrop(raw);return {url:src,...(crop?.crop?{crop:crop.crop,ratio:crop.ratio}:{}),label:media.isReferencePhoto(raw)?"官方参考图":crop?.representative?"同款参考图":"SKU 指定图"};}
 if(row.classification!=="current")return null;
 // A distinct edition without its own picture must never borrow a sibling's.
 const editions=same.filter(x=>x.pack!=="分装");if(new Set(editions.map(x=>x.pack)).size>1||/整包[（(]/.test(s.pack))return null;
 if((!s.style||s.style==="默认款")&&same.length===0)return null;
 const v=media.styleVisual(p.id,s.style,[],"");const src=v&&(printImageURL(v.url)||media.imageURL(v.url,360));if(!src)return null;
 return {...v,url:src,label:"款式参考图"};
}
const rawStatus=r=>r.classification==="history"?"历史":r.classification==="review"?"规格待核实":statusLabel[r.s.status]||r.s.status||"待审核";
function cell(row,key){
 const {p,s,detail:d,pricing:pr}=row;
 switch(key){case "parent":return esc(p.id);case "sku":return esc(s.id);case "name":return esc(p.name);case "english":return esc(p.displayNameEn||"—");case "style":return esc(s.style||"默认款");case "dimensions":return esc(d.dimensions||"—");case "pack":return esc([s.pack,row.spec].filter(Boolean).join(" · "));case "price":return pr.originalPrice&&pr.originalPrice>pr.price?'<s>'+esc(formatMoney(pr.originalPrice))+'</s><b>'+esc(formatMoney(pr.price))+'</b>':esc(formatMoney(pr.price));case "stock":return esc(Number.isSafeInteger(s.stock)&&s.stock>=0?s.stock:"待盘点");case "status":return esc(rawStatus(row));case "brand":return esc(p.brand||"—");case "category":return esc([p.tab,p.sub,p.kind].filter(Boolean).map(label).join(" / "));case "material":return esc(d.material||"—");case "weight":return esc(Number.isFinite(s.weight)&&s.weight>0?s.weight:"—");default:return "";}
}
function photoCell(v){
 if(!v)return '<span class="print-photo-empty">缺少对应图</span>';
 let crop="";const c=v.crop;if(Array.isArray(c)&&c.length===4&&c.every(Number.isFinite)&&c[2]>0&&c[3]>0&&c[0]>=0&&c[1]>=0&&c[0]+c[2]<=1.001&&c[1]+c[3]<=1.001&&Number.isFinite(v.ratio)&&v.ratio>0){
  crop=' style="--print-photo-ratio:'+v.ratio+'"><span class="print-crop"><img alt="对应款式图片" data-print-src="'+esc(v.url)+'" data-rjn-media-fallback="1" referrerpolicy="no-referrer" style="width:'+100/c[2]+'%;height:'+100/c[3]+'%;left:'+(-100*c[0]/c[2])+'%;top:'+(-100*c[1]/c[3])+'%"></span>';
 }
 return '<div class="print-photo-wrap"'+(crop||'><img alt="对应款式图片" data-print-src="'+esc(v.url)+'" data-rjn-media-fallback="1" referrerpolicy="no-referrer">')+'</div><small class="print-photo-source">'+esc(v.label)+'</small>';
}
export function renderPrintTable(rows,keys,media){
 const chosen=columns.filter(c=>c.required||keys.includes(c.key)),total=chosen.reduce((n,c)=>n+c.width,0);
 return '<table class="print-catalog-table"><colgroup>'+chosen.map(c=>'<col style="width:'+(c.width/total*100).toFixed(2)+'%">').join("")+'</colgroup><thead><tr>'+chosen.map(c=>'<th>'+esc(c.name)+'</th>').join("")+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+chosen.map(c=>'<td class="print-cell-'+c.key+'">'+(c.key==="photo"?photoCell(selectPrintVisual(r,media)):cell(r,c.key))+'</td>').join("")+'</tr>').join("")+'</tbody></table>';
}
let mediaLoad=null;
async function loadMedia(){
 if(window.RitaCustomerPresentation&&window.RITA_MEDIA)return window.RitaCustomerPresentation;
 if(mediaLoad)return mediaLoad;
 mediaLoad=(async()=>{for(const src of ["/product-media-1.js?v=20270101-print1","/product-media-2.js?v=20270101-print1","/customer-product-ui.js?v=20270101-media-bag1"]){if(src.includes("customer-product-ui")&&window.RitaCustomerPresentation)continue;await new Promise((resolve,reject)=>{const el=document.createElement("script");el.src=src;el.onload=resolve;el.onerror=reject;document.head.append(el);});}return window.RitaCustomerPresentation;})().catch(()=>{mediaLoad=null;return null});
 return mediaLoad;
}
const css=`
#catalogPrintWorkspace{min-width:0}.print-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:7px;align-items:end}.print-columns{display:flex;flex-wrap:wrap;gap:5px 12px;margin:8px 0}.print-columns label{display:inline-flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap}.print-options{display:flex;flex-wrap:wrap;gap:8px;align-items:end}.print-options label{font-size:12px}.print-options select{min-width:110px}.print-preview-scroll{overflow:auto;max-width:100%;margin:8px 0}.print-sheet{background:#fff;color:#252525;padding:10px;min-width:680px;border:1px solid #ded4e9;border-radius:6px}.print-sheet h2{font-size:18px;margin:0 0 4px}.print-meta{font-size:11px;margin:0 0 8px}.print-catalog-table{table-layout:fixed;width:100%;border-collapse:collapse;font:11px/1.3 system-ui,sans-serif;text-align:left}.print-catalog-table th,.print-catalog-table td{border:1px solid #d4d4d4;vertical-align:middle;padding:4px;overflow-wrap:anywhere;white-space:normal;min-width:0}.print-catalog-table th{background:#f3eff9;position:static;font-size:11px}.print-catalog-table td b,.print-catalog-table td s{display:block}.print-catalog-table .print-cell-parent,.print-catalog-table .print-cell-sku{font:10px/1.25 ui-monospace,monospace}.print-cell-photo{text-align:center}.print-photo-wrap{width:50px;height:50px;margin:auto;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#f8f8f8;position:relative}.print-photo-wrap>img{width:100%;height:100%;object-fit:contain}.print-crop{display:block;position:relative;overflow:hidden;width:min(100%,calc(50px * var(--print-photo-ratio)));aspect-ratio:var(--print-photo-ratio);max-height:100%}.print-crop img{position:absolute!important;max-width:none!important;max-height:none!important;object-fit:fill!important}.print-photo-source,.print-photo-empty{font-size:9px;line-height:1.1;color:#666;display:block;margin-top:2px}.print-photo-empty{padding:10px 0}.print-image-error{background:#faf4ef}.print-notice{font-size:12px;margin:7px 0;color:var(--muted)}
@media print{body:has(#catalogPrintWorkspace:not([hidden])){background:white!important;color:#111!important;font-size:10pt}body:has(#catalogPrintWorkspace:not([hidden])) #app{display:block!important}body:has(#catalogPrintWorkspace:not([hidden])) .side,body:has(#catalogPrintWorkspace:not([hidden])) .top,#catalogPrintWorkspace .print-no-paper{display:none!important}body:has(#catalogPrintWorkspace:not([hidden])) #page{max-width:none!important;padding:0!important;margin:0!important}#catalogPrintWorkspace .print-preview-scroll{overflow:visible!important;max-width:none!important;margin:0!important}#catalogPrintWorkspace .print-sheet{min-width:0!important;max-width:none!important;border:0!important;padding:0!important;margin:0!important}#catalogPrintWorkspace .print-catalog-table{font-size:8pt!important}#catalogPrintWorkspace .print-catalog-table th{font-size:8pt!important}#catalogPrintWorkspace .print-catalog-table thead{display:table-header-group}#catalogPrintWorkspace .print-catalog-table tr{break-inside:avoid;page-break-inside:avoid}#catalogPrintWorkspace .print-catalog-table th,#catalogPrintWorkspace .print-catalog-table td{padding:2mm 1mm!important;border:0.3mm solid #bbb!important}#catalogPrintWorkspace .print-photo-wrap{width:13mm;height:13mm}#catalogPrintWorkspace .print-photo-source{font-size:6pt}#catalogPrintWorkspace .print-catalog-table .print-cell-parent,#catalogPrintWorkspace .print-catalog-table .print-cell-sku{font-size:7pt}#catalogPrintWorkspace .print-sheet h2{font-size:13pt}}
`;
let styleEl=null,pageStyle=null;
function ensureStyle(){if(styleEl)return;styleEl=document.createElement("style");styleEl.textContent=css;document.head.append(styleEl);pageStyle=document.createElement("style");document.head.append(pageStyle);}
export async function loadThumbs(mount,token,valid,progress){
 const images=[...mount.querySelectorAll("[data-print-src]")],total=images.length;let pos=0,loaded=0,failed=0,proxyFallbacks=0;progress(loaded,failed,total);
 async function worker(){while(valid(token)){const img=images[pos++];if(!img)return;const src=img.dataset.printSrc;if(!src)continue;
  async function attempt(url){if(!valid(token))return false;img.referrerPolicy="no-referrer";return new Promise(resolve=>{let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);img.onload=null;img.onerror=null;resolve(v);};const timer=setTimeout(()=>finish(false),9000);img.onload=()=>finish(img.naturalWidth>0);img.onerror=()=>finish(false);img.src=url;if(img.complete&&img.naturalWidth)finish(true);});}
  let ok=await attempt(src);const id=driveImageId(src);if(!ok&&id&&valid(token)){const small=printImageURL(src,160);if(small!==src)ok=await attempt(small);if(!ok&&valid(token)&&proxyFallbacks<6){proxyFallbacks++;ok=await attempt("/media/"+encodeURIComponent(id));}}
  if(!valid(token))return;if(ok)loaded++;else{failed++;const wrap=img.closest(".print-photo-wrap");if(wrap){wrap.classList.add("print-image-error");wrap.innerHTML='<span class="print-photo-empty">图片未能读取</span>';}}progress(loaded,failed,total);
 }}
 await Promise.all(Array.from({length:Math.min(4,total)},worker));return {loaded,failed,total};
}
export async function mountCatalogPrint(root){
 ensureStyle();let rows=[],catalog=null,media=null,version=0,previewValid=false,busy=false;
 const $=id=>root.querySelector("#"+id),filter=()=>({tab:$("printTab").value,sub:$("printSub").value,kind:$("printKind").value,status:$("printStatus").value,query:$("printQuery").value,history:$("printHistory").checked});
 const checked=()=>[...root.querySelectorAll("[data-print-column]:checked")].map(x=>x.dataset.printColumn);
 root.innerHTML='<div class="panel print-no-paper"><div class="row"><b>筛选并生成商品清单</b><button id="printRefresh" type="button">刷新实时商品</button></div><small class="admin-help">每行对应一个独立 SKU，照片仅使用明确对应的 SKU 图或款式参考图。不写入表格，不直接发送打印任务。</small><div class="print-filters"><label>主分类<select id="printTab"></select></label><label>子分类<select id="printSub"></select></label><label>品类<select id="printKind"></select></label><label>状态<select id="printStatus"><option value="">全部当前状态</option><option value="Active">已上架</option><option value="Draft">草稿</option><option value="Hidden">隐藏</option><option value="review">规格待复核</option><option value="soldout">售罄</option></select></label><label>搜索<input id="printQuery" placeholder="商品、品牌、款式、规格或编号"></label><label><input type="checkbox" id="printHistory"> 包含历史 SKU</label></div><p id="printCount" role="status">正在读取商品…</p><b>打印栏目</b><div class="print-columns">'+columns.map(c=>'<label><input type="checkbox" data-print-column="'+c.key+'" '+(c.required||c.default?"checked":"")+' '+(c.required?"disabled":"")+'> '+esc(c.name)+(c.required?"（必选）":"")+'</label>').join("")+'</div><div class="print-options"><label>纸张<select id="printPaper"><option value="Letter">Letter（加拿大常用）</option><option value="A4">A4</option></select></label><label>方向<select id="printOrientation"><option value="landscape">横向</option><option value="portrait">纵向</option></select></label><button id="printGenerate" type="button" class="primary" disabled>生成预览</button><button id="printNative" type="button" disabled>打印 / 另存 PDF</button></div><p id="printProgress" class="print-notice" role="status"></p></div><div class="print-preview-scroll"><section id="printPreview" class="print-sheet" hidden></section></div>';
 function options(el,keys,all){const before=el.value,list=[...new Set(keys.filter(Boolean))];el.innerHTML='<option value="">'+all+'</option>'+list.map(k=>'<option value="'+esc(k)+'">'+esc(label(k))+'</option>').join("");if(list.includes(before))el.value=before;}
 function subs(){const tab=$("printTab").value;options($("printSub"),rows.filter(r=>!tab||r.p.tab===tab).map(r=>r.p.sub),"全部子分类");}
 function invalidate(){version++;previewValid=false;$("printNative").disabled=true;$("printPreview").hidden=true;$("printPreview").innerHTML="";$("printProgress").textContent="筛选或栏目已变化，请重新生成预览。";updateCount();}
 function updateCount(){const n=filterPrintRows(rows,filter()).length;$("printCount").textContent="当前符合条件 "+n+" 条 SKU（同商品不同规格分别列出）";$("printGenerate").disabled=busy||!catalog||!n;}
 const pageObserver=new MutationObserver(()=>{if(!root.isConnected){version++;pageObserver.disconnect();pageStyle.textContent="";}});pageObserver.observe(document.getElementById("page"),{childList:true,subtree:true});
 function paper(){pageStyle.textContent="@page {size: "+($("printPaper").value==="A4"?"A4":"Letter")+" "+($("printOrientation").value==="portrait"?"portrait":"landscape")+";margin:9mm;}";}
 async function refresh(){if(busy)return;busy=true;catalog=null;invalidate();$("printProgress").textContent="读取实时商品…";try{const r=await fetch("/api/admin/catalog",{cache:"no-store",credentials:"same-origin"});if(!r.ok)throw Error("连接失败");const d=await r.json();if(!Array.isArray(d.products)||!Array.isArray(d.skus))throw Error("数据格式异常");if(!root.isConnected)return;catalog=d;rows=printRows(d);options($("printTab"),rows.map(r=>r.p.tab),"全部主分类");subs();options($("printKind"),rows.map(r=>r.p.kind),"全部品类");$("printProgress").textContent="数据已更新，选择筛选条件后生成预览。";}catch(e){if(root.isConnected)$("printProgress").textContent="无法读取实时数据："+(e.message||"请刷新");}finally{busy=false;if(root.isConnected)updateCount();}}
 $("printTab").onchange=()=>{subs();invalidate();};for(const id of ["printSub","printKind","printStatus","printHistory"])$(id).onchange=invalidate;$("printQuery").oninput=invalidate;root.querySelectorAll("[data-print-column]").forEach(x=>x.onchange=invalidate);$("printPaper").onchange=paper;$("printOrientation").onchange=paper;paper();
 $("printRefresh").onclick=refresh;$("printGenerate").onclick=async()=>{if(!catalog)return;const selected=filterPrintRows(rows,filter()),keys=checked(),token=++version;previewValid=false;$("printNative").disabled=true;$("printProgress").textContent="准备预览…";if(keys.includes("photo"))media=await loadMedia();if(token!==version||!root.isConnected)return;
 const pv=$("printPreview");pv.hidden=false;pv.innerHTML='<h2>Rita’s Journaling Nook · 商品清单</h2><p class="print-meta">'+esc([filter().tab?label(filter().tab):"全部主分类",filter().sub?label(filter().sub):"",filter().kind?label(filter().kind):"",filter().query?"搜索："+filter().query:"",selected.length+" 条 SKU","读取时间 "+new Date(catalog.date).toLocaleString("zh-CN")].filter(Boolean).join(" · "))+'</p>'+renderPrintTable(selected,keys,media);
 const valid=t=>t===version&&root.isConnected;const result=await loadThumbs(pv,token,valid,(done,fail,total)=>{if(valid(token))$("printProgress").textContent="图片：已读取 "+done+" / "+total+(fail?"，未读取 "+fail:"")+"；缺少对应图的项目明确标注。";});if(!valid(token))return;
 previewValid=true;$("printNative").disabled=false;$("printProgress").textContent="预览就绪 · "+selected.length+" 条 SKU · 已读取 "+result.loaded+" 张图片"+(result.failed?"；"+result.failed+" 张网络图片未能读取，已标注":"")+(keys.includes("photo")&&!media?"；图库辅助未加载，未确认图片显示占位":"")+"。可打印或另存 PDF。";
 };
 $("printNative").onclick=()=>{if(!previewValid)return;paper();window.print();};
 void refresh();
}
