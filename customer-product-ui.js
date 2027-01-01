/* Presentation only. The map is a verified correspondence between current style labels
 * and existing product photographs; crops are taken from the actual photographed charts.
 * No data mutation, guessed photos, or prices. */
(function(){
"use strict";
const text=v=>String(v??"").trim();
const norm=v=>text(v).normalize("NFKC").toLowerCase().replace(/\s+/g,"");
const validDriveId=id=>/^[A-Za-z0-9_-]{15,100}$/.test(id||"");
function driveId(v){try{const u=new URL(v,location.origin);let id="";if(u.origin===location.origin)id=u.pathname.match(/^\/media\/([A-Za-z0-9_-]+)$/)?.[1]||"";else if(u.hostname==="drive.google.com")id=u.searchParams.get("id")||u.pathname.match(/\/d\/([^/]+)/)?.[1]||"";return validDriveId(id)?id:""}catch{return ""}}
const imageVersions=Object.create(null);
function setImageVersions(versions={}){for(const [id,v] of Object.entries(versions))if(validDriveId(id)&&/^\d{1,24}$/.test(String(v)))imageVersions[id]=String(v);}
const proxy=id=>validDriveId(id)?new URL("/media/"+encodeURIComponent(id),location.origin).href:"";
const drive=(id,size=1200)=>validDriveId(id)?"https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w"+([160,360,600,1200].includes(size)?size:1200)+(imageVersions[id]?"&rjnv="+encodeURIComponent(imageVersions[id]):""):"";
const url=(v,size=1200)=>{if(!v)return "";try{const id=driveId(v);if(id){const version=new URL(v,location.origin).searchParams.get("rjnv");if(version&&/^\d{1,24}$/.test(version))setImageVersions({[id]:version});return drive(id,size);}const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password?u.href:""}catch{return ""}};
// Avoid a long chain of failed network requests (and expensive media proxy fan-out).
// Direct Drive is the preferred route for public shared product images. One same-ID
// alternate is allowed; no unrelated image is ever substituted.
let proxyFallbacks=0;const MAX_PROXY_FALLBACKS=6;
document.addEventListener("error",e=>{const img=e.target;if(!img||img.tagName!=="IMG"||img.dataset.rjnMediaFallback==="1")return;try{const u=new URL(img.src,location.origin),id=driveId(u.href);if(!id)return;img.dataset.rjnMediaFallback="1";img.referrerPolicy="no-referrer";if(u.origin===location.origin){img.src=drive(id);return;}if(proxyFallbacks<MAX_PROXY_FALLBACKS){proxyFallbacks++;img.src=proxy(id);}}catch{}},true);
const photo=id=>({url:drive(id)});
const crop=(id,W,H,x,y,w,h)=>({url:drive(id),crop:[x/W,y/H,w/W,h/H],ratio:w/h});
const known={
 Molinta_001:{"默认款":photo("1cgccpS6PvKBEan7hTcNUxQOzP4wYWK8B"),"2026混合纸砖":photo("1cgccpS6PvKBEan7hTcNUxQOzP4wYWK8B")},
 Molinta_002:{"和纸":photo("1S_NAwxFwkx9APdKtCvO6Yxv0CKyaJODL"),"PET":photo("1-iuqp3Z7e3nTsU9Hj3K8u9KpWviz2rYZ")},
 Molinta_003:{"特油和纸":crop("1FR9QgC1sYg3VUk6jcu1JWxJZJzuvzn5e",800,602,117,107,202,202),"雾面PET":crop("1FR9QgC1sYg3VUk6jcu1JWxJZJzuvzn5e",800,602,481,107,204,204)},
 Molinta_004:{"默认款":photo("1bSzZHrVSQXo723ojIbvU_mF8b1o0ihYo")},
 Molinta_005:{"优雅的午后便签":photo("1fFOJt-zB06tnjkLInlcUjN1o6DiqaEtM"),"优雅的午后和纸胶带":photo("11JsbNl8Z0rbqP8HdmlPYKuYoRDBG5od1"),"金风低语":photo("1rQ_FlenTAvR-ZKxXDvT9ZFM5zMSsB5bR"),"银笺诗篇":photo("1gZGQsHx3rhFp79Vi500HcLZaL_neuah5")},
 Molinta_008:{"苹果书本":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,73,296,162,226),"天鹅":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,276,295,180,217),"tea time":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,494,296,238,169),"猫":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,65,606,164,127),"帽子熊":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,252,609,154,123),"粉色熊":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,430,583,142,161),"布丁杯":crop("1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad",800,811,596,564,141,184),"面包":crop("1WhBcNMFDPilG0-FmyTNNvxmpbNKcJJke",800,563,75,16,193,147),"女孩":crop("1WhBcNMFDPilG0-FmyTNNvxmpbNKcJJke",800,563,297,16,222,161),"鸽子":crop("1WhBcNMFDPilG0-FmyTNNvxmpbNKcJJke",800,563,552,16,172,147)}
};
known.Molinta_005["小邮票金风低语"]=known.Molinta_005["金风低语"];known.Molinta_005["小邮票银笺诗篇"]=known.Molinta_005["银笺诗篇"];
Object.assign(known,{
 Molinta_006:{"默认款":photo("1gqN-_3ws3KizRNlFZqyyRXL9ymOI3-1h")},
 Molinta_007:{"默认款":photo("1gf83XVcFx4orIXbUqlyidQ2gc6_w6MKT")},
 Molinta_010:{"green":crop("19P4GAWe4qIU0J-VyOg1Rp12i7WEozFJd",1440,1440,146,101,435,611),"brown":crop("19P4GAWe4qIU0J-VyOg1Rp12i7WEozFJd",1440,1440,605,101,435,611),"pink":crop("19P4GAWe4qIU0J-VyOg1Rp12i7WEozFJd",1440,1440,405,730,435,612),"blue":crop("19P4GAWe4qIU0J-VyOg1Rp12i7WEozFJd",1440,1440,862,730,435,612)},
 Molinta_011:{"小花花":photo("1y1By2ygFNhER9R_GPfZOG3_GnzKI71DP"),"蝴蝶结":photo("19Sdj1ipZWXsZDTunKZgnGOf96AMiO_G5")},
 Molinta_012:{"杯杯盘盘":photo("1YoYkZ3SqmSni2JNlvY3SNp-dqXY_MdN3"),"爵士乐现场":photo("1BHPNddCXg72ZZrFse_4xgEfmLJ4pUkL3")},
 Molinta_013:{"小熊绒线团":photo("1e-FdRpSJbFEpEeZYQq3iAtsES-w4GHYD"),"猫咪针线包":photo("1Dbmok_UJt-kcB8MjaQ9xGognW4k97ZrK")},
 Molinta_014:{"墨黑":crop("1NGbWQLHCmu2WOOZdd1pKrPr1xWEu3-TW",800,1049,661,361,114,114),"茶白":crop("1NGbWQLHCmu2WOOZdd1pKrPr1xWEu3-TW",800,1049,650,809,114,114)},
 Molinta_015:{"默认款":photo("1YqksDiB2LPBa1xhLXgu9dzYYt-HEKN1l")},
 Molinta_017:{"拼贴茶杯":photo("1ONXIZlAN9GfofzgzTbEjXyjf6oniQARI"),"拼贴肖像":photo("1EAbbcZLX5lBQ14fbhCh6T4tSWRJSeiRW")},
 Molinta_019:{"杯子甜品":photo("1tCIKl-hpRkRX_7beiFbwT7Y7ZgNKtjl3"),"今日盖饭":photo("1WgiiQIQ0SPzQ8y7cJ9Esp1v84yu_aP6e"),"我的帽子":photo("1YWfztplfjuH3llIoya26FRl3_E1RacLS"),"家用电器":photo("1enELb9Kjv39OGYVa7-g90kThuVl_H-k-"),"盖被子":photo("1DAt-v3o7lEhs3uhKysMHq2rJhNeu3SBz"),"水果":photo("1oWimCk_JXBVkAnbD0adZlVpMfaIiDOQR")},
 Molinta_020:{"默认款":photo("1rwpOwPVRU-CbfzwFimX76KSvCSCMU2oW")},
 Molinta_021:{"默认款":photo("1pq3PXH5GVRoZpWWAm1gR5CKx8lZ47pZy")},
 Molinta_022:{"默认款":photo("1YV8KmxgQKGd309vXfbGd_DuWNkTF-Ppb")},
 Molinta_023:{"默认款":photo("1UNuznSydLtqVarkNN10YDPq4ZYEuzxnY")},
 Molinta_024:{"拼贴便签卷（书写纸）":photo("1qyRT_6iIfXu6ntkXUotvb1EMnABYcnL6"),"色块便签卷（书写纸）":photo("1cGGVhwoCXRPNTyET-97mnisbkTbyD6vO"),"色彩块块（书写纸）":photo("15TMAzE9445ObIhNRm0w2K3OGoKhe4BVr")},
 Molinta_025:{"只是色块":photo("1PPg__y4kfRG43xQ2P1BwUZFzBPlLTrUm"),"不止铅笔":photo("1Vk9fBFWT8-LWMd24KKLtXwKBLbv_Id7u")},
 Molinta_026:{"Flower":crop("1IujplOGp_YYia-7WYbkC2ibq73RM_F2i",1200,1200,255,50,345,545),"Book":crop("1IujplOGp_YYia-7WYbkC2ibq73RM_F2i",1200,1200,624,50,340,545),"Photo":crop("1IujplOGp_YYia-7WYbkC2ibq73RM_F2i",1200,1200,255,607,345,545),"Coffee":crop("1IujplOGp_YYia-7WYbkC2ibq73RM_F2i",1200,1200,624,607,340,545)},
 Molinta_028:{"Red Story":crop("1swmo0OGOp27XS91ZMGhFwkfCV68O3guG",1200,1200,46,288,277,586),"Blue Story":crop("1swmo0OGOp27XS91ZMGhFwkfCV68O3guG",1200,1200,321,366,278,585),"Yellow Story":crop("1swmo0OGOp27XS91ZMGhFwkfCV68O3guG",1200,1200,597,277,279,586),"Green Story":crop("1swmo0OGOp27XS91ZMGhFwkfCV68O3guG",1200,1200,875,322,278,586)},
 Molinta_030:{"默认款":photo("1BJbHDkGxTrnUbebJt4fSvT4ulSDw2vJN")},
 Molinta_031:{"默认款":photo("1W8v65C-eB-6zhLAAo_rH1fhekTdwMnQ8")}
});
known.Molinta_018={};
for(const [name,id,H,left,right,y] of [
 ["四季物语","1KYM-BseobDC21FBVih4SyRtf6BXf5ReR",750,95,466,275],
 ["天然食物","1R86s2WdFbLZKBrxVjFD0TTH6Hbz3x_pW",759,95,466,285],
 ["好多美食","1CnjKeBdUp9UEf5Ioi9SC0LYliW-FfZUO",747,95,461,165],
 ["常见地点","1zmsRdB3gCHh-AvJ5cYHVnDM-1vqrXT-u",761,95,466,284],
 ["日常生活","1v2WQlmmhPWasNQQI-DUHbVzFNcj5lNZa",756,95,461,179],
 ["烘焙甜品","1kTq6cq8eD_9L7VoAHzruEjCKj4SyxM4E",754,95,466,283]
]){known.Molinta_018[name+"（和纸）"]=crop(id,800,H,left,y,245,245);known.Molinta_018[name+"（书写纸）"]=crop(id,800,H,right,y,245,245);}
const sameSource=(a,b)=>a===b||!!driveId(a)&&driveId(a)===driveId(b);
const materialSuffix=/\s*\(\s*(?:和纸|书写纸|特油和纸|雾面PET|透明PET|PET|纸质|铜版纸|白牛皮纸|硫酸纸|棉浆纸|刚古纸)\s*\)\s*$/i;
function baseStyleVisual(id,style){
 const key=norm(style||"默认款");if(materialSuffix.test(key))return null;
 const candidates=Object.entries(known[id]||{}).filter(([label])=>{const v=norm(label);return materialSuffix.test(v)&&v.replace(materialSuffix,"").trim()===key;}).map(([,v])=>v);
 // Multiple cropped material views of the same original photo become one
 // full, uncropped chart when the owner keeps only the base style.
 return candidates.length&&candidates.every(v=>sameSource(v.url,candidates[0].url))?{url:candidates[0].url}:null;
}
// A verified photo crop is presentation metadata in the URL fragment. The
// original photo remains untouched and is shown whole in the main gallery.
function isReferencePhoto(value){try{return new URL(value,location.origin).hash==="#rjnref=official"}catch{return false}}
function photoCrop(value){
 try{
  const u=new URL(value,location.origin),m=u.hash.match(/^#rjncrop=([0-9.,]+)(?:,(shared))?$/);if(!m)return null;
  const n=m[1].split(",").map(Number);if(n.length!==5||!n.every(Number.isFinite))return null;
  const [x,y,w,h,ratio]=n,src=url(value);
  if(!src||x<0||y<0||w<=0||h<=0||x+w>1.001||y+h>1.001||ratio<0.1||ratio>10)return null;
  return {url:src,crop:[x,y,w,h],ratio,representative:m[2]==="shared"};
 }catch{return null}
}
function styleVisual(id,style,rows=[],explicit=""){
 const key=norm(style||"默认款"),specified=url(explicit),specifiedCrop=photoCrop(explicit),rowCrops=rows.map(r=>photoCrop(r.image)).filter(Boolean);
 if(specifiedCrop)return specifiedCrop;
 if(rowCrops.length){const match=specified?rowCrops.find(v=>sameSource(v.url,specified)):rowCrops[0];if(match)return match;}
 const match=Object.entries(known[id]||{}).find(([k])=>norm(k)===key)?.[1];
 if(specified)return match?.crop&&sameSource(match.url,specified)?match:{url:specified};
 const recorded=[...new Set(rows.map(r=>url(r.image)).filter(Boolean))];
 if(recorded.length===1)return match?.crop&&sameSource(match.url,recorded[0])?match:{url:recorded[0]};
 if(match)return match;
 const alias=baseStyleVisual(id,style);if(alias)return alias;
 // Only an exact normalized filename label, not substring, is accepted.
 const media=window.RITA_MEDIA?.[id]||[];
 const exact=media.filter(f=>{if(!Array.isArray(f)||!f[0].startsWith(id+"_"))return false;let x=f[0].slice(id.length+1).replace(/\.[^.]+$/,"");if(/^(main|detail)[-_]/i.test(x))return false;x=x.replace(/^SKU-\d+-/i,"").replace(/^\d+[-_]/,"").replace(/[0-9]+$/,"");return norm(x)===key});
 return exact.length?photo(exact[0][1]):null;
}
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function visualMarkup(v,alt=""){
 if(!v||!url(v.url))return "";
 if(!v.crop)return '<img class="rjn-style-img" src="'+esc(url(v.url))+'" loading="lazy" referrerpolicy="no-referrer" alt="'+esc(alt)+'">';
 const [x,y,w,h]=v.crop;if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||x<0||y<0||x+w>1.001||y+h>1.001)return "";
 return '<span class="rjn-style-crop" style="--rjn-crop-ratio:'+v.ratio+';aspect-ratio:'+v.ratio+'"><img src="'+esc(url(v.url))+'" loading="lazy" referrerpolicy="no-referrer" alt="'+esc(alt)+'" style="width:'+(100/w)+'%;height:'+(100/h)+'%;left:'+(-100*x/w)+'%;top:'+(-100*y/h)+'%"></span>';
}
function gallery(id,primary,others=[],options=[]){
 const fromMedia=(window.RITA_MEDIA?.[id]||[]).map(f=>Array.isArray(f)?drive(f[1]):"");
 const list=[primary,...others,...fromMedia,...options.map(o=>o.image)].map(url).filter(Boolean);
 const keys=new Set();return list.filter(v=>{const k=driveId(v)||v;if(keys.has(k))return false;keys.add(k);return true});
}
const editionPackEnglish=Object.freeze({"整包（新款）":"New edition","整包（老款）":"Original edition","整包（新小包）":"New small pack","整包（老款规格待核）":"Original edition","整包（大包）":"Large pack","整包（小包）":"Small pack","整包（A款）":"Design A","整包（B款）":"Design B","整包（26枚）":"26-piece pack","整包（20枚）":"20-piece pack","整包（新B）":"New B","整包（老A）":"Original A"});
function packEnglish(o){const pack=o?.pack||"";if(Object.hasOwn(editionPackEnglish,pack))return editionPackEnglish[pack];if(pack==="分装"){const spec=String(o.specEn||"")+" "+String(o.spec||"");const isLength=/\d(?:\.\d+)?\s*(?:mm|cm|m|毫米|厘米|米)(?![a-z])/i.test(spec)&&!/[×x]\s*\d/i.test(spec);return isLength?"Loop":"Small Pack"}if(pack==="整包"&&(/^1\s*张$/.test(String(o.spec||"").trim())||/^1\s*sheet$/i.test(String(o.specEn||o.spec||"").trim())))return "Full Sheet";return {"整卷":"Full Roll","整本":"Full Book","整盒":"Full Box","整包":"Full Pack"}[pack]||"Package"}
// Portion disclosure is based on the inventory package type, never on price or title.
const PORTION_NOTICE="Please note: you are selecting a repackaged portion, not a new, unopened full retail package. Official product images are for reference only.";
const PORTION_CONSENT="I understand that any Loop or Small Pack items in my order are repackaged portions, not new, unopened full retail packages. Packaging varies by item. For the original full packaging, please choose the corresponding Full Roll, Full Book, Full Box, Full Pack or Full Sheet option.";
function isPortion(o){const type=String(o?.packType||o?.pack||"").trim().toLowerCase();return ["分装","loop","small pack","sample"].includes(type)}
function requiresPortionConsent(lines){return Array.isArray(lines)&&lines.some(isPortion)}
function portionNoticeMarkup(option){return isPortion(option)?'<p class="rjn-portion-notice" role="status">'+PORTION_NOTICE+'</p>':""}
function portionConsentMarkup(lines){return requiresPortionConsent(lines)?'<label class="rjn-portion-consent" for="rjnPortionConsent"><input type="checkbox" id="rjnPortionConsent" name="portionAcknowledged" required><span>'+PORTION_CONSENT+'</span></label>':""}
function portionConsentValid(lines,checkbox){return !requiresPortionConsent(lines)||checkbox?.checked===true}
const validSale=o=>Number.isFinite(o?.price)&&Number.isFinite(o?.originalPrice)&&o.originalPrice>o.price&&o.price>0&&Number.isFinite(o.discountPercent)&&o.discountPercent>0;
function salePriceMarkup(o,{prefix="",qty=1}={}){const price=o?.price;if(!Number.isFinite(price)||price<=0)return "—";const n=Number.isFinite(qty)&&qty>0?qty:1,fmt=v=>"$"+(v*n).toFixed(2),safe=String(prefix).replace(/[&<>"']/g,"");return validSale(o)?'<span class="rjn-sale-prices"><s class="rjn-original-price">'+fmt(o.originalPrice)+'</s><span class="rjn-sale-price">'+safe+fmt(price)+'</span></span>':safe+fmt(price)}
function saleBadgeMarkup(o){return validSale(o)?'<span class="rjn-sale-badge" aria-label="'+o.discountPercent+' percent off"><span aria-hidden="true">✿</span> '+o.discountPercent+'% OFF</span>':""}
// Product-to-product navigation follows the displayed, filtered/sorted grid.
// The separate existing photo arrows continue to navigate only within a product.
function productNavigation(id,visible=[],all=[],lang="en"){
 const unique=items=>[...new Set(items.map(x=>typeof x==="string"?x:x?.id).filter(Boolean))];
 const valid=unique(all),filtered=unique(visible).filter(x=>valid.includes(x));
 const order=filtered.includes(id)?filtered:valid;
 const i=order.indexOf(id),prev=i>0?order[i-1]:"",next=i>=0&&i<order.length-1?order[i+1]:"",zh=lang==="zh";
 const label=(dir)=>dir==="prev"?(zh?"上一件商品":"Previous product"):(zh?"下一件商品":"Next product");
 const b=(dir,target)=>'<button type="button" class="rjn-product-nav-btn" data-rjn-product-nav="'+dir+'" aria-label="'+label(dir)+'" title="'+label(dir)+'"'+(!target?' disabled':'')+'>'+ (dir==="prev"?'‹ <span>'+(zh?"上一件":"Prev item")+'</span>':'<span>'+(zh?"下一件":"Next item")+'</span> ›')+'</button>';
 return {id,prev,next,index:i,total:order.length,html:i<0?"":'<nav class="rjn-product-nav" aria-label="'+(zh?"切换商品":"Product navigation")+'">'+b("prev",prev)+'<span class="rjn-nav-position" aria-live="polite" aria-label="'+(zh?"商品 ":"Product ")+(i+1)+(zh?"，共 ":" of ")+order.length+'">'+(i+1)+' / '+order.length+'</span>'+b("next",next)+'</nav>'};
}
function gridProductIds(grid,selector="[data-detail]",attribute="data-detail"){
 return [...new Set(Array.from(grid?.querySelectorAll(selector)||[]).map(el=>el.getAttribute(attribute)).filter(Boolean))];
}
function bindProductNavigation(root,nav,navigate){
 if(!root||!nav)return;
 const bar=root.querySelector(".rjn-product-nav");if(bar){const surface=bar.closest("dialog");if(surface){const bg=getComputedStyle(surface).backgroundColor;if(bg)bar.style.setProperty("--rjn-nav-bg",bg);}}
 for(const dir of ["prev","next"]){
  const button=root.querySelector('[data-rjn-product-nav="'+dir+'"]'),target=nav[dir];
  if(button&&target)button.onclick=()=>{navigate(target);const replacement=root.querySelector('[data-rjn-product-nav="'+dir+'"]');if(replacement&&!replacement.disabled)replacement.focus({preventScroll:true});else root.querySelector('[data-rjn-product-nav="'+(dir==="prev"?"next":"prev")+'"]')?.focus({preventScroll:true});};
 }
}
window.RitaCustomerPresentation={setImageVersions,styleVisual,visualMarkup,gallery,photoCrop,isReferencePhoto,imageURL:url,driveId,known,packEnglish,isPortion,requiresPortionConsent,portionNoticeMarkup,portionConsentMarkup,portionConsentValid,validSale,salePriceMarkup,saleBadgeMarkup,productNavigation,gridProductIds,bindProductNavigation};
const css=document.createElement("style");
css.textContent=`
.rjn-product-nav{display:flex;align-items:center;justify-content:space-between;gap:5px;min-width:0;position:sticky;top:0;z-index:3;margin:0 48px 7px 0;padding:3px 0;background:var(--rjn-nav-bg,#fffdfd);border-radius:5px}
.rjn-product-nav .rjn-product-nav-btn{display:flex;align-items:center;justify-content:center;gap:3px;flex:none;min-width:0;min-height:29px;padding:4px 7px;border-radius:6px;font:600 11px/1.25 system-ui,sans-serif;white-space:nowrap}
.rjn-product-nav .rjn-product-nav-btn:disabled{opacity:.38;cursor:default}.rjn-nav-position{font:500 11px/1.2 system-ui,sans-serif;white-space:nowrap;color:inherit;opacity:.72}
.live-modal .rjn-product-nav{margin-right:0;position:static}
@media(max-width:480px){.rjn-product-nav{gap:3px;margin-right:43px}.rjn-product-nav .rjn-product-nav-btn{padding:4px 5px;font-size:10px;min-height:30px}.rjn-nav-position{font-size:10px}}

.rjn-customer-style-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(94px,1fr));gap:8px;margin:8px 0 14px}
.rjn-customer-style-grid[hidden]{display:none!important}.rjn-customer-style-grid button{display:flex!important;align-items:center!important;flex-direction:column!important;justify-content:center!important;gap:5px!important;min-width:0;min-height:44px!important;padding:6px!important;border:1px solid var(--line,#c4b6c6)!important;border-radius:9px!important;color:inherit!important;background:transparent!important;font:500 12px/1.3 system-ui,sans-serif!important;white-space:normal!important;word-break:normal;overflow-wrap:anywhere}
.rjn-customer-style-grid button[aria-pressed=true],.rjn-customer-style-grid button.selected{border:2px solid var(--accent,currentColor)!important;box-shadow:0 1px 8px #8e789b20;background:color-mix(in srgb,currentColor 6%,transparent)!important}
.rjn-customer-style-grid .rjn-visual-frame{width:100%;height:78px;display:flex;align-items:center;justify-content:center;overflow:hidden;border-radius:5px;background:#fff7}
.rjn-customer-style-grid .rjn-style-img{width:100%!important;height:100%!important;max-height:none!important;object-fit:contain!important;border-radius:5px}
.rjn-style-crop{display:block;position:relative;overflow:hidden;width:100%;max-width:100%;background:#fff;isolation:isolate}
.rjn-customer-style-grid .rjn-style-crop{width:min(100%,calc(var(--rjn-tile-photo-height,78px)*var(--rjn-crop-ratio,1)));height:auto;max-height:100%;aspect-ratio:var(--rjn-crop-ratio,1)}
.rjn-customer-style-grid button{--rjn-tile-photo-height:70px;height:122px!important;min-height:122px!important;box-sizing:border-box;border-width:2px!important;justify-content:flex-start!important}
.rjn-customer-style-grid button:not(:has(.rjn-visual-frame)){justify-content:center!important}
.rjn-customer-style-grid button>.rjn-visual-frame{flex:0 0 var(--rjn-tile-photo-height);height:var(--rjn-tile-photo-height);width:100%;min-height:var(--rjn-tile-photo-height)}
.rjn-customer-style-grid button>span:not(.rjn-visual-frame){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.25;height:2.5em;max-height:2.5em;width:100%;text-align:center}
.rjn-style-crop img{position:absolute!important;max-width:none!important;max-height:none!important;object-fit:fill!important;border:0!important;border-radius:0!important}
.rjn-customer-keywords{display:flex;gap:5px 8px;flex-wrap:wrap;align-items:baseline;margin:5px 0 10px}
.rjn-customer-keywords span{font:500 11px/1.4 system-ui,sans-serif;letter-spacing:.1px;color:var(--accent,var(--ink,#80659d));background:color-mix(in srgb,currentColor 7%,transparent);border-radius:12px;padding:3px 7px;max-width:100%;overflow-wrap:anywhere}
.rjn-customer-heading{margin-bottom:6px}.rjn-customer-heading h2{margin-bottom:4px;overflow-wrap:anywhere}
.rjn-customer-heading .rjn-customer-price{font:600 19px/1.25 Georgia,serif;margin:4px 0;color:var(--ink,currentColor)}
.rjn-customer-label{font:650 12px/1.3 system-ui,sans-serif;letter-spacing:.2px;margin:15px 0 6px}
.rjn-customer-gallery{display:flex;gap:6px;overflow-x:auto;padding:5px 0;margin:4px 0 8px;scrollbar-width:thin}
.rjn-customer-gallery button{flex:0 0 53px;padding:2px!important;min-width:0!important;border:1px solid transparent!important;border-radius:6px!important;background:transparent!important}
.rjn-customer-gallery button.selected{border-color:currentColor!important}.rjn-customer-gallery img{width:49px;height:49px;object-fit:contain;border-radius:4px}
.product:has(.rjn-sale-badge){position:relative}
.rjn-sale-badge{position:absolute!important;z-index:2;top:7px;left:7px;display:inline-flex!important;align-items:center;gap:3px;background:#f8dce5;color:#903b5a;border:1px solid #fff7;border-radius:16px;padding:4px 8px;box-shadow:0 2px 7px #532b4d20;font:700 11px/1.1 system-ui,sans-serif;letter-spacing:.15px;white-space:nowrap;pointer-events:none}
:root{--rjn-price-font:"Avenir Next","Avenir","Helvetica Neue",system-ui,sans-serif}
.product .price,.rjn-total-price,.bag-bottom strong,.rjn-sale-price,.rjn-original-price{font-family:var(--rjn-price-font)!important;font-variant-numeric:lining-nums tabular-nums;letter-spacing:-.015em}
.product .price,.bag-bottom strong{font-weight:500!important}
.rjn-sale-prices{display:inline-flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0;white-space:nowrap;line-height:1.15}
.rjn-original-price{font:400 11px/1.2 var(--rjn-price-font)!important;color:var(--muted,#756678);opacity:.9;text-decoration:line-through}
.rjn-sale-price{color:#a13c57!important;font-weight:550!important}
.rjn-total-price .rjn-sale-prices{align-items:flex-end}
.rjn-total-price .rjn-original-price{font-size:12px!important}
@media(max-width:600px){.rjn-sale-badge{top:5px;left:5px;padding:3px 5px;font-size:9px}.rjn-original-price{font-size:10px!important}}
.rjn-purchase-disclosure{flex:1;min-width:0;align-self:center}
.rjn-purchase-disclosure[hidden]{display:none!important}
.rjn-customer-purchase.preview-quantity{flex-wrap:wrap}
.rjn-customer-purchase.preview-quantity .rjn-purchase-disclosure{flex:0 0 100%;align-self:stretch}
.rjn-portion-notice{color:#a12e3c!important;font-size:11px!important;line-height:1.4!important;margin:6px 0 2px!important;font-weight:500!important;max-width:100%;overflow-wrap:anywhere}
.rjn-portion-consent{display:flex!important;align-items:flex-start!important;gap:9px!important;padding:10px 11px!important;border:1px solid #d9a3a8!important;background:#fff8f8!important;border-radius:8px!important;margin:12px 0!important;color:#8b2635!important;font-size:12px!important;line-height:1.45!important;font-weight:500!important;cursor:pointer!important}
.rjn-portion-consent input[type=checkbox]{margin:2px 0 0!important;flex:0 0 18px!important;width:18px!important;height:18px!important;min-width:18px!important;min-height:18px!important;accent-color:#a12e3c;appearance:auto!important}
.rjn-portion-consent span{min-width:0;overflow-wrap:anywhere}
.rjn-customer-hero{--rjn-hero-height:clamp(235px,40vh,340px);display:flex;align-items:center;justify-content:center;min-width:0;width:100%;height:var(--rjn-hero-height);min-height:var(--rjn-hero-height);max-height:var(--rjn-hero-height);overflow:hidden;position:relative}
.rjn-customer-hero[data-image-fit="cover"]>img{object-fit:cover!important}.rjn-customer-hero>img{position:absolute!important;inset:0!important;display:block!important;box-sizing:border-box!important;width:100%!important;height:100%!important;min-width:0!important;min-height:0!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;object-position:center!important;margin:0!important;transform:none!important}
.rjn-customer-hero .rjn-style-crop{width:min(100%,calc(var(--rjn-hero-height)*var(--rjn-crop-ratio,1)));height:auto;max-height:100%;margin:0;aspect-ratio:var(--rjn-crop-ratio,1)}
.rjn-customer-hero .rjn-style-crop img{margin:0!important}
.rjn-customer-heading.rjn-multi-style .rjn-customer-keywords{height:42px;min-height:42px;align-content:flex-start;overflow:auto;scrollbar-width:thin}
.rjn-customer-pack-grid,#skuPreviewSizes.rjn-customer-pack-grid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(108px,118px))!important;justify-content:start!important;grid-auto-rows:1fr;gap:7px!important;margin:7px 0 10px;align-items:stretch}
.rjn-customer-pack-grid button,#skuPreviewSizes.rjn-customer-pack-grid button{display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:center!important;gap:4px!important;text-align:center!important;width:100%!important;min-width:0!important;min-height:76px!important;padding:7px 6px!important;box-sizing:border-box;border:2px solid var(--line,#c4b6c6)!important;border-radius:9px!important;background:transparent!important;color:inherit!important;white-space:normal!important}
.rjn-customer-pack-grid button[aria-pressed=true],#skuPreviewSizes.rjn-customer-pack-grid button[aria-pressed=true]{border-color:var(--accent,currentColor)!important;background:color-mix(in srgb,currentColor 6%,transparent)!important}
.rjn-customer-pack-grid button small{display:block;font:500 10px/1.25 system-ui,sans-serif;opacity:.75;margin-top:1px;overflow-wrap:anywhere}
.rjn-customer-pack-grid .rjn-pack-label,.rjn-customer-pack-grid .option-copy{min-width:0;width:100%;font:500 11px/1.3 system-ui,sans-serif;overflow-wrap:anywhere}
.rjn-customer-pack-grid .rjn-pack-price,.rjn-customer-pack-grid .option-value{text-align:center!important;white-space:nowrap;font:650 18px/1.15 Georgia,serif;color:var(--ink,currentColor)}
.rjn-customer-pack-grid .rjn-pack-price b,.rjn-customer-pack-grid .option-value strong{font-size:18px!important;font-weight:650!important}.rjn-customer-pack-grid .rjn-pack-label b,.rjn-customer-pack-grid .option-copy strong{font-size:11px!important;font-weight:500!important}.rjn-customer-pack-grid .rjn-pack-price small,.rjn-customer-pack-grid .option-value small{font-size:9px;line-height:1.2;white-space:normal}
.rjn-customer-pack-grid button,#skuPreviewSizes.rjn-customer-pack-grid button{min-height:59px!important;gap:2px!important;padding:6px!important}
.rjn-customer-pack-grid .rjn-pack-label b,.rjn-customer-pack-grid .option-copy strong{display:block;font-size:15px!important;font-weight:650!important;line-height:1.25}
.rjn-customer-pack-grid .rjn-pack-label small,.rjn-customer-pack-grid .option-copy small{font-size:11px;line-height:1.25}
.rjn-customer-pack-grid .rjn-pack-unavailable{font-size:10px;opacity:.7}
.rjn-customer-purchase{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;position:sticky;bottom:0;z-index:3;margin:10px -2px 0;padding:8px 2px 5px;border-top:1px solid var(--line,#e0d8e5);background:var(--paper,#fffdfb)}
.rjn-customer-purchase .rjn-purchase-summary{display:flex;flex-direction:column;align-items:flex-end;gap:4px;margin-left:auto;min-width:120px;text-align:right}
 .rjn-customer-purchase .rjn-total-price{font:500 24px/1.15 var(--rjn-price-font)!important;color:var(--ink,currentColor);font-variant-numeric:tabular-nums;white-space:nowrap}
.rjn-customer-purchase .rjn-purchase-summary button{min-width:128px;padding:9px 13px;font-weight:650}
.rjn-customer-purchase .rjn-purchase-note{font-size:10px;line-height:1.3;opacity:.85;margin:2px 0;text-align:right}
.rjn-customer-purchase label{font-size:12px;display:flex;align-items:center;gap:6px;margin:6px 0}
.rjn-customer-purchase label select{max-width:64px;padding:5px}
@media(max-width:600px){.rjn-customer-style-grid{grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:6px}.rjn-customer-style-grid .rjn-visual-frame{height:65px}.rjn-customer-style-grid button{--rjn-tile-photo-height:60px;height:108px!important;min-height:108px!important;font-size:11px!important;padding:4px!important}.rjn-customer-gallery button{flex-basis:46px}.rjn-customer-gallery img{width:42px;height:42px}.rjn-customer-heading .rjn-customer-price{font-size:18px}.rjn-customer-pack-grid,#skuPreviewSizes.rjn-customer-pack-grid{grid-template-columns:repeat(auto-fill,minmax(94px,108px))!important}.rjn-customer-pack-grid button{padding:6px 5px!important;min-height:56px!important}.rjn-customer-hero{--rjn-hero-height:clamp(190px,32vh,270px)}.rjn-customer-heading.rjn-multi-style .rjn-customer-keywords{height:42px;min-height:42px}}
`;
document.head.append(css);
})();