// Owner image workspace. All pixel editing and previews happen locally.
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const mimeTypes=["image/jpeg","image/png","image/webp"],MAX_LOAD=32*1024*1024,MAX_RESULT=12*1024*1024,MAX_BATCH=12;
const bytes=n=>Number.isFinite(n)?n>=1048576?(n/1048576).toFixed(2)+" MB":Math.round(n/1024)+" KB":"—";
const driveLink=id=>"https://drive.google.com/file/d/"+encodeURIComponent(id)+"/view";
const thumb=(id,version="")=>"https://drive.google.com/thumbnail?id="+encodeURIComponent(id)+"&sz=w360"+(version?"&rjnv="+encodeURIComponent(version):"");
async function response(r){if(!r.ok){let msg;try{msg=(await r.json()).error}catch{}throw Error(msg||"请求失败（"+r.status+"）")}return r;}
async function json(url,options){return (await response(await fetch(url,{cache:"no-store",credentials:"same-origin",...options}))).json();}
function api(product,file="",mode="list",extra={}){return "/api/admin/image-studio?"+new URLSearchParams({product,file,mode,...extra});}
const cn=(w,h)=>w+" × "+h+" px";
function canvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c;}
function newCanvasFrom(source,w=source.width,h=source.height){const c=canvas(w,h);c.getContext("2d").drawImage(source,0,0,w,h);return c;}
function canvasBlob(c,mime,quality){if(mime==="image/jpeg"){const white=canvas(c.width,c.height),ctx=white.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,white.width,white.height);ctx.drawImage(c,0,0);c=white;}return new Promise((resolve,reject)=>c.toBlob(b=>b&&b.type===mime&&b.size<=MAX_RESULT?resolve(b):reject(Error("当前格式无法导出，或文件超过12MB，请缩小尺寸/降低质量")),mime,quality));}
export function resizedDimensions(w,h,max){if(![w,h,max].every(Number.isFinite)||w<1||h<1||max<1)throw Error("尺寸无效");const scale=Math.min(1,max/Math.max(w,h));return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))];}
export function cropRect(w,h,rect){const x=Math.max(0,Math.min(w-1,Math.floor(rect.x*w))),y=Math.max(0,Math.min(h-1,Math.floor(rect.y*h))),right=Math.min(w,Math.max(x+1,Math.ceil((rect.x+rect.w)*w))),bottom=Math.min(h,Math.max(y+1,Math.ceil((rect.y+rect.h)*h)));return {x,y,w:right-x,h:bottom-y};}
async function decode(blob){
 if(blob.size>MAX_LOAD||!mimeTypes.includes(blob.type))throw Error("仅支持 JPG/PNG/WebP，文件上限32MB");
 const link=URL.createObjectURL(blob),im=new Image();try{im.src=link;await im.decode();if(!im.naturalWidth||!im.naturalHeight||im.naturalWidth*im.naturalHeight>50000000)throw Error("图片像素过多，请先缩小");return newCanvasFrom(im,im.naturalWidth,im.naturalHeight);}finally{URL.revokeObjectURL(link);}
}
function resize(c,max){const [w,h]=resizedDimensions(c.width,c.height,max);return w===c.width&&h===c.height?c:newCanvasFrom(c,w,h);}
function rotate(c,d){const out=canvas(c.height,c.width),ctx=out.getContext("2d");ctx.translate(out.width/2,out.height/2);ctx.rotate(d*Math.PI/180);ctx.drawImage(c,-c.width/2,-c.height/2);return out;}
function crop(c,r){const q=cropRect(c.width,c.height,r),out=canvas(q.w,q.h);out.getContext("2d").drawImage(c,q.x,q.y,q.w,q.h,0,0,q.w,q.h);return out;}
// Local repair: blend neighboring edge colors into the selected rectangle.
// Effective for small text/marks on flat backgrounds; not AI reconstruction.
function repair(c,r){
 const q=cropRect(c.width,c.height,r);if(q.w*q.h>c.width*c.height*.12||q.w<2||q.h<2)throw Error("请圈选较小的局部（水印区域不超过12%）");
 const ctx=c.getContext("2d",{willReadFrequently:true}),image=ctx.getImageData(0,0,c.width,c.height),d=image.data,W=c.width,H=c.height;
 const x0=q.x,y0=q.y,x1=q.x+q.w-1,y1=q.y+q.h-1;
 if(x0===0&&x1===W-1||y0===0&&y1===H-1)throw Error("至少保留一侧原图，用于局部修补");
 const sample=(x,y,k)=>d[(Math.max(0,Math.min(H-1,y))*W+Math.max(0,Math.min(W-1,x)))*4+k];
 const patch=ctx.createImageData(q.w,q.h);
 for(let y=0;y<q.h;y++)for(let x=0;x<q.w;x++){
  const tx=(x+.5)/q.w,ty=(y+.5)/q.h,l=x0>0,rgt=x1<W-1,t=y0>0,b=y1<H-1;
  for(let k=0;k<4;k++){
   let sum=0,weight=0;
   if(l){const f=(1-tx)/q.w;sum+=sample(x0-1,y0+y,k)*f;weight+=f}
   if(rgt){const f=tx/q.w;sum+=sample(x1+1,y0+y,k)*f;weight+=f}
   if(t){const f=(1-ty)/q.h;sum+=sample(x0+x,y0-1,k)*f;weight+=f}
   if(b){const f=ty/q.h;sum+=sample(x0+x,y1+1,k)*f;weight+=f}
   patch.data[(y*q.w+x)*4+k]=Math.round(sum/weight);
  }
 }
 ctx.putImageData(patch,q.x,q.y);return c;
}
function saveBlob(blob,name){const u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000);}
function extension(mime){return ({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"})[mime]||"png";}
const style=String.raw`
#rjnImageStudio{--is-line:#ded2e8;--is-ink:#58436e;min-width:0;color:var(--is-ink);font-size:13px}
#rjnImageStudio .is-box{padding:12px;margin:0 0 10px;border:1px solid var(--is-line);background:#fffdfd;border-radius:9px;min-width:0}
#rjnImageStudio .is-bar{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:6px 0;min-width:0}
#rjnImageStudio .is-bar>label{display:inline-flex;align-items:center;gap:5px;font-size:12px;flex:0 1 auto;min-width:0}
#rjnImageStudio button,#rjnImageStudio select,#rjnImageStudio input:not([type=checkbox]):not([type=file]){height:auto;min-height:30px;padding:5px 8px;font-size:12px;line-height:1.3;box-sizing:border-box;max-width:100%;width:auto}
#rjnImageStudio input[type=number]{width:88px!important}#rjnImageStudio input[type=checkbox]{width:16px;height:16px;margin:0;accent-color:#70558e}
#rjnImageStudio #isSearch{width:clamp(140px,26vw,290px);min-width:100px}
#rjnImageStudio #isProduct{flex:1 1 240px;max-width:520px;min-width:0}
#rjnImageStudio h3{font:650 14px/1.3 system-ui;margin:0 0 7px;letter-spacing:0}
#rjnImageStudio .is-status{font-size:12px;line-height:1.45;margin:5px 0;overflow-wrap:anywhere}
#rjnImageStudio .is-warning{color:#9b3a3a}#rjnImageStudio .is-note{color:#745e85}
#rjnImageStudio .is-workspace{display:grid;grid-template-columns:minmax(260px,1fr) minmax(310px,1.1fr);align-items:start;gap:10px;min-width:0}
#rjnImageStudio .is-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:7px;max-height:62vh;overflow:auto;align-content:start}
#rjnImageStudio .is-photo{position:relative;min-width:0;padding:5px;border:1px solid var(--is-line);border-radius:7px;background:#faf7fc;text-align:left;display:grid;gap:4px}
#rjnImageStudio .is-photo[data-current=true]{outline:2px solid #977ab2;outline-offset:-1px}
#rjnImageStudio .is-photo-view{border:none;padding:0!important;background:transparent!important;display:block;width:100%!important;cursor:pointer}
#rjnImageStudio .is-photo-view img{width:100%;height:100px;object-fit:contain;display:block;background:#fff;border-radius:3px}
#rjnImageStudio .is-photo small{font-size:10px;line-height:1.3;overflow-wrap:anywhere}
#rjnImageStudio .is-photo .is-check{position:absolute;top:7px;left:7px;background:#fff;border:1px solid var(--is-line);padding:3px;border-radius:4px}
#rjnImageStudio .is-chip{display:inline-block;border:1px solid var(--is-line);border-radius:4px;padding:2px 4px;font-size:10px;line-height:1.2}
#rjnImageStudio .is-preview{min-height:120px;display:grid;place-items:center;background:repeating-conic-gradient(#f3f1f5 0 25%,#fff 0 50%) 50%/16px 16px;border:1px solid var(--is-line);border-radius:7px;overflow:hidden;padding:5px;min-width:0}
#rjnImageStudio .is-canvas-wrap{position:relative;max-width:100%;display:inline-flex;align-items:center;justify-content:center;min-width:0}
#rjnImageStudio #isCanvas{display:block;max-width:100%;max-height:47vh;width:auto;height:auto;object-fit:contain;touch-action:pan-y;box-shadow:0 1px 5px #8a779333}
#rjnImageStudio #isCanvas[data-marking=true]{touch-action:none;cursor:crosshair}
#rjnImageStudio #isSelection{position:absolute;pointer-events:none;border:1px solid #a34d70;box-shadow:0 0 0 9999px #75516b20}
#rjnImageStudio .is-preview-receipt{display:flex;justify-content:space-between;align-items:center;gap:8px;white-space:normal;flex-wrap:wrap;margin:5px 0}
#rjnImageStudio details{border-top:1px solid var(--is-line);padding:8px 0;margin:6px 0}#rjnImageStudio summary{cursor:pointer;font-weight:600}
#rjnImageStudio .is-batch-preview{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px;max-height:40vh;overflow:auto}
#rjnImageStudio .is-batch-preview img{width:100%;height:92px;object-fit:contain;background:white}
#rjnImageStudio .is-fit-example{display:flex;align-items:center;gap:6px;min-width:0}
#rjnImageStudio .is-fit-example img{width:96px;height:72px;background:#f1edf5;object-fit:contain;border:1px solid var(--is-line);border-radius:5px}
#rjnImageStudio .is-fit-example img[data-fit=cover]{object-fit:cover}
#rjnImageStudio .is-right{min-width:0}#rjnImageStudio .is-right .is-bar input[type=file]{max-width:210px}
#rjnImageStudio .is-right a{color:var(--is-ink);overflow-wrap:anywhere}
#rjnImageStudio button:disabled{opacity:.45;cursor:default}#rjnImageStudio [hidden]{display:none!important}
@media(max-width:900px){#rjnImageStudio .is-workspace{grid-template-columns:1fr}#rjnImageStudio .is-photos{max-height:300px;grid-template-columns:repeat(auto-fill,minmax(92px,1fr))}#rjnImageStudio .is-photo-view img{height:78px}#rjnImageStudio #isCanvas{max-height:50vh}}
@media(max-width:520px){#rjnImageStudio button,#rjnImageStudio select,#rjnImageStudio input:not([type=checkbox]):not([type=file]){min-height:38px}#rjnImageStudio .is-box{padding:8px}#rjnImageStudio #isSearch{width:100%}#rjnImageStudio #isProduct{flex-basis:100%}}
`;
export function mountImageStudio(root){
 root.id="rjnImageStudio";root.innerHTML='<style>'+style+'</style><section class="is-box"><div class="is-bar"><strong>商品图片</strong><input id="isSearch" type="search" placeholder="搜索商品、编号、SKU"><select id="isProduct" aria-label="选择商品"><option value="">读取商品…</option></select><button id="isRefresh">刷新</button><span id="isCatalogCount" class="is-note"></span></div><p id="isStatus" class="is-status" role="status">读取实际商品目录…</p></section><section id="isWorkspace" hidden><div class="is-box"><div class="is-bar"><strong id="isProductTitle"></strong><a id="isCustomer" target="_blank" rel="noopener">顾客页面 ↗</a><span id="isOrderState" class="is-note"></span></div><div class="is-bar"><button id="isCover">设为主图</button><button id="isUp" aria-label="提前一张">↑ 提前</button><button id="isDown" aria-label="推后一张">↓ 推后</button><label>显示方式<select id="isFit"><option value="contain">完整比例（默认）</option><option value="cover">铺满容器（裁掉边缘）</option></select></label><button class="primary" id="isSaveOrder">保存主图 / 顺序 / 显示</button><button id="isUndoOrder">撤销顺序</button></div><div class="is-bar"><label>仅此款式图 <select id="isSku"><option value="">选择 SKU</option></select></label><button id="isBindSku">把当前图设为该 SKU 图</button><span id="isSkuState" class="is-note"></span></div><small class="is-warning">显示方式只改变商城布局，不会裁掉原图；物理裁剪、替换需在编辑区确认覆盖。</small></div><div class="is-workspace"><div class="is-box"><h3>该商品图片与款式对应</h3><div class="is-bar"><button id="isSelectAll">全选本商品</button><button id="isSelectNone">清空</button><span id="isSelectionCount"></span></div><div id="isPhotos" class="is-photos"></div><details><summary>批量编辑选中的照片</summary><div class="is-bar"><label>最长边 px<input id="isBatchEdge" type="number" min="200" max="6000" value="1600"></label><label>质量 %<input id="isBatchQuality" type="number" min="35" max="100" value="90"></label><label>变换<select id="isBatchTransform"><option value="resize">等比例缩小/压缩</option><option value="cw">统一顺时针90°</option><option value="ccw">统一逆时针90°</option><option value="square">居中正方形裁切</option></select></label><button id="isBatchPreview" class="primary">生成批量预览</button></div><p class="is-note">每批最多12张。逐图核对后才覆盖，款式裁切坐标关联的图仅允许等比例缩小。局部水印修补逐图选择。</p><div id="isBatchResults" class="is-batch-preview"></div><div class="is-bar"><button id="isSaveBatch" class="primary">覆盖选中且有预览的照片</button><button id="isDropBatch">清除所选本地草稿</button></div></details></div><div class="is-box is-right"><h3 id="isPhotoTitle">选择照片开始编辑</h3><p id="isPhotoMeta" class="is-status">预览仅在本机，尚未修改网盘。</p><div class="is-preview"><div class="is-canvas-wrap"><canvas id="isCanvas" width="1" height="1"></canvas><div id="isSelection" hidden></div></div></div><div class="is-preview-receipt"><span id="isCanvasInfo">尚未读取原图</span><div class="is-fit-example"><small>商城显示示意</small><img id="isFitSample" alt="显示方式" hidden></div></div><div class="is-bar"><button id="isCrop">圈选裁剪</button><button id="isRepair">圈选去水印</button><button id="isCW">右转90°</button><button id="isCCW">左转90°</button><button id="isReset">恢复本地原图</button></div><div class="is-bar" id="isMarkActions" hidden><button id="isApplyMark" class="primary">应用选区</button><button id="isCancelMark">取消选区</button><span id="isMarkHint"></span></div><div class="is-bar"><label>最长边 px<input id="isEdge" type="number" min="200" max="6000" value="1600"></label><label>质量 %<input id="isQuality" type="number" min="35" max="100" value="90"></label><button id="isResize">缩小 / 压缩</button></div><details><summary>替换原图、版本恢复及权限</summary><div class="is-bar"><label>选择本地替换图<input id="isReplace" type="file" accept="image/jpeg,image/png,image/webp"></label></div><div class="is-bar"><button id="isRevisions">读取以前的版本</button><select id="isRevision" aria-label="以前的版本"><option value="">尚未读取</option></select><button id="isRestore">恢复选定版本</button><a id="isDrive" target="_blank" rel="noopener">打开网盘原文件 ↗</a></div><p class="is-note">覆盖保持原 Drive 文件 ID 与链接，先保留可恢复的原版本。局部修补为近似色彩填充，复杂水印请检查结果。只处理已有商品图且有授权的文件。</p><p class="is-note" id="isPermInfo"></p></details><div class="is-bar"><button id="isSave" class="primary">确认覆盖网盘原图</button><button id="isDownload">下载本地预览</button><button id="isDiscard">舍弃本地图稿</button></div><p id="isEditStatus" class="is-status" role="status"></p></div></div></section>';
 // No global rerender on edits. Each region updates independently, and product
 // search/selection & live preview remain stable while reading or saving.
 const $=id=>root.querySelector("#"+id),P=$("isPhotos"),cv=$("isCanvas"),overlay=$("isSelection");
 let catalog=[],listing=null,active="",selected=new Set(),drafts=new Map(),urls=new Map(),skuEdits=new Map(),orderDirty=false,origin=null,meta=null,work=null,mark="",rect=null,start=null,token=0,busy=false,loading=false,sampleURL="";
 const connected=()=>root.isConnected;
 const selectedPhoto=()=>listing?.photos.find(p=>p.id===active);
 const report=(s,error=false)=>{$("isStatus").textContent=s;$("isStatus").classList.toggle("is-warning",error);};
 const editStatus=(s,error=false)=>{$("isEditStatus").textContent=s;$("isEditStatus").classList.toggle("is-warning",error);};
 const saveDirty=()=>orderDirty||skuEdits.size||drafts.size;
 root.canLeave=()=>!busy&&(!saveDirty()||confirm("尚有未保存的图片修改，确定离开？"));
 function replaceURL(id,blob){if(urls.has(id))URL.revokeObjectURL(urls.get(id));urls.set(id,URL.createObjectURL(blob));}
 function clearDraft(id){drafts.delete(id);if(urls.has(id)){URL.revokeObjectURL(urls.get(id));urls.delete(id)}}
 function clearAll(){for(const id of drafts.keys())clearDraft(id);selected.clear();skuEdits.clear();orderDirty=false;}
 function setBusy(v){busy=v;controls();}
 function controls(){
  const p=selectedPhoto(),read=!!work&&!!meta&&!loading,lock=p?.geometryLocked===true,draft=drafts.get(active);
  for(const id of ["isCover","isUp","isDown","isBindSku","isSaveOrder","isUndoOrder","isSelectAll","isSelectNone","isBatchPreview","isSaveBatch","isDropBatch"])$(id).disabled=busy||!listing?.photos.length;
  $("isSaveOrder").disabled||=!orderDirty&&!skuEdits.size;$("isUndoOrder").disabled||=!orderDirty&&!skuEdits.size;
  $("isCover").disabled||=!p||listing.photos[0]?.id===active;
  $("isUp").disabled||=!p||listing.photos.findIndex(x=>x.id===active)<=0;
  $("isDown").disabled||=!p||listing.photos.findIndex(x=>x.id===active)>=listing.photos.length-1;
  $("isBindSku").disabled||=!p||!$("isSku").value;
  for(const id of ["isCrop","isCW","isCCW","isReplace"])$(id).disabled=busy||!read||lock;
  for(const id of ["isRepair","isResize","isReset","isRevisions"])$(id).disabled=busy||!read;
  $("isRestore").disabled=busy||!read||!meta?.editable||!!p?.otherProducts.length||!$("isRevision").value;
  $("isSave").disabled=busy||!draft||!draft.meta.editable||!!p?.otherProducts.length;
  $("isDownload").disabled=busy||!draft;$("isDiscard").disabled=busy||!draft;
  $("isSaveBatch").disabled||=![...selected].some(id=>drafts.get(id)?.meta.editable&&!listing.photos.find(x=>x.id===id)?.otherProducts.length);
  $("isBatchPreview").disabled||=!selected.size;$("isDropBatch").disabled||=![...selected].some(id=>drafts.has(id));
  $("isProduct").disabled=busy;$("isRefresh").disabled=busy;$("isFit").disabled=busy||!listing?.photos.length;$("isSearch").disabled=busy;
  $("isApplyMark").disabled=busy||!rect;
  $("isOrderState").textContent=orderDirty||skuEdits.size?"有待保存的图片设置":"商品图片设置已同步";
  $("isSelectionCount").textContent="已选 "+selected.size+" 张 · 本地草稿 "+drafts.size+" 张";
 }
 function productOptions(){
  const q=$("isSearch").value.trim().toLowerCase(),old=$("isProduct").value;
  const products=catalog.filter(p=>!q||p.search.includes(q)||p.id===old);
  $("isProduct").innerHTML='<option value="">选择商品</option>'+products.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===old?'selected':'')+'>'+esc(p.id+" · "+p.name)+'</option>').join("");
  $("isCatalogCount").textContent=products.length+" / "+catalog.length+" 商品";
 }
 async function loadCatalog(){
  if(busy)return;setBusy(true);report("正在读取真实商品…");
  try{const d=await json("/api/admin/catalog"),skus=new Map();for(const s of d.skus||[]){if(!skus.has(s.parent))skus.set(s.parent,[]);skus.get(s.parent).push(s.id+" "+s.style+" "+s.spec)}
   catalog=(d.products||[]).map(p=>({id:p.id,name:p.name,search:[p.id,p.name,p.brand,p.displayNameEn,...(skus.get(p.id)||[])].join(" ").toLowerCase()}));if(!connected())return;productOptions();report("选择商品后，当前网盘图按真实主图及相册顺序显示。");
  }catch(e){report(e.message,true)}finally{setBusy(false)}
 }
 function cards(){
  const top=P.scrollTop;P.innerHTML=listing.photos.map((p,i)=>'<article class="is-photo" data-current="'+(p.id===active)+'"><label class="is-check" title="批量选择"><input type="checkbox" data-is-select="'+esc(p.id)+'" '+(selected.has(p.id)?"checked":"")+'></label><button type="button" class="is-photo-view" data-is-open="'+esc(p.id)+'"><img src="'+esc(urls.get(p.id)||thumb(p.id,p.version))+'" loading="lazy" referrerpolicy="no-referrer" alt="'+esc(p.label)+'"></button><small><span class="is-chip">'+(i===0?"主图":"第"+(i+1)+"张")+'</span> '+(drafts.has(p.id)?'<span class="is-chip">本地预览</span>':"")+(p.geometryLocked?'<span class="is-chip">款式坐标</span>':"")+'</small><small>'+esc(p.skuRefs.map(x=>x.id+" "+x.style).join(" / ")||p.label)+'</small></article>').join("");
  P.scrollTop=top;controls();
 }
 function batchResults(){
  $("isBatchResults").innerHTML=[...selected].map(id=>{const d=drafts.get(id),p=listing?.photos.find(x=>x.id===id);return d?'<div><img src="'+esc(urls.get(id))+'" alt=""><small>'+esc(p.label)+'<br>'+cn(d.width,d.height)+' · '+bytes(d.blob.size)+(d.meta.editable?"":" · 仅本地")+'</small></div>':""}).join("");controls();
 }
 function renderSku(){
  const prev=$("isSku").value;$("isSku").innerHTML='<option value="">选择 SKU</option>'+listing.skus.filter(s=>s.status!=="Hidden").map(s=>'<option value="'+esc(s.id)+'">'+esc(s.id+" · "+s.style+" · "+s.pack)+'</option>').join("");$("isSku").value=prev;skuState();
 }
 function skuState(){
  const s=listing?.skus.find(s=>s.id===$("isSku").value);
  $("isSkuState").textContent=s?(skuEdits.has(s.id)?"待保存：已选当前照片":"现有款式图 "+(s.image?"已关联":"尚无")):"";controls();
 }
 async function loadProduct(id,{preserve=false,open=true}={}){
  if(!id){listing=null;$("isWorkspace").hidden=true;return}
  if(!preserve){if(saveDirty()&&!confirm("该商品有未保存图片修改，确定放弃？")){$("isProduct").value=listing?.product.id||"";return}clearAll();active="";work=null;meta=null;origin=null;}
  const request=++token;setBusy(true);report("读取 "+id+" 的原始图片关系…");
  try{const d=await json(api(id));if(request!==token||!connected())return;listing=d;$("isWorkspace").hidden=false;$("isProductTitle").textContent=d.product.id+" · "+d.product.name;$("isCustomer").href="/wisteria?product="+encodeURIComponent(d.product.id);$("isFit").value=d.product.fit;renderSku();
   active=listing.photos.some(p=>p.id===active)?active:listing.photos[0]?.id||"";
   if(!active){$("isPhotoTitle").textContent="该商品暂时没有已关联的网盘图";work=null;meta=null;origin=null;}
   cards();batchResults();report(d.photos.length+" 张原始图 · "+d.skus.length+" 个现有 SKU");
  }catch(e){report(e.message,true);if(!preserve){listing=null;$("isWorkspace").hidden=true;}}
  finally{setBusy(false)}
  if(open&&active&&request===token)await openPhoto(active);
 }
 function preview(){
  if(!work){cv.width=cv.height=1;$("isCanvasInfo").textContent="原图未加载";$("isFitSample").hidden=true;return}
  cv.width=work.width;cv.height=work.height;cv.getContext("2d").drawImage(work,0,0);$("isCanvasInfo").textContent=cn(work.width,work.height)+(drafts.has(active)?" · 本地预览 "+bytes(drafts.get(active).blob.size):" · 当前原图");
  // Thumbnail in display-fit sample is local and never distorts the editor itself.
  if(sampleURL)URL.revokeObjectURL(sampleURL);sampleURL="";const small=resize(work,190);
  const sampleFor=active;small.toBlob(b=>{if(!b||!connected()||sampleFor!==active)return;if(sampleURL)URL.revokeObjectURL(sampleURL);sampleURL=URL.createObjectURL(b);$("isFitSample").src=sampleURL;$("isFitSample").dataset.fit=$("isFit").value;$("isFitSample").hidden=false;},"image/png");
 }
 async function getOriginal(productId,id){
  const m=await json(api(productId,id,"meta")),r=await response(await fetch(api(productId,id,"image"),{credentials:"same-origin",cache:"no-store"})),blob=await r.blob(),c=await decode(blob);return {m,blob,c};
 }
 async function openPhoto(id){
  if(busy||!listing?.photos.some(p=>p.id===id))return;active=id;loading=true;work=null;meta=null;origin=null;cancelMark();cards();const p=selectedPhoto(),request=++token,productId=listing.product.id;
  $("isPhotoTitle").textContent=p.label;$("isPhotoMeta").textContent="正在读取原图与编辑权限…";$("isDrive").href=driveLink(id);$("isRevision").innerHTML='<option value="">尚未读取</option>';preview();editStatus("");controls();
  try{const actual=await getOriginal(productId,id);if(!connected()||request!==token||active!==id)return;meta=actual.m;origin=actual.blob;
   const saved=drafts.get(id);if(saved&&saved.meta.version===meta.version){work=await decode(saved.blob);}else {if(saved)clearDraft(id);work=actual.c;}
   $("isPhotoTitle").textContent=meta.name||p.label;
   $("isPhotoMeta").textContent=cn(actual.c.width,actual.c.height)+" · "+bytes(meta.size)+(meta.editable?" · 网盘可编辑":" · 网盘只读")+(p.geometryLocked?" · 已有款式裁切坐标，禁止改变画幅":"")+(p.otherProducts.length?" · 与 "+p.otherProducts.join("、")+" 共用，禁覆盖":"");
   $("isPermInfo").textContent=meta.editable?"现有店铺连接具备网盘编辑权限。每次覆盖前保留旧版本。":"当前店铺连接尚无编辑权限。请在 Drive 将此商品图（或专用图片文件夹）共享为编辑者给 rita-studio-sheets@ritas-journaling-nook.iam.gserviceaccount.com；仍可下载本地预览。";
   preview();
  }catch(e){if(request===token){$("isPhotoMeta").textContent=e.message;$("isPermInfo").textContent="原图可能未共享或格式不支持，打开网盘原文件核对。";editStatus("暂不能编辑原图。",true)}}finally{if(request===token){loading=false;controls();cards();}}
 }
 async function draftCanvas(c,geometryChanged=false){
  if(!meta||!c||busy)return;
  try{const quality=Number($("isQuality").value)/100;if(!Number.isFinite(quality)||quality<.35||quality>1)throw Error("质量需35–100%");
   const id=active,m=meta,old=drafts.get(id);setBusy(true);
   const blob=await canvasBlob(c,m.mime,quality);if(active!==id||meta!==m)return;
   drafts.set(id,{blob,width:c.width,height:c.height,meta:m,geometryChanged:geometryChanged||old?.geometryChanged===true});
   replaceURL(id,blob);work=c;preview();cards();batchResults();editStatus("本地预览已生成；尚未覆盖网盘。");
  }catch(e){editStatus(e.message,true)}finally{setBusy(false)}
 }
 function cancelMark(){mark="";rect=null;start=null;overlay.hidden=true;cv.dataset.marking="false";$("isMarkActions").hidden=true;controls();}
 function beginMark(m){if(!work||busy)return;mark=m;rect=null;start=null;overlay.hidden=true;cv.dataset.marking="true";$("isMarkActions").hidden=false;$("isMarkHint").textContent=m==="crop"?"在图上拖出要保留的范围":"在图上圈选较小的水印区域（近似修补）";controls();}
 const point=e=>{const r=cv.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};};
 cv.onpointerdown=e=>{if(!mark||busy)return;e.preventDefault();start=point(e);rect=null;cv.setPointerCapture(e.pointerId);};
 cv.onpointermove=e=>{if(!start||!mark)return;const p=point(e);rect={x:Math.min(start.x,p.x),y:Math.min(start.y,p.y),w:Math.abs(start.x-p.x),h:Math.abs(start.y-p.y)};overlay.hidden=false;Object.assign(overlay.style,{left:rect.x*100+"%",top:rect.y*100+"%",width:rect.w*100+"%",height:rect.h*100+"%"});};
 cv.onpointerup=e=>{if(start){start=null;if(rect&&(rect.w<.01||rect.h<.01)){rect=null;overlay.hidden=true}controls();}};
 cv.onpointercancel=()=>{start=null;rect=null;overlay.hidden=true;controls();};
 $("isApplyMark").onclick=async()=>{if(!rect||!work)return;try{const mode=mark,c=mode==="crop"?crop(work,rect):repair(newCanvasFrom(work),rect);cancelMark();await draftCanvas(c,mode==="crop")}catch(e){editStatus(e.message,true)}};
 $("isCancelMark").onclick=cancelMark;$("isCrop").onclick=()=>beginMark("crop");$("isRepair").onclick=()=>beginMark("repair");
 $("isCW").onclick=()=>{cancelMark();void draftCanvas(rotate(work,90),true)};$("isCCW").onclick=()=>{cancelMark();void draftCanvas(rotate(work,-90),true)};
 $("isResize").onclick=()=>{try{const max=Number($("isEdge").value);if(!Number.isInteger(max)||max<200||max>6000)throw Error("最长边需200–6000 px");cancelMark();void draftCanvas(resize(work,max));}catch(e){editStatus(e.message,true)}};
 $("isReset").onclick=async()=>{if(!origin||busy)return;cancelMark();const id=active,old=origin;setBusy(true);try{const c=await decode(old);if(active!==id||origin!==old)return;clearDraft(id);work=c;preview();cards();batchResults();editStatus("已恢复网盘当前原图。");}catch(e){editStatus(e.message,true)}finally{setBusy(false)}};
 $("isDiscard").onclick=$("isReset").onclick;
 $("isReplace").onchange=async e=>{const file=e.target.files[0];e.target.value="";if(!file||!meta||busy||selectedPhoto()?.geometryLocked)return;const id=active,m=meta;try{cancelMark();setBusy(true);const c=await decode(file),max=Number($("isEdge").value);if(active!==id||meta!==m)return;setBusy(false);if(!Number.isInteger(max)||max<200||max>6000)throw Error("最长边需200–6000 px");await draftCanvas(resize(c,max),true)}catch(err){editStatus(err.message,true)}finally{setBusy(false)}};
 $("isDownload").onclick=()=>{const d=drafts.get(active);if(d)saveBlob(d.blob,(meta.name||"product").replace(/\.[^.]+$/,"")+"-edited."+extension(d.blob.type))};
 $("isSearch").oninput=productOptions;$("isProduct").onchange=()=>void loadProduct($("isProduct").value);
 $("isRefresh").onclick=async()=>{if(saveDirty()&&!confirm("刷新会舍弃未保存草稿，继续？"))return;const id=listing?.product.id;clearAll();await loadCatalog();if(id)await loadProduct(id)};
 $("isFit").onchange=()=>{orderDirty=true;$("isFitSample").dataset.fit=$("isFit").value;controls();};
 P.onclick=e=>{const b=e.target.closest("[data-is-open]");if(b)void openPhoto(b.dataset.isOpen)};
 P.onchange=e=>{const b=e.target.closest("[data-is-select]");if(!b)return;if(b.checked)selected.add(b.dataset.isSelect);else selected.delete(b.dataset.isSelect);batchResults();};
 $("isSelectAll").onclick=()=>{selected=new Set(listing.photos.map(x=>x.id));cards();batchResults();};
 $("isSelectNone").onclick=()=>{selected.clear();cards();batchResults();};
 function move(to){const index=listing.photos.findIndex(p=>p.id===active);if(index<0||to<0||to>=listing.photos.length||index===to)return;listing.photos.splice(to,0,...listing.photos.splice(index,1));orderDirty=true;cards();}
 $("isCover").onclick=()=>move(0);$("isUp").onclick=()=>move(listing.photos.findIndex(p=>p.id===active)-1);$("isDown").onclick=()=>move(listing.photos.findIndex(p=>p.id===active)+1);
 $("isSku").onchange=skuState;$("isBindSku").onclick=()=>{const s=listing.skus.find(s=>s.id===$("isSku").value),p=selectedPhoto();if(s&&p){skuEdits.set(s.id,{id:s.id,expected:s.image,image:p.url});skuState();}};
 $("isUndoOrder").onclick=async()=>{skuEdits.clear();orderDirty=false;await loadProduct(listing.product.id,{preserve:true});};
 $("isSaveOrder").onclick=async()=>{if(busy||!listing?.photos.length)return;setBusy(true);try{const d=await json("/api/admin/catalog",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"visual_save",confirmed:true,id:listing.product.id,expected:listing.product.expected,gallery:listing.photos.map(p=>p.url),cover:listing.photos[0].url,galleryChanged:orderDirty,fit:$("isFit").value,skuEdits:[...skuEdits.values()]})});if(!d.ok)throw Error("图片设置保存未确认");skuEdits.clear();orderDirty=false;const id=listing.product.id;setBusy(false);await loadProduct(id,{preserve:true,open:false});report("已保存并核对主图、顺序、款式图及显示方式。");}catch(e){report(e.message,true)}finally{setBusy(false)}};
 $("isBatchPreview").onclick=async()=>{
  if(busy||!selected.size)return;if(selected.size>MAX_BATCH){report("每批最多"+MAX_BATCH+" 张，请减少选择。",true);return}
  if([...selected].some(id=>drafts.has(id))&&!confirm("本次批量预览会替换所选照片已有的本地草稿，继续？"))return;
  const max=Number($("isBatchEdge").value),q=Number($("isBatchQuality").value)/100,tr=$("isBatchTransform").value;
  if(!Number.isInteger(max)||max<200||max>6000||!Number.isFinite(q)||q<.35||q>1){report("请核对尺寸与质量。",true);return}
  const id=listing.product.id,ids=[...selected],errors=[];setBusy(true);let success=0;
  try{for(const file of ids){const p=listing.photos.find(p=>p.id===file);if(!p)continue;try{
    if(p.geometryLocked&&tr!=="resize")throw Error("款式裁切图只能等比例缩小");
    report("正在生成 "+(success+errors.length+1)+" / "+ids.length+" 张本地预览…");
    const a=await getOriginal(id,file);let c=a.c;
    if(tr==="cw")c=rotate(c,90);else if(tr==="ccw")c=rotate(c,-90);else if(tr==="square"){const size=Math.min(c.width,c.height);c=crop(c,{x:(c.width-size)/2/c.width,y:(c.height-size)/2/c.height,w:size/c.width,h:size/c.height});}
    c=resize(c,max);const blob=await canvasBlob(c,a.m.mime,q);
    drafts.set(file,{blob,width:c.width,height:c.height,meta:a.m,geometryChanged:tr!=="resize"});replaceURL(file,blob);success++;
   }catch(e){errors.push((p.label||file)+": "+e.message);}}cards();batchResults();report("生成 "+success+" 张本地预览，未覆盖网盘"+(errors.length?"；"+errors.join("；"):""),errors.length>0);
  }finally{setBusy(false)}if(ids.includes(active))await openPhoto(active);
 };
 $("isDropBatch").onclick=async()=>{for(const id of selected)clearDraft(id);cards();batchResults();if(active)await openPhoto(active);};
 async function overwrite(ids){
  if(busy||!ids.length)return;if(orderDirty||skuEdits.size){report("请先保存或撤销主图 / 顺序 / 款式图设置，避免冲突。",true);return}
  if(ids.length>MAX_BATCH){report("每批最多"+MAX_BATCH+" 张，请减少选择。",true);return}
  if(!confirm("将覆盖 "+ids.length+" 张现有网盘图片（原文件ID不变，先保留可恢复旧版本）。确认继续？"))return;
  const pid=listing.product.id,errors=[];let success=0;setBusy(true);
  try{for(const id of ids){const d=drafts.get(id);if(!d)continue;try{
   const r=await json(api(pid,id,"replace"),{method:"PUT",headers:{"Content-Type":d.blob.type,"X-RJN-Confirmed":"yes","X-RJN-Revision":d.meta.revision,"X-RJN-Version":d.meta.version,"X-RJN-Geometry":d.geometryChanged?"changed":"preserve"},body:d.blob});
   if(!r.ok)throw Error("覆盖未确认");clearDraft(id);success++;if(r.warning)errors.push(r.warning);
   }catch(e){errors.push((d.meta.name||id)+"："+e.message);}}
   setBusy(false);await loadProduct(pid,{preserve:true,open:true});report("已覆盖 "+success+" / "+ids.length+" 张，旧版本已保留。"+(errors.length?" "+errors.join("；"):""),errors.length>0);
  }finally{setBusy(false)}
 }
 $("isSave").onclick=()=>void overwrite([active]);$("isSaveBatch").onclick=()=>void overwrite([...selected].filter(id=>drafts.get(id)?.meta.editable&&listing.photos.find(x=>x.id===id)?.otherProducts.length===0));
 $("isRevisions").onclick=async()=>{if(!meta||busy)return;try{const d=await json(api(listing.product.id,active,"revisions"));$("isRevision").innerHTML='<option value="">选择旧版本</option>'+d.revisions.map(r=>'<option value="'+esc(r.id)+'">'+esc(new Date(r.time).toLocaleString()+" · "+bytes(r.size))+'</option>').join("");editStatus(d.revisions.length?"请选择已保留的旧版本。":"暂无已保留旧版本。");controls()}catch(e){editStatus(e.message,true)}};
 $("isRevision").onchange=controls;
 $("isRestore").onclick=async()=>{if(!meta||busy||!$("isRevision").value||!confirm("确认恢复该旧版本？当前版本也将先保留。"))return;const id=active,pid=listing.product.id,m=meta,revision=$("isRevision").value;setBusy(true);try{
  const r=await json(api(pid,id,"restore",{revision}),{method:"PUT",headers:{"X-RJN-Confirmed":"yes","X-RJN-Revision":m.revision,"X-RJN-Version":m.version}});
  if(!r.ok)throw Error("恢复未确认");clearDraft(id);setBusy(false);await loadProduct(pid,{preserve:true});editStatus("已恢复旧版本，当前版本同样已保留。"+(r.warning||""));
 }catch(e){editStatus(e.message,true)}finally{setBusy(false)}};
 controls();void loadCatalog();
}
