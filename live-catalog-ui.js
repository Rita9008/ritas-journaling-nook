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
let language=params.get("lang")==="en"?"en":owner?"zh":params.get("lang")==="zh"?"zh":"en";
const t=(en,zh)=>language==="zh"?zh:en;
let data=null,error="",loading=false,query="",category="",showId=params.get("product")||"",chosenStyle="",chosenSku=params.get("sku")||"",photoUrl="",visualDraft=null,visualSaving=false;
let legacy=new Map();try{if(typeof products!=="undefined"&&Array.isArray(products))legacy=new Map(products.map(p=>[p.id,{price:p.price,en:p.en,zh:p.zh}]))}catch{}
const cleanTitle=v=>String(v??"").trim().replace(/\.(?:jpe?g|png|webp|gif|heic)$/i,"");
const en=v=>{const x=cleanTitle(v);return x&&!/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(x)?x:""};
const rawName=p=>{if(owner)return language==="zh"?cleanTitle(p.nameZh||p.name)||p.id:en(p.nameEn)||en(legacy.get(p.id)?.en)||p.id;const clean=v=>cleanTitle(v).split(p.id).join("").replace(/^[\s·_-]+|[\s·_-]+$/g,"");return language==="zh"?(clean(p.nameZh||p.name).length<=23&&clean(p.nameZh||p.name)?clean(p.nameZh||p.name):legacy.get(p.id)?.zh||[p.brand,"文具"].filter(Boolean).join(" ")):(en(p.nameEn)&&!en(p.nameEn).includes(p.id)?en(p.nameEn):en(legacy.get(p.id)?.en)||clean(p.nameEn)||[p.brand,"Stationery"].filter(Boolean).join(" "))};
const name=p=>{const title=rawName(p);if(!/^Molinta_/i.test(p.id||""))return title;const short=title.replace(/^(?:(?:Molinta\s*\/\s*ZZOTON|ZZOTON\s*\/\s*Molinta|Molinta|ZZOTON|卓大王)(?:\s*[·:：—–-]\s*|\s*))+\s*/i,"").trim();return (language==="zh"?"卓大王":"Molinta / ZZOTON")+(short?" · "+short:"");};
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
#ritaLiveCatalog .visual-image-editor{border:1px solid var(--live-accent);padding:10px}.visual-photo-tools,.visual-sku-scope{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:7px 0}.visual-sku-scope{padding:8px;border:1px dashed #7775;border-radius:7px}.visual-sku-scope b{flex:1 0 100%}.visual-current-sku-photo{width:52px;height:52px;object-fit:contain}#ritaLiveCatalog .audit-facts{display:grid;gap:5px;overflow-wrap:anywhere}#ritaLiveCatalog .audit-facts span{display:block}#ritaLiveCatalog .live-error{padding:20px;border:1px solid #a44;border-radius:10px;background:#fff5f5}
@media(max-width:560px){#ritaLiveCatalog{padding:14px 12px 30px}#ritaLiveCatalog .live-brand{font-size:25px}#ritaLiveCatalog .live-tools{grid-template-columns:1fr}#ritaLiveCatalog .live-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#ritaLiveCatalog .live-info{padding:9px}#ritaLiveCatalog .live-sku{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}#ritaLiveCatalog .live-sku>div:first-child{grid-column:1/-1}}
`;document.head.append(css);
const status=s=>({Active:t("Active","已上架"),Draft:t("Draft","草稿"),Hidden:t("Hidden","隐藏"),Pending:t("Pending","待确认")})[s]||s||"—";
const categoryName=s=>({memos:t("Memo sheets","便签"),tapes:t("Tapes","胶带"),stickers:t("Stickers","贴纸"),other:t("Other","其它")})[s]||s||t("Uncategorized","未分类");
const verified=p=>p.options.filter(s=>!owner||s.publicVisible);
const reference=p=>t("MAIN series reference (not SKU quantity): ","MAIN 系列参考（并非独立 SKU 库存）：")+money(p.legacySeriesPrice)+" · "+t("Stock ","库存 ")+count(p.legacySeriesStock);
const image=p=>p.image?'<img class="live-photo" style="object-fit:'+(p.imageFit==="cover"?"cover":"contain")+'" src="'+esc(window.RitaCustomerPresentation?.imageURL(p.image)||p.image)+'" alt="'+esc(name(p))+'" loading="lazy" referrerpolicy="no-referrer">':'<div class="live-image-placeholder" aria-label="'+t("No product image","暂无商品图")+'">✿</div>';
const cost=p=>{const a=verified(p).map(s=>s.price).filter(Number.isFinite);if(!a.length)return t("Options not yet available","独立规格尚未上架");return (Math.min(...a)===Math.max(...a)?money(a[0]):money(Math.min(...a))+" – "+money(Math.max(...a)))+" · "+a.length+" "+t("verified options","个已确认选项")};
const urlFor=(mode,id)=>(mode==="owner"?"/wisteria?preview=live":"/wisteria?view=customer")+(id?"&product="+encodeURIComponent(id):"")+(mode==="owner"&&id===showId&&chosenSku?"&sku="+encodeURIComponent(chosenSku):"")+(language==="zh"?"&lang=zh":"&lang=en");
function draw(){
 const head='<div class="live-head"><div class="live-brand">Rita’s <i>Journaling Nook</i></div><div class="live-actions"><button type="button" data-lang="en">EN</button><button type="button" data-lang="zh">中文</button><a class="live-link" href="'+esc("/wisteria"+(language==="zh"?"?lang=zh":""))+'">'+t("Storefront","公开商城")+'</a>'+(owner?'<a class="live-link" href="/admin/#products">'+t("Admin","商品管理")+'</a><a class="live-link" href="'+esc(urlFor("public",showId))+'">'+t("Customer storefront","顾客版商城")+'</a>':'')+'</div></div>';
 const intro='<h1>'+t(owner?"Owner: visual editing and audit":"Live catalog",""+(owner?"店主：视觉调试与审计":"实时商品数据"))+'</h1><p>'+t(owner?"Owner visual editing and live audit. Orders disabled.":"Read-only catalog directly from the current records. No simulated prices, no ordering.",owner?"店主视觉调试与真实库存审计；可维护图片，不下单，不扣库存。":"直接读取当前表格的真实商品记录；没有示例价格，此页面不下单。")+'</p>';
 const note=data?'<div class="live-note"><span id="liveSaveNotice" role="status"></span>'+data.summary.series+" "+t("series","个主商品")+' · '+data.summary.verifiedOptions+" "+t("public verified SKUs","个可公开的已确认 SKU")+(owner?' · '+data.summary.skuRows+" "+t("recorded SKU rows","条 SKU 记录")+' · '+data.summary.activeSeries+" "+t("active series","个已上架主链接"):"")+'<p class="live-muted">'+t("Refreshed ","读取时间：")+esc(new Date(data.date).toLocaleString())+'</p><button type="button" id="liveRefresh">'+t("Refresh actual data","刷新真实数据")+'</button></div>':'';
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
 grid.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>detail(b.dataset.open,true));if(owner)grid.querySelectorAll(".live-card .live-photo,.live-card .live-image-placeholder").forEach((img,i)=>{img.style.cursor="pointer";img.onclick=()=>detail(items[i].id,true);});
}
function detail(id,push){
 const p=data.items.find(s=>s.id===id),dlg=root.querySelector("#liveDialog");if(!p||!dlg)return;
 if(showId!==id){if(visualSaving)return;if(visualDraft?.dirty&&!confirm("图片修改尚未保存，确认放弃？"))return;visualDraft=null;chosenStyle="";chosenSku="";photoUrl="";}showId=id;if(push){try{history.replaceState(null,"",urlFor(owner?"owner":"public",id))}catch{}}
 const media=window.RitaCustomerPresentation,navigation=media?.productNavigation(id,media.gridProductIds(root.querySelector("#liveGrid"),"[data-open]","data-open"),data.items,language);
 const labels={material:t("Material","材质"),dimensions:t("Dimensions","尺寸"),texture:t("Texture","纹理"),finish:t("Finish","工艺"),detailSummary:t("Details","说明")};
 const details=p.details.map(d=>'<div class="live-detail"><b>'+esc(language==="zh"?d.style:en(d.styleEn)||en(d.style)||(d.style==="默认款"?"Standard":"Style"))+'</b>'+Object.keys(labels).filter(k=>language==="zh"?d[k]:en(d[k+"En"])||en(d[k])).map(k=>'<div>'+esc(labels[k])+': '+esc(language==="zh"?d[k]:en(d[k+"En"])||en(d[k]))+'</div>').join("")+'</div>').join("");
 if(owner){ownerDetail(p,dlg,media,navigation,labels);return;}
 const sku=p.options.map(s=>'<div class="live-sku"><div><b>'+esc((language==="zh"?s.style||"默认款":en(s.styleEn)||en(s.style)||(s.style&&s.style!=="默认款"?"Style":"Standard"))+" · "+t(packName(s),s.pack))+'</b><span>'+esc(specText(s)||t("Unconfirmed","待核实"))+'</span>'+(owner?'<small>'+esc(s.id+' · '+status(s.status))+'</small>'+(s.rawSpec&&s.rawSpec!==s.spec?'<small>'+esc(t("Original SKU specification: ","原 SKU 规格：")+s.rawSpec)+'</small>':"")+(s.reason?'<small>'+esc(s.reason)+'</small>':""):'')+'</div><div><small>'+t("Actual price","实际售价")+'</small><b>'+window.RitaCustomerPresentation.salePriceMarkup(s)+'</b></div><div><small>'+t("Actual stock","实际库存")+'</small><b>'+esc(count(s.stock))+(s.stock===0?' · '+t("Sold out","售罄"):'')+'</b></div></div>').join("");
 dlg.innerHTML='<div class="live-modal-head"><h2>'+esc(name(p))+'</h2><button type="button" id="liveClose" aria-label="'+t("Close","关闭")+'">✕</button></div>'+(navigation?.html||"")+(owner?'<p class="live-muted">'+esc(p.id+" · "+status(p.status))+'</p>':'')+image(p)+(owner?'<details class="live-note"><summary>'+t("Historical references only","旧系列参考（仅历史）")+'</summary><div>'+esc(reference(p))+(legacy.has(p.id)?'<div class="live-muted">'+t("Original page fixed price ","旧商城页面固定价格：")+esc(money(legacy.get(p.id).price))+'</div>':'')+'</div></details>':'')+(owner?'<h3>'+t('MAIN source styles and specifications','MAIN 当前款式与规格')+'</h3><p>'+esc(p.mainStyle||"—")+'</p><p style="overflow-wrap:anywhere">'+esc(p.mainSpec||"—")+'</p>':'')+(details?'<div class="live-details">'+details+'</div>':'')+'<h3>'+t(owner?"Actual SKU rows (including unpublished)":"Available sizes",owner?"真实 SKU（含未上架记录）":"售卖规格")+'</h3><div class="live-sku-list">'+(sku||'<div class="live-note">'+t("No verified public SKU yet. This series remains visible.","尚无已确认的独立 SKU，系列仍然展示。")+'</div>')+'</div><p class="live-muted">'+t("Read only. Orders are disabled in this live-data view.","仅核对数据，本页面不可下单。")+'</p>';
 dlg.querySelector("#liveClose").onclick=()=>dlg.close();dlg.onclose=()=>{showId="";try{history.replaceState(null,"",urlFor(owner?"owner":"public",""))}catch{}};
 if(!dlg.open)dlg.showModal();dlg.scrollTop=0;media?.bindProductNavigation(dlg,navigation,next=>detail(next,true));
}
// Authenticated owner-only hierarchy: never load unpublished information in public mode.
function ownerModel(p,media){
 const key=v=>String(v||"").trim()||"默认款",whole=new Set(["整包","整套","全套","__whole__"]),current=p.options.filter(s=>s.current===true),history=p.options.filter(s=>s.current!==true);
 const defs=p.styles||[],names=[...new Set([...defs.map(d=>key(d.style)),...(p.details||[]).map(d=>key(d.style)),...current.map(d=>key(d.style))])],named=names.filter(k=>k!=="默认款"&&!whole.has(k));
 const shared=named.length?current.filter(x=>whole.has(key(x.style))||(!x.style&&x.pack==="整包")):[];
 const groups=names.filter(k=>!whole.has(k)&&!(k==="默认款"&&named.length&&!current.some(s=>key(s.style)===k&&!shared.includes(s)))).map(k=>{const rows=current.filter(s=>key(s.style)===k&&!shared.includes(s)),def=defs.find(d=>key(d.style)===k),d=(p.details||[]).find(d=>key(d.style)===k);return {key:k,rows,d,def,visual:media?.styleVisual(p.id,k,rows,def?.styleImage||d?.styleImage)}});
 if(!groups.length)groups.push({key:"默认款",rows:current.filter(s=>!shared.includes(s)),d:(p.details||[])[0]});
 return {groups,shared,history};
}
function ownerDetail(p,dlg,media,navigation,labels){
 const model=ownerModel(p,media);let g=model.groups.find(g=>g.key===chosenStyle)||model.groups.find(g=>g.rows.some(s=>s.id===chosenSku))||model.groups[0];chosenStyle=g.key;
 const options=[...g.rows,...model.shared];let picked=options.find(s=>s.id===chosenSku)||options[0]||null;chosenSku=picked?.id||"";
 const old=window.RitaLegacyMedia?.get(p.id),baseImages=media?.gallery(p.id,media.imageURL(p.image),[...(p.galleryOrder||[]),...(old?.images||[])],p.options.filter(s=>s.publicVisible))||[p.image].filter(Boolean),images=visualDraft?.id===p.id?visualDraft.images:baseImages;
 let i=Math.max(0,images.findIndex(x=>x===photoUrl||media?.driveId(x)&&media.driveId(x)===media.driveId(photoUrl)));photoUrl=images[i]||"";
 const styleLabel=g=>language==="zh"?g.key:(en(g.def?.styleEn)||en(g.d?.styleEn)||en(g.key)||"Style")+" · "+g.key;
 const sale=s=>media?.salePriceMarkup(s)||esc(money(s.price));
 const state=s=>esc(status(s.status))+(s.publicVisible?" · "+t("Visible to customers","顾客可见"):" · "+t("Not public","顾客不可见"));
 const specs=s=>'<span>'+esc(t("SKU","SKU 编号")+'：'+s.id)+'</span><span>'+esc(t("Original style","原款式")+'：'+(s.style||"默认款"))+'</span><span>'+esc(t("Package / spec","包装 / 规格")+'：'+s.pack+' · '+(s.spec||"—"))+'</span>'+(s.rawSpec&&s.rawSpec!==s.spec?'<span>'+esc(t("Raw SKU spec","原始 SKU 规格")+'：'+s.rawSpec)+'</span>':'')+(s.saleQuantity!=null?'<span>'+esc(t("Sale quantity / full quantity","售卖量 / 原包装总量")+'：'+s.saleQuantity+' / '+(s.packTotal??'—')+' '+(s.unit||''))+'</span>':'')+(s.weight!=null?'<span>'+esc(t("Weight","重量")+'：'+s.weight+' g')+'</span>':'')+'<span>'+esc(t("Actual stock","实际库存")+'：'+count(s.stock))+'</span><span>'+t("Actual price","实际售价")+'：'+sale(s)+'</span><span>'+state(s)+'</span>'+(s.reason?'<span>'+esc(s.reason)+'</span>':'');
 const keywords=g.d?Object.keys(labels).filter(k=>g.d[k]).map(k=>'<span>'+esc(labels[k]+"："+(language==="zh"?g.d[k]:en(g.d[k+"En"])||g.d[k]))+'</span>').join(""):"";
 const auditLink=(id)=>"/admin/?focus="+encodeURIComponent(id)+"#stock";
 const adminLink="/admin/?focus="+encodeURIComponent(p.id)+"#products";
 const links='<div class="live-actions"><a class="live-link" href="'+esc(adminLink)+'" target="_blank" rel="noopener">商品管理 ↗</a><a class="live-link" href="'+esc(auditLink(p.id))+'" target="_blank" rel="noopener">本商品库存审计 ↗</a>'+(picked?'<a class="live-link" href="'+esc(auditLink(picked.id))+'" target="_blank" rel="noopener">当前 SKU 库存 / 分装 ↗</a>':'')+'<a class="live-link" href="/wisteria?product='+encodeURIComponent(p.id)+'" target="_blank" rel="noopener">顾客页面 ↗</a></div>';
 const gallery=images.length?'<div class="rjn-customer-hero" id="auditHero" data-image-fit="'+(p.imageFit==="cover"?"cover":"contain")+'"><img class="rjn-style-img" referrerpolicy="no-referrer" src="'+esc(photoUrl)+'" alt="'+esc(name(p))+'"></div><div class="rjn-customer-gallery">'+images.map((src,j)=>'<button type="button" data-audit-photo="'+j+'" class="'+(j===i?"selected":"")+'"><img loading="lazy" referrerpolicy="no-referrer" src="'+esc(src)+'" alt="'+(j+1)+'"></button>').join("")+'</div>':image(p);
 const editor=visualDraft?.id===p.id?'<div class="live-note visual-image-editor"><h3>图片设置 · 本地预览（保存后同步）</h3><p>第一张为主图，其他照片仅调整顺序；款式照片只绑定当前选中的具体 SKU。</p><div class="visual-photo-tools"><button id="visualCover" type="button" '+(i===0&&media.driveId(p.imageRaw)===media.driveId(photoUrl)?'disabled':'')+'>设为主图</button><button id="visualUp" type="button" '+(i<=1?'disabled':'')+'>提前一位 ↑</button><button id="visualDown" type="button" '+(i===0||i>=images.length-1?'disabled':'')+'>推后一位 ↓</button><span>第 '+(i+1)+' / '+images.length+' 张'+(i===0?' · 当前主图':'')+'</span></div>'+ (picked?'<div class="visual-sku-scope"><b>仅此 SKU：'+esc(picked.id+' · '+picked.style+' · '+picked.pack)+'</b>'+((visualDraft.skuEdits[picked.id]?.image||picked.image)?'<img class="visual-current-sku-photo" loading="lazy" referrerpolicy="no-referrer" src="'+esc(media.imageURL(visualDraft.skuEdits[picked.id]?.image||picked.image,160))+'" alt="当前SKU图片">':'')+'<button type="button" id="visualBind">将当前照片设为此 SKU 图</button>'+ (visualDraft.skuEdits[picked.id]?'<button type="button" id="visualUndoSku">撤销此SKU调整</button>':'')+'<small>'+esc(visualDraft.skuEdits[picked.id]?'待保存新图':'尚未更改此 SKU 图')+'</small></div>':'')+'<p>待保存：相册 '+(visualDraft.galleryChanged?'已调整':'未修改')+' · '+Object.keys(visualDraft.skuEdits).length+' 个独立 SKU 图</p><div class="live-actions"><button type="button" id="visualSave" '+(!visualDraft.dirty||visualSaving?'disabled':'')+'>保存图片设置</button><button type="button" id="visualCancel" '+(visualSaving?'disabled':'')+'>取消修改</button></div><p id="visualMessage" role="status">'+esc(visualDraft.message||"")+'</p></div>':p.galleryReady&&images.length?'<div class="live-actions"><button type="button" id="visualEdit">调整图片顺序 / 主图 / SKU 图</button></div>':'<p class="live-muted">图片设置暂不可用，请刷新。</p>';
 const styles='<h3>2 · '+t("Style / original code","二级款式 / 原编号")+'</h3><div class="rjn-customer-style-grid">'+model.groups.map((x,j)=>'<button type="button" data-audit-style="'+j+'" aria-pressed="'+String(x===g)+'">'+(x.visual?'<span class="rjn-visual-frame">'+media.visualMarkup(x.visual,x.key)+'</span>':'')+'<span>'+esc(styleLabel(x))+'</span></button>').join("")+'</div>';
 const packs='<h3>3 · '+t("Package / SKU","三级规格 / SKU")+'</h3><div class="rjn-customer-pack-grid">'+options.map((s,j)=>'<button type="button" data-audit-pack="'+j+'" aria-pressed="'+String(s===picked)+'"><span class="rjn-pack-label"><b>'+esc(t(packName(s),s.pack))+'</b><small>'+esc(specText(s)||"—")+'</small><small>'+esc(s.id)+'</small></span><span class="rjn-pack-price">'+sale(s)+'</span><small>'+esc(t("Stock ","库存 ")+count(s.stock))+'</small></button>').join("")+'</div>';
 dlg.innerHTML='<div class="live-modal-head"><h2>'+esc(name(p))+'</h2><button type="button" id="liveClose">✕</button></div>'+(navigation?.html||"")+'<p class="live-muted">1 · '+esc(p.id+" · "+status(p.status))+'</p>'+links+gallery+editor+styles+'<div class="rjn-customer-keywords">'+keywords+'</div>'+packs+'<div class="live-note audit-facts" role="status">'+(picked?specs(picked):t("No current SKU in this style","当前款式未建立对应 SKU"))+'</div>'+(model.history.length?'<details class="live-note"><summary>'+t("Historical / unmatched SKU","历史 / 未匹配 SKU")+' · '+model.history.length+'</summary>'+model.history.map(s=>'<div class="audit-facts live-sku">'+specs(s)+'</div>').join("")+'</details>':'')+'<details class="live-note"><summary>'+t("Original MAIN data","MAIN 原始款式与规格")+'</summary><p>'+esc(p.mainStyle||"—")+'</p><p>'+esc(p.mainSpec||"—")+'</p></details><p class="live-muted">'+t("Read only · no real orders or stock changes.","仅供店主测试，不下单、不扣库存。")+'</p>';
 dlg.querySelector("#liveClose").onclick=()=>{if(visualSaving)return;if(visualDraft?.dirty&&!confirm("图片修改尚未保存，确认放弃？"))return;visualDraft=null;dlg.close()};dlg.oncancel=e=>{if(visualSaving||visualDraft?.dirty&&!confirm("图片修改尚未保存，确认放弃？"))e.preventDefault();else visualDraft=null;};dlg.onclose=()=>{visualDraft=null;showId="";chosenStyle="";chosenSku="";photoUrl="";try{history.replaceState(null,"",urlFor("owner",""))}catch{}};
 function redraw(){const y=dlg.scrollTop;ownerDetail(p,dlg,media,navigation,labels);dlg.scrollTop=y;}
 const field=id=>dlg.querySelector("#"+id),on=(id,fn)=>{const b=field(id);if(b)b.onclick=fn};
 on("visualEdit",()=>{visualDraft={id:p.id,images:[...baseImages],baseImages:[...baseImages],skuEdits:Object.create(null),galleryChanged:false,dirty:false,message:"",expected:{image:p.imageRaw,galleryOrder:p.galleryOrderRaw,lastEditedAt:p.lastEditedAt}};redraw();});
 const mark=()=>{visualDraft.galleryChanged=JSON.stringify(visualDraft.images)!==JSON.stringify(visualDraft.baseImages)||visualDraft.forceCover===true;visualDraft.dirty=visualDraft.galleryChanged||Object.keys(visualDraft.skuEdits).length>0;};
 const move=to=>{if(!visualDraft||visualSaving||to<0||to>=images.length)return;const v=visualDraft.images.splice(i,1)[0];visualDraft.images.splice(to,0,v);photoUrl=v;mark();redraw();};
 on("visualCover",()=>{if(visualDraft&&media.driveId(p.imageRaw)!==media.driveId(photoUrl)){visualDraft.forceCover=true;}move(0);});on("visualUp",()=>{if(i>1)move(i-1)});on("visualDown",()=>{if(i>0)move(i+1)});
 on("visualBind",()=>{if(!picked||!visualDraft||visualSaving||!photoUrl)return;if(media.driveId(picked.imageRaw)===media.driveId(photoUrl)){delete visualDraft.skuEdits[picked.id];}else visualDraft.skuEdits[picked.id]={id:picked.id,expected:picked.imageRaw||"",image:photoUrl};mark();redraw();});
 on("visualUndoSku",()=>{if(picked&&visualDraft&&!visualSaving){delete visualDraft.skuEdits[picked.id];mark();redraw();}});
 on("visualCancel",()=>{if(visualSaving)return;visualDraft=null;photoUrl=baseImages[0]||"";redraw();});
 on("visualSave",async()=>{if(!visualDraft?.dirty||visualSaving)return;if(!confirm("确认保存此商品的主图 / 相册顺序及 "+Object.keys(visualDraft.skuEdits).length+" 个明确选择的 SKU 图片？不会修改库存或价格。"))return;
  const draft=visualDraft;visualSaving=true;draft.message="正在保存并回读核实…";redraw();
  try{const response=await fetch("/api/admin/catalog",{method:"PATCH",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"visual_save",confirmed:true,id:draft.id,expected:draft.expected,cover:draft.images[0],gallery:draft.images,galleryChanged:draft.galleryChanged,skuEdits:Object.values(draft.skuEdits)})});const d=await response.json();if(!response.ok||!d.ok)throw Error(d.error||"图片保存未确认");visualDraft=null;visualSaving=false;await reload();const n=root.querySelector("#liveSaveNotice");if(n)n.textContent="图片设置已保存并回读核对 · "+p.id;return;}
  catch(e){draft.message=(e.message||"保存未确认")+"；请刷新核实后再操作，勿重复提交。";visualSaving=false;redraw();}
 });
 dlg.querySelectorAll("[data-audit-style]").forEach(b=>b.onclick=()=>{let x=model.groups[Number(b.dataset.auditStyle)];chosenStyle=x.key;chosenSku="";photoUrl=x.visual?.url||images[0]||"";redraw();try{history.replaceState(null,"",urlFor("owner",p.id))}catch{}});
 dlg.querySelectorAll("[data-audit-pack]").forEach(b=>b.onclick=()=>{chosenSku=options[Number(b.dataset.auditPack)].id;try{history.replaceState(null,"",urlFor("owner",p.id))}catch{}redraw();});
 dlg.querySelectorAll("[data-audit-photo]").forEach(b=>b.onclick=()=>{photoUrl=images[Number(b.dataset.auditPhoto)];redraw();});
 if(!dlg.open)dlg.showModal();media?.bindProductNavigation(dlg,navigation,next=>detail(next,true));
}
async function reload(){
 if(loading||document.hidden||visualDraft||visualSaving)return;loading=true;error="";if(!data)draw();
 try{const r=await fetch(owner?"/api/admin/catalog-live":"/api/catalog-live",{cache:"no-store",credentials:owner?"same-origin":"omit"});if(!r.ok)throw Error("HTTP "+r.status);const next=await r.json();if(next.mode!==(owner?"owner":"public")||!Array.isArray(next.items)||!next.summary)throw Error("Invalid catalog");data=next;for(const p of next.items)window.RitaCustomerPresentation?.setImageVersions?.(p.imageVersions||{});
 }catch{error=t(owner?"Unable to read owner data. Sign in to the admin workspace and try again.":"Live catalog temporarily unavailable. No cached or example stock is shown.",owner?"无法读取店主真实数据，请先登录后台后重试。":"实时商品暂不可用，不显示缓存或示例库存。");data=null}
 finally{loading=false;draw()}
}
document.documentElement.lang=language;draw();reload();setInterval(reload,45000);window.addEventListener("focus",reload);window.addEventListener("pageshow",reload);document.addEventListener("visibilitychange",()=>{if(!document.hidden)reload()});
})();