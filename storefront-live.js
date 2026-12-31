/* Normal storefront: same themed layout, fresh server-projected MAIN/SKU data.
 * Customer checkout stays disabled until real order reservation is deployed. */
(function(){
"use strict";
const q=new URLSearchParams(location.search);
if(q.get("live")==="1"||["live","sku","customer"].includes(q.get("preview")))return;
const fmt=n=>Number.isFinite(n)?"$"+n.toFixed(2):"—";
const getOpts=p=>Array.isArray(p.options)?p.options:[];
const prices=p=>getOpts(p).map(x=>x.price).filter(x=>Number.isFinite(x)&&x>0);
const priceText=p=>{let a=prices(p);return !a.length?t("Price pending","售价待更新"):Math.min(...a)===Math.max(...a)?fmt(a[0]):fmt(Math.min(...a))+" – "+fmt(Math.max(...a))};
const avail=p=>{let opts=getOpts(p);return !opts.length?t("Options coming soon","规格待上架"):opts.some(x=>x.stock>0)?t("Available options","有货规格")+" "+opts.filter(x=>x.stock>0).length:t("Sold out","售罄")};
const image=(src,id,name)=>src?'<img class="photo" loading="lazy" src="'+esc(src)+'" alt="'+esc(name)+'" data-detail="'+esc(id)+'">':'<button type="button" class="photo rjn-no-image" data-detail="'+esc(id)+'" aria-label="'+esc(name)+'">✿</button>';
const legacy=window.RitaLegacyMedia||new Map();cart=[];orders=[];
function driveId(v){try{const u=new URL(v);return u.hostname==="drive.google.com"?(u.searchParams.get("id")||u.pathname.match(/\/d\/([^/]+)/)?.[1]||""):""}catch{return ""}}
function displayImage(v){let id=driveId(v);return id?mediaURL(id):v}
function mapItem(p){
 let opts=p.options||[],old=legacy.get(p.id),img=displayImage(p.image||""),same=old&&img&&(img===old.img||(driveId(img)&&driveId(img)===driveId(old.img)));
 return {id:p.id,name:p.name,zh:p.name,en:p.name,brand:p.brand,tab:p.tab,sub:p.sub,kind:p.kind,img,images:same?old.images:[],variantImages:same?old.variantImages:{},variants:[...new Set(opts.map(x=>x.style).filter(Boolean))],options:opts,confirmedDetails:p.details||[],price:opts.length?Math.min(...opts.map(x=>x.price)):null,stock:opts.length?opts.filter(x=>x.stock>0).length:null};
}
let state="loading",busy=false,opened="",lastSignature="";
const status=document.createElement("p");status.className="rjn-public-status";status.setAttribute("role","status");$("catalog").insertBefore(status,$("products"));
const theme=document.createElement("style");theme.textContent=`
.rjn-public-store #cartBtn,.rjn-public-store .rjn-floating-cart,.rjn-public-store #lookup,.rjn-public-store #how,.rjn-public-store #surpriseQuotaCount{display:none!important}
.rjn-public-store .rjn-public-status{font-size:12px;opacity:.8;margin:8px 0;text-align:left}
.rjn-public-store .rjn-no-image{display:grid;place-items:center;width:100%;min-height:100px;background:transparent;color:inherit;font-size:30px}
.rjn-public-store .rjn-public-options{display:grid;gap:8px;margin:12px 0}.rjn-public-store .rjn-public-options .sku-option{border:1px solid #a48c9d45;border-radius:8px;padding:10px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}.rjn-public-store .sku-option small{display:block;opacity:.8}.rjn-public-store .sku-option img{width:45px;height:45px;object-fit:contain;float:left;margin-right:8px}.rjn-public-store .rjn-public-options h3{margin:10px 0 0}.rjn-public-store .rjn-public-note{padding:8px 10px;border:1px solid #a48c9d45;border-radius:8px;font-size:12px}.rjn-public-store .rjn-public-stock{font-size:11px;white-space:normal;text-align:right}.rjn-public-store .product .line{align-items:start}.rjn-public-store .product .price{white-space:normal;overflow-wrap:anywhere}
`;document.head.append(theme);
const card=p=>'<article class="product">'+image(p.img,p.id,p.name)+'<div class="info"><span class="sku">'+esc(p.id)+'</span><button class="name product-title" type="button" data-detail="'+esc(p.id)+'">'+esc(p.name)+'</button><div class="line"><span class="price">'+esc(priceText(p))+'</span><span class="muted rjn-public-stock">'+esc(avail(p))+'</span></div></div></article>';
window.RitaPublicLive={card};
function paint(){
 status.textContent=state==="error"?t("Catalog temporarily unavailable. Please refresh to try again.","商品暂时无法加载，请刷新重试。"):state==="loading"?t("Loading the collection…","正在读取商品…"):t("Browse the collection · Online checkout is not open yet.","可浏览商品 · 在线下单尚未开放。");
 $("cartBtn").hidden=true;$("lookup").hidden=true;
 $("sparkBtn").textContent=t("✧ Spark Inspiration","✧ 灵感火花");$("sparkBtn").disabled=products.length<1;
}
const oldRender=render;render=function(){oldRender();paint();};$("search").oninput=()=>render();$("sort").onchange=()=>render();
function setLink(id){try{let u=new URL(location.href);if(id)u.searchParams.set("product",id);else u.searchParams.delete("product");history.replaceState(null,"",u)}catch{}}
detail=function(id,keepImage=false){
 const p=products.find(x=>x.id===id);if(!p)return;opened=id;setLink(id);
 let images=[...new Set([p.img,...(p.images||[])].filter(Boolean))],i=0;
 const current=keepImage&&$("mainProductImage")?.src;if(current){const pos=images.indexOf(current);if(pos>=0)i=pos}
 const opts=getOpts(p),styles=[...new Set([...p.confirmedDetails.map(d=>d.style),...opts.map(s=>s.style||"默认款")])],labels={material:t("Material","材质"),dimensions:t("Dimensions","尺寸"),texture:t("Texture","纹理"),finish:t("Finish","工艺"),detailSummary:t("Details","说明")},packNames={"分装":"Sample","整卷":"Full roll","整本":"Full book","整盒":"Full box","整包":"Full pack"};
 const groups=styles.map(style=>{const rows=opts.filter(s=>(s.style||"默认款")===style),d=p.confirmedDetails.find(x=>x.style===style);
 return '<section><h3>'+esc(style==="默认款"?t("Standard","默认款"):style)+'</h3>'+(d?'<p class="muted">'+Object.keys(labels).filter(k=>d[k]).map(k=>esc(labels[k]+": "+d[k])).join(" · ")+'</p>':'')+rows.map(s=>'<div class="sku-option"><div>'+(s.image?'<img src="'+esc(displayImage(s.image))+'" alt="">':'')+'<b>'+esc(t(packNames[s.pack]||s.pack,s.pack))+' ('+esc(s.spec)+')</b><small>'+esc(s.id)+'</small></div><div><b>'+fmt(s.price)+'</b><small>'+esc(s.stock===0?t("Sold out","售罄"):t("Stock ","库存 ")+s.stock)+'</small></div></div>').join("")+'</section>'}).join("");
 show('<div class="detail-heading"><h2>'+esc(p.name)+'</h2><p class="muted">'+esc([p.id,p.brand].filter(Boolean).join(" · "))+'</p></div>'+(images.length?'<div class="detail-photo"><img id="mainProductImage" src="'+esc(images[i])+'" alt="'+esc(p.name)+'">'+(images.length>1?'<button id="photoPrev" class="photo-prev" aria-label="Previous image">‹</button><button id="photoNext" class="photo-next" aria-label="Next image">›</button><span class="photo-count" id="photoCount">'+(i+1)+' / '+images.length+'</span>':'')+'</div>':'')+(images.length>1?'<div class="thumbs">'+images.map((src,j)=>'<button data-photo="'+j+'" class="'+(j===i?"selected":"")+'" aria-label="Image '+(j+1)+'"><img loading="lazy" src="'+esc(src)+'" alt=""></button>').join("")+'</div>':'')+'<div class="rjn-public-options">'+groups+(!opts.length?'<p class="rjn-public-note">'+t("Verified prices and stock are not available yet.","独立规格的售价及库存尚未上架。")+'</p>':'')+'</div><p class="rjn-public-note">'+t("Online checkout is not open yet.","在线下单尚未开放。")+'</p>',"product");
 function photo(j){i=(j+images.length)%images.length;$("mainProductImage").src=images[i];if($("photoCount"))$("photoCount").textContent=(i+1)+" / "+images.length;$("content").querySelectorAll("[data-photo]").forEach(b=>b.classList.toggle("selected",Number(b.dataset.photo)===i))}
 if($("photoPrev"))$("photoPrev").onclick=()=>photo(i-1);if($("photoNext"))$("photoNext").onclick=()=>photo(i+1);$("content").querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>photo(+b.dataset.photo));
};
modal.addEventListener("close",()=>{opened="";setLink("")});
const disabled=()=>toast(t("Online checkout is not open yet.","在线下单尚未开放。"));
bag=lookup=quickAdd=addItem=()=>{disabled();return false};$("cartBtn").onclick=bag;$("lookup").onclick=lookup;
surprise=function(){
 if(!products.length)return disabled();
 const items=[...products].sort(()=>Math.random()-.5).slice(0,3);
 opened="";setLink("");show('<h2>'+t("✧ Spark Inspiration","✧ 灵感火花")+'</h2><p>'+t("Discover three pieces from the actual collection.","从当前真实商品中发现三件文具。")+'</p><div class="surprise-items">'+items.map(p=>'<button type="button" data-live-spark="'+esc(p.id)+'">'+(p.img?'<img src="'+esc(p.img)+'" alt="">':'')+'<small>'+esc(p.name)+'</small></button>').join("")+'</div><button id="reroll">'+t("Another spark","再来一点灵感")+'</button>');$("reroll").onclick=surprise;$("content").querySelectorAll("[data-live-spark]").forEach(b=>b.onclick=()=>detail(b.dataset.liveSpark));
};$("sparkBtn").onclick=surprise;
$("admin").onclick=()=>location.href="/admin/";
function navUpdate(items){
 for(const p of items)for(const [dim,parent] of [["tab",""],["sub",p.tab],["kind",""]])if(p[dim]&&!nav.some(n=>n.dim===dim&&n.key===p[dim]&&n.parent===parent))nav.push({dim,key:p[dim],parent,zh:p[dim],en:p[dim],sort:999,enabled:true});
 if(tab&&!items.some(p=>p.tab===tab)){tab="";sub=""}if(sub&&!items.some(p=>p.sub===sub&&(!tab||p.tab===tab)))sub="";if(kind&&!items.some(p=>p.kind===kind))kind="";
}
async function reload(){
 if(busy||document.hidden)return;busy=true;
 try{
  const r=await fetch("/api/catalog-live",{cache:"no-store",credentials:"omit"});if(!r.ok)throw Error("catalog unavailable");
  const data=await r.json();if(data.mode!=="public"||!Array.isArray(data.items))throw Error("invalid response");
  const signature=JSON.stringify(data.items);state="ready";
  if(signature!==lastSignature){lastSignature=signature;const next=data.items.map(mapItem);navUpdate(next);products.splice(0,products.length,...next);render();if(opened){if(products.some(p=>p.id===opened))detail(opened,true);else modal.close()}}
  else paint();
  const id=q.get("product");if(id&&!opened&&products.some(p=>p.id===id)){q.delete("product");detail(id)}
 }catch{state="error";lastSignature="";products.splice(0);if(modal.open)modal.close();render()}
 finally{busy=false}
}
render();reload();setInterval(reload,45000);window.addEventListener("focus",reload);window.addEventListener("pageshow",reload);document.addEventListener("visibilitychange",()=>{if(!document.hidden)reload()});
})();