// Owner-only file editing. Allowlisted by the current product's Sheet mappings;
// no arbitrary URLs, no credential disclosure, no permissions or ownership changes.
import {visualDriveId,visualSources,parseGalleryConfig,driveVisualUrl} from "./visual-media.js";
const MAX_IN=32*1024*1024,MAX_OUT=12*1024*1024,MAX_EDGE=6000;
const DRIVE="https://www.googleapis.com/drive/v3/files/",UPLOAD="https://www.googleapis.com/upload/drive/v3/files/",TOKEN="https://oauth2.googleapis.com/token";
const MIME=new Set(["image/jpeg","image/png","image/webp"]);
const allowedId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{15,100}$/.test(v);
const revId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,150}$/.test(v);
const out=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const fail=(status,msg)=>{throw Object.assign(new Error(msg),{status})};
const clean=v=>String(v??"");
const b64=a=>btoa(String.fromCharCode(...a)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const enc=v=>b64(new TextEncoder().encode(JSON.stringify(v)));
let tokenCache=null;
async function driveToken(env,fetcher){
 let a;try{a=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON||"{}")}catch{fail(503,"Google Drive 连接配置无效")}
 if(!a.client_email||!a.private_key)fail(503,"Google Drive 连接未配置");
 if(tokenCache?.email===a.client_email&&tokenCache.until>Date.now())return tokenCache.token;
 const now=Math.floor(Date.now()/1000),input=enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:a.client_email,scope:"https://www.googleapis.com/auth/drive",aud:TOKEN,iat:now,exp:now+3600});
 const pem=a.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(input));
 const r=await fetcher(TOKEN,{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:input+"."+b64(new Uint8Array(signature))})});
 if(!r.ok)fail(502,"Google Drive 连接授权失败");
 const d=await r.json();if(!d.access_token)fail(502,"Google Drive 连接授权失败");
 tokenCache={email:a.client_email,token:d.access_token,until:Date.now()+Math.max(0,Number(d.expires_in||3600)-120)*1000};return d.access_token;
}
// Crop-sensitive source charts have verified physical coordinates in the legacy
// presentation layer. Resizing/retouching without reframing preserves those coordinates.
const CROP_LOCK=new Set(["1FR9QgC1sYg3VUk6jcu1JWxJZJzuvzn5e","1zhWstX70Y0JhVjntAgt1CjK2BP4s00ad","1WhBcNMFDPilG0-FmyTNNvxmpbNKcJJke","19P4GAWe4qIU0J-VyOg1Rp12i7WEozFJd","1NGbWQLHCmu2WOOZdd1pKrPr1xWEu3-TW","1IujplOGp_YYia-7WYbkC2ibq73RM_F2i","1swmo0OGOp27XS91ZMGhFwkfCV68O3guG","1KYM-BseobDC21FBVih4SyRtf6BXf5ReR","1R86s2WdFbLZKBrxVjFD0TTH6Hbz3x_pW","1CnjKeBdUp9UEf5Ioi9SC0LYliW-FfZUO","1zmsRdB3gCHh-AvJ5cYHVnDM-1vqrXT-u","1v2WQlmmhPWasNQQI-DUHbVzFNcj5lNZa","1kTq6cq8eD_9L7VoAHzruEjCKj4SyxM4E"]);
export function sourceList(snap,productId){
 const p=snap.catalog.products.find(p=>p.id===productId);if(!p)fail(404,"未找到该商品");
 const cfg=parseGalleryConfig(p.galleryOrder),src=visualSources(p,snap.catalog.skus,snap.links);
 const ordered=[visualDriveId(p.image),...cfg.images.map(visualDriveId),...src].filter(Boolean);
 const productSkus=snap.catalog.skus.filter(x=>x.parent===p.id);
 const otherByFile=new Map();for(const other of snap.catalog.products){if(other.id===p.id)continue;for(const file of visualSources(other,snap.catalog.skus,snap.links)){if(!src.has(file))continue;if(!otherByFile.has(file))otherByFile.set(file,new Set());otherByFile.get(file).add(other.id);}}
 const photos=[...new Set(ordered)].slice(0,200).map(id=>{
  const skus=productSkus.filter(s=>visualDriveId(s.image)===id).map(s=>({id:s.id,style:s.style,pack:s.pack,status:s.status}));
  const other=otherByFile.get(id)||new Set();
  const path=snap.links.find(r=>r[0]===p.id&&visualDriveId(r[3])===id);
  const lock=CROP_LOCK.has(id)||snap.catalog.skus.some(s=>visualDriveId(s.image)===id&&/#rjncrop=/.test(s.image));
  return {id,url:driveVisualUrl(id),label:clean(path?.[1]||path?.[2]||"商品图片"),skuRefs:skus,otherProducts:[...other],geometryLocked:lock,version:cfg.versions[id]||""};
 });
 return {product:{id:p.id,name:p.name,cover:visualDriveId(p.image),fit:cfg.fit,expected:{image:p.image,galleryOrder:p.galleryOrder,lastEditedAt:p.lastEditedAt}},photos,skus:productSkus.map(x=>({id:x.id,style:x.style,pack:x.pack,image:x.image,status:x.status}))};
}
function validRaster(bytes){
 const b=new Uint8Array(bytes),v=new DataView(b.buffer,b.byteOffset,b.byteLength),u16=i=>v.getUint16(i,true),u24=i=>b[i]+256*b[i+1]+65536*b[i+2],u32=i=>v.getUint32(i,false);
 if(b.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n)&&String.fromCharCode(...b.slice(12,16))==="IHDR")return {mime:"image/png",width:u32(16),height:u32(20)};
 if(b.length>=3&&b[0]===255&&b[1]===216){
  let i=2;while(i+4<b.length){if(b[i++]!==255)return null;while(b[i]===255)i++;const mark=b[i++];if(mark===0xda||mark===0xd9)break;if(mark===1||(mark>=208&&mark<=215))continue;const n=v.getUint16(i,false);if(n<2||i+n>b.length)return null;if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(mark)&&n>=7)return {mime:"image/jpeg",width:v.getUint16(i+5,false),height:v.getUint16(i+3,false)};i+=n;}
 }
 if(b.length>=30&&String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP"){
  const tag=String.fromCharCode(...b.slice(12,16));
  if(tag==="VP8X")return {mime:"image/webp",width:1+u24(24),height:1+u24(27)};
  if(tag==="VP8 "&&b[23]===157&&b[24]===1&&b[25]===42)return {mime:"image/webp",width:u16(26)&16383,height:u16(28)&16383};
  if(tag==="VP8L"&&b[20]===47){const bits=v.getUint32(21,true);return {mime:"image/webp",width:1+(bits&16383),height:1+((bits>>>14)&16383)};}
 }
 return null;
}
export const rasterInfo=validRaster;
async function boundedBytes(stream,limit,expected=0){
 if(expected>limit||!stream){await stream?.cancel();fail(413,"图片文件过大或没有内容")}
 const reader=stream.getReader(),chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();fail(413,"文件超过大小上限")}chunks.push(value);}}finally{reader.releaseLock();}
 if(!total)fail(400,"图片为空");
 const bytes=new Uint8Array(total);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length}return bytes;
}
const fieldList="id,name,mimeType,size,version,headRevisionId,md5Checksum,trashed,imageMediaMetadata(width,height),capabilities(canEdit,canModifyContent,canDownload,canReadRevisions)";
async function drive(fileId,env,deps){
 const fetcher=deps.fetcher||fetch,token=await (deps.tokenProvider||driveToken)(env,fetcher);
 const request=(url,opts={})=>fetcher(url,{...opts,redirect:"error",headers:{Authorization:"Bearer "+token,...opts.headers}});
 const base=DRIVE+encodeURIComponent(fileId),params="?supportsAllDrives=true";
 async function metadata(){
  const r=await request(base+params+"&fields="+encodeURIComponent(fieldList));
  if(!r.ok){await r.body?.cancel();fail(r.status===403||r.status===404?403:502,"无法读取网盘原图（可能尚未共享给店铺连接）。")}
  const d=await r.json();if(d.id!==fileId||d.trashed||!MIME.has(d.mimeType)||!revId(d.headRevisionId)||!d.version)fail(409,"仅支持 JPG、PNG、WebP 普通图片；动画或没有版本的文件不可覆盖");
  return {...d,etag:r.headers.get("ETag")||""};
 }
 function summary(m){return {id:m.id,name:m.name,mime:m.mimeType,size:Number(m.size),version:String(m.version),revision:m.headRevisionId,width:m.imageMediaMetadata?.width||null,height:m.imageMediaMetadata?.height||null,editable:m.capabilities?.canEdit===true&&m.capabilities?.canModifyContent===true,downloadable:m.capabilities?.canDownload===true,canReadRevisions:m.capabilities?.canReadRevisions===true};}
 async function media(revision){
  const url=revision?base+"/revisions/"+encodeURIComponent(revision)+"?alt=media":base+params+"&alt=media";
  const r=await request(url);if(!r.ok){await r.body?.cancel();fail(403,"无法下载原图或旧版本；请核对网盘权限")}
  const bytes=await boundedBytes(r.body,MAX_IN,Number(r.headers.get("Content-Length")||0)),details=validRaster(bytes);
  if(!details||!MIME.has(details.mime))fail(415,"实际内容不是支持的图片");
  return {bytes,details};
 }
 async function revisions(){
  const q="?pageSize=200&fields="+encodeURIComponent("revisions(id,mimeType,keepForever,modifiedTime,size),nextPageToken");
  const r=await request(base+"/revisions"+q);if(!r.ok){await r.body?.cancel();fail(403,"无法读取可恢复版本")};return (await r.json()).revisions||[];
 }
 async function pin(revision){
  const r=await request(base+"/revisions/"+encodeURIComponent(revision)+"?fields=id,keepForever",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({keepForever:true})});
  if(!r.ok){await r.body?.cancel();fail(403,"原图版本无法永久保存，已阻止覆盖。请检查编辑权限或版本上限。")}
  const d=await r.json();if(d.id!==revision||d.keepForever!==true)fail(409,"旧版本备份未确认，已阻止覆盖");
 }
 async function update(bytes,mime,expected){
  const r=await request(UPLOAD+encodeURIComponent(fileId)+"?uploadType=media&supportsAllDrives=true&fields="+encodeURIComponent(fieldList),{method:"PATCH",headers:{"Content-Type":mime,...(expected.etag?{"If-Match":expected.etag}:{})},body:bytes});
  if(!r.ok){await r.body?.cancel();fail(r.status===412?409:502,"覆盖未确认，请刷新网盘版本核实；不要重复提交。")}
  const d=await r.json();if(d.id!==fileId||d.headRevisionId===expected.headRevisionId||Number(d.size)!==bytes.length||d.mimeType!==mime)fail(409,"网盘返回结果未匹配，请刷新核实；不要重复提交。");
  return d;
 }
 return {metadata,summary,media,revisions,pin,update};
}
export function createImageStudioApi({visualSnapshot,recordImageVersion,...dependencies}){
 return async function imageStudioRoute(request,env,url){
  try{
   if(!["GET","PUT"].includes(request.method))return out({error:"Method not allowed"},405);
   const productId=url.searchParams.get("product")||"",id=url.searchParams.get("file")||"",mode=url.searchParams.get("mode")||"list";
   if(!productId||productId.length>120)fail(400,"请选择商品");
   const snapshot=await visualSnapshot(env),listing=sourceList(snapshot,productId);
   if(request.method==="GET"&&mode==="list")return out(listing);
   const photo=listing.photos.find(p=>p.id===id);
   if(!allowedId(id)||!photo)fail(403,"该文件不属于所选商品");
   const d=await drive(id,env,dependencies),m=await d.metadata(),info=d.summary(m);
   if(request.method==="GET"){
    if(mode==="meta")return out({...info,geometryLocked:photo.geometryLocked,otherProducts:photo.otherProducts});
    if(mode==="image"){
     if(Number(m.size)>MAX_IN)fail(413,"原图超过32MB；请先在网盘本地缩小");
     const f=await d.media();return new Response(f.bytes,{headers:{"Content-Type":f.details.mime,"Content-Length":String(f.bytes.length),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"}});
    }
    if(mode==="revisions"){const revisions=await d.revisions();return out({revisions:revisions.filter(r=>r.keepForever===true&&r.id!==m.headRevisionId&&MIME.has(r.mimeType)).map(r=>({id:r.id,time:r.modifiedTime,size:Number(r.size),mime:r.mimeType}))});}
    return out({error:"Not found"},404);
   }
   // All writes originate from the verified same-origin owner UI, and run
   // serially through the existing catalog writer Durable Object.
   if(request.headers.get("Origin")!==url.origin||request.headers.get("Sec-Fetch-Site")==="cross-site")fail(403,"禁止跨站写入");
   if(request.headers.get("X-RJN-Confirmed")!=="yes")fail(400,"未确认覆盖已有网盘原图");
   if(photo.otherProducts.length)fail(409,"图片同时用于其他商品，避免误改，暂不能覆盖。请先分离共用文件。");
   if(!info.editable)fail(403,"网盘原图没有编辑权限。请将商品图片文件（或专用图片文件夹）共享给现有店铺连接作为编辑者。未覆盖原图。");
   if(request.headers.get("X-RJN-Revision")!==info.revision||request.headers.get("X-RJN-Version")!==info.version)fail(409,"文件已变化，请重新加载原图");
   let bytes,details;
   if(mode==="restore"){
    const restore=url.searchParams.get("revision");
    if(!revId(restore)||restore===m.headRevisionId)fail(400,"恢复版本无效");
    const versions=await d.revisions();
    if(!versions.some(r=>r.id===restore&&r.keepForever===true&&r.mimeType===m.mimeType))fail(403,"只能恢复此文件已保留的同格式旧版本");
    ({bytes,details}=await d.media(restore));
   }else if(mode==="replace"){
    const mime=(request.headers.get("Content-Type")||"").split(";")[0];
    if(!MIME.has(mime)||mime!==m.mimeType)fail(415,"保持原图文件格式，避免破坏原链接");
    bytes=await boundedBytes(request.body,MAX_OUT,Number(request.headers.get("Content-Length")||0));details=validRaster(bytes);
    if(!details||details.mime!==mime||details.width<1||details.height<1||details.width>MAX_EDGE||details.height>MAX_EDGE||details.width*details.height>24000000)fail(400,"图片格式或尺寸验证失败（最长边≤6000px）");
    if(photo.geometryLocked){
     const w=info.width,h=info.height;if(!w||!h||Math.abs(details.width*h-details.height*w)>Math.max(w,h)*2)fail(409,"该图有款式裁切坐标，必须保持原画幅比例");
     if(request.headers.get("X-RJN-Geometry")!=="preserve")fail(409,"该款式图不能旋转、裁剪或替换，只能原比例缩小和局部修补");
    }
   }else fail(400,"图片操作无效");
   if(!details||details.mime!==m.mimeType)fail(415,"旧版本格式不匹配");
   if(mode==="restore"&&photo.geometryLocked&&(!info.width||!info.height||Math.abs(details.width*info.height-details.height*info.width)>Math.max(info.width,info.height)*2))fail(409,"旧版本画幅会破坏款式裁切坐标，暂不可恢复");
   await d.pin(m.headRevisionId);
   // Pinning is a metadata change, so re-read after it. Guard original pixels
   // and source membership again, even if the Sheets/Drive UI was edited externally.
   const latest=await d.metadata(),again=sourceList(await visualSnapshot(env),productId).photos.find(p=>p.id===id);
   if(!again||again.otherProducts.length||!latest.capabilities?.canModifyContent||latest.headRevisionId!==m.headRevisionId||latest.md5Checksum!==m.md5Checksum)fail(409,"原图或商品关联已变化，未覆盖");
   if(mode==="replace"&&again.geometryLocked&&!photo.geometryLocked)fail(409,"款式图裁切关联变化，未覆盖");
   const changed=await d.update(bytes,details.mime,latest);
   let warning="";
   try{await recordImageVersion(env,productId,id,String(changed.version));}
   catch{warning="原图已经覆盖并保留旧版本，但商城缓存标记未确认；请刷新核对，不要重复提交。";}
   return out({ok:true,fileId:id,version:String(changed.version),revision:changed.headRevisionId,backupRevision:m.headRevisionId,size:bytes.length,width:details.width,height:details.height,warning});
  }catch(e){return out({error:e.status?e.message:"图片服务暂时不可用。未确认写入时请刷新版本核实。"},e.status||502);}
 };
}
