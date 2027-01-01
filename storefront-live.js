/* Normal storefront: same themed layout, fresh server-projected MAIN/SKU data.
 * TEST checkout only: orders are simulated, no real reservation, payment or shipment. */
(function(){
"use strict";
const q=new URLSearchParams(location.search);
if(q.get("live")==="1"||["live","sku","customer"].includes(q.get("preview")))return;
const fmt=n=>Number.isFinite(n)?"$"+n.toFixed(2):"—";
const getOpts=p=>Array.isArray(p.options)?p.options:[];
const prices=p=>getOpts(p).map(x=>x.price).filter(x=>Number.isFinite(x)&&x>0);
const priceText=p=>{let a=prices(p);return !a.length?t("Coming soon","即将上架"):Math.min(...a)===Math.max(...a)?fmt(a[0]):t("From ","起 ")+fmt(Math.min(...a))};
const bestOption=p=>getOpts(p).filter(x=>Number.isFinite(x.price)&&x.price>0).sort((a,b)=>a.price-b.price||(a.originalPrice||a.price)-(b.originalPrice||b.price))[0];
const saleCardPrice=p=>{const o=bestOption(p);if(!o)return esc(priceText(p));const a=prices(p),prefix=Math.min(...a)===Math.max(...a)?"":t("From ","起 ");return window.RitaCustomerPresentation.salePriceMarkup(o,{prefix})};
const avail=p=>{let opts=getOpts(p),n=opts.filter(x=>x.stock>0).length;return !opts.length?"":n?(lang==="zh"?n+" 款有货":n+(n===1?" option":" options")):t("Sold out","售罄")};
const image=(src,id,name)=>src?'<img class="photo" loading="lazy" referrerpolicy="no-referrer" src="'+esc(window.RitaCustomerPresentation?.imageURL(src,360)||src)+'" alt="'+esc(name)+'" data-detail="'+esc(id)+'">':'<button type="button" class="photo rjn-no-image" data-detail="'+esc(id)+'" aria-label="'+esc(name)+'">✿</button>';
const legacy=window.RitaLegacyMedia||new Map();const BAG_KEY="ritaPublicPreviewBagV1";cart=[];orders=[];
try{const v=JSON.parse(localStorage.getItem(BAG_KEY)||"[]");if(Array.isArray(v))cart=v.filter(x=>x&&typeof x.id==="string"&&typeof x.skuId==="string"&&Number.isSafeInteger(x.qty)&&x.qty>0).slice(0,500);}catch{}
function savePreviewBag(){try{localStorage.setItem(BAG_KEY,JSON.stringify(cart));}catch{}$("cartBtn").textContent=t("Bag","购物车")+" ("+cart.reduce((n,x)=>n+x.qty,0)+")";}
function cartQuantity(skuId){return cart.filter(x=>x.skuId===skuId).reduce((n,x)=>n+x.qty,0);}
function canAddSku(o){return state==="ready"&&o&&Number.isSafeInteger(o.stock)&&o.stock>cartQuantity(o.id)&&Number.isFinite(o.price)&&o.price>0;}
function queueSku(p,o,qty=1){if(!canAddSku(o)||!Number.isSafeInteger(qty)||qty<1||cartQuantity(o.id)+qty>o.stock){toast(t("Stock has changed — unavailable","库存已发生变化，暂不可购买"));return false;}const existing=cart.find(x=>x.skuId===o.id);if(existing)existing.qty+=qty;else{const model=productGroups(p),g=model.groups.find(g=>g.rows.includes(o));cart.push({id:p.id,skuId:o.id,qty,name:displayName(p),style:g?.label||t("Full set","整套"),pack:t(packName(o),o.pack),spec:specText(o)});}savePreviewBag();toast(t("Added to your test bag","已加入测试购物车"));return true;}

const txt=v=>String(v??"").trim().replace(/\s+/g," ");
const cjk=/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const enText=v=>{const s=txt(v);return s&&!cjk.test(s)?s:""};
const labelsByKind={memos:["Memo sheets","便签"],tapes:["Decorative tape","胶带"],stickers:["Stickers","贴纸"],mixed:["Stationery collection","文具系列"],"stamp impression":["Stamp impressions","盖印素材"],other:["Stationery","文具"]};
const cleanTitle=v=>txt(v).replace(/\.(?:jpe?g|png|webp|gif|heic)$/i,"").replace(/[_]+/g," ").replace(/\s{2,}/g," ").trim();
const shortTitle=(v,n)=>{let s=cleanTitle(v);return s&&Array.from(s).length<=n?s:""};
const brandText=p=>/Molinta|ZZOTON|卓大王/i.test(p.brand||p.id)?"Molinta":txt(p.brand);
const displayName=p=>lang==="zh"?p.zh:p.en;
function brandedTitle(id,value,lang){
 const title=txt(value);if(!/^Molinta_/i.test(id||""))return title;
 const short=title.replace(/^(?:(?:Molinta\s*\/\s*ZZOTON|ZZOTON\s*\/\s*Molinta|Molinta|ZZOTON|卓大王)(?:\s*[·:：—–-]\s*|\s*))+\s*/i,"").trim();
 return (lang==="zh"?"卓大王":"Molinta / ZZOTON")+(short?" · "+short:"");
}
function productNames(p,old){
 const [kindEn,kindZh]=labelsByKind[p.kind]||labelsByKind.other,brand=brandText(p),tag=txt(p.id).split(/[_-]/).pop();
 const fallbackEn=[brand||"Stationery",kindEn].filter(Boolean).join(" "),fallbackZh=[brand,kindZh].filter(Boolean).join(" ");
 const titleEn=enText(p.nameEn),withoutCode=v=>txt(v).split(p.id).join("").replace(/^[\s·_\-]+|[\s·_\-]+$/g,"");
 const en=(!titleEn.includes(p.id)?shortTitle(titleEn,85):"")||shortTitle(enText(old?.en),85)||shortTitle(withoutCode(titleEn),85)||fallbackEn;
 const explicitZh=shortTitle(withoutCode(p.nameZh),23),rawZh=shortTitle(withoutCode(p.name),23);
 // Known hand-curated labels are preferable to a long imported e-commerce filename.
 const zh=explicitZh||rawZh||shortTitle(old?.zh,30)||fallbackZh;
 return {en:brandedTitle(p.id,en,"en"),zh:brandedTitle(p.id,zh,"zh")};
}
const units={"枚":"pcs","张":"sheets","片":"pcs","页":"pages","本":"books","卷":"rolls","盒":"boxes","包":"packs","套":"sets","组":"sets","循环":"repeats","厘米":"cm","毫米":"mm","米":"m"};
function specEnglish(v){
 let x=txt(v).replace(/（/g," (").replace(/）/g,")").replace(/，/g,", ").replace(/、/g,", ").replace(/不含封面/g,"no cover").replace(/无封面/g,"no cover").replace(/含封面/g,"with cover").replace(/每循环/g,"per repeat").replace(/(\d(?:[\d.,]*\d)?)\s*(枚|张|片|页|本|卷|盒|包|套|组|循环|厘米|毫米|米)/g,(_,n,u)=>n+" "+units[u]).replace(/\s+/g," ").trim();
 return enText(x);
}
const detailTerms={"纸":"Paper","和纸":"Washi paper","铜版纸":"Coated paper","书写纸":"Writing paper","特种纸":"Specialty paper","透明PET":"Clear PET","雾面PET":"Matte PET","烫金":"Gold foil","烫银":"Silver foil","模切":"Die-cut","无":"None","光面":"Glossy","哑光":"Matte","磨砂":"Frosted"};
function translated(d,k){return lang==="zh"?txt(d[k]):enText(d[k+"En"])||enText(d[k])||detailTerms[txt(d[k])]||(k==="dimensions"?specEnglish(d[k]):"");}
function styleText(s,index,d,rows){if(!s||s==="默认款")return t("Standard","默认款");return lang==="zh"?s:enText(d?.styleEn)||rows.map(x=>enText(x.styleEn)).find(Boolean)||enText(s)||"Style "+(index+1);}
function specText(s){return lang==="zh"?txt(s.spec):enText(s.specEn)||specEnglish(s.spec)||t("Specification pending","规格待确认");}

function driveId(v){const current=window.RitaCustomerPresentation?.driveId(v);if(current)return current;try{const u=new URL(v);return u.hostname==="drive.google.com"?(u.searchParams.get("id")||u.pathname.match(/\/d\/([^/]+)/)?.[1]||""):""}catch{return ""}}
function displayImage(v){return window.RitaCustomerPresentation?.imageURL(v)||v;}
function mapItem(p){
 let opts=p.options||[],old=legacy.get(p.id),img=displayImage(p.image||"");
 const photos=window.RitaCustomerPresentation?.gallery(p.id,img,[...(p.galleryOrder||[]),...(old?.images||[])],opts)||[img,...(old?.images||[])].filter(Boolean);
 const names=productNames(p,old);return {id:p.id,name:names.en,zh:names.zh,en:names.en,sourceName:p.name,brand:brandText(p),tab:p.tab,sub:p.sub,kind:p.kind,img:photos[0]||img,images:photos,variants:[...new Set([...(p.styles||[]).map(x=>typeof x==="string"?x:x.style),...opts.map(x=>x.style)].filter(Boolean))],serverStyles:p.styles||[],options:opts,confirmedDetails:p.details||[],price:opts.length?Math.min(...opts.map(x=>x.price)):null,stock:opts.length?opts.filter(x=>x.stock>0).length:null};
}
let state="loading",busy=false,opened="",lastSignature="",chosenStyle="",chosenPack="";
const status=document.createElement("p");status.className="rjn-public-status rjn-test-warning";status.setAttribute("role","status");$("catalog").insertBefore(status,$("products"));
const theme=document.createElement("style");theme.textContent=`
.rjn-public-store #how,.rjn-public-store #surpriseQuotaCount{display:none!important}
.rjn-public-store .rjn-public-status{font-size:12px;opacity:.8;margin:8px 0;text-align:left}
.rjn-public-store .rjn-no-image{display:grid;place-items:center;width:100%;min-height:100px;background:transparent;color:inherit;font-size:30px}
.rjn-public-store .rjn-public-options{display:grid;gap:8px;margin:12px 0}.rjn-public-store .rjn-public-options .sku-option{border:1px solid #a48c9d45;border-radius:8px;padding:10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}.rjn-public-store .sku-option small{display:block;opacity:.8}.rjn-public-store .sku-option img{width:45px;height:45px;object-fit:contain;float:left;margin-right:8px}.rjn-public-store .rjn-public-options h3{margin:10px 0 0}.rjn-public-store .rjn-public-note{padding:8px 10px;border:1px solid #a48c9d45;border-radius:8px;font-size:12px}.rjn-public-store .rjn-public-stock{font-size:11px;white-space:normal;text-align:right}.rjn-public-store .product .line{align-items:start}.rjn-public-store .product .price{white-space:normal;overflow-wrap:anywhere}

.rjn-public-store #products .product .info{min-width:0;gap:5px;padding:9px;justify-content:flex-start}
.rjn-public-store #products .product-title{font-size:13px!important;line-height:1.35!important;height:2.7em!important;min-height:2.7em!important;max-height:2.7em!important;display:-webkit-box!important;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden!important;text-overflow:ellipsis;white-space:normal!important;word-break:normal!important;overflow-wrap:normal!important;hyphens:none!important;margin:0!important;padding:0!important}
.rjn-public-store #products .product .sku{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;line-height:1.2}
.rjn-public-store #products .product .line{display:flex!important;align-items:baseline!important;justify-content:space-between;flex-wrap:wrap;gap:3px 7px!important;margin-top:auto;min-width:0;min-height:24px}
.rjn-public-store #products .product .price{font-family:var(--rjn-price-font,"Avenir Next","Avenir","Helvetica Neue",system-ui,sans-serif)!important;font-weight:500!important;font-size:18px;white-space:nowrap!important;overflow-wrap:normal!important;word-break:normal!important;line-height:1.2;font-variant-numeric:tabular-nums}
.rjn-public-store #products .product .price.rjn-coming-soon{font:500 11px/1.3 system-ui,sans-serif!important;letter-spacing:.1px;opacity:.75}
.rjn-public-store #products .product .rjn-public-stock{font:10px/1.2 system-ui,sans-serif;white-space:nowrap!important;text-align:left;overflow-wrap:normal}
@media(max-width:600px){.rjn-public-store #products .product .info{padding:7px 6px;gap:4px}.rjn-public-store #products .product-title{font-size:12px!important}.rjn-public-store #products .product .price{font-size:15px}.rjn-public-store #products .product .price.rjn-coming-soon{font-size:10px!important}.rjn-public-store #products .product .line{gap:2px 4px!important;min-height:24px}.rjn-public-store #products .product .rjn-public-stock{font-size:9px}}

.rjn-public-store .rjn-selected-description{display:grid;gap:3px;margin:6px 0 12px;padding:7px 9px;border:1px solid #a48c9d45;border-radius:8px;font:12px/1.4 system-ui,sans-serif;overflow-wrap:anywhere}.rjn-public-store .rjn-selected-description[hidden]{display:none!important}.rjn-public-store .rjn-selected-description strong{font-size:13px;font-weight:650}.rjn-public-store .rjn-customer-heading:has(.rjn-customer-keywords:empty) .rjn-customer-keywords{height:0;min-height:0;margin:0}

.rjn-public-store #products.rjn-sku-list{display:block!important;grid-template-columns:none!important;gap:0!important;border-block-start:1px solid var(--line,#ded5e5)}
.rjn-public-store .rjn-sku-row{display:grid!important;grid-template-columns:40px minmax(0,1fr) minmax(80px,auto);align-items:center;gap:9px;width:100%;min-height:57px;padding:6px 4px!important;border:0!important;border-bottom:1px solid var(--line,#ded5e5)!important;border-radius:0!important;background:transparent!important;color:inherit!important;text-align:left;white-space:normal!important;font:12px/1.35 system-ui,sans-serif}
.rjn-public-store .rjn-sku-row:hover{background:color-mix(in srgb,var(--accent,#ad96c7) 8%,transparent)!important}
.rjn-sku-thumb{display:grid;place-items:center;width:40px;height:40px;overflow:hidden;border-radius:4px;background:#fff6}.rjn-sku-thumb img{width:100%;height:100%;object-fit:contain}
.rjn-sku-copy{display:flex;flex-direction:column;gap:2px;min-width:0;overflow-wrap:anywhere}.rjn-sku-series{font-weight:650;font-size:13px}.rjn-sku-option{font-size:12px}.rjn-sku-copy small{font-size:10px;opacity:.8}
.rjn-sku-value{display:flex;flex-direction:column;align-items:flex-end;gap:3px;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:13px;font-weight:600}.rjn-sku-value small{font-size:10px;font-weight:400}.rjn-sku-value .sold-out{color:#a64b5c}
.rjn-list-pager{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:9px;margin:13px 0;font:12px/1.3 system-ui,sans-serif}.rjn-list-pager[hidden]{display:none!important}.rjn-list-pager button{padding:6px 10px;min-height:34px}
#rjnSkuListMode[aria-pressed=true],#small[aria-pressed=true],#large[aria-pressed=true]{outline:1px solid currentColor;outline-offset:-2px}
@media(max-width:600px){.rjn-public-store .rjn-sku-row{grid-template-columns:32px minmax(0,1fr) minmax(62px,auto);gap:6px;min-height:49px;padding:5px 2px!important}.rjn-sku-thumb{width:32px;height:32px}.rjn-sku-series{font-size:12px}.rjn-sku-option{font-size:11px}.rjn-sku-copy small{font-size:10px}.rjn-sku-value{font-size:12px}}

.rjn-public-store .rjn-sku-row{grid-template-columns:minmax(0,1fr) 35px;gap:5px}
.rjn-public-store .rjn-sku-open{display:grid;grid-template-columns:40px minmax(0,1fr) minmax(75px,auto);align-items:center;text-align:left;gap:9px;width:100%;min-width:0;border:0!important;background:none!important;padding:0!important;color:inherit;font:inherit;white-space:normal}
.rjn-public-store .rjn-sku-quick{padding:4px!important;min-width:32px;min-height:32px;font-size:15px;line-height:1;border:1px solid var(--line,#ded5e5);border-radius:7px}.rjn-public-store .rjn-sku-quick:disabled{opacity:.4;filter:grayscale(1)}
.rjn-test-warning{border:1px solid #ce8f36;background:#fff4d8;color:#6b3a0f;padding:10px;border-radius:10px}.rjn-test-line{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--line,#ded5e5)}.rjn-test-line small{display:block;font-size:11px;overflow-wrap:anywhere}.rjn-test-fields label{display:grid;gap:5px;margin:9px 0}.rjn-test-fields label[hidden]{display:none!important}.rjn-test-fields input,.rjn-test-fields textarea,.rjn-test-fields select{width:100%;box-sizing:border-box;min-width:0}.rjn-preview-bag-line{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;padding:10px 0;border-bottom:1px solid var(--line,#ded5e5);align-items:center;text-align:left;font-size:12px}.rjn-preview-bag-line small{display:block;font-size:11px;line-height:1.3}.rjn-preview-bag-line button{padding:5px 7px;min-height:30px;font-size:11px}.rjn-bag-qty{display:flex;gap:5px;align-items:center}.rjn-bag-warning{color:#a52d44!important}.rjn-bag-footer{display:flex;flex-wrap:wrap;gap:7px;align-items:center;justify-content:flex-end;margin:10px 0}
@media(max-width:600px){.rjn-public-store .rjn-sku-row{grid-template-columns:minmax(0,1fr) 30px;gap:3px}.rjn-public-store .rjn-sku-open{grid-template-columns:30px minmax(0,1fr) 58px;gap:5px}.rjn-public-store .rjn-sku-quick{font-size:13px;min-width:28px;min-height:30px;padding:3px!important}.rjn-preview-bag-line{grid-template-columns:minmax(0,1fr) auto}.rjn-preview-bag-line>div:first-child{grid-column:1/-1}}
`;document.head.append(theme);
const card=p=>{const name=displayName(p),stock=avail(p),pending=!prices(p).length;return '<article class="product">'+image(p.img,p.id,name)+window.RitaCustomerPresentation.saleBadgeMarkup(getOpts(p).find(window.RitaCustomerPresentation.validSale))+'<div class="info"><button class="name product-title" type="button" title="'+esc(name)+'" aria-label="'+esc(name)+'" data-detail="'+esc(p.id)+'">'+esc(name)+'</button><div class="line"><span class="price'+(pending?' rjn-coming-soon':'')+'">'+saleCardPrice(p)+'</span>'+(stock?'<span class="muted rjn-public-stock">'+esc(stock)+'</span>':'')+'</div></div></article>';};
window.RitaPublicLive={card};
function paint(){
 status.textContent=state==="error"?t("Catalog temporarily unavailable. Please refresh to try again.","商品暂时无法加载，请刷新重试。"):state==="loading"?t("Loading the collection…","正在读取商品…"):t("TEST MODE · Orders are simulations only. Do not enter real personal details or send payment.","测试模式 · 所有订单仅为模拟。请勿填写真实个人资料或付款。");
 $("cartBtn").hidden=false;$("lookup").hidden=false;$("lookup").textContent=t("Test orders","测试订单");savePreviewBag();
 $("sparkBtn").textContent=t("✧ Spark Inspiration","✧ 灵感火花");$("sparkBtn").disabled=products.length<1;
}
// Mode is local to this visit; the attractive large-image view remains the default.
let displayMode="large",listPage=1,listFilter="",listRows=[],listProductIds=[];
const listButton=document.createElement("button");listButton.id="rjnSkuListMode";listButton.type="button";listButton.textContent="☰";$("large").after(listButton);
const pager=document.createElement("div");pager.id="rjnListPager";pager.className="rjn-list-pager";pager.hidden=true;$("products").after(pager);
const oldRender=render;render=function(){oldRender();paint();paintMode();};
function changeMode(mode){displayMode=mode;listPage=1;listFilter="";render();}
$("small").onclick=()=>changeMode("small");$("large").onclick=()=>changeMode("large");listButton.onclick=()=>changeMode("list");
$("search").oninput=()=>render();$("sort").onchange=()=>render();
function paintMode(){
 const grid=$("products"),isList=displayMode==="list";
 grid.classList.toggle("large",displayMode==="large");grid.classList.toggle("rjn-sku-list",isList);pager.hidden=!isList;
 for(const [b,m,en,zh] of [[$("large"),"large","Large images","大图"],[$("small"),"small","Small images","小图"],[listButton,"list","List view","明细列表"]]){b.setAttribute("aria-label",t(en,zh));b.title=t(en,zh);b.setAttribute("aria-pressed",String(displayMode===m));}
 $("search").placeholder=t("Search name, brand, style or size…","搜索商品、品牌、款式或规格…");
 if(isList)drawSkuList();else{listRows=[];listProductIds=[];}
}
function setLink(id){try{let u=new URL(location.href);if(id)u.searchParams.set("product",id);else u.searchParams.delete("product");history.replaceState(null,"",u)}catch{}}
const styleKey=v=>txt(v)||"默认款";
const fullKeys=new Set(["整包","整套","全套","__whole__"]);
const packName=o=>window.RitaCustomerPresentation.packEnglish(o);
function productGroups(p){
 const opts=getOpts(p),defs=(p.serverStyles||[]).map(x=>typeof x==="string"?{style:x}:x),details=p.confirmedDetails||[],named=[...new Set([...defs.map(x=>styleKey(x.style)),...details.map(x=>styleKey(x.style)),...opts.map(x=>styleKey(x.style))])].filter(x=>x!=="默认款"&&!fullKeys.has(x));
 const shared=named.length?opts.filter(x=>fullKeys.has(styleKey(x.style))||(!txt(x.style)&&x.pack==="整包")):[];
 const remaining=opts.filter(x=>!shared.includes(x)),keyFor=x=>!named.length&&fullKeys.has(styleKey(x.style))?"默认款":styleKey(x.style),keys=Array.from(new Set([...defs.map(keyFor),...details.map(keyFor),...remaining.map(keyFor)])).filter(x=>!fullKeys.has(x)&&!(x==="默认款"&&named.length&&!remaining.some(o=>styleKey(o.style)===x)));
 if(!keys.length)keys.push("默认款");
 const groups=keys.map((key,index)=>{const rows=remaining.filter(x=>keyFor(x)===key),d=details.find(x=>keyFor(x)===key),def=defs.find(x=>keyFor(x)===key),label=styleText(key,index,{...def,...d},rows).replace(/^\d{3}\s*[·・]\s*(?=.+)/,v=>/^Pack_/.test(p.id)?"":v),visual=window.RitaCustomerPresentation?.styleVisual(p.id,key,rows,def?.styleImage||d?.styleImage);return {key,rows,d,def,label,visual}});
 return {groups,shared};
}
const keywordText=d=>d?["material","dimensions","texture","finish"].flatMap(k=>{const v=translated(d,k);if(!v)return [];let parts=v.split(/[;；、|\n]+/).map(txt).filter(Boolean);if(k==="material"&&parts.length===1&&v.length>90)parts=v.split(/[,，]+/).map(txt).filter(Boolean);return parts}):[];
const keywordMarkup=d=>[...new Set(keywordText(d))].map(v=>'<span>'+esc(v)+'</span>').join("");
const SKU_PAGE_SIZE=200;
function expandedSkuRows(items,filter,sortValue){
 const eligible=items.filter(p=>(!filter.tab||p.tab===filter.tab)&&(!filter.sub||p.sub===filter.sub)&&(!filter.kind||p.kind===filter.kind));
 // Newest and bestseller metadata apply at series level; actual price sorts each SKU.
 if(!["low","high"].includes(sortValue)&&window.RitaStoreSort)window.RitaStoreSort(eligible,sortValue);
 const result=[],seen=new Set(),needle=txt(filter.query).toLowerCase();
 for(const p of eligible){
  const model=productGroups(p);
  const push=(o,g,shared=false)=>{
   if(!o?.id||seen.has(o.id)||!Number.isFinite(o.price)||o.price<=0)return;
   const label=shared?t("Full set","整套"):g.label,pack=shared?t("Full set","整套"):t(packName(o),o.pack),spec=specText(o);
   const facts=shared?null:g.d,keywords=keywordText(facts),composition=o.composition?.[lang==="zh"?"zh":"en"]||"";
   const summary=translated(facts||{},"detailSummary"),description=/^Pack_/.test(p.id)?"":summary&&(!window.RitaCustomerPresentation.isPortion(o)||!/\d/.test(summary))?summary:"";
   const words=[p.en,p.zh,p.brand,p.sourceName,p.brand==="Molinta"?"Molinta ZZOTON 卓大王":"",label,g.key,pack,o.pack,spec,o.spec,o.specEn,composition,o.composition?.en,o.composition?.zh,description,...keywords].join(" ").toLowerCase();
   const searchTokens=needle.match(/\d+(?:\.\d+)?\s*(?:paper pieces?|stickers?|pieces?|pcs|sheets?|pages?|cm|mm|m|枚|张|页|厘米|毫米|米)\b|\S+/gi)||[];
   if(searchTokens.some(w=>!words.includes(w)))return;
   seen.add(o.id);result.push({p,o,label,pack,spec,keywords,composition,description,photo:p.img||displayImage(o.image)||g.visual?.url});
  };
  for(const g of model.groups)for(const o of g.rows)push(o,g);
  for(const o of model.shared)push(o,{key:"整套",label:t("Full set","整套"),d:null},true);
 }
 if(sortValue==="low"||sortValue==="high")result.sort((a,b)=>(a.o.price-b.o.price)*(sortValue==="low"?1:-1));
 return result;
}
function drawSkuList(){
 const filter={tab,sub,kind,query:$("search").value},sortValue=$("sort").value,key=JSON.stringify([filter,sortValue,lang]);
 if(key!==listFilter){listFilter=key;listPage=1;}
 listRows=expandedSkuRows(products,filter,sortValue);const pages=Math.max(1,Math.ceil(listRows.length/SKU_PAGE_SIZE));listPage=Math.min(Math.max(1,listPage),pages);
 const start=(listPage-1)*SKU_PAGE_SIZE,end=Math.min(start+SKU_PAGE_SIZE,listRows.length),slice=listRows.slice(start,end);
 listProductIds=[...new Set(slice.map(r=>r.p.id))];
 $("count").textContent=listRows.length+t(" options"," 个售卖规格");
 $("products").innerHTML=slice.map((r,i)=>'<article class="rjn-sku-row"><button type="button" class="rjn-sku-open" data-list-row="'+(start+i)+'"><span class="rjn-sku-thumb">'+(r.photo?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(window.RitaCustomerPresentation?.imageURL(r.photo,160)||r.photo)+'" alt="">':'✿')+'</span><span class="rjn-sku-copy"><span class="rjn-sku-series">'+esc(displayName(r.p))+'</span><span class="rjn-sku-option">'+esc([r.label,r.pack,r.spec].filter((v,i,a)=>v&&a.indexOf(v)===i).join(" · "))+'</span>'+([r.composition,...r.keywords,r.description].some(Boolean)?'<small>'+esc([r.composition,...r.keywords,r.description].filter(Boolean).join(" · "))+'</small>':'')+'</span><span class="rjn-sku-value">'+window.RitaCustomerPresentation.salePriceMarkup(r.o)+'<small class="'+(r.o.stock===0?"sold-out":"")+'">'+esc(r.o.stock===0?t("Sold out","售罄"):t("In stock","有货"))+'</small></span></button><button type="button" class="rjn-sku-quick" data-quick-row="'+(start+i)+'" aria-label="'+esc(t("Add to bag","加入购物车"))+'" title="'+esc(t("Add to preview bag","加入预览购物车"))+'" '+(canAddSku(r.o)?'':'disabled')+'>🛒</button></article>').join("")||'<p>'+t("No matching options.","暂无符合条件的售卖规格。")+'</p>';
 $("products").querySelectorAll("[data-list-row]").forEach(b=>b.onclick=()=>{const row=listRows[Number(b.dataset.listRow)];if(row)detail(row.p.id,false,row.o.id);});
 $("products").querySelectorAll("[data-quick-row]").forEach(b=>b.onclick=e=>{e.stopPropagation();const row=listRows[Number(b.dataset.quickRow)];if(row&&queueSku(row.p,row.o)){b.disabled=!canAddSku(row.o);}});
 pager.innerHTML='<span>'+esc((listRows.length?start+1:0)+"–"+end+" / "+listRows.length)+'</span><button type="button" data-step="-1" '+(listPage===1?"disabled":"")+'>'+t("Previous","上一页")+'</button><span>'+listPage+' / '+pages+'</span><button type="button" data-step="1" '+(listPage===pages?"disabled":"")+'>'+t("Next","下一页")+'</button>';
 pager.querySelectorAll("[data-step]").forEach(b=>b.onclick=()=>{listPage+=Number(b.dataset.step);drawSkuList();$("count").scrollIntoView({block:"start",behavior:"auto"});});
}
detail=function(id,keepImage=false,requestedSku=""){
 const p=products.find(x=>x.id===id);if(!p)return;const same=opened===id;opened=id;setLink(id);
 const model=productGroups(p),groups=model.groups,opts=getOpts(p),media=window.RitaCustomerPresentation;
 const navigation=media?.productNavigation(id,displayMode==="list"?listProductIds:media.gridProductIds($("products")),products,lang);
 const requested=opts.find(x=>x.id===requestedSku);let selected=(requested&&groups.find(g=>g.rows.includes(requested)))||groups.find(g=>same&&g.key===chosenStyle)||groups[0],picked=requested||opts.find(x=>same&&x.id===chosenPack)||null;
 if(picked&&!selected.rows.includes(picked)&&!model.shared.includes(picked))picked=null;
 const defaultPack=g=>g.rows.find(x=>x.stock>0)||g.rows[0]||model.shared.find(x=>x.stock>0)||model.shared[0]||null;
 picked=picked||defaultPack(selected);
 chosenStyle=selected.key;chosenPack=picked?.id||"";
 const extras=[...(p.images||[]),...groups.map(g=>g.visual?.url).filter(Boolean)];let images=media?.gallery(p.id,p.img,extras,opts)||[...new Set([p.img,...extras].filter(Boolean))];
 const photoIndex=v=>images.findIndex(x=>x===v||(driveId(x)&&driveId(x)===driveId(v)));
 let i=0,activeVisual=keepImage&&same&&!$("mainProductImage")?.src?selected.visual:null;
 const current=keepImage&&$("mainProductImage")?.src;if(current&&images.includes(current))i=images.indexOf(current);if(requested){const target=photoIndex(requested.image||selected.visual?.url);if(target>=0)i=target;}
 const galleryHtml=images.length?'<div class="detail-photo"><div class="rjn-customer-hero" id="rjnProductHero"><img id="mainProductImage" class="rjn-style-img" referrerpolicy="no-referrer" src="'+esc(images[i])+'" alt="'+esc(displayName(p))+'"></div>'+(images.length>1?'<button id="photoPrev" class="photo-prev" aria-label="Previous image">‹</button><button id="photoNext" class="photo-next" aria-label="Next image">›</button><span class="photo-count" id="photoCount">'+(i+1)+' / '+images.length+'</span>':'')+'</div>'+(images.length>1?'<div class="rjn-customer-gallery" id="rjnProductGallery">'+images.map((src,j)=>'<button type="button" data-photo="'+j+'" class="'+(j===i?"selected":"")+'" aria-label="'+t("Photo ","图片 ")+(j+1)+'"><img loading="lazy" referrerpolicy="no-referrer" src="'+esc(src)+'" alt=""></button>').join("")+'</div>':''):'';
 const stylesHtml=groups.length>1?'<div class="rjn-customer-label">'+t("Choose a style","选择款式")+'</div><div class="rjn-customer-style-grid" id="rjnStyleGrid">'+groups.map((g,j)=>'<button type="button" data-style-index="'+j+'" aria-pressed="'+String(g===selected)+'" aria-label="'+esc(g.label)+'">'+(g.visual?'<span class="rjn-visual-frame">'+media.visualMarkup(g.visual,g.label)+'</span>':'')+'<span>'+esc(g.label)+'</span></button>').join("")+'</div>':'';
 show((navigation?.html||'')+'<div class="detail-heading rjn-customer-heading'+(groups.length>1?' rjn-multi-style':'')+'"><h2>'+esc(displayName(p))+'</h2><div class="rjn-customer-keywords" id="rjnProductKeywords">'+keywordMarkup(selected.d)+'</div></div>'+galleryHtml+stylesHtml+'<div id="rjnPackArea"></div><div id="rjnSelectedDescription" class="rjn-selected-description" aria-live="polite" hidden></div><div class="rjn-customer-purchase"><div class="rjn-purchase-disclosure" id="rjnProductDisclosure" hidden></div><div class="rjn-purchase-summary"><div class="rjn-total-price" id="rjnProductPrice" role="status" aria-live="polite">—</div><button type="button" class="primary" id="rjnPublicAdd" disabled>'+t("Add to bag","加入购物车")+'</button><small class="rjn-purchase-note" id="rjnPurchaseNote">'+t("TEST orders only · No real payment.","仅测试订单 · 不产生实际付款。")+'</small></div></div>',"product");
 media?.bindProductNavigation($("content"),navigation,next=>detail(next));
 function photo(j,visual=null){
  if(!images.length)return;i=(j+images.length)%images.length;const hero=$("rjnProductHero");if(hero)hero.innerHTML='<img class="rjn-style-img" id="mainProductImage" referrerpolicy="no-referrer" src="'+esc(images[i])+'" alt="'+esc(displayName(p))+'">';
  if($("photoCount"))$("photoCount").textContent=(i+1)+" / "+images.length;$("content").querySelectorAll("[data-photo]").forEach(b=>b.classList.toggle("selected",Number(b.dataset.photo)===i));
 }
 function stylePhoto(g){if(g.visual?.url){const pos=photoIndex(g.visual.url);if(pos>=0)photo(pos)}else if(images.length)photo(0)}
 function packButton(o,index){
  const label=model.shared.includes(o)?t("Full set","整套"):t(packName(o),o.pack);
  return '<button type="button" data-pack-index="'+index+'" aria-pressed="'+String(picked?.id===o.id)+'"><span class="rjn-pack-label"><b>'+esc(label)+'</b><small>'+esc(specText(o))+'</small></span>'+(o.stock===0?'<small class="rjn-pack-unavailable">'+t("Sold out","售罄")+'</small>':'')+'</button>';
 }
 function drawPacks(){
  const area=$("rjnPackArea"),all=[...selected.rows,...model.shared];
  const heading='<div class="rjn-customer-label">'+t("Choose a size","选择售卖规格")+'</div>';
  area.innerHTML=heading+(all.length?'<div class="rjn-customer-pack-grid">'+all.map((o,j)=>packButton(o,j)).join("")+'</div>':'<p class="rjn-public-note">'+t("Options coming soon.","规格即将上架。")+'</p>');
  const disclosure=$("rjnProductDisclosure");disclosure.innerHTML=window.RitaCustomerPresentation.portionNoticeMarkup(picked);disclosure.hidden=!window.RitaCustomerPresentation.isPortion(picked);
  const price=$("rjnProductPrice");if(price)price.innerHTML=picked?window.RitaCustomerPresentation.salePriceMarkup(picked):esc(t("Coming soon","即将上架"));const note=$("rjnPurchaseNote");if(note)note.textContent=(picked?.stock===0?t("Sold out · Test orders only.","售罄 · 仅测试订单。"):t("TEST orders only · No real payment.","仅测试订单 · 不产生实际付款。"))+(window.RitaCustomerPresentation?.isReferencePhoto(picked?.image)?t(" · Design reference only; contents as listed."," · 参考设计图，实际素材以所选规格为准。"):window.RitaCustomerPresentation?.photoCrop(picked?.image)?.representative?t(" · Design photo is shared between versions."," · 此为该款通用照片，具体版本以选项为准。"):"");
  // Shared whole-set choices must not inherit the selected individual style's facts.
  const facts=model.shared.includes(picked)?null:selected.d,ephemera=/^Pack_/.test(p.id);
  const kw=$("rjnProductKeywords");if(kw)kw.innerHTML=ephemera?"":keywordMarkup(facts);
  const add=$("rjnPublicAdd");if(add){add.disabled=!canAddSku(picked);add.onclick=()=>{if(queueSku(p,picked)){add.disabled=!canAddSku(picked);}};}
  const desc=$("rjnSelectedDescription"),composition=picked?.composition?.[lang==="zh"?"zh":"en"];
  const material=translated(facts||{},"material"),summary=translated(facts||{},"detailSummary");
  // A style description might describe the factory full pack; never print its
  // counts as the contents of a Loop or Small Pack.
  const generic=ephemera?"":summary&&(!window.RitaCustomerPresentation.isPortion(picked)||!/\d/.test(summary))?summary:"";
  desc.innerHTML=(ephemera&&material?'<span>'+esc(material)+'</span>':'')+(composition?'<strong>'+esc(composition)+'</strong>':'')+(generic?'<span>'+esc(generic)+'</span>':'');
  desc.hidden=!desc.innerHTML;
  area.querySelectorAll("[data-pack-index]").forEach(b=>b.onclick=()=>{picked=all[Number(b.dataset.packIndex)];chosenPack=picked?.id||"";if(picked?.image){const pos=photoIndex(picked.image);if(pos>=0)photo(pos)}drawPacks()});
  $("content").querySelectorAll("[data-style-index]").forEach(b=>b.setAttribute("aria-pressed",String(groups[Number(b.dataset.styleIndex)]===selected)));
 }
 $("content").querySelectorAll("[data-style-index]").forEach(b=>b.onclick=()=>{const oldPack=picked?.pack;selected=groups[Number(b.dataset.styleIndex)];chosenStyle=selected.key;picked=selected.rows.find(o=>o.pack===oldPack&&o.stock>0)||defaultPack(selected);chosenPack=picked?.id||"";stylePhoto(selected);drawPacks()});
 if($("photoPrev"))$("photoPrev").onclick=()=>photo(i-1);if($("photoNext"))$("photoNext").onclick=()=>photo(i+1);$("content").querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>photo(+b.dataset.photo));
 if(activeVisual&&groups.length>1)stylePhoto(selected);drawPacks();
};
modal.addEventListener("close",()=>{opened="";chosenStyle="";chosenPack="";setLink("")});
const disabled=()=>toast(t("Unavailable in TEST mode.","测试模式下暂不可用。"));
let bagOpen=false,checkoutOpen=false,bagRefreshing=false,bagCatalog=null,submitting=false;
function bagLine(line,items){
 const p=items?.find(p=>p.id===line.id),o=p?.options?.find(o=>o.id===line.skuId),valid=!!o&&Number.isSafeInteger(o.stock)&&o.stock>=cartQuantity(line.skuId)&&o.stock>0&&Number.isFinite(o.price)&&o.price>0;
 return {p,o,valid};
}
function renderPreviewBag(){
 if(!bagOpen||checkoutOpen)return;
 const rows=cart.map((line,i)=>{const {p,o,valid}=bagLine(line,bagCatalog),label=p?displayName(p):line.name,style=p&&o?productGroups(p).groups.find(g=>g.rows.includes(o))?.label||line.style:line.style;
 return {line,i,p,o,valid,html:'<div class="rjn-preview-bag-line"><div><b>'+esc(label||t("Unavailable item","不可售商品"))+'</b><small>'+esc([style,o?t(packName(o),o.pack):line.pack,o?specText(o):line.spec].filter(Boolean).join(" · "))+'</small>'+(!valid&&bagCatalog&&!bagRefreshing?'<small class="rjn-bag-warning">'+esc(t("Stock has changed — unavailable","库存已发生变化，暂不可购买"))+'</small>':'')+'</div><div class="rjn-bag-qty"><button type="button" data-bag-minus="'+i+'" '+(line.qty<=1?"disabled":"")+'>−</button><span>'+line.qty+'</span><button type="button" data-bag-plus="'+i+'" '+(!o||!valid||cartQuantity(line.skuId)>=o.stock?"disabled":"")+'>+</button></div><div>'+ (o&&Number.isFinite(o.price)?window.RitaCustomerPresentation.salePriceMarkup(o,{qty:line.qty}):"—")+'<button type="button" data-bag-remove="'+i+'">'+t("Remove","删除")+'</button></div></div>'};});
 const valid=!!bagCatalog&&rows.every(r=>r.valid),total=valid?rows.reduce((n,r)=>n+r.o.price*r.line.qty,0):null;
 show('<h2>'+t("Your shopping bag","购物车")+'</h2>'+testWarning()+(bagRefreshing?'<p role="status">'+t("Checking current availability…","正在核对库存…")+'</p>':!bagCatalog&&cart.length?'<p class="rjn-bag-warning">'+t("Could not verify current availability. Refresh before continuing.","无法核实现有库存，请刷新后继续。")+'</p>':'')+rows.map(r=>r.html).join("")+(!rows.length?'<p>'+t("Your bag is empty.","购物车为空。")+'</p>':'')+'<div class="rjn-bag-footer"><b>'+t("Subtotal","小计")+' '+(total===null?"—":fmt(total))+'</b><button id="rjnBagRefresh" '+(bagRefreshing?"disabled":"")+'>'+t("Recheck availability","重新核对库存")+'</button><button type="button" id="rjnCheckout" class="primary" '+(!valid||!rows.length||bagRefreshing?"disabled":"")+' >'+t("Test checkout","测试结账")+'</button><button type="button" id="rjnBagReceipts">'+t("Test order receipts","测试订单回执")+'</button></div>');
 const bind=(name,fn)=>$("content").querySelectorAll("[data-bag-"+name+"]").forEach(b=>b.onclick=()=>{const i=Number(b.dataset["bag"+name[0].toUpperCase()+name.slice(1)]),line=cart[i];if(line)fn(line,i);savePreviewBag();renderPreviewBag();if(displayMode==="list")drawSkuList();});
 bind("minus",line=>{if(line.qty>1)line.qty--;});bind("plus",line=>{const {o,valid}=bagLine(line,bagCatalog);if(valid&&cartQuantity(line.skuId)<o.stock)line.qty++;});bind("remove",(line,i)=>cart.splice(i,1));$("rjnBagRefresh").onclick=refreshPreviewBag;const receipts=$("rjnBagReceipts");if(receipts)receipts.onclick=showTestReceipts;const checkout=$("rjnCheckout");if(checkout&&!checkout.disabled)checkout.onclick=()=>openCheckout(rows);
}
async function refreshPreviewBag(){
 if(bagRefreshing)return;bagRefreshing=true;bagCatalog=null;renderPreviewBag();
 try{const response=await fetch("/api/catalog-live",{cache:"no-store",credentials:"omit"});if(!response.ok)throw Error("unavailable");const d=await response.json();if(d.mode!=="public"||!Array.isArray(d.items))throw Error("invalid data");bagCatalog=d.items.map(mapItem);}
 catch{bagCatalog=null;}finally{bagRefreshing=false;renderPreviewBag();}
}

const RECEIPT_KEY="ritaTestOrdersReceiptsV1",PENDING_KEY="ritaTestOrderPendingV1";
const testWarning=()=>'<p class="notice rjn-test-warning" role="note"><b>'+t("TEST MODE · SIMULATION ONLY","测试模式 · 仅模拟订单")+'</b><br>'+t("Use fictional contact details only. No actual payment, inventory reservation, shipping or messages will occur.","请仅使用虚构的联系人资料。不会实际收款、预留库存、发货或发送消息。")+'</p>';
const getLocal=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key)||"null")??fallback}catch{return fallback;}};
const putLocal=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v));}catch{}};
const clearLocal=key=>{try{localStorage.removeItem(key)}catch{}};
function testTotals(lines,method){
 const subtotal=lines.reduce((n,c)=>n+Math.round(c.unitPrice*100)*c.qty,0);
 const discount=subtotal>=5000?Math.round(subtotal*.05):0;
 const shipping=method==="pickup"||subtotal>=9900?0:method==="letter"?letterFee(lines):1000;
 return {subtotal:subtotal/100,discount:discount/100,shipping:shipping/100,submittedTotal:(subtotal-discount+shipping)/100,orderWeight:window.RitaOrderWeight?.calculate(lines,method,250)??null};
}
function testWeightHTML(a){const w=a.orderWeight;if(!w)return "";const rows=Object.hasOwn(w,"knownG")?[[t("Products (known)","商品已知重量"),String(w.knownG)+" g"],...(w.boxG?[[t("Packaging","包装箱"),String(w.boxG)+" g"]]:[]),[t("Estimated weight","预估重量"),w.totalG===null?t("At least ","至少 ")+w.minimumG+" g · "+w.unknownUnits+t(" unweighed items"," 件重量未知"):w.totalG+" g"]]:window.RitaOrderWeight?.rowsFor(w,t)||[];return rows.map(([k,v])=>'<div class="total-row"><span>'+esc(k)+'</span><span>'+esc(v)+'</span></div>').join("");}
function testTotalHTML(a){
 return '<div class="checkout-note"><div class="total-row"><span>'+t("Subtotal","商品小计")+'</span><span>'+fmt(a.subtotal)+'</span></div><div class="total-row"><span>'+t("Order discount","订单折扣")+'</span><span>−'+fmt(a.discount)+'</span></div><div class="total-row"><span>'+t("Shipping","运费")+'</span><span>'+fmt(a.shipping)+'</span></div>'+testWeightHTML(a)+'<div class="total-row"><b>'+t("Test order total (CAD)","测试订单总额 (CAD)")+'</b><b>'+fmt(a.submittedTotal)+'</b></div></div>';
}
function orderLinesHTML(lines){
 return lines.map(c=>'<div class="rjn-test-line"><div><b>'+esc(c.name||c.skuId)+'</b><small>'+esc([c.style,c.pack,c.spec].filter(Boolean).join(" · "))+'</small></div><span>× '+esc(c.qty)+'</span><strong>'+fmt(Number(c.unitPrice)*Number(c.qty))+'</strong></div>').join("");
}
function localReceipts(){
 const a=getLocal(RECEIPT_KEY,[]);
 return Array.isArray(a)?a.filter(o=>o&&typeof o.id==="string"&&o.id.length<160&&Number.isFinite(o.submittedTotal)).slice(0,100):[];
}
function rememberReceipt(order,lines,totals){
 // Keep only test order IDs, totals and public item labels on this device, never contact/address.
 const receipt={id:order.id,submittedTotal:order.submittedTotal,subtotal:Number.isFinite(order.subtotal)?order.subtotal:totals.subtotal,discount:Number.isFinite(order.discount)?order.discount:totals.discount,shipping:Number.isFinite(order.shipping)?order.shipping:totals.shipping,orderWeight:order.orderWeight||totals.orderWeight,lines:lines.map(({skuId,qty,unitPrice,name,style,pack,spec})=>({skuId,qty,unitPrice,name,style,pack,spec})),createdAt:typeof order.createdAt==="string"?order.createdAt:new Date().toISOString()};
 putLocal(RECEIPT_KEY,[receipt,...localReceipts().filter(x=>x.id!==receipt.id)].slice(0,100));return receipt;
}
function showReceipt(o){
 bagOpen=false;checkoutOpen=false;opened="";setLink("");
 show('<h2>'+t("Test order received","测试订单已提交")+'</h2>'+testWarning()+'<p><b>'+esc(o.id)+'</b> · '+t("Pending simulated payment","等待模拟付款")+'</p><p>'+t("Saved to the shop's test order management. Do not send money.","已记录到店主的测试订单管理。请勿转账。")+'</p>'+orderLinesHTML(Array.isArray(o.lines)?o.lines:[])+testTotalHTML(o)+'<div class="delivery-options"><button id="rjnContinueTest">'+t("Continue browsing","继续浏览")+'</button><button id="rjnReceiptList">'+t("This device’s test orders","本设备的测试订单")+'</button></div>');
 $("rjnContinueTest").onclick=()=>modal.close();$("rjnReceiptList").onclick=showTestReceipts;
}
function showTestReceipts(){
 if(submitting)return;checkoutOpen=false;bagOpen=false;opened="";setLink("");
 const a=localReceipts();show('<h2>'+t("Test order receipts","测试订单回执")+'</h2>'+testWarning()+'<p>'+t("Only receipts from this browser are shown; live status remains in the owner dashboard.","仅显示本浏览器提交的回执；订单状态由店主后台管理。")+'</p>'+(a.map((o,i)=>'<div class="checkout-note"><b>'+esc(o.id)+'</b> · '+fmt(o.submittedTotal)+' <button type="button" data-receipt="'+i+'">'+t("Details","明细")+'</button></div>').join("")||'<p>'+t("No test orders on this device.","本设备暂无测试订单。")+'</p>')+'<button id="rjnReceiptBag">'+t("Back to bag","返回购物车")+'</button>');
 $("content").querySelectorAll("[data-receipt]").forEach(b=>b.onclick=()=>showReceipt(a[Number(b.dataset.receipt)]));$("rjnReceiptBag").onclick=bag;
}
async function requestTicket(payload){
 const bytes=new TextEncoder().encode(JSON.stringify(payload));
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
 const waiting=getLocal(PENDING_KEY,null);
 if(waiting&&waiting.hash===sha&&typeof waiting.id==="string")return waiting.id;
 if(waiting&&!confirm(t("A previous test submission may still have been received. Different details will create a new test order. Continue?","上一次测试订单可能已被接收。不同资料会生成另一条测试订单，确定继续吗？")))return "";
 const id=crypto.randomUUID();putLocal(PENDING_KEY,{id,hash:sha});return id;
}
function openCheckout(rows){
 if(submitting||!rows.length||!rows.every(r=>r.valid))return;
 checkoutOpen=true;bagOpen=true;
 const lines=rows.map(({p,o,line})=>({skuId:o.id,qty:line.qty,unitPrice:o.price,name:displayName(p),style:productGroups(p).groups.find(g=>g.rows.includes(o))?.label||line.style,packType:o.pack,pack:t(packName(o),o.pack),spec:specText(o),weight:o.weight}));
 const consent=window.RitaCustomerPresentation;let method="pickup";
 show('<h2>'+t("Test checkout","测试结账")+'</h2>'+testWarning()+orderLinesHTML(lines)+'<form id="orderForm"><h3>'+t("Delivery method","交付方式")+'</h3><div class="delivery-options">'+[["pickup",t("Pickup","自提"),t("Free · Ancaster","免费 · Ancaster")],["letter",t("Untracked letter","无追踪信件"),t("From $3.99","起步 $3.99")],["courier",t("Tracked courier","有追踪快递"),t("Ontario · $10 flat","安省 · 固定 $10")]].map(([k,a,b])=>'<button type="button" data-test-method="'+k+'"><b>'+a+'</b><small>'+b+'</small></button>').join("")+'</div><div id="pickupFields" class="pickup-fields"><label>'+t("Pickup date","自提日期")+'<input type="date" id="pickupDate"></label><label>'+t("Pickup time","自提时段")+'<select id="pickupTime"></select></label></div><p id="pickupHelp" class="muted">'+t("Toronto time · 10:00–17:00, slots at or before now + 2 hours unavailable.","多伦多时间 · 10:00–17:00，当前时间＋2小时及以前不可预约。")+'</p><div class="checkout-note rjn-test-fields"><h3>'+t("Fictional contact details (editable)","虚构联系人资料（可编辑）")+'</h3><label>'+t("Name","姓名")+'<input id="rjnTestName" required maxlength="100" autocomplete="off" value="Example Customer"></label><label>'+t("Email","邮箱")+'<input id="rjnTestEmail" type="email" maxlength="150" required autocomplete="off" value="customer@example.invalid"></label><label id="rjnTestShip">'+t("Shipping address (Ontario test estimate)","邮寄地址（模拟安省运费）")+'<textarea id="rjnTestAddress" maxlength="500" rows="2" autocomplete="off">100 Example Avenue, Sample City, ON, A0A 0A0</textarea></label><label>'+t("Order note (optional)","订单备注（可选）")+'<textarea id="rjnTestNote" maxlength="500" rows="2"></textarea></label><label>'+t("Preferred payment (simulated)","预选付款方式（模拟）")+'<select id="rjnTestPayment"><option value="emt">Interac e-Transfer (TEST)</option><option value="cash">'+t("Cash at pickup (TEST)","自提现金（测试）")+'</option></select></label></div><div id="rjnTestTotals"></div>'+consent.portionConsentMarkup(lines)+'<button type="submit" id="rjnTestSubmit" class="primary submit-order">'+t("Submit test order","提交测试订单")+'</button><p id="rjnTestError" role="alert" class="rjn-bag-warning"></p></form><button type="button" id="rjnTestBack">'+t("Back to bag","返回购物车")+'</button>');
 const form=$("orderForm"),date=$("pickupDate"),hour=$("pickupTime"),address=$("rjnTestAddress"),payment=$("rjnTestPayment"),submit=$("rjnTestSubmit"),error=$("rjnTestError");
 date.min=firstPickupDay();date.value=datePlus(torontoParts(new Date()).date,3);
 function slots(clear=false){const previous=hour.value,valid=availableSlots(date.value,new Date());date.min=firstPickupDay();hour.innerHTML='<option value="">'+t("Select time","选择时段")+'</option>'+Array.from({length:7},(_,i)=>i+10).map(h=>'<option value="'+h+'" '+(!valid.includes(h)?"disabled":"")+'>'+h+':00 – '+(h+1)+':00</option>').join("");hour.value=valid.includes(Number(previous))&&!clear?previous:String(valid[0]||"");}
 function paint(){const pickup=method==="pickup";$("pickupFields").hidden=!pickup;$("pickupHelp").hidden=!pickup;$("rjnTestShip").hidden=pickup;date.required=pickup;hour.required=pickup;address.required=!pickup;payment.options[1].disabled=!pickup;if(!pickup&&payment.value==="cash")payment.value="emt";
  $("content").querySelectorAll("[data-test-method]").forEach(b=>{b.classList.toggle("selected",b.dataset.testMethod===method);b.setAttribute("aria-pressed",String(b.dataset.testMethod===method));});$("rjnTestTotals").innerHTML=testTotalHTML(testTotals(lines,method));}
 date.onchange=()=>slots(true);hour.onfocus=()=>slots();slots();paint();
 window.RitaRefreshPickup=()=>{if(modal.open&&$("orderForm")===form&&method==="pickup")slots()};
 $("content").querySelectorAll("[data-test-method]").forEach(b=>b.onclick=()=>{if(submitting)return;method=b.dataset.testMethod;paint();});$("rjnTestBack").onclick=()=>{if(!submitting){checkoutOpen=false;void refreshPreviewBag();}};
 form.onsubmit=async e=>{
  e.preventDefault();if(submitting)return;error.textContent="";
  if(!form.reportValidity()||!consent.portionConsentValid(lines,$("rjnPortionConsent")))return;
  if(method==="pickup"&&!availableSlots(date.value,new Date()).includes(Number(hour.value))){slots(true);error.textContent=t("Pickup time expired; choose another slot.","自提时间已不可预约，请重新选择。");return;}
  const body={lines:lines.map(({skuId,qty,unitPrice})=>({skuId,qty,unitPrice})),customer:{name:$("rjnTestName").value.trim(),email:$("rjnTestEmail").value.trim(),address:method==="pickup"?"":address.value.trim(),note:$("rjnTestNote").value.trim()},delivery:{method,date:method==="pickup"?date.value:"",hour:method==="pickup"?Number(hour.value):null},payment:payment.value,portionAcknowledged:$("rjnPortionConsent")?.checked===true};
  if(!body.customer.name||!body.customer.email||(method!=="pickup"&&!body.customer.address)){error.textContent=t("Fill in fictional contact and delivery details.","请填写虚构联系人及交付资料。");return;}
  const totals=testTotals(lines,method);submitting=true;submit.disabled=true;submit.textContent=t("Submitting test order…","正在提交测试订单…");
  try{
   const requestId=await requestTicket(body);if(!requestId)return;
   const resp=await fetch("/api/test-orders",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId,...body})});
   const data=await resp.json().catch(()=>null);
   if(!resp.ok||data?.ok!==true){if(resp.status>=400&&resp.status<500&&data?.ok!==true)clearLocal(PENDING_KEY);throw Error(typeof data?.error==="string"?data.error:t("Test submission unavailable. Retry; your bag has not been cleared.","测试提交暂不可用，请重试；购物车未清空。"));}
   const order=data.order;if(!order||typeof order.id!=="string"||!Number.isFinite(order.submittedTotal))throw Error(t("Could not confirm receipt. Retry the same submission.","无法确认回执，请以相同资料重试。"));
   const receipt=rememberReceipt(order,lines,totals);clearLocal(PENDING_KEY);cart=[];savePreviewBag();checkoutOpen=false;bagOpen=false;render();showReceipt(receipt);
  }catch(err){error.textContent=String(err?.message||err);toast(t("Test order not confirmed; bag retained.","测试订单尚未确认，已保留购物车。"));}
  finally{submitting=false;submit.disabled=false;submit.textContent=t("Submit test order","提交测试订单");}
 };
}

