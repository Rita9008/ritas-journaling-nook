// Owner visual configuration: only source images already associated with this product.
// No price, stock, SKU identity or formula changes.
const clean=v=>String(v??"").trim();
export function visualDriveId(value){
 try{const u=new URL(clean(value));if(u.protocol!=="https:"||u.username||u.password||u.hostname!=="drive.google.com")return "";const id=u.searchParams.get("id")||u.pathname.match(/\/d\/([^/]+)/)?.[1]||"";return /^[A-Za-z0-9_-]{15,100}$/.test(id)?id:"";}catch{return "";}
}
export const driveVisualUrl=id=>"https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w1200";
export function parseGalleryOrder(raw){
 if(!raw)return [];try{const a=JSON.parse(raw);if(!Array.isArray(a)||a.length>200||a.some(v=>typeof v!=="string"||!visualDriveId(v))||new Set(a.map(visualDriveId)).size!==a.length)return [];return a.map(v=>driveVisualUrl(visualDriveId(v)));}catch{return []}
}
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
 const writes=[],expectedRows=[],oldGallery=parseGalleryOrder(p.galleryOrder),newGallery=ids.map(driveVisualUrl),galleryRaw=JSON.stringify(newGallery);
 if(currentCoverId!==coverId){writes.push({range:"MAIN!J"+p.row,values:[[driveVisualUrl(coverId)]]},{range:"Product_Input!J"+pi.row,values:[[driveVisualUrl(coverId)]]});}
 if(JSON.stringify(oldGallery)!==galleryRaw&&body.galleryChanged===true)writes.push({range:"MAIN!AF"+p.row,values:[[galleryRaw]]});
 if(currentCoverId!==coverId&&body.galleryChanged!==true)fail("更换主图需要同步确认相册顺序");
 const seen=new Set();
 for(const edit of body.skuEdits){const s=catalog.skus.find(r=>r.id===edit?.id);if(!s||seen.has(s.id)||s.parent!==id||!isCurrent(s,catalog.products,catalog.skus)||s.image!==edit.expected)fail("所选 SKU 已变化或不是当前款式");seen.add(s.id);
  const imageId=visualDriveId(edit.image);if(!imageId||!allowed.has(imageId))fail("SKU 只能选择该商品已有照片");if(imageId===visualDriveId(s.image))continue;
  const value=driveVisualUrl(imageId);writes.push({range:"SKU!S"+s.row,values:[[value]]});expectedRows.push({id:s.id,row:s.row,old:s.image,value});
 }
 return {id,p,pi,writes,expectedRows,coverChanged:currentCoverId!==coverId,cover:driveVisualUrl(coverId),galleryRaw:writes.some(w=>w.range==="MAIN!AF"+p.row)?galleryRaw:p.galleryOrder};
}
