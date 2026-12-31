import * as sync from "../catalog-sync.js";
import {serializePending} from "../catalog-pricing.js";

export function runCatalogSyncFixtures(sync,serializePending){
 const assert=(v,msg)=>{if(!v)throw Error(msg);};
 const equal=(a,b,msg)=>assert(JSON.stringify(a)===JSON.stringify(b),msg);
 const mainHeaders=["tab_key","sub_tab_key","kind_key","id","brand","","name","variant","specs","image","price","","status","","","","","","","sku_sync_check","","","","","","style_details_json","pending_price_json"];
 const skuHeaders=["product_name","style","package","specs","price_cad","price_override","stock","weight_g","status","notes","sku_id","parent_id","pricing_check","purchase_rmb","pack_total","sale_quantity","unit","material","image_override","auto_price_cad","unit_cost_cad","source","legacy_price_ref","legacy_stock_ref","custom_split_source_id","weight_source"];
 const c=v=>v===""||v==null?{}:{userEnteredValue:typeof v==="number"?{numberValue:v}:String(v).startsWith("=")?{formulaValue:v}:{stringValue:v}};
 function mainRow(id,style,spec,pending=""){const v=Array(27).fill("");v[3]=id;v[6]="Series "+id;v[7]=style;v[8]=spec;v[12]="Pending";v[26]=pending;return v.map(c);}
 function skuRow(r,id,parent,style,pack,spec,{stock="",override="",cost="",total="",sale="",unit="",custom="",status="Draft",formula=true}={}){
  const v=Array(25).fill("");Object.assign(v,{0:"Series "+parent,1:style,2:pack,3:spec,5:override,6:stock,8:status,9:"owner note",10:id,11:parent,13:cost,14:total,15:sale,16:unit,24:custom});
  if(formula)for(const j of [4,12,19,20])v[j]=sync.catalogSyncTemplateFormula(j,r);
  return v.map((x,j)=>({...c(x),userEnteredFormat:{textFormat:{bold:j===10}},...(j===8?{dataValidation:{condition:{type:"ONE_OF_LIST",values:[{userEnteredValue:"Draft"}]},strict:true}}:{}),...(j===9?{note:"manual preserved"}:{})}));
 }
 const raw=(m,s,rowCount=100)=>({sheets:[
  {properties:{title:"MAIN",sheetId:0,gridProperties:{rowCount:100,columnCount:30}},data:[{rowData:[{values:mainHeaders.map(c)},...m.map(values=>({values}))]}]},
  {properties:{title:"SKU",sheetId:123,gridProperties:{rowCount,columnCount:30}},data:[{rowData:[{values:skuHeaders.map(c)},...s.map(values=>({values}))]}]}
 ]});
 const clone=x=>JSON.parse(JSON.stringify(x));
 function execute(payload,requests){
  const out=clone(payload);
  const sh=id=>out.sheets.find(s=>s.properties.sheetId===id);
  const cells=(sheet,row)=>{const g=sheet.data[0].rowData;while(g.length<=row)g.push({values:[]});const r=g[row];while(r.values.length<30)r.values.push({});return r.values;};
  for(const request of requests){
   if(request.appendDimension){const q=request.appendDimension;sh(q.sheetId).properties.gridProperties.rowCount+=q.length;}
   else if(request.updateCells){const q=request.updateCells,row=cells(sh(q.range.sheetId),q.range.startRowIndex),idx=q.range.startColumnIndex,val=q.rows[0].values[0].userEnteredValue;if(val)row[idx].userEnteredValue=clone(val);else delete row[idx].userEnteredValue;}
   else if(request.copyPaste){const q=request.copyPaste,source=cells(sh(q.source.sheetId),q.source.startRowIndex),target=cells(sh(q.destination.sheetId),q.destination.startRowIndex);
    for(let j=q.source.startColumnIndex;j<q.source.endColumnIndex;j++){
     if(q.pasteType==="PASTE_FORMAT"&&source[j].userEnteredFormat)target[j].userEnteredFormat=clone(source[j].userEnteredFormat);
     if(q.pasteType==="PASTE_DATA_VALIDATION"&&source[j].dataValidation)target[j].dataValidation=clone(source[j].dataValidation);
     if(q.pasteType==="PASTE_FORMULA")target[j].userEnteredValue={formulaValue:sync.catalogSyncTemplateFormula(j,q.destination.startRowIndex+1)};
    }
   }else throw Error("Unsupported request");
  }
  return out;
 }
 let ctr=1;const generator=()=>String(ctr++).padStart(12,"0");
 const p001=raw([mainRow("001","2026混合纸砖","2026混合纸砖：分装@30枚（无封面）、整本@90页")],[
  skuRow(2,"001-S","001","","分装","30枚(无封面）",{override:2,cost:20,total:90,sale:30,unit:"枚",stock:7}),
  skuRow(3,"001-B","001","","整本","90枚",{total:90,sale:90,unit:"枚",stock:1,status:"Hidden"})
 ]);
 const a=sync.parseSyncSnapshot(p001),ap=sync.planCatalogSync(a,"001");equal(ap.adds.length,0,"001 must retain old IDs");equal(ap.updates.map(u=>[u.id,u.fields]),[["001-S",{style:"2026混合纸砖"}],["001-B",{style:"2026混合纸砖"}]],"sole safe rename only");assert(ap.conflicts.some(c=>c.type==="specDifference"&&c.id==="001-B"),"unit change needs explicit review");
 const ab=sync.buildSyncBatch(a,ap,generator),afterA=sync.parseSyncSnapshot(execute(p001,ab.requests));assert(sync.verifyCatalogSync(a,afterA,ap,ab).ok,"001 verification");equal(afterA.skus.map(s=>[s.id,s.stock,s.priceOverride,s.spec,s.unit]),[["001-S",7,2,"30枚(无封面）","枚"],["001-B",1,"","90枚","枚"]],"existing manual fields preserved");
 const explicit=sync.planCatalogSync(afterA,"001",{resolveSpecChanges:[{skuId:"001-B",fromSpec:"90枚",toSpec:"90页"}]});equal(explicit.updates,[{id:"001-B",row:3,fields:{spec:"90页"}}],"explicit spec change doesn't alter quantities");
 const p008=raw([mainRow("008","A | B | 整包","A：分装@1枚 | B：分装@1枚 | 整包：整包@2枚")],[
  skuRow(2,"008-A","008","A","分装","1枚",{cost:20,override:2,total:10,sale:1,unit:"枚"}),
  skuRow(3,"008-B","008","B","分装","1枚"),skuRow(4,"008-F","008","","整包","2枚",{status:"Hidden"}),
  skuRow(5,"008-H","008","","分装","旧样品",{stock:8}),skuRow(6,"008-CUSTOM","008","A","分装","1枚",{custom:"008-A",stock:3})
 ]);
 const b=sync.parseSyncSnapshot(p008),bp=sync.planCatalogSync(b,"008");equal(bp.summary,{added:0,updated:0,appliedPending:0,pendingRemaining:0,historyRetained:1,customRetained:1,conflicts:0},"shared complete set and custom exclude");assert(sync.buildSyncBatch(b,bp,generator).requests.length===0,"idempotent no-op");
 const pending=serializePending([{style:"A",pack:"分装",spec:"1枚",changes:{purchaseRmb:99,priceOverride:9},expected:{},previousId:""},{style:"B",pack:"分装",spec:"1枚",changes:{purchaseRmb:20,packTotal:10,saleQuantity:1,unit:"枚",priceOverride:2.5},expected:{},previousId:""}]);
 const pNew=raw([mainRow("NEW","A | B","A：分装@1枚、整卷@10枚 | B：分装@1枚、整卷@10枚",pending)],[
  skuRow(2,"NEW-A-S","NEW","A","分装","1枚",{stock:8,override:3,cost:12,total:10,sale:1,unit:"枚"}),
  skuRow(3,"NEW-A-F","NEW","A","整卷","10枚",{status:"Hidden"})
 ],3);
 const n=sync.parseSyncSnapshot(pNew),np=sync.planCatalogSync(n,"NEW");equal(np.summary,{added:2,updated:0,appliedPending:1,pendingRemaining:1,historyRetained:0,customRetained:0,conflicts:1},"new variants+pending conflict");
 const nb=sync.buildSyncBatch(n,np,generator);assert(nb.requests[0].appendDimension?.length===2,"extend grid only when needed");
 const afterN=sync.parseSyncSnapshot(execute(pNew,nb.requests));const verify=sync.verifyCatalogSync(n,afterN,np,nb);assert(verify.ok,verify.errors.join(";"));
 const newRows=afterN.skus.filter(s=>s.id.startsWith("NEW-N"));equal(newRows.map(s=>[s.pack,s.status,s.stock,s.purchaseRmb,s.priceOverride]),[["分装","Draft","",20,2.5],["整卷","Draft","","",""]],"new drafts/stock/confirmed price");
 assert(afterN.skus[0].priceOverride===3&&afterN.skus[0].purchaseRmb===12,"conflicting manual cost retained");
 const again=sync.planCatalogSync(afterN,"NEW");assert(again.adds.length===0&&again.updates.length===0&&!again.pendingChanged,"repeated sync no duplicates");
 assert(sync.buildSyncBatch(afterN,again,generator).requests.length===0,"repeated sync no writes");
 const changed=clone(pNew);changed.sheets[1].data[0].rowData[1].values[5]=c(4);let rejected=false;try{sync.buildSyncBatch(sync.parseSyncSnapshot(changed),np,generator)}catch{rejected=true;}assert(rejected,"concurrent manual price protects batch");
 const noTemplate=clone(pNew);for(const r of noTemplate.sheets[1].data[0].rowData.slice(1))r.values[4]=c("hardcoded");const invalid=sync.planCatalogSync(sync.parseSyncSnapshot(noTemplate),"NEW");assert(invalid.adds.length===0&&invalid.conflicts.some(x=>x.type==="noTemplate"),"unverified template refused");
 return "001 explicit rename/spec review; 008 shared/custom/history; new Draft+pending; formula copy; repeated execution and concurrent change: PASS";
}
console.log(runCatalogSyncFixtures(sync,serializePending));
