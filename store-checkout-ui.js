/* Shared storefront controls: compact tab search, floating bag and pickup layout. */
(function(){
"use strict";
const style=document.createElement("style");
style.textContent=`
.rjn-floating-cart{position:fixed!important;right:16px!important;right:max(14px,env(safe-area-inset-right,0px))!important;bottom:16px!important;bottom:calc(16px + env(safe-area-inset-bottom,0px))!important;z-index:1000!important;display:flex!important;align-items:center;justify-content:center;gap:8px;min-height:48px;min-width:48px;padding:10px 14px!important;border:1px solid #fff8!important;border-radius:28px!important;background:var(--float-bg,#80659d)!important;color:#fff!important;box-shadow:0 5px 18px #2b20343b!important;font:600 13px/1.2 system-ui,sans-serif!important;white-space:nowrap;cursor:pointer;touch-action:manipulation}
.rjn-floating-cart[hidden],body.sku-preview-active .rjn-floating-cart{display:none!important}
.rjn-floating-cart svg{width:21px;height:21px;flex:none;stroke:currentColor}
.rjn-floating-cart .rjn-cart-count{min-width:24px;height:24px;padding:0 6px;display:grid;place-items:center;border-radius:14px;background:#ffffffee;color:var(--float-bg,#80659d);font-variant-numeric:tabular-nums}
.rjn-floating-cart:hover{filter:brightness(.96)}
#catalog .rjn-tab-search{display:flex!important;flex-wrap:nowrap!important;align-items:center;gap:7px;width:100%;min-width:0;max-width:100%;margin:5px 0!important}
#catalog .rjn-tab-search #tabs{flex:1 1 0!important;min-width:0!important;width:0!important;max-width:none!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden!important;margin:0!important;scrollbar-width:thin}
#catalog .rjn-tab-search #tabs button{flex:none!important;white-space:nowrap!important}
#catalog .rjn-search-control{display:flex;align-items:center;gap:4px;flex:0 0 auto;min-width:0;max-width:100%}
#catalog .rjn-search-control.is-expanded{flex:0 0 48%;max-width:335px;min-width:0}
#catalog .rjn-search-control #search[hidden]{display:none!important}
#catalog .rjn-search-control #search{display:block;flex:1 1 0!important;width:0!important;min-width:0!important;max-width:100%!important;height:42px;box-sizing:border-box!important;padding:7px 9px!important;margin:0!important;font-size:16px!important;border-radius:9px}
#catalog .rjn-search-toggle{display:grid!important;place-items:center;width:42px;height:42px;min-width:42px;padding:8px!important;flex:none;border-radius:9px!important;margin:0!important}
#catalog .rjn-search-toggle svg{width:19px;height:19px;stroke:currentColor;fill:none;display:block;pointer-events:none}
#catalog .rjn-search-toggle:focus-visible,#catalog .rjn-search-control #search:focus-visible,.rjn-floating-cart:focus-visible{outline:2px solid currentColor;outline-offset:2px}
#catalog .tools{justify-content:flex-end!important}
#orderForm #pickupFields{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;align-items:end!important;gap:12px!important;margin:12px 0 4px!important;width:100%!important;min-width:0!important}
#orderForm #pickupFields[hidden]{display:none!important}
#orderForm #pickupFields>label{display:grid!important;grid-template-rows:auto 44px;gap:5px;margin:0!important;padding:0!important;min-width:0!important;font-size:12px!important;line-height:1.3!important;align-content:end;align-self:stretch;white-space:normal!important}
#orderForm #pickupFields input,#orderForm #pickupFields select{display:block!important;box-sizing:border-box!important;width:100%!important;min-width:0!important;min-inline-size:0!important;max-width:100%!important;height:44px!important;min-height:44px!important;margin:0!important;padding:7px 8px!important;font-size:16px!important;line-height:normal!important;border-radius:8px!important}
#orderForm #pickupFields input[type=date]{appearance:none;-webkit-appearance:none;text-align:left;overflow:hidden}
#orderForm #pickupFields input[type=date]::-webkit-date-and-time-value{text-align:left;min-width:0}
#orderForm #pickupFields select option:disabled{color:#999}
#orderForm #pickupHelp{font-size:12px!important;line-height:1.5!important;margin:5px 0 12px!important}
@media(max-width:600px){
 .rjn-floating-cart{padding:9px 11px!important;right:12px!important;right:max(12px,env(safe-area-inset-right,0px))!important;bottom:12px!important;bottom:calc(12px + env(safe-area-inset-bottom,0px))!important}
 .rjn-floating-cart .rjn-cart-label{display:none}
 .rjn-floating-cart svg{width:22px;height:22px}
 .campaign-home footer{padding-bottom:80px!important}
 #catalog .rjn-tab-search{gap:5px}
 #catalog .rjn-search-control.is-expanded{flex-basis:64%;max-width:255px}
 #catalog .rjn-search-toggle{width:40px;height:40px;min-width:40px}
 #catalog .rjn-search-control #search{height:40px}
 #orderForm #pickupFields{gap:10px!important}
}
@media(max-width:420px){
 #orderForm #pickupFields{grid-template-columns:minmax(0,1fr)!important;gap:10px!important}
 #catalog .rjn-search-control.is-expanded{flex-basis:68%}
}
@media print{.rjn-floating-cart{display:none!important}}
`;
document.head.append(style);
const zh=()=>document.documentElement.lang.toLowerCase().startsWith("zh");
const tr=(en,cn)=>zh()?cn:en;
const search=document.getElementById("search"),tabs=document.getElementById("tabs"),tools=search?.closest(".tools");
if(search&&tabs&&tools&&tabs.parentNode){
 const row=document.createElement("div");row.className="rjn-tab-search";
 const control=document.createElement("div");control.className="rjn-search-control";control.setAttribute("role","search");
 const toggle=document.createElement("button");toggle.type="button";toggle.className="rjn-search-toggle";toggle.setAttribute("aria-controls",search.id);
 const magnifier='<svg viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg>';
 const closeIcon='<svg viewBox="0 0 24 24" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';
 tabs.before(row);row.append(tabs,control);control.append(search,toggle);
 // Keep sorting and view controls, but no dedicated search row.
 const kinds=document.getElementById("kinds");if(kinds)kinds.after(tools);
 search.inputMode="search";search.enterKeyHint="search";search.autocomplete="off";search.spellcheck=false;
 let expanded=!!search.value;
 function labels(){const label=expanded?tr("Close search and clear results","关闭搜索并清除筛选"):tr("Search products","搜索商品");toggle.setAttribute("aria-label",label);toggle.title=label;toggle.setAttribute("aria-expanded",String(expanded));search.setAttribute("aria-label",tr("Search products","搜索商品"))}
 function paintSearch(){control.classList.toggle("is-expanded",expanded);search.hidden=!expanded;toggle.innerHTML=expanded?closeIcon:magnifier;labels()}
 function setExpanded(next){expanded=next;if(!expanded&&search.value){search.value="";render()}paintSearch();if(expanded){search.focus({preventScroll:true});const active=tabs.querySelector(".on");if(active){const left=active.offsetLeft-tabs.offsetLeft;if(left<tabs.scrollLeft||left+active.offsetWidth>tabs.scrollLeft+tabs.clientWidth)tabs.scrollLeft=Math.max(0,left)}}else toggle.focus({preventScroll:true})}
 toggle.addEventListener("click",()=>setExpanded(!expanded));
 search.addEventListener("keydown",e=>{if(e.key==="Escape"){e.preventDefault();setExpanded(false)}else if(e.key==="Enter"){e.preventDefault();search.blur()}});
 search.oninput=()=>render();
 new MutationObserver(labels).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});paintSearch();
}
const original=document.getElementById("cartBtn"),dialog=document.getElementById("modal");
const preview=new URLSearchParams(location.search).get("preview")==="sku";
if(original&&!preview){
 const btn=document.createElement("button");btn.type="button";btn.className="rjn-floating-cart";btn.hidden=true;
 btn.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16l-1 14H5L4 7Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/></svg><span class="rjn-cart-label"></span><span class="rjn-cart-count"></span>';
 const palette={paper:"#77634e",wisteria:"#80659d",snow:"#50778f",sakura:"#aa6f89",teddy:"#344c6c",rose:"#935b70"};
 const theme=window.RitaCampaignUI?.currentTheme?.()||"paper";btn.style.setProperty("--float-bg",palette[theme]||palette.paper);
 const label=btn.querySelector(".rjn-cart-label"),count=btn.querySelector(".rjn-cart-count");
 function paint(){
  const n=typeof cart!=="undefined"&&Array.isArray(cart)?cart.reduce((a,b)=>a+(Number(b.qty)||0),0):Number((original.textContent.match(/\((\d+)\)/)||[])[1]||0);
  label.textContent=tr("Bag","购物车");count.textContent=n>99?"99+":String(n);btn.setAttribute("aria-label",tr("Shopping bag","购物车")+" ("+n+")");
  const rect=original.getBoundingClientRect(),headerOut=rect.bottom<=0||rect.top>=innerHeight;
  btn.hidden=!!dialog?.open||document.body.classList.contains("sku-preview-active")||!(window.scrollY>16||headerOut);
 }
 let frame=0;function schedule(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;paint()})}
 btn.onclick=()=>original.click();document.body.append(btn);
 window.addEventListener("scroll",schedule,{passive:true});window.addEventListener("resize",schedule,{passive:true});window.addEventListener("pageshow",schedule);
 new MutationObserver(schedule).observe(original,{childList:true,characterData:true,subtree:true});
 if(dialog){new MutationObserver(paint).observe(dialog,{attributes:true,attributeFilter:["open"]});dialog.addEventListener("close",paint)}
 new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});paint();
}
function refresh(){if(!document.hidden&&dialog?.open&&typeof window.RitaRefreshPickup==="function")window.RitaRefreshPickup()}
setInterval(refresh,15000);window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);
if(dialog){const refreshPickup=e=>{if(e.target?.id==="pickupDate"||e.target?.id==="pickupTime")refresh()};dialog.addEventListener("focusin",refreshPickup);dialog.addEventListener("pointerdown",refreshPickup)}
})();


