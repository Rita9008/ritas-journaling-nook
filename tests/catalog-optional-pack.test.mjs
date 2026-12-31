import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const src=async name=>readFile(new URL("../"+name,import.meta.url),"utf8");
const make=(s,exports,env={})=>new Function(...Object.keys(env),s.replace(/^import .+$/gm,"").replace(/export\s+/g,"")+";return {"+exports.join(",")+"}")( ...Object.values(env));
const m=make(await src("catalog-options.js"),["parseMainOptions","plannedOptions","UNKNOWN_SPEC","serializeOptions","validateCanonicalOptions","importReviewRows"]);
const pr=make(await src("catalog-pricing.js"),["parsePending","serializePending","priceKey","checkedPriceChanges","validatePriceTuple","PRICE_FIELDS","normalizeSpecIdentity","pendingCanApply","sameSpecIdentity"]);
const sync=make(await src("catalog-sync.js"),["planCatalogSync"],{...m,...pr});
const inv=make(await src("inventory-core.js"),["currentOption","inventorySkuState"],{...m,...pr});
const names=["绿款（公园动物）","棕款（咖啡阅读）","粉款（甜品）","蓝款（海滨）"];
const initial=m.parseMainOptions("默认款","默认款：分装@"+m.UNKNOWN_SPEC+"、整包@"+m.UNKNOWN_SPEC);
const reviews=names.map(style=>({style,fullPackage:"整包",sampleSpec:"不售卖",fullSpec:"1张"}));
const draft=m.importReviewRows(initial,reviews,{append:true,expandDefault:true});
const saved=m.serializeOptions(draft);
test("Only whole sheets: four named options, no split SKU",()=>{
 assert.equal(m.plannedOptions(draft).length,4);
 assert.ok(m.validateCanonicalOptions(saved.style,saved.spec).rows.every(r=>r.sampleEnabled===false&&r.fullEnabled));
 const reimport=m.importReviewRows(m.parseMainOptions(saved.style,saved.spec),reviews.map(r=>({...r,sampleSpec:"1枚"})),{append:true});
 assert.equal(m.plannedOptions(reimport).length,4);
});
test("Both/split-only/assorted modes stay compatible",()=>{
 const dual=m.serializeOptions({mode:"standard",rows:[{style:"A",sampleSpec:"100cm",fullPackage:"整卷",fullSpec:"5m"}]});
 assert.equal(m.plannedOptions(m.parseMainOptions(dual.style,dual.spec)).length,2);
 const split=m.serializeOptions({mode:"standard",rows:[{style:"A",sampleEnabled:true,fullEnabled:false,sampleSpec:"100cm"}]});
 assert.equal(m.plannedOptions(m.parseMainOptions(split.style,split.spec)).length,1);
 const assorted=m.serializeOptions({mode:"shared",rows:[{style:"A",sampleSpec:"1枚"},{style:"B",sampleSpec:"1枚"}],sharedSpec:"2枚"});
 assert.equal(m.plannedOptions(m.parseMainOptions(assorted.style,assorted.spec)).length,3);
 assert.throws(()=>m.serializeOptions({mode:"standard",rows:[{style:"A",sampleEnabled:false,fullEnabled:false}]}));
});
test("Synchronization adds four whole SKUs; retains old 5-stock generic SKU as history",()=>{
 const p={id:"Molinta_010",row:11,name:"Felt Stickers",style:saved.style,spec:saved.spec,status:"Active",pendingPricing:"",syncCheck:"后台修改"};
 const old=[{id:"Molinta_010-01-S",row:50,parent:p.id,style:"",pack:"分装",spec:m.UNKNOWN_SPEC,stock:5,status:"Draft"},{id:"Molinta_010-01",row:51,parent:p.id,style:"",pack:"整包",spec:m.UNKNOWN_SPEC,stock:0,status:"Hidden"}];
 const snap={products:[p],skus:old,templateRow:2,main:{sheetId:0,rowCount:1001,columnCount:30,rows:[]},sku:{sheetId:929633936,rowCount:1000,columnCount:26,rows:[]}};
 const plan=sync.planCatalogSync(snap,p.id,{applySavedSpecs:true});
 assert.equal(plan.adds.length,4);assert.ok(plan.adds.every(a=>a.pack==="整包"&&a.spec==="1张"&&a.values.saleQuantity===1));assert.equal(plan.updates.length,0);assert.deepEqual(plan.history.map(h=>h.stock),[5,0]);
 const named={id:"Molinta_010-new",parent:p.id,style:names[0],pack:"整包",spec:"1张",stock:5,status:"Active"};
 assert.equal(inv.currentOption(named,[p],[...old,named]),true);
 assert.ok(old.every(s=>inv.inventorySkuState(s,[p],[...old,named])==="history"));
});
