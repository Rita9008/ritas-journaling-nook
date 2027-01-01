/* Shared storefront live-data review. No shopping actions, no local cart/order writes. */
(function(){
"use strict";
const params=new URLSearchParams(location.search),owner=params.get("preview")==="live";
if(!owner&&params.get("live")!=="1")return;
const root=document.getElementById("ritaLiveCatalog");if(!root)return;
root.hidden=false;document.documentElement.classList.add("rjn-live-data");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=v=>typeof v==="number"?"$"+v.toFixed(2):"—";
const count=v=>Number.isInteger(v)?String(v):"—";
let language=params.get("lang")==="zh"?"zh":"en";
const t=(en,zh)=>language==="zh"?zh:en;
let data=null,error="",loading=false,query="",category="",showId=params.get("product")||"";
let legacy=new Map();try{if(typeof products!=="undefined"&&Array.isArray(products))legacy=new Map(products.map(p=>[p.id,{price:p.price,en:p.en,zh:p.zh}]))}catch{}
const cleanTitle=v=>String(v??"").trim().replace(/\.(?:jpe?g|png|webp|gif|heic)$/i,"");
const en=v=>{const x=cleanTitle(v);return x&&!/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(x)?x:""};
const name=p=>{if(owner)return language==="zh"?cleanTitle(p.nameZh||p.name)||p.id:en(p.nameEn)||en(legacy.get(p.id)?.en)||p.id;const clean=v=>cleanTitle(v).split(p.id).join("").replace(/^[\s·_-]+|[\s·_-]+$/g,"");return language==="zh"?(clean(p.nameZh||p.name).length<=23&&clean(p.nameZh||p.name)?clean(p.nameZh||p.name):legacy.get(p.id)?.zh||[p.brand,"文具"].filter(Boolean).join(" ")):(en(p.nameEn)&&!en(p.nameEn).includes(p.id)?en(p.nameEn):en(legacy.get(p.id)?.en)||clean(p.nameEn)||[p.brand,"Stationery"].filter(Boolean).join(" "))};
const units={"枚":"pcs","张":"sheets","片":"pcs","页":"pages","本":"books","卷":"rolls","盒":"boxes","包":"packs","套":"sets","组":"sets","循环":"repeats","厘米":"cm","毫米":"mm","米":"m"};
const specText=s=>language==="zh"?s.spec:en(s.specEn)||en(String(s.spec||"").replace(/（/g," (").replace(/）/g,")").replace(/不含封面|无封面/g,"no cover").replace(/含封面/g,"with cover").replace(/(\d(?:[\d.,]*\d)?)\s*(枚|张|片|页|本|卷|盒|包|套|组|循环|厘米|毫米|米)/g,(_,n,u)=>n+" "+units[u]))||"Specification pending";
const packName=o=>window.RitaCustomerPresentation?.packEnglish(o)||o.pack;
const theme=({ "wisteria-edition":["#f2ecf9","#63527d","#80659d"], "snow-edition":["#edf5fa","#314e62","#50778f"], "sakura-edition":["#fff1f3","#794e62","#aa6f89"], "teddy-edition":["#f7e8eb","#263b55","#344c6c"], "rose-edition":["#f7e8eb","#62434c","#935b70"] })[Array.from(document.body.classList).find(c=>c.endsWith("-edition"))]||["#f5eee1","#51473c","#77634e"];
root.style.setProperty("--live-bg",theme[0]);root.style.setProperty("--live-ink",theme[1]);root.style.setProperty("--live-accent",theme[2]);
const css=document.createElement("style");css.textContent=`
#ritaLiveCatalog{display:block!important;color:var(--live-ink,#63527d);width:min(1160px,100%);margin:auto;padding:22px 18px 55px;font:15px/1.5 system-ui,sans-serif}
#ritaLiveCatalog *{box-sizing:border-box}#ritaLiveCatalog [hidden]{display:none!important}
#ritaLiveCatalog .live-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:13px 0;border-bottom:1px solid #7772;margin-bottom:22px}
#ritaLiveCatalog .live-brand{color:inherit;font:32px/1.1 Georgia,serif;letter-spacing:-1px;text-decoration:none}
#ritaLiveCatalog h1{font:32px/1.2 Georgia,serif;margin:6px 0 9px}#ritaLiveCatalog h2{font:22px/1.3 Georgia,serif}#ritaLiveCatalog h3{font-size:15px;margin:4px 0}
#ritaLiveCatalog p{margin:6px 0 10px}#ritaLiveCatalog .live-muted{font-size:13px;opacity:.8}
#ritaLiveCatalog .live-note{border:1px solid #7772;border-radius:12px;background:var(--live-bg,#f2ecf9);padding:13px 16px;margin:12px 0}
#ritaLiveCatalog .live-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#ritaLiveCatalog button,#ritaLiveCatalog select,#ritaLiveCatalog input,#ritaLiveCatalog .live-link{font:inherit;line-height:1.3;border:1px solid #7774;border-radius:9px;padding:10px 13px;background:#fffdfd;color:inherit;text-decoration:none;min-height:44px}
#ritaLiveCatalog [data-lang]{padding:4px 7px;min-height:27px;min-width:30px;font-size:10px}#ritaLiveCatalog button:hover,#ritaLiveCatalog .live-link:hover{background:var(--live-bg)}
#ritaLiveCatalog button:focus-visible,#ritaLiveCatalog a:focus-visible,#ritaLiveCatalog select:focus-visible,#ritaLiveCatalog input:focus-visible{outline:2px solid var(--live-accent);outline-offset:2px}
#ritaLiveCatalog .live-tools{display:grid;grid-template-columns:minmax(0,1fr) minmax(130px,220px);gap:8px;margin:16px 0}
#ritaLiveCatalog .live-tools input,#ritaLiveCatalog .live-tools select{width:100%;min-width:0}
#ritaLiveCatalog .live-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,245px),1fr));gap:12px}
#ritaLiveCatalog .live-card{display:flex;flex-direction:column;background:#fffdfd;border:1px solid #7772;border-radius:13px;overflow:hidden;min-width:0}
#ritaLiveCatalog .live-photo{width:100%;aspect-ratio:4/3;object-fit:contain;background:var(--live-bg);display:block}
#ritaLiveCatalog .live-image-placeholder{display:grid;place-items:center;width:100%;aspect-ratio:4/3;background:var(--live-bg);font-size:32px}
#ritaLiveCatalog .live-info{padding:12px;display:flex;flex-direction:column;flex:1;gap:6px}
#ritaLiveCatalog .live-title{border:none;background:transparent!important;font-weight:650;padding:0;text-align:left;min-height:0;overflow-wrap:anywhere;white-space:normal}
#ritaLiveCatalog .live-title:hover{text-decoration:underline}
#ritaLiveCatalog .live-reference{font-size:12px;background:var(--live-bg);border-radius:8px;padding:8px;overflow-wrap:anywhere}
#ritaLiveCatalog .live-details{display:grid;gap:11px;margin:12px 0}#ritaLiveCatalog .live-detail{background:var(--live-bg);padding:10px;border-radius:8px}
#ritaLiveCatalog .live-modal{border:1px solid #7774;border-radius:15px;width:min(760px,calc(100% - 24px));max-width:100%;max-height:90dvh;overflow:auto;color:var(--live-ink);background:#fffdfd;padding:18px;box-shadow:0 12px 38px #0003}
#ritaLiveCatalog .live-modal::backdrop{background:#30273788}
#ritaLiveCatalog .live-modal .live-photo{max-height:280px;object-fit:contain;aspect-ratio:auto;border-radius:8px}
#ritaLiveCatalog .live-modal-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
#ritaLiveCatalog .live-modal-head h2{margin:0;overflow-wrap:anywhere}#ritaLiveCatalog .live-modal-head button{flex:none}
#ritaLiveCatalog .live-sku-list{display:grid;gap:7px}
#ritaLiveCatalog .live-sku{border:1px solid #7773;padding:10px;border-radius:9px;display:grid;grid-template-columns:minmax(0,1.7fr) minmax(85px,.8fr) minmax(85px,.8fr);gap:8px;align-items:center;overflow-wrap:anywhere}
#ritaLiveCatalog .live-sku small{font-size:12px;display:block;opacity:.78}#ritaLiveCatalog .live-sku b{display:block}
#ritaLiveCatalog .live-error{padding:20px;border:1px solid #a44;border-radius:10px;background:#fff5f5}
@media(max-width:560px){#ritaLiveCatalog{padding:14px 12px 30px}#ritaLiveCatalog .live-brand{font-size:25px}#ritaLiveCatalog .live-tools{grid-template-columns:1fr}#ritaLiveCatalog .live-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#ritaLiveCatalog .live-info{padding:9px}#ritaLiveCatalog .live-sku{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}#ritaLiveCatalog .live-sku>div:first-child{grid-column:1/-1}}
`;document.head.append(css);
const status=s=>({Active:t("Active","已上架"),Draft:t("Draft","草稿"),Hidden:t("Hidden","隐藏"),Pending:t("Pending","待确认")})[s]||s||"—";
const categoryName=s=>({memos:t("Memo sheets","便签"),tapes:t("Tapes","胶带"),stickers:t("Stickers","贴纸"),other:t("Other","其它")})[s]||s||t("Uncategorized","未分类");
const verified=p=>p.options.filter(s=>!owner||s.publicVisible);
const reference=p=>t("MAIN series reference (not SKU quantity): ","MAIN 系列参考（并非独立 SKU 库存）：")+money(p.legacySeriesPrice)+" · "+t("Stock ","库存 ")+count(p.legacySeriesStock);
const image=p=>p.image?'<img class="live-photo" src="'+esc(window.RitaCustomerPresentation?.imageURL(p.image)||p.image)+'" alt="'+esc(name(p))+'" loading="lazy">':'<div class="live-image-placeholder" aria-label="'+t("No product image","暂无商品图")+'">✿</div>';
const cost=p=>{const a=verified(p).map(s=>s.price).filter(Number.isFinite);if(!a.length)return t("Options not yet available","独立规格尚未上架");return (Math.min(...a)===Math.max(...a)?money(a[0]):money(Math.min(...a))+" – "+money(Math.max(...a)))+" · "+a.length+" "+t("verified options","个已确认选项")};
const urlFor=(mode,id)=>location.pathname+"?"+(mode==="owner"?"preview=live":"live=1")+(id?"&product="+encodeURIComponent(id):"")+(language==="zh"?"&lang=zh":"");
function draw(){
 const head='<div class="live-head"><div class="live-brand">Rita’s <i>Journaling Nook</i></div><div class="live-actions"><button type="button" data-lang="en">EN</button><button type="button" data-lang="zh">中文</button><a class="live-link" href="'+esc(location.pathname+(language==="zh"?"?lang=zh":""))+'">'+t("Storefront","公开商城")+'</a>'+(owner?'<a class="live-link" href="/admin/#products">'+t("Admin","商品管理")+'</a><a class="live-link" href="'+esc(urlFor("public",showId))+'">'+t("Public data view","公开数据视图")+'</a>':'')+'</div></div>';
 const intro='<h1>'+t(owner?"Owner: actual catalog audit":"Live catalog",""+(owner?"店主：真实商品核对":"实时商品数据"))+'</h1><p>'+t("Read-only catalog directly from the current records. No simulated prices, no ordering.","直接读取当前表格的真实商品记录；没有示例价格，此页面不下单。")+'</p>';
 const note=data?'<div class="live-note">'+data.summary.series+" "+t("series","个主商品")+' · '+data.summary.verifiedOptions+" "+t("public verified SKUs","个可公开的已确认 SKU")+(owner?' · '+data.summary.skuRows+" "+t("recorded SKU rows","条 SKU 记录")+' · '+data.summary.activeSeries+" "+t("active series","个已上架主链接"):"")+'<p class="live-muted">'+t("Refreshed ","读取时间：")+esc(new Date(data.date).toLocaleString())+'</p><button type="button" id="liveRefresh">'+t("Refresh actual data","刷新真实数据")+'</button></div>':'';
 root.innerHTML=head+intro+note+(error?'<div class="live-error" role="alert">'+esc(error)+'<p><button id="liveRetry">'+t("Try again","重试")+'</button>'+(owner?' <a class="live-link" href="/admin/">'+t("Sign in","登录后台")+'</a>':'')+'</p></div>':!data?'<p role="status">'+t("Reading live catalog…","正在读取真实商品…")+'</p>':'<div class="live-tools"><input id="liveSearch" placeholder="'+t("Find by name, brand or SKU","搜索商品名称、编号、品牌或规格")+'" value="'+esc(query)+'"><select id="liveCategory"><option value="">'+t("All categories","全部分类")+'</option>'+[...new Set(data.items.map(p=>p.kind))].map(s=>'<option value="'+esc(s)+'" '+(category===s?"selected":"")+'>'+esc(categoryName(s))+'</option>').join("")+'</select></div><p id="liveCount" class="live-muted"></p><div id="liveGrid" class="live-grid"></div>')+'<dialog id="liveDialog" class="live-modal"></dialog>';
 root.querySelectorAll("[data-lang]").forEach(b=>b.onclick=()=>{language=b.dataset.lang;document.documentElement.lang=language;try{history.replaceState(null,"",urlFor(owner?"owner":"public",showId))}catch{}draw()});
 const refresh=root.querySelector("#liveRefresh");if(refresh)refresh.onclick=reload;
 const retry=root.querySelector("#liveRetry");if(retry)retry.onclick=reload;
 if(data&&!error){
  const search=root.querySelector("#liveSearch"),cat=root.querySelector("#liveCategory");
  search.oninput=()=>{query=search.value;cards()};cat.onchange=()=>{category=cat.value;cards()};cards();
  if(showId&&data.items.some(p=>p.id===showId))detail(showId,false);
 }
}
function cards(){
 const q=query.trim().toLowerCase(),items=data.items.filter(p=>(!category||p.kind===category)&&[p.id,p.name,p.brand,...p.options.map(s=>s.id+" "+s.style+" "+s.spec)].join(" ").toLowerCase().includes(q));
 root.querySelector("#liveCount").textContent=items.length+" "+t("series","个商品系列");
 const grid=root.querySelector("#liveGrid");grid.innerHTML=items.map(p=>'<article class="live-card">'+image(p)+'<div class="live-info">'+(owner?'<div class="live-muted">'+esc(p.id)+' · '+esc(status(p.status))+'</div>':'')+'<button type="button" class="live-title" data-open="'+esc(p.id)+'">'+esc(name(p))+'</button><strong>'+esc(cost(p))+'</strong>'+''+'</div></article>').join("")||'<p>'+t("No matching series","没有匹配商品")+'</p>';
 grid.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>detail(b.dataset.open,true));
}
function detail(id,push){
 const p=data.items.find(s=>s.id===id),dlg=root.querySelector("#liveDialog");if(!p||!dlg)return;
 showId=id;if(push){try{history.replaceState(null,"",urlFor(owner?"owner":"public",id))}catch{}}
 const media=window.RitaCustomerPresentation,navigation=media?.productNavigation(id,media.gridProductIds(root.querySelector("#liveGrid"),"[data-open]","data-open"),data.items,language);
 const labels={material:t("Material","材质"),dimensions:t("Dimensions","尺寸"),texture:t("Texture","纹理"),finish:t("Finish","工艺"),detailSummary:t("Details","说明")};
 const details=p.details.map(d=>'<div class="live-detail"><b>'+esc(language==="zh"?d.style:en(d.styleEn)||en(d.style)||(d.style==="默认款"?"Standard":"Style"))+'</b>'+Object.keys(labels).filter(k=>language==="zh"?d[k]:en(d[k+"En"])||en(d[k])).map(k=>'<div>'+esc(labels[k])+': '+esc(language==="zh"?d[k]:en(d[k+"En"])||en(d[k]))+'</div>').join("")+'</div>').join("");
 const sku=p.options.map(s=>'<div class="live-sku"><div><b>'+esc((language==="zh"?s.style||"默认款":en(s.styleEn)||en(s.style)||(s.style&&s.style!=="默认款"?"Style":"Standard"))+" · "+t(packName(s),s.pack))+'</b><span>'+esc(specText(s)||t("Unconfirmed","待核实"))+'</span>'+(owner?'<small>'+esc(s.id+' · '+status(s.status))+'</small>'+(s.rawSpec&&s.rawSpec!==s.spec?'<small>'+esc(t("Original SKU specification: ","原 SKU 规格：")+s.rawSpec)+'</small>':"")+(s.reason?'<small>'+esc(s.reason)+'</small>':""):'')+'</div><div><small>'+t("Actual price","实际售价")+'</small><b>'+window.RitaCustomerPresentation.salePriceMarkup(s)+'</b></div><div><small>'+t("Actual stock","实际库存")+'</small><b>'+esc(count(s.stock))+(s.stock===0?' · '+t("Sold out","售罄"):'')+'</b></div></div>').join("");
 dlg.innerHTML='<div class="live-modal-head"><h2>'+esc(name(p))+'</h2><button type="button" id="liveClose" aria-label="'+t("Close","关闭")+'">✕</button></div>'+(navigation?.html||"")+(owner?'<p class="live-muted">'+esc(p.id+" · "+status(p.status))+'</p>':'')+image(p)+(owner?'<details class="live-note"><summary>'+t("Historical references only","旧系列参考（仅历史）")+'</summary><div>'+esc(reference(p))+(legacy.has(p.id)?'<div class="live-muted">'+t("Original page fixed price ","旧商城页面固定价格：")+esc(money(legacy.get(p.id).price))+'</div>':'')+'</div></details>':'')+(owner?'<h3>'+t('MAIN source styles and specifications','MAIN 当前款式与规格')+'</h3><p>'+esc(p.mainStyle||"—")+'</p><p style="overflow-wrap:anywhere">'+esc(p.mainSpec||"—")+'</p>':'')+(details?'<div class="live-details">'+details+'</div>':'')+'<h3>'+t(owner?"Actual SKU rows (including unpublished)":"Available sizes",owner?"真实 SKU（含未上架记录）":"售卖规格")+'</h3><div class="live-sku-list">'+(sku||'<div class="live-note">'+t("No verified public SKU yet. This series remains visible.","尚无已确认的独立 SKU，系列仍然展示。")+'</div>')+'</div><p class="live-muted">'+t("Read only. Orders are disabled in this live-data view.","仅核对数据，本页面不可下单。")+'</p>';
 dlg.querySelector("#liveClose").onclick=()=>dlg.close();dlg.onclose=()=>{showId="";try{history.replaceState(null,"",urlFor(owner?"owner":"public",""))}catch{}};
 if(!dlg.open)dlg.showModal();dlg.scrollTop=0;media?.bindProductNavigation(dlg,navigation,next=>detail(next,true));
}
async function reload(){
 if(loading||document.hidden)return;loading=true;error="";if(!data)draw();
 try{const r=await fetch(owner?"/api/admin/catalog-live":"/api/catalog-live",{cache:"no-store",credentials:owner?"same-origin":"omit"});if(!r.ok)throw Error("HTTP "+r.status);const next=await r.json();if(next.mode!==(owner?"owner":"public")||!Array.isArray(next.items)||!next.summary)throw Error("Invalid catalog");data=next;
 }catch{error=t(owner?"Unable to read owner data. Sign in to the admin workspace and try again.":"Live catalog temporarily unavailable. No cached or example stock is shown.",owner?"无法读取店主真实数据，请先登录后台后重试。":"实时商品暂不可用，不显示缓存或示例库存。");data=null}
 finally{loading=false;draw()}
}
document.documentElement.lang=language;draw();reload();setInterval(reload,45000);window.addEventListener("focus",reload);window.addEventListener("pageshow",reload);document.addEventListener("visibilitychange",()=>{if(!document.hidden)reload()});
})();