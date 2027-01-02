(function(){
"use strict";
const params=new URLSearchParams(location.search);
const customer=params.get("preview")==="customer";
if(!customer&&params.get("preview")!=="sku")return;
if(customer){cart=[];orders=[];}
const norm=s=>String(s??"").trim()==="默认款"?"":String(s??"").trim();
const wholeLabels=new Set(["整包","整套","全套"]);
const styleList=p=>String(p.style??"").split(/[|｜]/).map(norm).filter(Boolean);
const knownPrice=x=>typeof x.price==="number"&&Number.isFinite(x.price)&&x.price>0;
const knownStock=x=>Number.isSafeInteger(x.stock)&&x.stock>=0;
const safeImage=v=>{if(window.RitaCustomerPresentation?.imageURL)return window.RitaCustomerPresentation.imageURL(v);try{const u=new URL(v);return u.protocol==="https:"?u.href:""}catch{return ""}};
const disabledSale=v=>["不售卖","不分装","不销售","不单卖","not sold","n/a"].includes(String(v??"").trim().toLowerCase());
function mainDeclarations(p,flat){const result=new Map();for(const group of String(p.spec||"").split(/[|｜]/)){const m=group.trim().match(/^([^：:]+)[：:](.+)$/);if(!m)continue;let key=norm(m[1]);if(flat&&wholeLabels.has(key))key="__whole__";const items=m[2].split("、").map(v=>v.trim().match(/^([^@]+)@(.+)$/)).filter(Boolean);if(items.length)result.set(key,{sample:items.find(v=>v[1].trim()==="分装"),full:items.find(v=>v[1].trim()!=="分装")});}return result;}
function groupOptions(p,rows){
 const styles=styleList(p),flat=styles.some(s=>wholeLabels.has(s))&&styles.some(s=>!wholeLabels.has(s)&&!["分装","整卷","整本","整盒"].includes(s));
 const onlyPackageAliases=styles.length&&styles.every(s=>["分装","整卷","整本","整盒","整包","完整包装（待确认）"].includes(s));
 const order=flat?styles.filter(s=>!wholeLabels.has(s)).concat("__whole__"):styles.length&&!onlyPackageAliases?styles:[""];
 const map=new Map(order.map(s=>[s,[]])),excluded=[],declared=mainDeclarations(p,flat);
 for(const x of rows){
  if(x.parent!==p.id)continue;
  if(x.customSplitSourceId&&!x.customSplitValid){excluded.push(x);continue;}
  const style=norm(x.style);
  const key=flat&&!style&&x.pack==="整包"?"__whole__":style;
  if(!map.has(key)){excluded.push(x);continue;}
  const saved=declared.get(key);if(saved&&!x.customSplitSourceId&&!(x.pack==="分装"?saved.sample:saved.full?.[1]?.trim()===x.pack)){excluded.push(x);continue;}
  map.get(key).push(x);
 }
 return {groups:[...map].map(([key,options])=>({key,options:options.sort((a,b)=>(a.pack==="分装"?0:1)-(b.pack==="分装"?0:1)||a.row-b.row)})),excluded,flat};
}
const msg=(en,zh)=>t(en,zh);
const samplePrice=2.5,fullPrice=12;
// Same formatting-only identity as catalog-pricing.js; no unit/quantity conversion.
const identity=v=>String(v??"").trim().normalize("NFKC").replace(/\s+/g,"");
const exact=(a,b)=>identity(a)===identity(b);
function customerOptions(p,skus,review){
 const baseline=groupOptions(p,skus); let candidates=review.filter(x=>x.parentId===p.id);
 const named=styleList(p).filter(v=>!["分装","整卷","整本","整盒","整包","完整包装（待确认）"].includes(v));
 if(!baseline.flat&&named.length===1&&named[0]&&candidates.length===1&&!norm(candidates[0].style)){
  // A default research candidate describes the sole named variant; preserve current MAIN specs.
  const parsed=String(p.spec||"").split(/[|｜]/).map(g=>g.trim().match(/^([^：:]+)[：:](.+)$/)).filter(Boolean);
  const group=parsed.length===1&&norm(parsed[0][1])===named[0]?parsed[0]:null;
  if(group){const items=group[2].split("、").map(v=>v.trim().match(/^([^@]+)@(.+)$/)).filter(Boolean),s=items.find(v=>v[1].trim()==="分装"),f=items.find(v=>v[1].trim()!=="分装");
   candidates=s||f?[{...candidates[0],style:named[0],sampleEnabled:!!s,fullEnabled:!!f,sampleSpec:s?.[2]?.trim()||"",fullPackage:f?.[1]?.trim()||"完整包装（待确认）",fullSpec:f?.[2]?.trim()||"",fromMain:true}]:[];
  }else candidates=[];
 }
 const groups=new Map();
 function add(key,pack,spec,source){
  key=key==="__whole__"?key:norm(key);
  const candidates=skus.filter(x=>x.parent===p.id&&norm(x.style)===(key==="__whole__"?"":key)&&x.pack===pack&&(source==="custom"?!!x.customSplitSourceId:!x.customSplitSourceId));
  const exactRows=candidates.filter(x=>exact(x.spec,spec));
  // Private owner preview shows actual recorded F/E prices even for Draft/Hidden options.
  // If one same style/package has only an unresolved old spec, its Sheet price is
  // shown as a reference, not attributed as a confirmed price of the suggested size.
  const unresolved=v=>!String(v??"").trim()||/待确认|待核实|未能|未知|pending|unknown|尺寸见图/i.test(v);
  const direct=exactRows.length===1&&knownPrice(exactRows[0])?exactRows[0]:null;
  const reference=!direct&&exactRows.length===0&&source!=="custom"&&candidates.length===1&&unresolved(candidates[0].spec)&&knownPrice(candidates[0])?candidates[0]:null;
  const match=direct||reference;
  const weightMatch=exactRows.length===1&&!unresolved(spec)?exactRows[0]:null;
  const x={...match,id:JSON.stringify([p.id,key,pack,spec]),recordedSkuId:match?.id,pack,spec,style:key==="__whole__"?"":key,price:direct?.salePrice??match?.price??(pack==="分装"?samplePrice:fullPrice),originalPrice:direct?.originalPrice??null,discountPercent:direct?.discountPercent??0,example:!match,priceReference:!!reference,priceOrigin:match?(match.priceOverride!==""&&match.priceOverride!=null?"F":"E"):"",source,weight:weightMatch?.weight,image:match?.image};
  if(!groups.has(key))groups.set(key,[]);
  if(!groups.get(key).some(o=>o.pack===pack&&exact(o.spec,spec)))groups.get(key).push(x);
 }
 if(candidates.length){
  // MAIN is the owner's current working record. Keep every populated known specification,
  // use research only for blank/unknown values, never undo a manual edit.
  const current=mainDeclarations(p,baseline.flat);
  const known=v=>!["","待核实","待确认","未能成功识别，需手动核实","未能成功识别","规格待核实","规格待确认"].includes(String(v??"").trim());
  candidates=candidates.map(r=>{const key=baseline.flat&&wholeLabels.has(r.style)?"__whole__":norm(r.style),saved=current.get(key);if(!saved)return r;const sample=saved.sample?.[2]?.trim(),full=saved.full?.[2]?.trim(),pack=saved.full?.[1]?.trim();return {...r,sampleEnabled:!!saved.sample,fullEnabled:!!saved.full,sampleSpec:known(sample)?sample:r.sampleSpec,fullPackage:pack&&pack!=="完整包装（待确认）"?pack:r.fullPackage,fullSpec:known(full)?full:r.fullSpec,fromMain:(!saved.sample||known(sample))&&(!saved.full||known(full))};});
  for(const r of candidates){
   if(baseline.flat&&wholeLabels.has(r.style)){add("__whole__",r.fullPackage||"整包",r.fullSpec,r.fromMain?"recorded":"review");continue}
   if(r.sampleEnabled!==false&&!disabledSale(r.sampleSpec))add(r.style,"分装",r.sampleSpec,r.fromMain?"recorded":"review");
   if(!baseline.flat&&r.fullEnabled!==false&&!disabledSale(r.fullSpec))add(r.style,r.fullPackage||"完整包装（待确认）",r.fullSpec,r.fromMain?"recorded":"review");
  }
  // Preserve existing named variants missing from a partial draft; do not resurrect an old default when named variants exist.
  for(const g of baseline.groups)if(!groups.has(g.key)&&(g.key||!groups.size||groups.has("")))for(const x of g.options)if(!x.customSplitSourceId)add(g.key,x.pack,x.spec,"recorded");
 }else for(const g of baseline.groups)for(const x of g.options)if(!x.customSplitSourceId)add(g.key,x.pack,x.spec,"recorded");
 // Custom samples are actual independent SKUs; never fabricate example prices or show Draft/Hidden.
 for(const g of baseline.groups)for(const x of g.options)if(x.customSplitSourceId&&x.customSplitValid&&x.status==="Active"&&knownPrice(x)&&knownStock(x))add(g.key,x.pack,x.spec,"custom");
 return {groups:[...groups].map(([key,options])=>({key,options:options.sort((a,b)=>(a.pack==="分装"?0:1)-(b.pack==="分装"?0:1))})),excluded:[],flat:baseline.flat};
}

const css=document.createElement("style");
css.textContent=".sku-preview-banner{position:sticky;top:0;z-index:30;padding:10px 18px;background:#f1e9f7;color:#59436f;text-align:center;font:13px/1.5 system-ui}.sku-preview-banner a,.sku-preview-banner button{color:inherit;text-decoration:underline;margin-left:10px}.sku-preview-banner button{background:transparent;padding:3px 8px;border:1px solid #b7a4ce}.sku-preview-options{display:grid;gap:8px;margin:8px 0 14px}.sku-preview-options button{display:flex;align-items:center;justify-content:space-between;text-align:left;gap:12px;padding:12px;border-radius:8px;background:transparent;color:inherit}.sku-preview-options button.selected,.sku-preview-active .variant-tiles button.selected{border:2px solid currentColor;box-shadow:0 0 0 2px #a38bc43b}.sku-preview-options button small{display:block;opacity:.85}.sku-preview-info{padding:14px;border:1px solid currentColor;border-radius:8px;margin:12px 0;line-height:1.6}.sku-preview-info dl{display:grid;grid-template-columns:minmax(90px,auto) 1fr;gap:5px 12px;margin:0}.sku-preview-info dt{opacity:.75}.sku-preview-info dd{margin:0;overflow-wrap:anywhere}.sku-preview-info .price{font-size:1.25em;font-weight:700}.sku-preview-active .quick-add,.sku-preview-active #cartBtn,.sku-preview-active #sparkBtn,.sku-preview-active #lookup,.sku-preview-active #admin{display:none!important}.sku-preview-active .variant-tiles button img{width:50px;height:50px;object-fit:cover;border-radius:4px}.sku-preview-warning{font-size:12px;opacity:.8;margin:8px 0}.sku-preview-options .option-copy{min-width:0;overflow-wrap:anywhere}.sku-preview-options .option-value{flex:none;text-align:right}.sku-preview-active .product-actions button{width:100%}.sku-preview-active .sku-preview-options button:hover,.sku-preview-active .variant-tiles button:hover{color:inherit;background:#ae93c21c}";
document.head.append(css);
document.body.classList.add(customer?"customer-preview-active":"sku-preview-active");
if(customer){const c=document.createElement("style");c.textContent=".customer-preview-active .inspiration-strip,.customer-preview-active #sparkBtn{display:none!important}.customer-preview-active .sku-preview-options button.selected,.customer-preview-active .variant-tiles button.selected{border:2px solid currentColor}.customer-preview-active .bag-info{min-width:0}.customer-preview-active .bag-bottom{flex-wrap:wrap}.customer-preview-active #previewSummary .bag-item{overflow-wrap:anywhere}.customer-preview-active .sku-preview-banner{position:relative}.customer-preview-active .preview-quantity{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.customer-preview-active .preview-quantity select{width:auto;min-width:72px}.customer-preview-active .preview-quantity button{flex:1;min-width:150px}";document.head.append(c);}
const banner=document.createElement("div");banner.className="sku-preview-banner";banner.setAttribute("role","status");
const note=document.createElement("span"),reload=document.createElement("button"),login=document.createElement("a"),back=document.createElement("a");
reload.type="button";reload.onclick=()=>load();login.href="/admin/";login.textContent="Admin login / 管理员登录";back.href=location.pathname;back.textContent="Exit preview / 退出预览";banner.append(note,reload,login,back);document.body.prepend(banner);
let data=null,loading=false,error="",openId=null,refreshDeferred=false,lastDataRead=0;
const originalProducts=products.slice(),originalRender=render;
const legacy=new Map(originalProducts.map(p=>[p.id,p]));
const priceText=x=>knownPrice(x)?"CAD "+money(x.price)+(x.example?msg(" · example"," · 示例价"):x.priceReference?msg(" · reference"," · 参考价"):""):msg("Price pending","售价待确认");
const stockText=x=>knownStock(x)?(x.stock===0?msg("0 · out of stock","0 · 无库存"):String(x.stock)):msg("Stock pending","库存待盘点");
const statusText=x=>({Draft:msg("Draft","草稿"),Hidden:msg("Hidden","隐藏"),Active:msg("Active","已上架")})[x.status]||msg("Status pending","状态待确认");
const packText=x=>msg(window.RitaCustomerPresentation?.packEnglish(x)||x.pack,x.pack);
const safeEn=v=>typeof v==="string"&&!/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(v)?v.trim():"";
const styleText=(k,p)=>{if(k==="__whole__")return msg("Complete set","整套");if(!k||k==="默认款")return msg("Standard","默认款");if(!customer||lang==="zh")return k;return safeEn(p?.translations?.styles?.[k])||safeEn(k)||"Style "+(Math.max(0,p?.relation.groups.findIndex(g=>g.key===k)??0)+1)};
const specFor=x=>{if(!customer||lang==="zh")return x.spec||msg("Size pending","规格待确认");const units={"枚":"pcs","张":"sheets","片":"pcs","页":"pages","本":"books","卷":"rolls","盒":"boxes","包":"packs","套":"sets","循环":"repeats","厘米":"cm","毫米":"mm","米":"m"};return safeEn(x.specEn)||safeEn(String(x.spec||"").replace(/（/g," (").replace(/）/g,")").replace(/不含封面|无封面/g,"no cover").replace(/含封面/g,"with cover").replace(/(\d+(?:\.\d+)?)\s*(枚|张|片|页|本|卷|盒|包|套|循环|厘米|毫米|米)/g,(_,n,u)=>n+" "+units[u]))||"Size pending"};
const translations=p=>{try{return JSON.parse(p.englishTranslations||"{}")||{}}catch{return {}}};
const keywords=(p,d)=>{if(!d)return "";let fields=["material","dimensions","texture","finish"];return [...new Set(fields.flatMap(k=>{const v=lang==="zh"?d[k]:safeEn(d[k+"En"])||safeEn(p.translations?.fields?.[k]?.[d[k]])||safeEn(d[k]);if(typeof v!=="string"||!v.trim())return [];let parts=v.split(/[;；、|\n]+/).map(x=>x.trim()).filter(Boolean);if(k==="material"&&parts.length===1&&v.length>90)parts=v.split(/[,，]+/).map(x=>x.trim()).filter(Boolean);return parts}))].map(x=>'<span>'+esc(x)+'</span>').join("")};
const imgFor=(p,x)=>safeImage(x?.image)||safeImage(p.variantImages?.[x?.style])||safeImage(p.img);
function bannerText(){
 note.textContent=loading?msg("Loading private live SKU data…","正在读取管理员实时 SKU…"):data?(customer?msg("Private customer preview · Draft specs / test checkout only · ","店主专用顾客视图 · 待核实规格／模拟结账 · "):msg("Owner-only live SKU preview · No ordering · ","管理员实时规格预览 · 禁止下单 · "))+new Date(data.date).toLocaleString()+(refreshDeferred?msg(" · Refresh pending after closing the panel"," · 关闭当前窗口后自动刷新"):""):msg("Live preview unavailable · ","实时预览未连接 · ")+error;
 reload.textContent=msg("Refresh data","刷新实时数据");reload.disabled=loading;login.hidden=!!data;
}
function previewCards(){
 bannerText();
 document.querySelectorAll("#products .product").forEach(card=>{
  const id=card.querySelector("[data-detail]")?.dataset.detail,p=products.find(x=>x.id===id);
  if(!p)return;
  if(customer)card.querySelector(".sku")?.remove();
  const relation=p.relation,opts=relation.groups.flatMap(g=>g.options),prices=opts.filter(knownPrice).map(x=>x.price);
  const line=card.querySelector(".info .line");
  if(line){const best=opts.filter(knownPrice).sort((a,b)=>a.price-b.price)[0],suffix=(prices.length<opts.length?msg(" · some pending"," · 部分待定"):"")+" · "+opts.length+msg(" options"," 个规格")+(customer&&opts.some(x=>x.example)?msg(" · includes example prices"," · 含示例价格"):"");if(customer&&best){line.innerHTML='<span class="price">'+window.RitaCustomerPresentation.salePriceMarkup(best,{prefix:prices.length&&Math.max(...prices)!==Math.min(...prices)?msg("From ","起 "):""})+'</span><small>'+esc(suffix)+'</small>';card.querySelector(".rjn-sale-badge")?.remove();card.insertAdjacentHTML("afterbegin",window.RitaCustomerPresentation.saleBadgeMarkup(opts.find(window.RitaCustomerPresentation.validSale)));}else line.textContent=(prices.length?money(Math.min(...prices))+(Math.max(...prices)!==Math.min(...prices)?" – "+money(Math.max(...prices)):""):msg("Price pending","售价待确认"))+suffix;}
  const area=card.querySelector(".product-actions");if(area){area.replaceChildren();const b=document.createElement("button");b.type="button";b.textContent=customer?msg("Choose options","选择规格"):msg("View styles & sizes","查看款式与规格");b.onclick=()=>detail(id);area.append(b)}
 });
 $("notice").textContent=data?(customer?msg("Private preview — recorded Sheet prices when matched; example prices only otherwise. No real orders.","店主预览：匹配 SKU 显示表格现价，其余标示例价；仅模拟下单。"):msg("Private live preview — draft/hidden options visible only after admin login. No checkout.","管理员实时预览：草稿及隐藏规格仅供核对，不可下单。")):msg("No live data shown until authenticated.","未完成实时认证，不显示私人数据。");
}
render=function(){originalRender();previewCards()};
if(typeof syncStock==="function")syncStock=function(){};
if(typeof updateStockNotice==="function")updateStockNotice=function(){if($("notice"))$("notice").textContent=msg("Live SKU preview · No ordering","实时 SKU 预览 · 禁止下单")};
quickAdd=function(id){detail(id)};
addItem=function(){return false};
surprise=function(){return false};
bag=customer?previewBag:function(){return false};
$("cartBtn").onclick=customer?()=>previewBag():()=>{};$("sparkBtn").onclick=()=>{};$("lookup").onclick=customer?()=>previewOrders():()=>{};$("admin").onclick=()=>location.assign("/admin/");$("browse").onclick=e=>{e.preventDefault();$("catalog").scrollIntoView({behavior:"smooth"})};
const sort=$("sort");if(sort){for(const o of sort.options)if(o.value==="stock")o.disabled=true;if(sort.value==="stock")sort.value=sort.options[0].value}
function applyCatalog(d){
 if(!Array.isArray(d.products)||!Array.isArray(d.skus)||!d.date)throw Error("Invalid catalog response");
 const next=d.products.map(p=>{
  const old=legacy.get(p.id)||{},relation=customer?customerOptions(p,d.skus,Array.isArray(d.reviewSuggestions)?d.reviewSuggestions:[]):groupOptions(p,d.skus);
  const prices=relation.groups.flatMap(g=>g.options).filter(knownPrice).map(x=>x.price);
  const translated=translations(p),candidateName=safeEn(p.displayNameEn)||safeEn(p.nameEn)||safeEn(old.en)||safeEn(p.brand)||"Stationery";
  const mapped={...old,id:p.id,tab:p.tab||old.tab||"",sub:p.sub||old.sub||"",kind:p.kind||old.kind||"",zh:customer?(String(p.nameZh||p.name).length<=23?String(p.nameZh||p.name).split(p.id).join("").trim():old.zh||[p.brand,"文具"].filter(Boolean).join(" ")):p.name,en:customer?candidateName.split(p.id).join("").trim()||"Stationery":old.en||p.name,translations:translated,img:safeImage(p.image)||safeImage(old.img),images:old.images||[],variantImages:old.variantImages||{},variants:styleList(p),price:prices.length?Math.min(...prices):0,stock:0,relation,mainStatus:p.status,confirmedDetails:window.RitaStyleDetails?.parse(p.styleDetails)||[],reviewDetails:customer?(d.reviewSuggestions||[]).filter(r=>r.parentId===p.id):[]};
  const files=window.RITA_MEDIA?.[p.id]||[];
  for(const g of relation.groups){const name=g.key.replace(/[（(].*?[）)]/g,"").trim();if(!name||name==="__whole__"||mapped.variantImages[g.key])continue;const match=files.find(f=>f[0].includes(name)&&!/_main-|_detail-/i.test(f[0]));if(match&&typeof mediaURL==="function")mapped.variantImages[g.key]=mediaURL(match[1]);}
  return mapped;
 });
 // On explicit catalog refresh, keep the current preview bag but refresh its
 // weight only from the uniquely identifiable current option. Prior orders keep their snapshot.
 if(customer){const weights=new Map(next.flatMap(p=>p.relation.groups.flatMap(g=>g.options.map(x=>[x.id,x.weight]))));for(const line of cart)line.weight=weights.has(line.id)?weights.get(line.id):undefined;}
 products.splice(0,products.length,...next);data=d;
}
let previewDutyById=new Map();
async function load(){
 if(loading)return;loading=true;error="";bannerText();
 try{
  const r=await fetch("/api/admin/catalog"+(customer?"?review=1":""),{cache:"no-store",credentials:"same-origin",redirect:"error"});
  if(!r.ok)throw Error("HTTP "+r.status);
  const d=await r.json();previewDutyById=new Map();if(customer){try{const live=await fetch("/api/catalog-live",{cache:"no-store",credentials:"omit"});const quote=live.ok?await live.json():null;if(quote?.mode==="public"&&Array.isArray(quote.items)){for(const p of quote.items)for(const o of p.options||[]){if(typeof o.id==="string")previewDutyById.set(o.id,{dutyRate:o.dutyRate,dutyStatus:o.dutyStatus});}}}catch{}}applyCatalog(d);lastDataRead=Date.now();refreshDeferred=false;
  if(customer)for(const c of cart){const product=products.find(p=>p.id===c.parent),match=product?.relation.groups.flatMap(g=>g.options).find(o=>o.id===c.id);if(match){c.packType=match.pack;c.pack=packText(match);c.price=match.price;c.originalPrice=match.originalPrice;c.discountPercent=match.discountPercent;c.example=match.example;c.priceReference=match.priceReference;c.priceOrigin=match.priceOrigin;c.weight=match.weight;c.stale=false;}else c.stale=true;}
  render();const id=openId||params.get("product");if(id&&products.some(x=>x.id===id))detail(id);
 }catch(e){
  data=null;if(customer){cart=[];orders=[];}products.splice(0,products.length);error=msg("Sign in to admin or check deployment, then refresh.","请先登录管理员后台，或检查部署后再刷新。");if(modal.open)modal.close();render();
 }finally{loading=false;bannerText()}
}
detail=function(id){
 const p=products.find(x=>x.id===id);if(!data||!p)return;
 openId=id;const currentURL=new URL(location.href);currentURL.searchParams.set('product',id);history.replaceState(null,'',currentURL);
 const {groups,excluded,flat}=p.relation;
 const whole=customer&&groups.some(g=>g.key!=="__whole__")?groups.find(g=>g.key==="__whole__"):null,styleGroups=whole?groups.filter(g=>g!==whole):groups;
 let chosen=styleGroups.find(g=>g.options.length)?.key??styleGroups[0]?.key??null,selected=null;
 const media=customer?window.RitaCustomerPresentation:null;
 const navMedia=window.RitaCustomerPresentation,navigation=navMedia?.productNavigation(id,navMedia.gridProductIds($("products")),products,lang);
 const images=media?.gallery(p.id,p.img,p.images||[],groups.flatMap(g=>g.options))||[...new Set([p.img,...(p.images||[]),...Object.values(p.variantImages||{}),...groups.flatMap(g=>g.options.map(x=>x.image))].map(safeImage).filter(Boolean))];
 show((navigation?.html||'')+'<div class="detail-heading'+(customer?' rjn-customer-heading'+(styleGroups.length>1?' rjn-multi-style':''):'')+'"><h2>'+esc(p[lang])+'</h2>'+(customer?'<div class="rjn-customer-keywords" id="skuStyleKeywords"></div>':'<p class="muted">'+esc(id)+' · '+msg("Owner-only live preview","管理员实时预览")+' · MAIN: '+esc(p.mainStatus)+'</p>')+'</div><div class="detail-photo" '+(images.length?'':'hidden')+'>'+(customer?'<div id="skuPreviewHero" class="rjn-customer-hero">':'')+'<img id="skuPreviewImage" '+(images.length?'src="'+esc(images[0])+'"':'')+' alt="'+esc(p[lang])+'">'+(customer?'</div>':'')+'</div><div class="'+(customer?'rjn-customer-gallery':'thumbs')+'" id="skuPreviewThumbs"></div><div class="detail-style-label" '+(customer&&styleGroups.length<2?'hidden':'')+'>'+msg("1 · Choose a style","1 · 选择款式")+'</div><div class="'+(customer?'rjn-customer-style-grid':'variant-tiles')+'" id="skuPreviewStyles" '+(customer&&styleGroups.length<2?'hidden':'')+'></div><section class="rjn-style-details" id="skuStyleDetails" hidden></section><div class="detail-style-label">'+msg("2 · Choose a package / size","2 · 选择售卖单位与规格")+'</div><div class="'+(customer?'rjn-customer-pack-grid sku-preview-options':'sku-preview-options')+'" id="skuPreviewSizes"></div><div class="sku-preview-info" id="skuPreviewInfo" role="status"></div>'+(!customer&&excluded.length?'<p class="sku-preview-warning">'+esc(msg("Excluded from current MAIN options: ","未匹配当前 MAIN 选项（历史或待核实）：")+excluded.map(x=>x.id).join(", "))+'</p>':'')+(customer?'<div class="rjn-customer-purchase preview-quantity"><div class="rjn-purchase-disclosure" id="skuPortionDisclosure" hidden></div><label>'+msg("Quantity","数量")+' <select id="previewQty">'+qtyOptions(1)+'</select></label><div class="rjn-purchase-summary"><div class="rjn-total-price" id="skuTopPrice" role="status" aria-live="polite">—</div><button class="primary" id="previewAdd" disabled>'+msg("Add to preview bag","加入预览购物车")+'</button></div></div>':'<div class="detail-purchase"><button class="primary" disabled>'+msg("Preview only — ordering disabled","仅供预览 · 暂不可下单")+'</button></div>'),"product");
 navMedia?.bindProductNavigation($("content"),navigation,next=>detail(next));
 function photo(src,visual=null){if(customer&&$("skuPreviewHero")&&src){$("skuPreviewHero").innerHTML='<img class="rjn-style-img" id="skuPreviewImage" src="'+esc(src)+'" alt="'+esc(p[lang])+'">'}else if(src&&$("skuPreviewImage"))$("skuPreviewImage").src=src}
 images.forEach((src,i)=>{const b=document.createElement("button"),img=document.createElement("img");b.type="button";b.setAttribute("aria-label",msg("Image ","图片 ")+(i+1));img.src=src;img.alt="";img.loading="lazy";b.append(img);b.onclick=()=>photo(src);$("skuPreviewThumbs").append(b)});
 function draw(){
  const styles=$("skuPreviewStyles"),sizes=$("skuPreviewSizes");styles.replaceChildren();sizes.replaceChildren();
  for(const g of styleGroups){const b=document.createElement("button");b.type="button";const visual=media&&g.key!=="__whole__"?media.styleVisual(p.id,g.key,g.options.filter(x=>x.recordedSkuId)):null;const image=customer?visual?.url:safeImage(g.options[0]?.image)||safeImage(p.variantImages?.[g.key]);if(image&&g.key!=="__whole__"){if(customer&&media){const frame=document.createElement("span");frame.className="rjn-visual-frame";frame.innerHTML=media.visualMarkup(visual,styleText(g.key,p));b.append(frame)}else{const im=document.createElement("img");im.src=image;im.alt="";im.loading="lazy";b.append(im)}}const span=document.createElement("span");span.textContent=styleText(g.key,p);b.append(span);b.disabled=!g.options.length;b.classList.toggle("selected",g.key===chosen);b.setAttribute("aria-pressed",String(g.key===chosen));b.onclick=()=>{chosen=g.key;selected=null;photo(customer?(visual?.url||safeImage(p.img)):imgFor(p,g.options[0]),visual);draw()};styles.append(b)}
  const localOpts=styleGroups.find(g=>g.key===chosen)?.options||[],opts=[...localOpts,...(whole?.options||[])];
  if(!opts.length)sizes.textContent=customer?msg("Options coming soon.","规格即将上架。"):msg("No matching SKU. Run sync and refresh.","没有匹配的 SKU，请同步后刷新。");
  for(const x of opts){const b=document.createElement("button");b.type="button";b.classList.toggle("selected",selected===x.id);b.setAttribute("aria-pressed",String(selected===x.id));b.innerHTML='<span class="option-copy"><strong>'+esc(whole?.options.includes(x)?msg("Complete set","整套"):packText(x))+'</strong><small>'+esc(specFor(x))+'</small></span>'+(!customer?'<span class="option-value"><strong>'+esc(priceText(x))+'</strong><small>'+esc(statusText(x)+" · "+stockText(x))+'</small></span>':x.recordedSkuId&&x.stock===0?'<small class="rjn-pack-unavailable">'+msg("Sold out","售罄")+'</small>':'');b.onclick=()=>{selected=x.id;const found=styleGroups.find(g=>g.key===chosen),v=media?.styleVisual(p.id,found?.key,found?.options.filter(o=>o.recordedSkuId)||[]);if(customer){if(whole?.options.includes(x))photo(safeImage(x.image)||safeImage(p.img));else if(v?.url)photo(v.url,v);else photo(safeImage(x.image)||safeImage(p.img))}else photo(imgFor(p,x));draw()};sizes.append(b)}
  if(customer&&!opts.some(x=>x.id===selected)){selected=(opts.find(x=>knownPrice(x)&&x.stock!==0)||opts.find(knownPrice)||opts[0])?.id||"";sizes.querySelectorAll("button").forEach((b,i)=>{b.classList.toggle("selected",opts[i]?.id===selected);b.setAttribute("aria-pressed",String(opts[i]?.id===selected))});}
  const choice=opts.find(x=>x.id===selected);
  if(customer){const disclosure=$("skuPortionDisclosure");disclosure.innerHTML=window.RitaCustomerPresentation.portionNoticeMarkup(choice);disclosure.hidden=!window.RitaCustomerPresentation.isPortion(choice);}
  if(window.RitaStyleDetails){const k=chosen==="__whole__"?"整包":chosen||"默认款",d=window.RitaStyleDetails.match(p.confirmedDetails,k);if(customer){$("skuStyleKeywords").innerHTML=keywords(p,d)}else window.RitaStyleDetails.paint($("skuStyleDetails"),d,null);}
  
  if(customer){const sold=choice?.customSplitSourceId&&choice.stock===0,qty=$("previewQty"),max=choice?.customSplitSourceId?Math.min(99,choice.stock):99;$("skuPreviewInfo").hidden=!!choice&&!sold;$("skuPreviewInfo").textContent=sold?msg("Out of stock","已售罄"):choice?"":msg("Select a package first.","请选择售卖规格。");qty.innerHTML=qtyOptions(Math.min(Math.max(1,Number(qty.value)||1),Math.max(1,max)),Math.max(1,max));qty.disabled=!!sold;const updateTotal=()=>{$("skuTopPrice").innerHTML=choice&&knownPrice(choice)?window.RitaCustomerPresentation.salePriceMarkup(choice,{qty:Number(qty.value)||1})+esc(choice.example?msg(" · preview"," · 预览"):""):esc(msg("Coming soon","即将上架"))};qty.onchange=updateTotal;updateTotal();$("previewAdd").disabled=!choice||!!sold;$("previewAdd").onclick=()=>{if(choice&&!sold)previewAdd(p,whole?.options.includes(choice)?"__whole__":chosen,choice,Number(qty.value))};return;}
  $("skuPreviewInfo").innerHTML=choice?'<dl>'+[[msg("SKU","独立 SKU"),choice.id],[msg("Style","款式"),styleText(chosen)],[msg("Package","单位"),packText(choice)],[msg("Specification","规格"),choice.spec||msg("Pending","待确认")],[msg("Price","售价"),priceText(choice)],[msg("Stock","库存"),stockText(choice)],[msg("Status","状态"),statusText(choice)]].map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl>':esc(msg("Select a package to see its exact SKU, price and stock. Hidden options are selectable for inspection only.","点击售卖规格，查看对应的独立 SKU、价格和库存。隐藏选项仅供核对。"));
 }
 const first=styleGroups.find(g=>g.key===chosen),visual=media?.styleVisual(p.id,first?.key,first?.options.filter(x=>x.recordedSkuId)||[]);photo(customer?safeImage(p.img):imgFor(p,first?.options[0]),customer?null:visual);draw();
};

// The customer preview reuses the store's visual components but never calls the
// normal order checkout, persistence, payment, inventory, or quota handlers.
let previewAttempt=null;
let delivery="pickup",pickupDate="",pickupHour="",previewName="TEST Customer",previewEmail="test.customer@example.invalid",previewCountry="CA",previewStreet="123 Example Street",previewCity="Test City",previewRegion="ON",previewPostal="L0L 0L0",previewNote="",previewPayment="emt";
const previewRegions={CA:"AB BC MB NB NL NS NT NU ON PE QC SK YT".split(" "),US:"AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ")};
const previewPostalValid=(country,value)=>country==="US"?/^\d{5}(?:-\d{4})?$/.test(value.trim()):/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/i.test(value.trim());
function previewShippingMethod(country,method){return country==="US"?"courier":method;}
function previewShippingFields(country,method,street,city,region,postalCode){if(method==="pickup")return {country:"CA",street:"",city:"",region:"",postalCode:"",address:""};street=street.trim();city=city.trim();postalCode=postalCode.trim().toUpperCase();if(country==="CA"&&previewPostalValid(country,postalCode)){postalCode=postalCode.replace(/\s/g,"");postalCode=postalCode.slice(0,3)+" "+postalCode.slice(3);}if(!street||!city||!previewRegions[country]?.includes(region)||!previewPostalValid(country,postalCode))return null;return {country,street,city,region,postalCode,address:[street,city,region+" "+postalCode,country==="CA"?"Canada":"United States"].join(", ")};}
let previewSubmitting=false;
const qtyOptions=(n,max=99)=>Array.from({length:max},(_,i)=>'<option value="'+(i+1)+'" '+(i+1===n?"selected":"")+'>'+(i+1)+'</option>').join("");
function previewAdd(p,key,x,qty){
 if(previewSubmitting||!data||!Number.isSafeInteger(qty)||qty<1||qty>99)return;
 if(x.customSplitSourceId&&qty+(cart.find(c=>c.id===x.id)?.qty||0)>x.stock)return toast(msg("Not enough stock","分装库存不足"));
 const line=cart.find(c=>c.id===x.id);
 if(line){if(line.qty+qty>99)return toast(msg("Preview limit: 99 per option.","每个规格预览最多99件。"));line.qty+=qty;line.weight=x.weight;line.packType=x.pack;line.pack=packText(x);line.price=x.price;line.originalPrice=x.originalPrice;line.discountPercent=x.discountPercent;}
 else cart.push({id:x.id,recordedSkuId:x.recordedSkuId||null,parent:p.id,name:p[lang],image:imgFor(p,x),style:styleText(key,p),packType:x.pack,pack:packText(x),spec:specFor(x),qty,price:x.price,originalPrice:x.originalPrice,discountPercent:x.discountPercent,example:x.example,priceReference:x.priceReference,priceOrigin:x.priceOrigin,weight:x.weight});
 modal.close();render();toast(msg("Added to preview bag","已加入预览购物车"));
}
const testNote=()=>'<p class="notice">'+msg("TEST MODE · Owner preview. Only current sellable items can submit test orders to admin; example items cannot. Do not send money. No stock reservation or fulfillment.","测试模式 · 店主预览。只有商城当前可售商品可提交测试订单至后台，示例商品不能提交。请勿付款，不预留库存、不实际发货。")+'</p>';
const previewVerifiedDuty=c=>{const r=previewDutyById.get(c.recordedSkuId);return ["verified","estimated"].includes(r?.dutyStatus)&&typeof r.dutyRate==="number"&&Number.isFinite(r.dutyRate)&&r.dutyRate>=0;};
function previewTotals(lines,method,country=previewCountry){
 const a=discounts(lines.map(c=>({...c,cents:Math.round(c.price*100)})));
 const net=a.subtotal-a.discount,us=country==="US",dutyReview=us&&lines.some(c=>!previewVerifiedDuty(c)),duty=dutyReview?null:us&&a.subtotal>0?Math.round(lines.reduce((n,c)=>n+Math.round(c.price*100)*c.qty*previewDutyById.get(c.recordedSkuId).dutyRate/100,0)*net/a.subtotal):0;
 const shipping=us?(net>=20000?0:2000):method==="pickup"||a.subtotal>=9900?0:method==="letter"?letterFee(lines):1000;
 const originalSubtotal=lines.reduce((n,c)=>n+Math.round((window.RitaCustomerPresentation.validSale(c)?c.originalPrice:c.price)*100)*c.qty,0);
 return {subtotal:a.subtotal/100,itemSavings:Math.max(0,originalSubtotal-a.subtotal)/100,discount:a.discount/100,shipping:shipping/100,duty:duty===null?null:duty/100,dutyReview,dutyEstimated:us&&lines.some(c=>previewDutyById.get(c.recordedSkuId)?.dutyStatus==="estimated"),dutyBreakdown:us?lines.map(c=>({name:c.name||c.recordedSkuId||c.id,style:c.style,pack:c.pack,rate:previewVerifiedDuty(c)?previewDutyById.get(c.recordedSkuId).dutyRate:null,status:previewDutyById.get(c.recordedSkuId)?.dutyStatus})):[],country,total:dutyReview?null:(net+shipping+duty)/100,orderWeight:window.RitaOrderWeight?.calculate(lines,method,data?.pricingConfig?.boxWeightG)??null};
}
function weightHTML(weight,compact=false){
 const rows=window.RitaOrderWeight?.rowsFor(weight,msg)??[[msg("Order weight","订单重量"),msg("Weight unavailable","重量暂不可用")]];
 return '<div class="'+(compact?"preview-weight-list":"checkout-note preview-weight-summary")+'" style="'+(compact?"margin:6px 0":"margin-top:8px")+'" aria-label="'+esc(msg("Estimated order weight","订单预估重量"))+'">'+rows.map(([label,value],i)=>'<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:3px 0;'+(i===rows.length-1&&!compact?'font-weight:bold':'')+'"><span>'+esc(label)+'</span><span style="text-align:right;overflow-wrap:anywhere">'+esc(value)+'</span></div>').join("")+'</div>';
}
function previewDutyBreakdownHTML(a){return Array.isArray(a.dutyBreakdown)&&a.dutyBreakdown.length?'<div class="muted">'+a.dutyBreakdown.map(c=>'<div style="display:flex;justify-content:space-between;gap:8px"><span>'+esc([c.name,c.style,c.pack].filter(Boolean).join(" · "))+'</span><span>'+esc(c.rate===null?msg("Quote required","需报价"):c.rate+"%"+(c.status==="estimated"?msg(" · estimated"," · 估算"):""))+'</span></div>').join("")+'</div>':"";}
function totalHTML(a){
 return '<div class="checkout-note">'+[[msg("Subtotal","商品小计"),money(a.subtotal)],[msg("Discount","满 $50 九五折"),"-"+money(a.discount)],[msg("Shipping estimate","预估运费"),money(a.shipping)],...(a.country==="US"||a.duty>0?[[msg("Estimated prepaid customs / DDP","预估预收进口费用／DDP"),a.dutyReview?msg("Owner quote required","需店主报价"):money(a.duty??0)]]:[]),[msg("Preview total","模拟合计"),a.dutyReview?msg("Owner quote required","需店主报价"):"CAD "+money(a.total)]].map(([k,v],i)=>'<div style="display:flex;justify-content:space-between;gap:12px;padding:5px 0;'+(k===msg("Preview total","模拟合计")?'font-weight:bold;border-top:1px solid currentColor':'')+'"><span>'+esc(k)+'</span><span>'+esc(v)+'</span></div>').join("")+'</div>'+(a.country==='US'?'<small>'+esc(msg("Estimated prepaid customs from product rates and shop defaults, including a 15% fallback for unclassified items. Not a statutory duty rate or guarantee.","按商品税率及店铺默认规则估算预收进口费用（未分类商品暂按 15%），并非官方法定税率或保证。"))+'</small>'+previewDutyBreakdownHTML(a):"")+(a.dutyReview?'<p class="sku-preview-warning" role="alert">'+esc(msg("One or more items need tariff review. An owner quote is required before US submission.","有商品关税尚待核实，需店主报价，暂不能提交美国订单。"))+'</p>':"")+(a.itemSavings>0?'<small class="rjn-sale-price">'+esc(msg("Item savings: ","商品优惠：")+money(a.itemSavings))+'</small>':"")+weightHTML(a.orderWeight);
}
function lineHTML(c,i,editable){
 const weight=window.RitaOrderWeight?.isKnownWeight(c.weight)?msg("Est. weight: ","预估重量：")+window.RitaOrderWeight.grams(c.weight)+msg(" / unit"," / 件"):msg("Item weight pending","单件重量待确认");
 return '<div class="bag-item">'+(c.image?'<img src="'+esc(c.image)+'" alt="">':'')+'<div class="bag-info"><b>'+esc(c.name)+'</b><div class="muted">'+esc([c.style,c.pack,c.spec].filter(Boolean).join(' · '))+'</div><div class="muted">'+window.RitaCustomerPresentation.salePriceMarkup(c)+esc(msg(" each"," / 件")+(c.example?msg(" · example price"," · 示例价"):c.priceReference?msg(" · recorded price reference"," · 表格参考价"):"")+(c.stale?msg(" · option changed, reselect"," · 规格已变，请重选"):""))+'</div><div class="muted">'+esc(weight)+'</div><div class="bag-bottom">'+(editable?'<select class="bag-qty" data-preview-qty="'+i+'" aria-label="'+msg("Quantity","数量")+'">'+qtyOptions(c.qty)+'</select>':'<span>× '+c.qty+'</span>')+'<strong>'+window.RitaCustomerPresentation.salePriceMarkup(c,{qty:c.qty})+'</strong></div></div>'+(editable?'<button class="remove-line" data-preview-remove="'+i+'" aria-label="'+msg("Remove","移除")+'">×</button>':'')+'</div>';
}
function previewBag(){
 if(previewSubmitting||!data)return;
 show('<h2>'+msg("Your bag","购物车")+' ('+cart.reduce((n,c)=>n+c.qty,0)+')</h2>'+testNote()+'<div class="bag-items">'+(cart.map((c,i)=>lineHTML(c,i,true)).join("")||'<p>'+msg("Your bag is empty.","购物车为空。")+'</p>')+'</div>'+(cart.length?'<div id="checkoutPanel"></div>':'')+'<button id="previewOrderList">'+msg("Preview order list","查看模拟订单列表")+'</button>');
 $("content").querySelectorAll("[data-preview-remove]").forEach(b=>b.onclick=()=>{if(previewSubmitting)return;cart.splice(+b.dataset.previewRemove,1);render();previewBag()});
 $("content").querySelectorAll("[data-preview-qty]").forEach(b=>b.onchange=()=>{if(previewSubmitting)return;cart[+b.dataset.previewQty].qty=+b.value;render();previewBag()});
 $("previewOrderList").onclick=previewOrders;
 if(!cart.length)return;
 $("checkoutPanel").innerHTML='<form id="orderForm"><label>'+msg("Destination country","目的地国家")+'<select id="previewCountry"><option value="CA">Canada / 加拿大</option><option value="US">United States / 美国</option></select></label><h3>'+msg("Delivery method","交付方式")+'</h3><div class="delivery-options">'+[["pickup",msg("Pickup","自提"),msg("Free · Ancaster","免费 · Ancaster")],["letter",msg("Untracked letter","无追踪信件"),msg("From $3.99","起步 $3.99")],["courier",msg("Tracked courier","有追踪快递"),msg("Canada / US test rates","加拿大／美国测试费率")]].map(([k,a,b])=>'<button type="button" data-preview-method="'+k+'"><b>'+a+'</b><small>'+b+'</small></button>').join("")+'</div><div id="pickupFields" class="pickup-fields"><label>'+msg("Pickup date","自提日期")+'<input type="date" id="pickupDate"></label><label>'+msg("Pickup time","自提时段")+'<select id="pickupTime"></select></label></div><p id="pickupHelp" class="muted">'+msg("Toronto time · 10:00–17:00; slots at or before now + 2 hours are unavailable.","多伦多时间 · 10:00–17:00，当前时间＋2小时及以前的时段不可选。")+'</p><div class="checkout-note"><h3>'+msg("Contact information","联系人资料")+'</h3><label>'+msg("Name (example)","姓名（演示）")+'<input id="previewName" maxlength="100" autocomplete="off" required></label><label>'+msg("Test email","测试邮箱")+'<input id="previewEmail" type="email" maxlength="150" required autocomplete="off"></label><div id="previewShip"><label>'+msg("Street address (example)","街道地址（演示）")+'<input id="previewStreet" maxlength="200" autocomplete="off"></label><label>'+msg("City","城市")+'<input id="previewCity" maxlength="100" autocomplete="off"></label><label>'+msg("Province / State","省／州")+'<select id="previewRegion"></select></label><label>'+msg("Postal / ZIP code","邮政编码")+'<input id="previewPostal" maxlength="10" autocomplete="off"></label><p class="muted" id="previewShipHelp"></p><p class="muted">'+msg("Format check only; use fictional details, not a real address.","仅检查格式；请使用虚构地址。")+'</p><p id="previewUSDutyInfo" class="muted" hidden>'+msg("US DDP estimates prepaid customs from item rates or shop defaults (15% fallback for unclassified items). Final clearance costs are not guaranteed.","美国 DDP 按商品税率或店铺默认规则估算预收进口费用，未分类商品暂按 15%；不保证最终清关费用。")+' <a href="https://hts.usitc.gov/" target="_blank" rel="noopener noreferrer">USITC HTS</a> · <a href="https://www.cbp.gov/trade/basic-import-export" target="_blank" rel="noopener noreferrer">CBP</a></p><p id="previewUSAnnounce" style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)" role="status" aria-live="polite"></p></div><label>'+msg("Order notes","订单备注")+'<textarea id="previewNote" rows="2" maxlength="500"></textarea></label><label>'+msg("Payment method (preview)","付款方式（演示）")+'<select id="previewPayment"><option value="emt">Interac e-Transfer</option><option value="cash">'+msg("Cash at pickup","自提现金")+'</option></select></label><p class="muted">'+msg("Pay only after Rita confirms a real order. No payment is made in preview.","正式订单需店主确认后付款；演示不产生任何付款。")+'</p></div><div id="previewSummaryTotals"></div>'+window.RitaCustomerPresentation.portionConsentMarkup(cart)+'<button class="primary submit-order" type="submit">'+msg("Submit TEST order","提交测试订单")+'</button></form>';
 const date=$("pickupDate"),time=$("pickupTime");
 const name=$("previewName"),country=$("previewCountry"),street=$("previewStreet"),city=$("previewCity"),region=$("previewRegion"),postal=$("previewPostal"),noteField=$("previewNote"),pay=$("previewPayment");name.value=previewName;$("previewEmail").value=previewEmail;$("previewEmail").oninput=e=>previewEmail=e.target.value;country.value=previewCountry;street.value=previewStreet;city.value=previewCity;postal.value=previewPostal;noteField.value=previewNote;pay.value=previewPayment;
 function regions(){region.innerHTML=previewRegions[previewCountry].map(x=>'<option value="'+x+'">'+x+'</option>').join("");region.value=previewRegions[previewCountry].includes(previewRegion)?previewRegion:previewCountry==="US"?"NY":"ON";previewRegion=region.value;}
 regions();name.oninput=()=>previewName=name.value;street.oninput=()=>previewStreet=street.value;city.oninput=()=>previewCity=city.value;postal.oninput=()=>{previewPostal=postal.value;postal.setCustomValidity("");};region.onchange=()=>previewRegion=region.value;noteField.oninput=()=>previewNote=noteField.value;pay.onchange=()=>previewPayment=pay.value;
 date.min=firstPickupDay();const defaultDay=datePlus(torontoParts(new Date()).date,3);date.value=pickupDate>=date.min?pickupDate:(defaultDay>=date.min?defaultDay:date.min);
 function slots(){
  date.min=firstPickupDay();
  const active=availableSlots(date.value);time.innerHTML='<option value="">'+msg("Choose a time","选择时间")+'</option>'+Array.from({length:7},(_,i)=>i+10).map(h=>'<option value="'+h+'" '+(active.includes(h)?"":"disabled")+'>'+h+':00 – '+(h+1)+':00</option>').join("");
  time.value=active.includes(Number(pickupHour))?pickupHour:String(active[0]||"");pickupDate=date.value;pickupHour=time.value;
 }
 let usAnnounced=false;
 function paint(){
  const us=previewCountry==="US";$("previewUSDutyInfo").hidden=!us;if(us&&!usAnnounced){usAnnounced=true;$("previewUSAnnounce").textContent="US orders: prepaid customs is an estimate, not a guaranteed final charge.";}
  delivery=previewShippingMethod(previewCountry,delivery);
  $("content").querySelectorAll("[data-preview-method]").forEach(b=>{b.disabled=previewCountry==="US"&&b.dataset.previewMethod!=="courier";b.hidden=b.disabled;b.classList.toggle("selected",b.dataset.previewMethod===delivery);b.setAttribute("aria-pressed",String(b.dataset.previewMethod===delivery))});
  $("pickupFields").hidden=delivery!=="pickup";$("pickupHelp").hidden=delivery!=="pickup";$("previewShip").hidden=delivery==="pickup";date.required=delivery==="pickup";time.required=delivery==="pickup";[street,city,region,postal].forEach(f=>f.required=delivery!=="pickup");postal.setCustomValidity("");pay.options[1].disabled=delivery!=="pickup";if(delivery!=="pickup"&&pay.value==="cash"){pay.value="emt";previewPayment="emt"}
  $("previewShipHelp").textContent=previewCountry==="US"?msg("US: tracked courier CAD $20; free at CAD $200 discounted merchandise subtotal; estimated prepaid customs is calculated per product.","美国：有追踪快递 CAD $20；折后商品满 CAD $200 包邮；预收进口费用按商品规则估算。"):msg("Canada: existing test shipping rates apply. Postal code format A1A 1A1.","加拿大：沿用当前模拟运费。邮政编码格式 A1A 1A1。");
  const a=previewTotals(cart,delivery,previewCountry);$("previewSummaryTotals").innerHTML=totalHTML(a);const submit=$("orderForm").querySelector("[type=submit]");submit.disabled=previewSubmitting||a.dutyReview;submit.title=a.dutyReview?msg("Owner quote required","需店主报价"):"";
 }
 country.onchange=()=>{if(previewSubmitting){country.value=previewCountry;return;}previewCountry=country.value;previewRegion=previewCountry==="US"?"NY":"ON";previewPostal=previewCountry==="US"?"10001":"L0L 0L0";postal.value=previewPostal;regions();paint();};
 $("content").querySelectorAll("[data-preview-method]").forEach(b=>b.onclick=()=>{if(previewSubmitting)return;delivery=b.dataset.previewMethod;slots();paint()});
 const previewForm=$("orderForm"); window.RitaRefreshPickup=()=>{if(modal.open&&$("orderForm")===previewForm&&delivery==="pickup")slots()};date.onchange=()=>{pickupHour="";slots()};time.onchange=()=>pickupHour=time.value;time.onfocus=slots;slots();paint();
 $("orderForm").onsubmit=async e=>{
  e.preventDefault();if(previewSubmitting)return;const disclosure=$("rjnPortionConsent");if(!window.RitaCustomerPresentation.portionConsentValid(cart,disclosure)){disclosure?.reportValidity();return toast("Please confirm the repackaged portion notice before placing your order.")}if(delivery==="pickup"&&!availableSlots(date.value).includes(Number(time.value))){slots();return toast(msg("Select a valid pickup time.","请选择可预约的自提时段。"))}
  if(cart.some(c=>!c.recordedSkuId||c.example||c.priceReference))return toast(msg("Example or unverified items cannot be submitted. Use current published items.","示例或未核实商品不能提交，请选择已上架商品。"));
  const info=previewShippingFields(previewCountry,delivery,street.value,city.value,region.value,postal.value);
  if(!info){if(!previewPostalValid(previewCountry,postal.value)){postal.setCustomValidity(msg("Enter a valid postal/ZIP code.","请输入有效邮政编码。"));postal.reportValidity();}return toast(msg("Enter a street, city, province/state and valid postal/ZIP code.","请填写街道、城市、省／州和有效邮政编码。"));}
  if(!e.target.reportValidity())return;if(previewTotals(cart,delivery,previewCountry).dutyReview)return toast(msg("Owner tariff quote required before US submission.","美国订单需店主核实关税报价后方可提交。"));
  const requestBody={lines:cart.map(c=>({skuId:c.recordedSkuId,qty:c.qty,unitPrice:c.price})),customer:{name:name.value.trim(),email:$("previewEmail").value.trim(),address:info.address,street:info.street,city:info.city,region:info.region,postalCode:info.postalCode,note:noteField.value.trim()},delivery:{method:delivery,country:info.country,date:delivery==="pickup"?date.value:"",hour:delivery==="pickup"?Number(time.value):null},payment:pay.value,portionAcknowledged:!!disclosure?.checked};
  const sig=JSON.stringify(requestBody);if(previewAttempt?.sig!==sig)previewAttempt={sig,id:crypto.randomUUID()};const submit=e.target.querySelector("[type=submit]");previewSubmitting=true;submit.disabled=true;let saved;
  try{const r=await fetch("/api/test-orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({requestId:previewAttempt.id,...requestBody})});const d=await r.json();if(!r.ok||!d.ok||!d.order?.isTest)throw Error(d.error||"Test order unavailable");saved=d.order;}catch(err){previewSubmitting=false;submit.disabled=false;return toast(err.message||msg("Test order not confirmed","测试订单尚未确认"));} previewSubmitting=false;
  previewAttempt=null;const order={id:saved.id,name:requestBody.customer.name,address:info.address,note:requestBody.customer.note,payment:requestBody.payment,portionAcknowledged:window.RitaCustomerPresentation.requiresPortionConsent(cart)?disclosure?.checked===true:null,lines:cart.map(c=>({...c})),method:requestBody.delivery.method,country:info.country,date:requestBody.delivery.date,hour:requestBody.delivery.hour??"",total:{...previewTotals(cart,requestBody.delivery.method,info.country),subtotal:saved.subtotal,discount:saved.discount,shipping:saved.shipping,duty:saved.duty??0,dutyReview:false,dutyBreakdown:[],total:saved.submittedTotal}};
  orders.push(order);cart=[];render();previewOrder(order);
 };
}
function previewOrder(o){
 if(!data)return;
 show('<h2>'+msg("Preview order summary","模拟订单明细")+'</h2>'+testNote()+'<p><b>'+esc(o.id)+'</b> · '+esc(methodName(o.method))+(o.date?' · '+esc(o.date+" "+o.hour+":00"):'')+'</p><p>'+esc(o.name)+(o.address?' · '+esc(o.address):'')+'</p><p class="muted">'+msg("Payment: ","付款方式：")+(o.payment==="cash"?msg("Cash at pickup","自提现金"):"Interac e-Transfer")+' · '+msg("Preview only, not paid","仅演示，未付款")+'</p>'+(o.note?'<p>'+msg("Notes: ","备注：")+esc(o.note)+'</p>':'')+'<div id="previewSummary" class="bag-items">'+o.lines.map((c,i)=>lineHTML(c,i,false)).join("")+'</div>'+totalHTML(o.total)+'<div class="delivery-options"><button id="previewContinue">'+msg("Continue browsing","继续选购")+'</button><button id="previewAllOrders">'+msg("Order list","订单列表")+'</button></div>');
 $("previewContinue").onclick=()=>modal.close();$("previewAllOrders").onclick=previewOrders;
}
function previewOrders(){
 if(!data)return;
 show('<h2>'+msg("Preview orders","模拟订单列表")+'</h2>'+testNote()+(orders.map((o,i)=>'<div class="checkout-note"><p><b>'+esc(o.id)+'</b> · '+esc(methodName(o.method))+' · '+money(o.total.total)+'</p><p>'+o.lines.reduce((n,c)=>n+c.qty,0)+msg(" items"," 件商品")+'</p>'+weightHTML(o.total.orderWeight,true)+'<button data-preview-order="'+i+'">'+msg("View summary","查看明细")+'</button></div>').join("")||'<p>'+msg("No preview orders yet.","暂无模拟订单。")+'</p>')+'<button id="previewBackBag">'+msg("Back to bag","返回购物车")+'</button>');
 $("content").querySelectorAll("[data-preview-order]").forEach(b=>b.onclick=()=>previewOrder(orders[+b.dataset.previewOrder]));
 $("previewBackBag").onclick=previewBag;
}

function refreshFromSheets(){if(document.hidden||loading||Date.now()-lastDataRead<1500)return;if(modal.open){refreshDeferred=true;bannerText();return;}void load();}
window.addEventListener("focus",refreshFromSheets);window.addEventListener("pageshow",refreshFromSheets);document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshFromSheets()});
modal.addEventListener("close",()=>{openId=null;const u=new URL(location.href);u.searchParams.delete("product");history.replaceState(null,"",u);if(refreshDeferred)void load()});
products.splice(0,products.length);render();void load();
})();