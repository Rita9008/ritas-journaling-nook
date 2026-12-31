import * as sync from "../catalog-sync.js";
import {createCatalogSyncApi} from "../catalog-sync-api.js";

export async function runSyncApiFixtures(sync,createCatalogSyncApi){
 const assert=(v,msg)=>{if(!v)throw Error(msg);};
 const c=v=>v===""||v==null?{}:{userEnteredValue:typeof v==="number"?{numberValue:v}:String(v).startsWith("=")?{formulaValue:v}:{stringValue:v}};
 const mainHeaders=["tab_key","sub_tab_key","kind_key","id","brand","","name","variant","specs","image","price","","status","","","","","","","sku_sync_check","","","","","","style_details_json","pending_price_json"];
 const skuHeaders=["product_name","style","package","specs","price_cad","price_override","stock","weight_g","status","notes","sku_id","parent_id","pricing_check","purchase_rmb","pack_total","sale_quantity","unit","material","image_override","auto_price_cad","unit_cost_cad","source","legacy_price_ref","legacy_stock_ref","custom_split_source_id","weight_source"];
 function main(id,style,spec){const a=Array(27).fill("");Object.assign(a,{3:id,6:"Series "+id,7:style,8:spec,12:"Pending"});return {values:a.map(c)};}
 const t=Array(25).fill("");Object.assign(t,{0:"Template",1:"",2:"分装",3:"1枚",8:"Draft",10:"T-S",11:"T"});for(const j of [4,12,19,20])t[j]=sync.catalogSyncTemplateFormula(j,2);
 let raw={sheets:[{properties:{title:"MAIN",sheetId:0,gridProperties:{rowCount:100,columnCount:27}},data:[{rowData:[{values:mainHeaders.map(c)},main("T","默认款","默认款：分装@1枚、整包@2枚"),main("P","A","A：分装@1枚、整包@2枚")]}]},
 {properties:{title:"SKU",sheetId:123,gridProperties:{rowCount:100,columnCount:26}},data:[{rowData:[{values:skuHeaders.map(c)},{values:t.map(c)}]}]}]};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const sh=id=>raw.sheets.find(s=>s.properties.sheetId===id);
 function cells(sheet,row){const g=sheet.data[0].rowData;while(g.length<=row)g.push({values:[]});const r=g[row];while(r.values.length<26)r.values.push({});return r.values;}
 let writes=0,sortCalls=0,serial=1;
 const getCatalog=()=>{const snap=sync.parseSyncSnapshot(raw);return {products:snap.products,skus:snap.skus};};
 const applyBatch=async(_env,requests)=>{writes++;for(const request of requests){
  if(request.appendDimension){const q=request.appendDimension;sh(q.sheetId).properties.gridProperties.rowCount+=q.length;}
  else if(request.updateCells){const q=request.updateCells,r=cells(sh(q.range.sheetId),q.range.startRowIndex),j=q.range.startColumnIndex,v=q.rows[0].values[0].userEnteredValue;if(v)r[j].userEnteredValue=clone(v);else delete r[j].userEnteredValue;}
  else if(request.copyPaste){const q=request.copyPaste;if(q.pasteType==="PASTE_FORMULA")cells(sh(q.destination.sheetId),q.destination.startRowIndex)[q.destination.startColumnIndex].userEnteredValue={formulaValue:sync.catalogSyncTemplateFormula(q.destination.startColumnIndex,q.destination.startRowIndex+1)};}
 }};
 const digestText=async v=>{let h=2166136261;for(let i=0;i<v.length;i++)h=Math.imul(h^v.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,"0").repeat(8);};
 const route=createCatalogSyncApi({readRaw:async()=>clone(raw),applyBatch,readCatalog:async()=>getCatalog(),sortCatalog:async(_e,c)=>{sortCalls++;return {catalog:c,skuOrdering:{moved:0}}},respond:(body,status=200)=>({body,status}),digestText,makeId:()=>String(serial++).padStart(12,"0")});
 const preview=await route({action:"sync_preview",id:"P"},{},{});assert(preview.status===200&&preview.body.plan.summary.added===2&&writes===0,"read-only preview");
 const unconfirmed=await route({action:"sync_apply",id:"P",previewDigest:preview.body.previewDigest},{},{});assert(unconfirmed.status===400&&writes===0,"explicit confirmation required");
 const mutation=clone(raw);raw.sheets[1].data[0].rowData[1].values[5]=c(5);
 const stale=await route({action:"sync_apply",id:"P",previewDigest:preview.body.previewDigest,confirmed:true},{},{});assert(stale.status===409&&writes===0,"stale preview blocked");
 raw=mutation;
 const ok=await route({action:"sync_apply",id:"P",previewDigest:preview.body.previewDigest,confirmed:true},{},{});assert(ok.status===200&&ok.body.ok&&ok.body.createdIds.length===2&&writes===1&&sortCalls===1,"confirmed apply/verify/sort");
 const duplicate=await route({action:"sync_apply",id:"P",previewDigest:preview.body.previewDigest,confirmed:true},{},{});assert(duplicate.status===409&&writes===1,"replay does not create duplicate");
 const again=await route({action:"sync_preview",id:"P"},{},{});assert(again.status===200&&again.body.plan.summary.added===0,"repeat preview zero adds");
 const noop=await route({action:"sync_apply",id:"P",previewDigest:again.body.previewDigest,confirmed:true},{},{});assert(noop.status===200&&noop.body.noOp&&writes===1,"repeat apply zero writes");
 return "preview read-only; explicit confirm; concurrent stale reject; apply+readback+sort; replay reject; repeated no-op: PASS";
}
console.log(await runSyncApiFixtures(sync,createCatalogSyncApi));
