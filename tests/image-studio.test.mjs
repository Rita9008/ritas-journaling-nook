import assert from "node:assert/strict";
import {sourceList,createImageStudioApi,rasterInfo} from "../image-studio-api.js";
import {parseGalleryConfig,serializeGalleryConfig,planVisualSave,parseGalleryOrder} from "../visual-media.js";
import {resizedDimensions,cropRect} from "../image-studio.js";
const A="A_photo_file_identifier_123456",B="B_photo_file_identifier_123456",C="C_photo_file_identifier_123456",U=id=>"https://drive.google.com/thumbnail?id="+id+"&sz=w1200";
const product={id:"p1",row:2,name:"P1",image:U(A),galleryOrder:JSON.stringify([U(A),U(B)]),lastEditedAt:"date"};
const snapshot={catalog:{products:[product,{id:"p2",row:3,name:"P2",image:U(C),galleryOrder:"",lastEditedAt:"date2"}],skus:[{id:"sku1",parent:"p1",style:"style",pack:"pack",image:U(B)+"#rjncrop=0,0,.5,.5,1",status:"Active"}],galleryReady:true,lastEditedReady:true},input:[{id:"p1",row:2,image:U(A)}],links:[["p1","B.jpg","image",U(B)]]};
const listing=sourceList(snapshot,"p1");assert.deepEqual(listing.photos.map(x=>x.id),[A,B]);assert.equal(listing.photos[1].geometryLocked,true);assert.equal(listing.photos[1].skuRefs[0].id,"sku1");
const other=structuredClone(snapshot);other.catalog.products[1].image=U(A);assert.deepEqual(sourceList(other,"p1").photos[0].otherProducts,["p2"]);
const cfg={images:[U(A),U(B)],fit:"cover",versions:{[A]:"42"}};assert.deepEqual(parseGalleryConfig(serializeGalleryConfig(cfg)),cfg);assert.equal(parseGalleryOrder(serializeGalleryConfig(cfg))[0],U(A)+"&rjnv=42");
const body={id:"p1",confirmed:true,expected:{image:product.image,galleryOrder:product.galleryOrder,lastEditedAt:product.lastEditedAt},gallery:[U(B),U(A)],cover:U(B),galleryChanged:true,skuEdits:[],fit:"cover"};
const plan=planVisualSave({...snapshot,body,isCurrent:()=>true});assert.equal(plan.writes.length,3);assert.equal(parseGalleryConfig(plan.galleryRaw).fit,"cover");
const existing=structuredClone(snapshot);existing.catalog.products[0].galleryOrder=serializeGalleryConfig(cfg);const preserve=planVisualSave({...existing,body:{...body,expected:{...body.expected,galleryOrder:existing.catalog.products[0].galleryOrder},fit:undefined},isCurrent:()=>true});assert.equal(parseGalleryConfig(preserve.galleryRaw).versions[A],"42");assert.equal(parseGalleryConfig(preserve.galleryRaw).fit,"cover");
assert.deepEqual(resizedDimensions(1200,2400,1000),[500,1000]);assert.deepEqual(resizedDimensions(3500,1000,1000),[1000,286]);assert.deepEqual(cropRect(1000,500,{x:.1,y:.2,w:.4,h:.6}),{x:100,y:100,w:400,h:300});
const png=Uint8Array.from(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/bfcAAAAASUVORK5CYII=","base64"));
assert.equal(rasterInfo(png).mime,"image/png");assert.equal(rasterInfo(png).width,1);
let pin=0,upload=0,version=10,revision="rev10",allow=true,pinAllowed=true,record=[],currentSnapshot=snapshot;
const metadata=()=>({id:A,name:"test.png",mimeType:"image/png",size:String(png.length),version:String(version),headRevisionId:revision,md5Checksum:"md5-"+revision,trashed:false,imageMediaMetadata:{width:1,height:1},capabilities:{canEdit:allow,canModifyContent:allow,canDownload:true,canReadRevisions:true}});
const fetcher=async(url,o={})=>{
 const u=new URL(url);
 if(u.pathname.endsWith("/revisions/rev10")&&o.method==="PATCH"||u.pathname.endsWith("/revisions/rev11")&&o.method==="PATCH"){pin++;return pinAllowed?Response.json({id:u.pathname.split("/").at(-1),keepForever:true}):new Response("",{status:403});}
 if(u.pathname.endsWith("/revisions")&&o.method!=="PATCH")return Response.json({revisions:[{id:"rev10",keepForever:true,mimeType:"image/png",size:String(png.length)}]});
 if(u.searchParams.get("alt")==="media")return new Response(png,{headers:{"Content-Type":"image/png"}});
 if(u.pathname.startsWith("/upload/")){upload++;version++;revision="rev"+version;return Response.json(metadata());}
 return Response.json(metadata());
};
const route=createImageStudioApi({visualSnapshot:async()=>currentSnapshot,recordImageVersion:async(...x)=>record.push(x),fetcher,tokenProvider:async()=>"mock"});
const req=async(file=A,mode="meta",method="GET",extra={},raw=png)=>{
 const url=new URL("https://shop.test/api/admin/image-studio");url.search=new URLSearchParams({product:"p1",file,mode,...extra.query});
 return route(new Request(url,{method,headers:method==="PUT"?{"Origin":url.origin,"Content-Type":"image/png","X-RJN-Confirmed":"yes","X-RJN-Revision":revision,"X-RJN-Version":String(version),"X-RJN-Geometry":"preserve",...extra.headers}:{},...method==="PUT"?{body:raw}:{}}),{},url);
};
assert.equal((await req()).status,200);assert.equal((await req("unknown_image_id123456")).status,403);
allow=false;assert.equal((await req(A,"replace","PUT")).status,403);assert.equal(pin,0);assert.equal(upload,0);allow=true;
pinAllowed=false;assert.equal((await req(A,"replace","PUT")).status,403);assert.equal(upload,0);pinAllowed=true;
assert.equal((await req(A,"replace","PUT",{headers:{"X-RJN-Version":"9"}})).status,409);assert.equal(upload,0);
assert.equal((await req(A,"replace","PUT",{headers:{"Origin":"https://other.test"}})).status,403);assert.equal(upload,0);
currentSnapshot=other;assert.equal((await req(A,"replace","PUT")).status,409);assert.equal(upload,0);currentSnapshot=snapshot;
const ok=await(await req(A,"replace","PUT")).json();assert.equal(ok.ok,true);assert.equal(ok.backupRevision,"rev10");assert.equal(ok.revision,"rev11");assert.equal(upload,1);assert.equal(record[0][1],"p1");assert.equal(record[0][2],A);
const undo=await(await req(A,"restore","PUT",{query:{revision:"rev10"}})).json();assert.equal(undo.ok,true);assert.equal(undo.backupRevision,"rev11");assert.equal(upload,2);
console.log("image studio regression OK: scope and exact identity, cross-product protection, crop fragments, fit persistence, resize/crop, old revision pin, stale/cross-site/read-only rejection, replacement and restore");
