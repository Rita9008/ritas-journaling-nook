// Owner visual configuration: only source images already associated with this product.
// No price, stock, SKU identity or formula changes.
const clean=v=>String(v??"").trim();
export function visualDriveId(value){
 try{const u=new URL(clean(value));if(u.protocol!=="https:"||u.username||u.password||u.hostname!=="drive.google.com")return "";const id=u.searchParams.get("id")||u.pathname.match(/\/d\/([^/]+)/)?.[1]||"";return /^[A-Za-z0-9_-]{15,100}$/.test(id)?id:"";}catch{return "";}
}
export const driveVisualUrl=id=>"https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w1200";
export function parseGalleryConfig(raw){
 const empty={images:[],fit:"contain",versions:{}};
 if(!raw)return empty;
 try{
  const parsed=JSON.parse(raw),a=Array.isArray(parsed)?parsed:parsed?.images;
  if(!Array.isArray(a)||a.length>200||a.some(v=>typeof v!=="string"||!visualDriveId(v))||new Set(a.map(visualDriveId)).size!==a.length)return empty;
  const versions={};
  if(parsed?.versions&&typeof parsed.versions==="object"&&!Array.isArray(parsed.versions)){
   for(const [id,v] of Object.entries(parsed.versions).slice(0,200))if(/^[A-Za-z0-9_-]{15,100}$/.test(id)&&/^\d{1,24}$/.test(String(v)))versions[id]=String(v);
  }
  return {images:a.map(v=>driveVisualUrl(visualDriveId(v))),fit:parsed?.fit==="cover"?"cover":"contain",versions};
 }catch{return empty;}
}
export function serializeGalleryConfig(config){
 const images=config.images.map(v=>driveVisualUrl(visualDriveId(v))),fit=config.fit==="cover"?"cover":"contain",versions=config.versions||{};
 return JSON.stringify(fit==="contain"&&!Object.keys(versions).length?images:{images,fit,versions});
}
export function versionedVisualUrl(value,versions={}){
 const id=visualDriveId(value),version=versions[id];
 if(!id||!version)return value;
 const u=new URL(value);u.searchParams.set("rjnv",String(version));return u.href;
}
export function parseGalleryOrder(raw){const c=parseGalleryConfig(raw);return c.images.map(v=>versionedVisualUrl(v,c.versions));}
export function visualSources(product,skus,links){
 const ids=new Set();for(const v of [product.image,...parseGalleryOrder(product.galleryOrder),...skus.filter(s=>s.parent===product.id).map(s=>s.image),...links.filter(r=>r[0]===product.id).map(r=>r[3])]){const id=visualDriveId(v);if(id)ids.add(id);}return ids;
}
export function planVisualSave({catalog,input,links,body,isCurrent}){
 const fail=m=>{throw Error(m)},id=body?.id,p=catalog.products.find(p=>p.id===id);
 if(!p||!catalog.galleryReady||!catalog.lastEditedReady)fail("商品或图片设置列未就绪");
 if(body?.confirmed!==true||!body.expected||!Array.isArray(body.gallery)||body.gallery.length>200||!Array.isArray(body.skuEdits)||body.skuEdits.length>100)fail("图片保存参数无效");
 if(p.image!==body.expected.image||p.galleryOrder!==body.expected.galleryOrder||p.lastEditedAt!==body.expected.lastEditedAt)fail("商品图片已变化，请重新读取后核对");
 const roster=input.filter(r=>r.id===id);if(roster.length!==1)fail("Product_Input 商品未唯一对应");
 const pi=roster[0],coverId=visualDriveId(body.cover),currentCoverId=visualDriveId(p.image);
 if(!coverId||!body.gallery.length||visualDriveId(body.gallery[0])!==coverId)fail("主图必须为第一张照片");
 if(visualDriveId(pi.image)!==currentCoverId||(!currentCoverId&&pi.image!==p.image))fail("MAIN 与 Product_Input 主图已有差异，请先核实");
 const allowed=visualSources(p,catalog.skus,links),ids=body.gallery.map(visualDriveId);
 if(ids.some(x=>!x||!allowed.has(x))||new Set(ids).size!==ids.length)fail("仅能保存当前商品已有照片；发现未知或重复图片");
 const writes=[],expectedRows=[],oldConfig=parseGalleryConfig(p.galleryOrder),newGallery=ids.map(driveVisualUrl),nextFit=body.fit===undefined?oldConfig.fit:body.fit;
 if(!["contain","cover"].includes(nextFit))fail("图片显示模式无效");
 const galleryRaw=serializeGalleryConfig({images:newGallery,fit:nextFit,versions:oldConfig.versions});
 if(currentCoverId!==coverId){writes.push({range:"MAIN!J"+p.row,values:[[driveVisualUrl(coverId)]]},{range:"Product_Input!J"+pi.row,values:[[driveVisualUrl(coverId)]]});}
 if((body.galleryChanged===true&&JSON.stringify(oldConfig.images)!==JSON.stringify(newGallery)||nextFit!==oldConfig.fit)&&galleryRaw!==p.galleryOrder)writes.push({range:"MAIN!AF"+p.row,values:[[galleryRaw]]});
 if(currentCoverId!==coverId&&body.galleryChanged!==true)fail("更换主图需要同步确认相册顺序");
 const seen=new Set();
 for(const edit of body.skuEdits){const s=catalog.skus.find(r=>r.id===edit?.id);if(!s||seen.has(s.id)||s.parent!==id||!isCurrent(s,catalog.products,catalog.skus)||s.image!==edit.expected)fail("所选 SKU 已变化或不是当前款式");seen.add(s.id);
  const imageId=visualDriveId(edit.image);if(!imageId||!allowed.has(imageId))fail("SKU 只能选择该商品已有照片");if(imageId===visualDriveId(s.image))continue;
  const value=driveVisualUrl(imageId);writes.push({range:"SKU!S"+s.row,values:[[value]]});expectedRows.push({id:s.id,row:s.row,old:s.image,value});
 }
 return {id,p,pi,writes,expectedRows,coverChanged:currentCoverId!==coverId,cover:driveVisualUrl(coverId),galleryRaw:writes.some(w=>w.range==="MAIN!AF"+p.row)?galleryRaw:p.galleryOrder};
}
