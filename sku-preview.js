(function(){
"use strict";
const params=new URLSearchParams(location.search);
if(params.get("preview")!=="sku")return;
const norm=s=>String(s??"").trim()==="默认款"?"":String(s??"").trim();
const wholeLabels=new Set(["整包","整套","全套"]);
const styleList=p=>String(p.style??"").split(/[|｜]/).map(norm).filter(Boolean);
const knownPrice=x=>typeof x.price==="number"&&Number.isFinite(x.price)&&x.price>0;
const knownStock=x=>Number.isSafeInteger(x.stock)&&x.stock>=0;
const safeImage=v=>{try{const u=new URL(v);return u.protocol==="https:"?u.href:""}catch{return ""}};
function groupOptions(p,rows){
 const styles=styleList(p),flat=styles.some(s=>wholeLabels.has(s))&&styles.some(s=>!wholeLabels.has(s)&&!["分装","整卷","整本","整盒"].includes(s));
 const order=flat?styles.filter(s=>!wholeLabels.has(s)).concat("__whole__"):styles.length?styles:[""];
 const map=new Map(order.map(s=>[s,[]])),excluded=[];
 for(const x of rows){
  if(x.parent!==p.id)continue;
  const style=norm(x.style);
  const key=flat&&!style&&x.pack==="整包"?"__whole__":style;
  if(!map.has(key)){excluded.push(x);continue;}
  map.get(key).push(x);
 }
 return {groups:[...map].map(([key,options])=>({key,options:options.sort((a,b)=>(a.pack==="分装"?0:1)-(b.pack==="分装"?0:1)||a.row-b.row)})),excluded,flat};
}
const msg=(en,zh)=>t(en,zh);
const css=document.createElement("style");
css.textContent=".sku-preview-banner{position:sticky;top:0;z-index:30;padding:10px 18px;background:#f1e9f7;color:#59436f;text-align:center;font:13px/1.5 system-ui}.sku-preview-banner a,.sku-preview-banner button{color:inherit;text-decoration:underline;margin-left:10px}.sku-preview-banner button{background:transparent;padding:3px 8px;border:1px solid #b7a4ce}.sku-preview-options{display:grid;gap:8px;margin:8px 0 14px}.sku-preview-options button{display:flex;align-items:center;justify-content:space-between;text-align:left;gap:12px;padding:12px;border-radius:8px;background:transparent;color:inherit}.sku-preview-options button.selected,.sku-preview-active .variant-tiles button.selected{border:2px solid currentColor;box-shadow:0 0 0 2px #a38bc43b}.sku-preview-options button small{display:block;opacity:.85}.sku-preview-info{padding:14px;border:1px solid currentColor;border-radius:8px;margin:12px 0;line-height:1.6}.sku-preview-info dl{display:grid;grid-template-columns:minmax(90px,auto) 1fr;gap:5px 12px;margin:0}.sku-preview-info dt{opacity:.75}.sku-preview-info dd{margin:0;overflow-wrap:anywhere}.sku-preview-info .price{font-size:1.25em;font-weight:700}.sku-preview-active .quick-add,.sku-preview-active #cartBtn,.sku-preview-active #sparkBtn,.sku-preview-active #lookup,.sku-preview-active #admin{display:none!important}.sku-preview-active .variant-tiles button img{width:50px;height:50px;object-fit:cover;border-radius:4px}.sku-preview-warning{font-size:12px;opacity:.8;margin:8px 0}.sku-preview-options .option-copy{min-width:0;overflow-wrap:anywhere}.sku-preview-options .option-value{flex:none;text-align:right}.sku-preview-active .product-actions button{width:100%}.sku-preview-active .sku-preview-options button:hover,.sku-preview-active .variant-tiles button:hover{color:inherit;background:#ae93c21c}";
document.head.append(css);
document.body.classList.add("sku-preview-active");
const banner=document.createElement("div");banner.className="sku-preview-banner";banner.setAttribute("role","status");
const note=document.createElement("span"),reload=document.createElement("button"),login=document.createElement("a"),back=document.createElement("a");
reload.type="button";reload.onclick=()=>load();login.href="/admin/";login.textContent="Admin login / 管理员登录";back.href=location.pathname;back.textContent="Exit preview / 退出预览";banner.append(note,reload,login,back);document.body.prepend(banner);
let data=null,loading=false,error="",openId=null;
const originalProducts=products.slice(),originalRender=render;
const legacy=new Map(originalProducts.map(p=>[p.id,p]));
const priceText=x=>knownPrice(x)?"CAD "+money(x.price):msg("Price pending","售价待确认");
const stockText=x=>knownStock(x)?(x.stock===0?msg("0 · out of stock","0 · 无库存"):String(x.stock)):msg("Stock pending","库存待盘点");
const statusText=x=>({Draft:msg("Draft","草稿"),Hidden:msg("Hidden","隐藏"),Active:msg("Active","已上架")})[x.status]||msg("Status pending","状态待确认");
const packText=x=>({"分装":msg("Sample","分装"),"整卷":msg("Full roll","整卷"),"整本":msg("Full book","整本"),"整盒":msg("Full box","整盒"),"整包":msg("Full pack","整包")})[x.pack]||x.pack;
const styleText=k=>k==="__whole__"?msg("Complete set (all styles)","整套（全部款式）"):k||msg("Standard","默认款");
const imgFor=(p,x)=>safeImage(x?.image)||safeImage(p.variantImages?.[x?.style])||safeImage(p.img);
function bannerText(){
 note.textContent=loading?msg("Loading private live SKU data…","正在读取管理员实时 SKU…"):data?msg("Owner-only live SKU preview · No ordering · ","管理员实时规格预览 · 禁止下单 · ")+new Date(data.date).toLocaleString():msg("Live preview unavailable · ","实时预览未连接 · ")+error;
 reload.textContent=msg("Refresh data","刷新实时数据");reload.disabled=loading;login.hidden=!!data;
}
function previewCards(){
 bannerText();
 document.querySelectorAll("#products .product").forEach(card=>{
  const id=card.querySelector("[data-detail]")?.dataset.detail,p=products.find(x=>x.id===id);
  if(!p)return;
  const relation=p.relation,opts=relation.groups.flatMap(g=>g.options),prices=opts.filter(knownPrice).map(x=>x.price);
  const line=card.querySelector(".info .line");
  if(line)line.textContent=(prices.length?money(Math.min(...prices))+(Math.max(...prices)!==Math.min(...prices)?" – "+money(Math.max(...prices)):"")+(prices.length<opts.length?msg(" · some pending"," · 部分待定"):""):msg("Price pending","售价待确认"))+" · "+opts.length+msg(" options"," 个规格");
  const area=card.querySelector(".product-actions");if(area){area.replaceChildren();const b=document.createElement("button");b.type="button";b.textContent=msg("View styles & sizes","查看款式与规格");b.onclick=()=>detail(id);area.append(b)}
 });
 $("notice").textContent=data?msg("Private live preview — draft/hidden options visible only after admin login. No checkout.","管理员实时预览：草稿及隐藏规格仅供核对，不可下单。"):msg("No live data shown until authenticated.","未完成实时认证，不显示私人数据。");
}
render=function(){originalRender();previewCards()};
if(typeof syncStock==="function")syncStock=function(){};
if(typeof updateStockNotice==="function")updateStockNotice=function(){if($("notice"))$("notice").textContent=msg("Live SKU preview · No ordering","实时 SKU 预览 · 禁止下单")};
quickAdd=function(id){detail(id)};
addItem=function(){return false};
surprise=function(){return false};
bag=function(){return false};
$("cartBtn").onclick=()=>{};$("sparkBtn").onclick=()=>{};$("lookup").onclick=()=>{};$("browse").onclick=e=>{e.preventDefault();$("catalog").scrollIntoView({behavior:"smooth"})};
const sort=$("sort");if(sort){for(const o of sort.options)if(o.value==="stock")o.disabled=true;if(sort.value==="stock")sort.value=sort.options[0].value}
function applyCatalog(d){
 if(!Array.isArray(d.products)||!Array.isArray(d.skus)||!d.date)throw Error("Invalid catalog response");
 const next=d.products.map(p=>{
  const old=legacy.get(p.id)||{},relation=groupOptions(p,d.skus);
  const prices=relation.groups.flatMap(g=>g.options).filter(knownPrice).map(x=>x.price);
  const mapped={...old,id:p.id,tab:p.tab||old.tab||"",sub:p.sub||old.sub||"",kind:p.kind||old.kind||"",zh:p.name,en:old.en||p.name,img:safeImage(p.image)||safeImage(old.img),images:old.images||[],variantImages:old.variantImages||{},variants:styleList(p),price:prices.length?Math.min(...prices):0,stock:0,relation,mainStatus:p.status};
  const files=window.RITA_MEDIA?.[p.id]||[];
  for(const g of relation.groups){const name=g.key.replace(/[（(].*?[）)]/g,"").trim();if(!name||name==="__whole__"||mapped.variantImages[g.key])continue;const match=files.find(f=>f[0].includes(name)&&!/_main-|_detail-/i.test(f[0]));if(match&&typeof mediaURL==="function")mapped.variantImages[g.key]=mediaURL(match[1]);}
  return mapped;
 });
 products.splice(0,products.length,...next);data=d;
}
async function load(){
 if(loading)return;loading=true;error="";bannerText();
 try{
  const r=await fetch("/api/admin/catalog",{cache:"no-store",credentials:"same-origin",redirect:"error"});
  if(!r.ok)throw Error("HTTP "+r.status);
  const d=await r.json();applyCatalog(d);
  render();const id=openId||params.get("product");if(id&&products.some(x=>x.id===id))detail(id);
 }catch(e){
  data=null;products.splice(0,products.length);error=msg("Sign in to admin or check deployment, then refresh.","请先登录管理员后台，或检查部署后再刷新。");if(modal.open)modal.close();render();
 }finally{loading=false;bannerText()}
}
detail=function(id){
 const p=products.find(x=>x.id===id);if(!data||!p)return;
 openId=id;const currentURL=new URL(location.href);currentURL.searchParams.set('product',id);history.replaceState(null,'',currentURL);
 const {groups,excluded,flat}=p.relation;
 let chosen=groups.find(g=>g.options.length)?.key??null,selected=null;
 const images=[...new Set([p.img,...(p.images||[]),...Object.values(p.variantImages||{}),...groups.flatMap(g=>g.options.map(x=>x.image))].map(safeImage).filter(Boolean))];
 show('<div class="detail-heading"><h2>'+esc(p[lang])+'</h2><p class="muted">'+esc(id)+' · '+msg("Owner-only live preview","管理员实时预览")+' · MAIN: '+esc(p.mainStatus)+'</p></div><div class="detail-photo" '+(images.length?'':'hidden')+'><img id="skuPreviewImage" '+(images.length?'src="'+esc(images[0])+'"':'')+' alt="'+esc(p[lang])+'"></div><div class="thumbs" id="skuPreviewThumbs"></div><div class="detail-style-label">'+msg("1 · Choose a style","1 · 选择款式")+'</div><div class="variant-tiles" id="skuPreviewStyles"></div><div class="detail-style-label">'+msg("2 · Choose a package / size","2 · 选择售卖单位与规格")+'</div><div class="sku-preview-options" id="skuPreviewSizes"></div><div class="sku-preview-info" id="skuPreviewInfo" role="status"></div>'+(excluded.length?'<p class="sku-preview-warning">'+esc(msg("Excluded from current MAIN options: ","未匹配当前 MAIN 选项（历史或待核实）：")+excluded.map(x=>x.id).join(", "))+'</p>':'')+'<div class="detail-purchase"><button class="primary" disabled>'+msg("Preview only — ordering disabled","仅供预览 · 暂不可下单")+'</button></div>',"product");
 function photo(src){if(src&&$("skuPreviewImage"))$("skuPreviewImage").src=src}
 images.forEach((src,i)=>{const b=document.createElement("button"),img=document.createElement("img");b.type="button";b.setAttribute("aria-label",msg("Image ","图片 ")+(i+1));img.src=src;img.alt="";img.loading="lazy";b.append(img);b.onclick=()=>photo(src);$("skuPreviewThumbs").append(b)});
 function draw(){
  const styles=$("skuPreviewStyles"),sizes=$("skuPreviewSizes");styles.replaceChildren();sizes.replaceChildren();
  for(const g of groups){const b=document.createElement("button");b.type="button";const image=safeImage(g.options[0]?.image)||safeImage(p.variantImages?.[g.key]);if(image&&g.key&&g.key!=="__whole__"){const im=document.createElement("img");im.src=image;im.alt="";im.loading="lazy";b.append(im)}const span=document.createElement("span");span.textContent=styleText(g.key);b.append(span);b.disabled=!g.options.length;b.classList.toggle("selected",g.key===chosen);b.setAttribute("aria-pressed",String(g.key===chosen));b.onclick=()=>{chosen=g.key;selected=null;photo(imgFor(p,g.options[0]));draw()};styles.append(b)}
  const opts=groups.find(g=>g.key===chosen)?.options||[];
  if(!opts.length)sizes.textContent=msg("No matching SKU. Run sync and refresh.","没有匹配的 SKU，请同步后刷新。");
  for(const x of opts){const b=document.createElement("button");b.type="button";b.classList.toggle("selected",selected===x.id);b.setAttribute("aria-pressed",String(selected===x.id));b.innerHTML='<span class="option-copy"><strong>'+esc(packText(x))+'</strong><small>'+esc(x.spec||msg("Size pending","规格待确认"))+'</small></span><span class="option-value"><strong>'+esc(priceText(x))+'</strong><small>'+esc(statusText(x)+" · "+stockText(x))+'</small></span>';b.onclick=()=>{selected=x.id;photo(imgFor(p,x));draw()};sizes.append(b)}
  const choice=opts.find(x=>x.id===selected);
  $("skuPreviewInfo").innerHTML=choice?'<dl>'+[[msg("SKU","独立 SKU"),choice.id],[msg("Style","款式"),styleText(chosen)],[msg("Package","单位"),packText(choice)],[msg("Specification","规格"),choice.spec||msg("Pending","待确认")],[msg("Price","售价"),priceText(choice)],[msg("Stock","库存"),stockText(choice)],[msg("Status","状态"),statusText(choice)]].map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl>':esc(msg("Select a package to see its exact SKU, price and stock. Hidden options are selectable for inspection only.","点击售卖规格，查看对应的独立 SKU、价格和库存。隐藏选项仅供核对。"));
 }
 photo(imgFor(p,groups.find(g=>g.key===chosen)?.options[0]));draw();
};
modal.addEventListener("close",()=>{openId=null;const u=new URL(location.href);u.searchParams.delete("product");history.replaceState(null,"",u)});
products.splice(0,products.length);render();void load();
})();