bag=function(){if(submitting)return;opened="";setLink("");checkoutOpen=false;bagOpen=true;void refreshPreviewBag();};
modal.addEventListener("close",()=>{bagOpen=false;checkoutOpen=false;});
quickAdd=addItem=()=>{disabled();return false};lookup=()=>showTestReceipts();$("cartBtn").onclick=bag;$("lookup").onclick=lookup;
surprise=function(){
 if(!products.length)return disabled();
 const items=[...products].sort(()=>Math.random()-.5).slice(0,3);
 opened="";setLink("");show('<h2>'+t("✧ Spark Inspiration","✧ 灵感火花")+'</h2><p>'+t("Discover three pieces from the actual collection.","从当前真实商品中发现三件文具。")+'</p><div class="surprise-items">'+items.map(p=>'<button type="button" data-live-spark="'+esc(p.id)+'">'+(p.img?'<img src="'+esc(p.img)+'" alt="">':'')+'<small>'+esc(displayName(p))+'</small></button>').join("")+'</div><button id="reroll">'+t("Another spark","再来一点灵感")+'</button>');$("reroll").onclick=surprise;$("content").querySelectorAll("[data-live-spark]").forEach(b=>b.onclick=()=>detail(b.dataset.liveSpark));
};$("sparkBtn").onclick=surprise;
$("admin").onclick=()=>location.href="/admin/";
function navUpdate(items){
 for(const p of items)for(const [dim,parent] of [["tab",""],["sub",p.tab],["kind",""]])if(p[dim]&&!nav.some(n=>n.dim===dim&&n.key===p[dim]&&n.parent===parent))nav.push({dim,key:p[dim],parent,zh:p[dim],en:enText(p[dim])||"Other",sort:999,enabled:true});
 if(tab&&!items.some(p=>p.tab===tab)){tab="";sub=""}if(sub&&!items.some(p=>p.sub===sub&&(!tab||p.tab===tab)))sub="";if(kind&&!items.some(p=>p.kind===kind))kind="";
}
async function reload(){
 if(busy||document.hidden)return;busy=true;
 try{
  const r=await fetch("/api/catalog-live",{cache:"no-store",credentials:"omit"});if(!r.ok)throw Error("catalog unavailable");
  const data=await r.json();if(data.mode!=="public"||!Array.isArray(data.items))throw Error("invalid response");
  const signature=JSON.stringify(data.items);state="ready";if(bagOpen&&!bagRefreshing&&!checkoutOpen){bagCatalog=data.items.map(mapItem);renderPreviewBag();}
  if(signature!==lastSignature){lastSignature=signature;const next=data.items.map(mapItem);navUpdate(next);products.splice(0,products.length,...next);render();if(opened){if(products.some(p=>p.id===opened))detail(opened,true);else modal.close()}}
  else paint();
  const id=q.get("product");if(id&&!opened&&products.some(p=>p.id===id)){q.delete("product");detail(id)}
 }catch{state="error";lastSignature="";products.splice(0);if(bagOpen&&!checkoutOpen){bagCatalog=null;renderPreviewBag();}else if(modal.open)modal.close();render()}
 finally{busy=false}
}
render();reload();setInterval(reload,45000);window.addEventListener("focus",reload);window.addEventListener("pageshow",reload);document.addEventListener("visibilitychange",()=>{if(!document.hidden)reload()});
})();