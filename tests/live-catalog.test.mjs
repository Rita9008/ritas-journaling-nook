import assert from "node:assert/strict";
import {buildLiveCatalog} from "../live-catalog.js";
const p={id:"Molinta_001",name:"Paper",status:"Active",style:"默认款",spec:"默认款：分装@30枚、整本@90页",legacySeriesPrice:6,legacySeriesStock:8,styleDetails:JSON.stringify([{style:"默认款",material:"纸"}]),purchaseRmb:77,note:"PRIVATE"};
const p2={...p,id:"Hidden",status:"Hidden"};
const p3={...p,id:"Molinta_002",name:"Tape",style:"和纸 | PET",spec:"和纸：分装@100cm、整卷@5m | PET：分装@100cm、整卷@5m",legacySeriesPrice:3,legacySeriesStock:50};
const s={id:"SKU1",parent:p.id,style:"",pack:"分装",spec:"30枚",status:"Draft",price:6.8,stock:1,purchaseRmb:13,notes:"PRIVATE"};
const s2={id:"SKU2",parent:p.id,style:"",pack:"整本",spec:"90页",status:"Active",price:16,stock:0,purchaseRmb:13};
const mismatch={id:"sku3",parent:p3.id,style:"PET",pack:"分装",spec:"30cm",status:"Active",price:4,stock:3,image:"https://example.com/wrong.jpg"};
const missing={id:"sku4",parent:p3.id,style:"和纸",pack:"分装",spec:"100cm",status:"Active",price:undefined,stock:"",image:"https://example.com/washi.jpg"};
const data={date:"2026-12-31T18:00:00Z",products:[p,p2,p3],skus:[s,s2,mismatch,missing,{...s,id:"skuHidden",parent:p2.id,status:"Active"}]};
const pub=buildLiveCatalog(data),owner=buildLiveCatalog(data,{owner:true});
assert.equal(pub.items.length,2);assert.equal(pub.items[0].options.length,1);assert.equal(pub.items[0].options[0].stock,0);
assert.equal(pub.items[1].options.length,0);assert.ok(!("legacySeriesStock" in pub.items[1]));
assert.ok(!("legacySeriesPrice" in pub.items[0]));assert.ok(!("legacySeriesStock" in pub.items[0]));assert.equal(owner.items[0].legacySeriesPrice,6);assert.equal(owner.items[0].legacySeriesStock,8);
assert.equal(owner.items[0].options[0].price,6.8);assert.equal(owner.items[0].options[0].stock,1);
assert.equal(owner.items[0].options[0].status,"Draft");assert.equal(owner.items[0].options[0].publicVisible,false);
assert.equal(owner.items[2].options[1].price,null);assert.equal(owner.items[2].options[1].stock,null);
for(const out of [pub,owner]){assert.ok(!JSON.stringify(out).includes("PRIVATE"));assert.ok(!JSON.stringify(out).includes("purchaseRmb"))}
assert.ok(!("mainSpec" in pub.items[0]));assert.ok(!("status" in pub.items[0].options[0]));
const duplicate=buildLiveCatalog({...data,skus:[...data.skus,{...s2,id:"SKU5"}]});
assert.equal(duplicate.items[0].options.length,0);
console.log("Live catalog: public projection and owner reconciliation fixtures passed.");

const edited=buildLiveCatalog({...data,products:[{...p,name:"Paper revised",image:"https://example.com/new.jpg"},p2,{...p3,status:"Hidden"}],skus:data.skus.map(x=>x.id==="SKU1"?{...x,status:"Active",price:7.5,stock:12}:x)});
assert.equal(edited.items.length,1);
assert.equal(edited.items[0].name,"Paper revised");
assert.equal(edited.items[0].image,"https://example.com/new.jpg");
assert.equal(edited.items[0].options.find(x=>x.id==="SKU1").price,7.5);
assert.equal(edited.items[0].options.find(x=>x.id==="SKU1").stock,12);
assert.ok(!edited.items.some(x=>x.id==="Molinta_002"));
console.log("Live catalog: modified MAIN/SKU values reflected without a code deploy.");

assert.deepEqual(pub.items[1].styles.map(s=>s.style),["和纸","PET"]);
assert.equal(pub.items[1].styles[0].styleImage,"https://example.com/washi.jpg");
assert.equal(pub.items[1].styles[1].styleImage,undefined);
assert.equal(pub.items[0].styles[0].style,"默认款");
assert.ok(!JSON.stringify(pub.items[1].styles).includes("price"));console.log("Styles remain browseable without revealing draft prices; only explicit current image overrides used.");
