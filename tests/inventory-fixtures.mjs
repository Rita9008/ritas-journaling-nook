// Run with Node 20+: node tests/inventory-fixtures.mjs
import * as core from "../inventory-core.js";
import * as order from "../sku-order.js";
import * as api from "../inventory-api.js";
import * as price from "../catalog-pricing.js";
const assert=(v,msg)=>{if(!v)throw Error(msg)};const reject=(f,msg)=>{let ok=false;try{f()}catch{ok=true}assert(ok,msg)};
const P={id:"Molinta_099",name:"fixture",style:"蓝色",spec:"蓝色：分装@100cm、整卷@5m",status:"Active"};
const full={id:"M99-R",parent:P.id,name:P.name,style:"蓝色",pack:"整卷",spec:"5m",stock:2,status:"Active",price:10,priceOverride:"",purchaseRmb:20,packTotal:5,saleQuantity:5,unit:"m",row:2};
const sample={id:"M99-S",parent:P.id,name:P.name,style:"蓝色",pack:"分装",spec:"100cm",stock:0,status:"Active",price:2.5,priceOverride:"",purchaseRmb:20,packTotal:500,saleQuantity:100,unit:"cm",row:3};
const ctx={products:[P],skus:[full,sample]};
let v=core.splitPreview(full,sample,1);assert(v.max===5&&v.targetAfter===5&&v.sourceAfter===1&&v.leftover===0,"5m split");v=core.splitPreview(full,sample,1,3);assert(v.leftover===2&&v.leftoverUnit==="m"&&v.targetAfter===3,"manual leftover");
const wholeBook={...full,pack:"整本",packTotal:90,saleQuantity:90,unit:"页"},sampleBook={...sample,packTotal:90,saleQuantity:30,unit:"页"};assert(core.splitPreview(wholeBook,sampleBook,1).max===3,"book");reject(()=>core.splitPreview(wholeBook,{...sampleBook,unit:"枚"},1),"page mismatch");reject(()=>core.splitPreview(full,sample,3),"insufficient");reject(()=>core.splitPreview(full,{...sample,stock:""},1),"blank not zero");reject(()=>core.splitPreview(full,{...sample,style:"green"},1),"cross style");reject(()=>core.splitPreview(full,sample,1,6),"over allocation");
const spec=core.customPreview(full,50,"cm","",ctx.skus);assert(spec.spec==="50cm"&&spec.packTotal===500&&price.autoPrice(spec,"分装",{rate:4.6,sample:3,full:2.2})===1.5,"custom price");reject(()=>core.customPreview(full,1,"m","",ctx.skus),"physical duplicate");
const body={kind:"custom",sourceId:full.id,quantity:50,unit:"cm",priceOverride:"",operationId:"9cda6a72-d77d-4f0d-967c-b36c614cd052",expected:{[full.id]:core.skuSignature(full)},parentExpected:core.parentSignature(P)};const cr=core.planInventory(ctx,body).created;assert(cr.stock===0&&cr.status==="Draft"&&cr.customSplitSourceId===full.id,"initial stock");assert(core.currentOption(cr,[P],[full,sample,cr]),"valid current custom");assert(order.desiredSkuOrder([P],[full,sample,{...cr,row:4}]).join()===sample.id+","+cr.id+","+full.id,"custom order");
assert(core.scanCode("https://abc.example/pos.html?sku=Molinta_099",ctx.skus).length===2,"legacy qr resolves choices");assert(core.scanCode("https://abc.example/pos.html?sku=M99-S",ctx.skus)[0]===sample,"exact QR");assert(core.scanCode("M99-R",ctx.skus)[0]===full,"raw scan");
const convert={kind:"convert",sourceId:full.id,targetId:sample.id,sourceCount:1,outputCount:3,expected:{[full.id]:core.skuSignature(full),[sample.id]:core.skuSignature(sample)},parentExpected:core.parentSignature(P)};assert(core.planInventory(ctx,convert).updates.length===2,"two writes");reject(()=>core.planInventory({...ctx,skus:[{...full,stock:1},sample]},convert),"expected stale");
const adj={kind:"adjust",items:[{id:sample.id,mode:"add",quantity:3}],expected:{[sample.id]:core.skuSignature(sample)}};assert(core.planInventory(ctx,adj).updates[0].fields.stock===3,"adjust add");reject(()=>core.planInventory(ctx,{...adj,items:[{id:sample.id,mode:"remove",quantity:1}]}),"negative");const B={...sample,stock:""};assert(core.planInventory({...ctx,skus:[full,B]},{kind:"adjust",items:[{id:B.id,mode:"count",quantity:0}],expected:{[B.id]:core.skuSignature(B)}}).updates[0].fields.stock===0,"blank count zero");
const active={...sample,status:"Draft",stock:0};assert(core.planInventory({...ctx,skus:[full,active]},{kind:"status",id:active.id,status:"Active",expected:{[active.id]:core.skuSignature(active)},parentExpected:core.parentSignature(P)}).updates[0].fields.status==="Active","active OOS");reject(()=>core.planInventory({...ctx,skus:[full,{...active,price:""}]},{kind:"status",id:active.id,status:"Active",expected:{[active.id]:core.skuSignature({...active,price:""})},parentExpected:core.parentSignature(P)}),"missing price");console.log("PASS pure inventory fixtures: conversion length, pages, leftovers, no pooling, custom, QR choices/exact, stale expected, blank count, status sold out");
const CH=["product_name","style","package","specs","price_cad","price_override","stock","weight_g","status","notes","sku_id","parent_id","pricing_check","purchase_rmb","pack_total","sale_quantity","unit","material","image_override","auto_price_cad","unit_cost_cad","source","legacy_price_ref","legacy_stock_ref","custom_split_source_id"];
const LH=["event_id","created_at","sku_id","event_type","qty_delta","stock_before","stock_after","order_code","source","note"];
const sr=x=>[x.name,x.style,x.pack,x.spec,x.price,x.priceOverride,x.stock,"",x.status,"",x.id,x.parent,"",x.purchaseRmb,x.packTotal,x.saleQuantity,x.unit,"","","","","","","",x.customSplitSourceId||""];
const MR=[["main"],[P.id,P.name,P.style,P.spec,P.status]];
let grids={10:[CH,sr(full),sr(sample)],11:[LH]};let batches=0,reads=0,inject=false,failWrite=false,tamperFormula=false,wrongPrice=false,lastPayload=null;
const pricing=[["parameter","value"],["exchange_rate",4.6],["sample_multiplier",3],["full_multiplier",2.2],["rounding","UP 0 / 0.5 / 0.8"]];
const parse=(g,kind)=>kind==="main"?g.slice(1).map(r=>({id:r[0],name:r[1],style:r[2],spec:r[3],status:r[4]})):g.slice(1).filter(r=>r?.[10]).map((r,i)=>({row:i+2,id:r[10],parent:r[11],name:r[0],style:r[1],pack:r[2],spec:r[3],price:r[4]??"",priceOverride:r[5]??"",stock:r[6]??"",status:r[8],purchaseRmb:r[13]??"",packTotal:r[14]??"",saleQuantity:r[15]??"",unit:r[16]??"",customSplitSourceId:r[24]??""}));
const clone=o=>JSON.parse(JSON.stringify(o));
const adapter=async(env,path,options={})=>{
 if(path.startsWith("/values:batchGet?")){reads++;if(inject&&reads%2===0){grids[10][1][6]++;inject=false}return {valueRanges:[MR,grids[10],grids[11],pricing].map(values=>({values:clone(values)}))};}
 if(path.startsWith("?fields="))return {sheets:[{properties:{sheetId:10,title:"SKU",gridProperties:{rowCount:1000,columnCount:26}}},{properties:{sheetId:11,title:"Stock_Log",gridProperties:{rowCount:1000,columnCount:12}}}]};
 if(path.includes("valueRenderOption=FORMULA")){const row=Number(decodeURIComponent(path).match(/SKU!E(\d+):U/)[1]),f=api.inventoryFormulaTemplate(row);if(tamperFormula)f[0]="=WRONG";return {values:[f]};}
 if(path===":batchUpdate"){batches++;if(failWrite)throw Error("simulated unavailable");const requests=JSON.parse(options.body).requests;lastPayload=options.body;
   const staged=clone(grids);for(const req of requests){if(req.updateCells){const u=req.updateCells,r=u.range,grid=staged[r.sheetId];assert(u.fields==="userEnteredValue","field masks");while(grid.length<r.endRowIndex)grid.push([]);for(let i=0;i<u.rows.length;i++){const row=grid[r.startRowIndex+i];for(let j=0;j<u.rows[i].values.length;j++){const v=u.rows[i].values[j].userEnteredValue;row[r.startColumnIndex+j]=v?.numberValue??v?.stringValue??"";}}}else if(req.copyPaste){const c=req.copyPaste;if(c.pasteType==="PASTE_FORMULA"&&c.destination.startColumnIndex===4){const row=staged[c.destination.sheetId][c.destination.startRowIndex];row[4]=wrongPrice?99:row[5]||price.autoPrice({purchaseRmb:row[13],packTotal:row[14],saleQuantity:row[15],unit:row[16]},"分装",{rate:4.6,sample:3,full:2.2});}}else if(req.moveDimension){const m=req.moveDimension,g=staged[m.source.sheetId],r=g.splice(m.source.startIndex,m.source.endIndex-m.source.startIndex);g.splice(m.destinationIndex,0,...r);}else if(!req.appendDimension)throw Error("unexpected request");}
   grids=staged;return {};}
 throw Error("Unexpected path "+path);
};
const route=api.createInventoryApi({sheets:adapter,parseGrid:parse,out:(body,status=200)=>({body,status})});
const baseURL=new URL("https://example.test/api/admin/inventory");const post=body=>route(new Request(baseURL,{method:"POST",headers:{"Content-Type":"application/json",Origin:baseURL.origin},body:JSON.stringify(body)}),{},baseURL);
const C={...convert,operationId:"f67f8439-4772-455e-83ec-93e541b1b83a"};let R=await post(C);assert(R.status===200&&R.body.receipt.summary.leftover===2&&grids[11].length===3,"atomic two rows and logs "+JSON.stringify(R));assert(grids[10][1][6]===1&&grids[10][2][6]===3,"stock updated");
R=await post(C);assert(R.status===200&&R.body.duplicate&&batches===1,"duplicate replay no writes");
R=await post({...C,outputCount:4});assert(R.status===409&&batches===1,"changed replay blocked");
const snap=parse(grids[10],"sku"),cur=snap.find(s=>s.id===full.id);const custom={...body,expected:{[full.id]:core.skuSignature(cur)}};
R=await post(custom);assert(R.status===200&&R.body.receipt.summary.kind==="custom"&&grids[11].length===4&&batches===2,"custom create batch "+JSON.stringify(R));assert(grids[10][2][24]===full.id&&grids[10][2][6]===0&&grids[10][2][8]==="Draft","new sorted custom row"); 
const exact=parse(grids[10],"sku").find(s=>s.id===sample.id),N={kind:"adjust",items:[{id:sample.id,mode:"add",quantity:1}],expected:{[sample.id]:core.skuSignature(exact)},operationId:"ef50e08a-27ca-4d08-8962-d9fe6e246175"};
reads=0;inject=true;R=await post(N);assert(R.status===409&&batches===2,"concurrent edit blocked "+JSON.stringify(R)); 
inject=false;reads=0;failWrite=true;R=await post({...N,expected:{[sample.id]:core.skuSignature(parse(grids[10],"sku").find(s=>s.id===sample.id))}});assert(R.status===502&&batches===3&&grids[11].length===4,"uncertain not retried");
const getURL=new URL(baseURL+"?operation="+C.operationId);R=await route(new Request(getURL),{},getURL);assert(R.status===200&&R.body.receipt.summary.leftover===2,"receipt check");
failWrite=false;const currentFull=parse(grids[10],"sku").find(s=>s.id===full.id),alt={...custom,quantity:75,priceOverride:1.8,expected:{[full.id]:core.skuSignature(currentFull)},operationId:"541e5edd-7e9a-4336-8df0-82b2cba8cadb"};
tamperFormula=true;R=await post(alt);assert(R.status===409&&batches===3,"reject modified source formula before write");
tamperFormula=false;wrongPrice=true;R=await post(alt);assert(R.status===409&&batches===4&&grids[11].length===5,"detect wrong readback price");
R=await post(alt);assert(R.status===200&&R.body.duplicate&&batches===4,"wrong readback log dedupe");
let forbidden=await route(new Request(baseURL,{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://other.example"},body:JSON.stringify(N)}),{},baseURL);
assert(forbidden.status===403&&batches===4,"cross-origin write denied");
console.log("PASS canonical formula guard, exact readback price guard, cross-origin write denial");
console.log("PASS mocked real inventory API: single batch source/target/two log records, replay checked, changed replay denied, custom row+formula+order, concurrent edits blocked, uncertain not retried, lookup receipt");

 // One batch can audit stock + status for 112 actual independent SKUs, not parent legacy quantities.
 wrongPrice=false;inject=false;failWrite=false;const bulkParents=[],bulkSkus=[];
 for(let i=0;i<56;i++){
  const par={...P,id:"TEST_"+i,name:"bulk "+i};bulkParents.push(par);
  bulkSkus.push({...full,id:par.id+"-F",parent:par.id,name:par.name,stock:0,status:"Hidden",price:10,row:2+i*2});
  bulkSkus.push({...sample,id:par.id+"-S",parent:par.id,name:par.name,stock:"",status:"Draft",price:2.5,row:3+i*2});
 }
 MR.splice(1,MR.length-1,...bulkParents.map(p=>[p.id,p.name,p.style,p.spec,p.status]));
 grids={10:[CH,...bulkSkus.map(sr)],11:[LH]};
 const bulk={kind:"batch_review",items:bulkSkus.map(s=>({id:s.id,status:"Active",...(s.stock===""?{stock:3}:{})})),expected:Object.fromEntries(bulkSkus.map(s=>[s.id,core.skuSignature(s)])),parentExpected:Object.fromEntries(bulkParents.map(p=>[p.id,core.parentSignature(p)])),operationId:"0e70fdb6-61b5-4c2a-976f-a1a072e1e8aa"};
 const noPrice={...bulkSkus[0],price:""};assert(core.activationIssues(noPrice,bulkParents,bulkSkus).includes("售价待确认"),"price reason");
 const noStock={...bulkSkus[1],stock:""};assert(core.activationIssues(noStock,bulkParents,bulkSkus).includes("库存未盘点"),"stock reason");
 const invalidCtx={products:bulkParents,skus:[noPrice,...bulkSkus.slice(1)]};
 reject(()=>core.planInventory(invalidCtx,{...bulk,expected:{...bulk.expected,[noPrice.id]:core.skuSignature(noPrice)}}),"mixed invalid cannot partially apply");
 const n=batches;R=await post(bulk);
 assert(R.status===200&&R.body.receipt.summary.skuCount===112&&R.body.receipt.summary.stockCount===56&&R.body.receipt.summary.activeCount===112,"bulk 112 atomic "+JSON.stringify(R.body?.error));
 assert(batches===n+1&&grids[10].slice(1).every(r=>r[8]==="Active"&&r[6]>=0)&&grids[11].length===169,"all 112 updated +168 events");
 assert(JSON.parse(lastPayload).requests.filter(x=>x.updateCells?.range.sheetId===11).length===1,"all log rows in one updateCells");
 assert(grids[11].slice(1).filter(r=>Object.hasOwn(JSON.parse(r[9]),"summary")).length===1&&lastPayload.length<500000,"single compact summary");
 R=await post(bulk);assert(R.status===200&&R.body.duplicate&&batches===n+1,"bulk replay once");
 const header=grids[11].shift();grids[11].reverse();grids[11].unshift(header);R=await post(bulk);assert(R.status===200&&R.body.duplicate&&batches===n+1,"bulk reorder receipt");
 const latest=parse(grids[10],"sku"),one=latest[1],two=latest[0],parentExpected=Object.fromEntries(bulkParents.map(p=>[p.id,core.parentSignature(p)]));
 const limited={kind:"batch_review",items:[{id:one.id,stock:one.stock,status:one.status},{id:two.id,status:"Hidden"}],expected:{[one.id]:core.skuSignature(one),[two.id]:core.skuSignature(two)},parentExpected,operationId:"51668fc0-2daf-4a55-8284-f557dda89bf9"};
 R=await post(limited);assert(R.status===200&&R.body.receipt.summary.skuCount===1&&batches===n+2,"unchanged row not written");
 const pureNext=core.planInventory({products:bulkParents,skus:bulkSkus},{...bulk,items:[{id:bulkSkus[1].id,stock:0,status:"Active"}]});assert(pureNext.updates.length===1&&pureNext.updates[0].fields.stock===0,"zero explicitly confirmed active sold out");
 console.log("PASS 112 SKU batch: unified stock+status, no unknown quantity default, active eligibility, only changed fields, 168 logs compact single update, replay/readback checks");