/* Floating Spark and commerce sorting. Keep the existing surprise/quota handler untouched. */
(function(){
"use strict";
const zh=()=>document.documentElement.lang.toLowerCase().startsWith("zh");
const tr=(en,cn)=>zh()?cn:en;
const spark=document.querySelector(".inspiration-strip"),sparkBtn=document.getElementById("sparkBtn"),dialog=document.getElementById("modal");
const preview=["sku","customer"].includes(new URLSearchParams(location.search).get("preview"));
const css=document.createElement("style");
css.textContent=`
.campaign-home .inspiration-strip.rjn-floating-spark{position:fixed!important;left:16px!important;left:max(14px,env(safe-area-inset-left,0px))!important;bottom:16px!important;bottom:calc(16px + env(safe-area-inset-bottom,0px))!important;z-index:1000!important;width:max-content!important;max-width:calc(100vw - 120px)!important;min-height:48px!important;margin:0!important;padding:0 8px 0 0!important;gap:3px!important;border-radius:28px!important;border:1px solid #fff8!important;background:var(--spark-float,#8a5e37)!important;color:#fff!important;box-shadow:0 5px 18px #2b20343b!important;display:flex!important;align-items:center!important;justify-content:flex-start!important;overflow:hidden}
.campaign-home .rjn-floating-spark[hidden],.campaign-home.sku-preview-active .rjn-floating-spark{display:none!important}
.campaign-home .rjn-floating-spark .rjn-spark-copy{display:none!important}
.campaign-home .rjn-floating-spark .rjn-spark-actions{display:flex!important;align-items:center;gap:4px!important;min-width:0!important;flex:1 1 auto!important}
.campaign-home .rjn-floating-spark #sparkBtn{background:transparent!important;color:#fff!important;border:0!important;border-radius:28px!important;min-height:46px!important;padding:9px 10px 9px 13px!important;font:600 13px/1.2 system-ui,sans-serif!important;white-space:nowrap;touch-action:manipulation;min-width:0!important}
.campaign-home .rjn-floating-spark #sparkBtn:disabled{opacity:.65!important}
.campaign-home .rjn-floating-spark #surpriseQuotaCount{display:grid!important;place-items:center;background:#ffffff25;color:white!important;padding:3px 7px!important;border-radius:12px;font-size:10px!important;min-width:29px;margin:0!important;white-space:nowrap;font-variant-numeric:tabular-nums}
.campaign-home #catalog .tools #sort{max-width:190px!important;width:auto!important;min-width:0!important}
@media(max-width:600px){
 .campaign-home .inspiration-strip.rjn-floating-spark{left:12px!important;left:max(12px,env(safe-area-inset-left,0px))!important;bottom:12px!important;bottom:calc(12px + env(safe-area-inset-bottom,0px))!important;min-height:44px!important;max-width:calc(100% - 108px)!important}
 .campaign-home .rjn-floating-spark #sparkBtn{font-size:11px!important;min-height:42px!important;padding:8px 7px 8px 10px!important}
 .campaign-home .rjn-floating-spark #surpriseQuotaCount{font-size:9px!important;padding:3px 6px!important;min-width:25px}
 .campaign-home #catalog .tools #sort{max-width:160px!important;font-size:12px!important}
}
@media print{.rjn-floating-spark{display:none!important}}
`;document.head.append(css);
if(spark&&sparkBtn&&!preview){
 const contrast={paper:"#386a71",wisteria:"#986044",snow:"#90592f",sakura:"#426b57",teddy:"#935c38",rose:"#655584"};
 const theme=window.RitaCampaignUI?.currentTheme?.()||"paper";
 spark.classList.add("rjn-floating-spark");
 spark.style.setProperty("--spark-float",contrast[theme]||contrast.paper);
 document.body.append(spark);
 const syncVisibility=()=>{spark.hidden=!!dialog?.open};
 if(dialog){new MutationObserver(syncVisibility).observe(dialog,{attributes:true,attributeFilter:["open"]});dialog.addEventListener("close",syncVisibility)}
 syncVisibility();
}
const sort=document.getElementById("sort"),metrics=new Map();let salesReady=false;
const knownDate=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
const number=v=>typeof v==="number"&&Number.isFinite(v)?v:null;
function sortByMetric(items,mode){
 const get=mode==="newest"?p=>knownDate(metrics.get(p.id)?.listedAt):mode==="sales"?p=>number(metrics.get(p.id)?.salesCount):p=>number(p.price)>0?p.price:null;
 if(!["low","high","newest","sales"].includes(mode))return items;
 const desc=mode!=="low";
 return items.sort((a,b)=>{const x=get(a),y=get(b);if(x===null)return y===null?0:1;if(y===null)return -1;return desc?y-x:x-y});
}
window.RitaStoreSort=sortByMetric;
function paintMerch(){
 if(sparkBtn&&!preview){sparkBtn.textContent=tr("✧ Spark Inspiration","✧ 灵感火花");sparkBtn.setAttribute("aria-label",tr("Spark Inspiration","灵感火花"));}
 if(!sort)return;
 const anyDates=typeof products!=="undefined"&&products.some(p=>knownDate(metrics.get(p.id)?.listedAt)!==null);
 const defs=[["default",tr("Default","默认排序"),false],["low",tr("Price: low to high","价格：从低到高"),false],["high",tr("Price: high to low","价格：从高到低"),false],["newest",tr("Newest arrivals","最新上架"),!anyDates],["sales",tr("Best sellers","销量最高"),!salesReady]];
 const signature=JSON.stringify(defs);
 if(sort.dataset.merchSignature!==signature){const current=sort.value;sort.replaceChildren(...defs.map(([value,label,disabled])=>{const o=document.createElement("option");o.value=value;o.textContent=label;o.disabled=disabled;return o}));sort.dataset.merchSignature=signature;sort.value=defs.some(d=>d[0]===current&&!d[2])?current:"default";}
 sort.setAttribute("aria-label",tr("Sort products","商品排序"));
}
const oldRender=render;render=function(){paintMerch();oldRender();paintMerch()};
if(sort)sort.onchange=()=>render();
paintMerch();
let loading=false;
async function loadSortMetadata(){if(preview||loading||document.hidden)return;loading=true;
 try{const res=await fetch("/api/catalog-sort",{cache:"no-cache",credentials:"same-origin"});if(!res.ok)throw Error("sort data unavailable");const data=await res.json();if(!Array.isArray(data.items)||typeof data.salesReady!=="boolean")throw Error("invalid sort metadata");const next=new Map();for(const x of data.items){if(x&&typeof x.id==="string")next.set(x.id,{listedAt:knownDate(x.listedAt)===null?null:x.listedAt,salesCount:data.salesReady&&Number.isSafeInteger(x.salesCount)&&x.salesCount>=0?x.salesCount:null})}metrics.clear();for(const [id,m] of next)metrics.set(id,m);salesReady=data.salesReady;render();}
 catch{/* Keep last verified metadata; never invent a ranking. */}finally{loading=false}
}
if(!preview){loadSortMetadata();setInterval(loadSortMetadata,120000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)loadSortMetadata()});}
})();
