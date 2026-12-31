import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const src=n=>readFile(new URL("../"+n,import.meta.url),"utf8");
const make=(s,names,env={})=>new Function(...Object.keys(env),s.replace(/^import .+$/gm,"").replace(/export\s+/g,"")+";return {"+names.join(",")+"}")( ...Object.values(env));
const disc=make(await src("catalog-discount.js"),["priceForDiscount","validDiscountPercent","discountPercent","planDiscountBatch"]);
const o=make(await src("catalog-options.js"),["parseMainOptions","plannedOptions"]);
const pr=make(await src("catalog-pricing.js"),["sameSpecIdentity"]);
const inv=make(await src("inventory-core.js"),["currentOption","activationIssues","saleSpecification"],{...o,...pr});
const details=make(await src("style-details.js"),["publicDetails","parseDetails","validDetailStyles"]);
const loc=make(await src("catalog-localization.js"),["createProductLocalizer"]);
const live=make(await src("live-catalog.js"),["buildLiveCatalog"],{...inv,...details,...loc,...disc});
const products=[{id:"Molinta_005",row:6,name:"Elegant Afternoon Collection",displayNameEn:"Elegant Afternoon Collection",status:"Active",style:"和纸",spec:"和纸：分装@100cm、整卷@5m",discountPercent:20},{id:"Molinta_001",row:2,name:"Memo",status:"Active",style:"默认款",spec:"默认款：整本@90页",discountPercent:0}];
const skus=[{id:"005S",parent:products[0].id,style:"和纸",pack:"分装",spec:"100cm",price:2.8,stock:2,status:"Active"},{id:"005B",parent:products[0].id,style:"和纸",pack:"整卷",spec:"5m",price:11,stock:1,status:"Active"},{id:"001B",parent:products[1].id,style:"",pack:"整本",spec:"90页",price:16,stock:1,status:"Active"},{id:"005H",parent:products[0].id,style:"旧",pack:"分装",spec:"1cm",price:999,stock:5,status:"Active"}];
test("Markdown is computed from each confirmed variant; non-target and history are unchanged",()=>{
 const c=live.buildLiveCatalog({products,skus}),o=c.items[0].options;
 assert.equal(o.length,2);assert.deepEqual(o.map(x=>[x.originalPrice,x.price,x.discountPercent]),[[2.8,2.24,20],[11,8.8,20]]);
 assert.equal(c.items[1].options[0].price,16);assert.equal(c.items[1].options[0].discountPercent,0);
 assert.equal(skus[0].price,2.8);assert.equal(skus[0].stock,2);
 assert.equal(disc.priceForDiscount(null,50).price,null);
 assert.equal(disc.priceForDiscount(1.55,10).price,1.40);
});
test("Batch scope, cancel and stale conflict",()=>{
 assert.deepEqual(disc.planDiscountBatch(products,[{id:products[0].id,expected:20}],0),[{id:products[0].id,row:6,percent:0}]);
 assert.deepEqual(disc.planDiscountBatch(products,[{id:products[1].id,expected:0}],15),[{id:products[1].id,row:2,percent:15}]);
 assert.throws(()=>disc.planDiscountBatch(products,[{id:products[0].id,expected:0}],50));
 assert.throws(()=>disc.planDiscountBatch(products,[{id:products[0].id,expected:20}],100));
});
test("Display shows one discounted price and struck original, badge only on actual markdown",async()=>{
 const u=await src("customer-product-ui.js"),fn=u.slice(u.indexOf("const validSale="),u.indexOf("window.RitaCustomerPresentation="));
 const ui=new Function(fn+"return {saleBadgeMarkup,salePriceMarkup,validSale}")();
 const x=disc.priceForDiscount(2.8,20);assert.match(ui.salePriceMarkup(x),/<s[^>]*>\$2.80<\/s>.*\$2.24/);assert.match(ui.saleBadgeMarkup(x),/20% OFF/);
 assert.equal(ui.saleBadgeMarkup(disc.priceForDiscount(16,0)),"");assert.match(ui.salePriceMarkup(disc.priceForDiscount(11,20),{qty:2}),/\$17.60/);
});
test("Batch endpoint writes only MAIN AD and verifies returned discount",async()=>{
 const s=await src("studio-sheets.js"),fn=s.slice(s.indexOf("async function batchDiscount"),s.indexOf("async function editCatalog"));
 const rows=structuredClone(products),calls=[];const getCatalog=async()=>({discountReady:true,products:structuredClone(rows)});
 const sheets=async(env,path,opts)=>{calls.push({path,data:JSON.parse(opts.body).data});for(const x of calls.at(-1).data)rows.find(p=>"MAIN!AD"+p.row===x.range).discountPercent=x.values[0][0]};
 const out=x=>x,fail=(status,message)=>Object.assign(Error(message),{status});
 const batch=new Function("getCatalog","sheets","planDiscountBatch","out","fail",fn+"return batchDiscount")(getCatalog,sheets,disc.planDiscountBatch,out,fail);
 const result=await batch({percent:30,targets:[{id:products[0].id,expected:20}]},{},new URL("https://example.test/api/admin/catalog?review=1"));
 assert.equal(result.ok,true);assert.equal(result.changed,1);assert.deepEqual(calls[0].data,[{range:"MAIN!AD6",values:[[30]]}]);assert.equal(rows[1].discountPercent,0);
 await assert.rejects(()=>batch({percent:10,targets:[{id:products[0].id,expected:20}]},{},new URL("https://example.test/api/admin/catalog")));assert.equal(calls.length,1);
});
