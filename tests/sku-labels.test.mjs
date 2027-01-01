import {readFileSync} from "node:fs";
const admin=readFileSync(new URL("../admin.html",import.meta.url),"utf8"),labelSource=readFileSync(new URL("../sku-labels.js",import.meta.url),"utf8");
import assert from "node:assert/strict";
import {skuQrMatrix,skuQrSvg} from "../sku-qr.js";
import {actualLabelCount,exampleTemplate,validateTemplate,planLabelPages,renderLabelPages,deriveLabelGeometry,migrateLabelTemplate,applyUniformQuantity,paperSizes,normalizeFieldOrder,moveLabelField,normalizeFieldStyles,effectiveLabelFieldStyle,safeLabelBackground,backgroundAppearance} from "../sku-labels.js";
import {scanCode} from "../inventory-core.js";
const a={p:{id:"Molinta_003",name:"测试胶带"},s:{id:"Molinta_003-N75D13BC53EF9",parent:"Molinta_003",stock:2,style:"雾面PET",pack:"分装",price:2.8},detail:{material:"PET"},spec:"100cm",pricing:{price:2.8}},b={...a,s:{...a.s,id:"Molinta_003-NF84BF942215A",stock:0}},c={...a,s:{...a.s,id:"Molinta_003-NED100220E2E8",stock:""}};
assert.equal(actualLabelCount(a),2);assert.equal(actualLabelCount(b),0);assert.equal(actualLabelCount(c),0);
const template=validateTemplate(exampleTemplate,29);assert.equal(template.capacity,30);assert.ok(template.qrMM>=12);
const plan=planLabelPages([{row:a,qty:2},{row:b,qty:0},{row:c,qty:2}],exampleTemplate,30);
assert.equal(plan.total,4);assert.equal(plan.pages.length,2);assert.equal(plan.pages[0][0].slot,29);assert.equal(plan.pages[1][0].slot,0);
assert.ok(Math.abs(plan.pages[0][0].x-140.7)<1e-5);assert.equal(plan.pages[1][0].x,7.3);assert.equal(plan.pages[1][0].y,12.7);
const html=renderLabelPages(plan);assert.equal((html.match(/class="sku-label /g)||[]).length,4);assert.ok(html.includes("$2.80")&&html.includes(a.s.id)&&html.includes(c.s.id)&&!html.includes(b.s.id));assert.ok(!html.includes("测试胶带"));
const rich=planLabelPages([{row:a,qty:1}],{...exampleTemplate,fields:["name","material","style","pack","spec"]},1);assert.ok(renderLabelPages(rich).includes("测试胶带"));assert.ok(renderLabelPages(rich).includes("100cm"));
assert.throws(()=>validateTemplate({...exampleTemplate,paperW:40},1),/超出/);
assert.throws(()=>validateTemplate(exampleTemplate,31),/起印/);
assert.equal(validateTemplate({...exampleTemplate,width:80},1).cols,2);
assert.throws(()=>planLabelPages([{row:b,qty:0}],exampleTemplate),/尚无/);
assert.throws(()=>planLabelPages([{row:a,qty:-1}],exampleTemplate),/无效/);
assert.throws(()=>planLabelPages([{row:a,qty:2001}],exampleTemplate),/无效/);
for(const row of [a,b,c]){const m=skuQrMatrix(row.s.id);assert.equal(m.length,29);assert.ok(m.every(x=>x.length===29));assert.equal(scanCode(row.s.id,[a.s,b.s,c.s])[0].id,row.s.id);assert.ok(skuQrSvg(row.s.id).includes('viewBox="0 0 37 37"'));}
console.log("SKU QR matrix, scanner exact lookup, current-stock print count, manual zero-stock reprint, custom fields, and partially used page placement passed");
const design=planLabelPages([{row:a,qty:1}],{...exampleTemplate,theme:"wisteria",accent:"#8165a2",ink:"#49435b",background:"#f1faf6",icon:true,shop:"Rita’s Journaling Nook",contact:"test contact",fields:["shop","contact","price"]},1);const artwork=renderLabelPages(design);assert.ok(artwork.includes("Rita’s Journaling Nook")&&artwork.includes("test contact")&&artwork.includes("#f1faf6")&&artwork.includes("✿")&&artwork.includes("fill=\"white\""));

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+" != "+b);
const letter=deriveLabelGeometry({...exampleTemplate,layoutMode:"grid",paperW:215.9,paperH:279.4,left:5,right:6,top:8,bottom:9,gapX:3,gapY:2,cols:3,rows:8});
near(letter.width,(215.9-5-6-6)/3);near(letter.height,(279.4-8-9-14)/8);near(letter.slackX,0);near(letter.slackY,0);assert.equal(letter.capacity,24);
const a4=deriveLabelGeometry({...exampleTemplate,layoutMode:"size",paperW:210,paperH:297,left:4,right:4,top:5,bottom:5,gapX:2,gapY:3,width:50,height:25});
assert.equal(a4.cols,3);assert.equal(a4.rows,10);assert.equal(a4.width,50);assert.equal(a4.height,25);near(a4.slackX,48);near(a4.slackY,10);
const custom=deriveLabelGeometry({...exampleTemplate,layoutMode:"size",paperW:101.6,paperH:152.4,left:2,right:2,top:2,bottom:2,gapX:1.2,gapY:2.4,width:32,height:48});
assert.equal(custom.cols,2);assert.equal(custom.rows,2);near(custom.width,32);near(custom.height,48);
const switched=deriveLabelGeometry({...letter,layoutMode:"size"});assert.equal(switched.rows,letter.rows);assert.equal(switched.cols,letter.cols);near(switched.width,letter.width);
const old={...exampleTemplate};for(const k of ["layoutMode","paperPreset","orientation","right","bottom","gapX","gapY"])delete old[k];const migrated=deriveLabelGeometry(migrateLabelTemplate(old));assert.equal(migrated.cols,3);assert.equal(migrated.rows,10);near(migrated.width,63.5);near(migrated.height,25.4);near(migrated.gapX,3.2);near(migrated.left,7.3);
assert.throws(()=>deriveLabelGeometry({...letter,gapX:500}),/超出/);assert.throws(()=>deriveLabelGeometry({...letter,left:220}),/边距/);assert.throws(()=>deriveLabelGeometry({...letter,rows:0}),/不合法/);assert.throws(()=>validateTemplate({...exampleTemplate,layoutMode:"size",width:500},1),/超出/);assert.throws(()=>validateTemplate({...exampleTemplate,layoutMode:"grid",rows:2,cols:3},7),/起印/);
assert.deepEqual(paperSizes.Letter,[215.9,279.4]);assert.deepEqual(paperSizes.A4,[210,297]);
const selection=new Map([[a.s.id,{qty:2,manual:false}],[b.s.id,{qty:0,manual:false}]]);applyUniformQuantity(selection,[a,b,c],"uniform",5);assert.equal(selection.get(a.s.id).qty,5);assert.equal(selection.get(b.s.id).qty,5);assert.equal(selection.has(c.s.id),false);applyUniformQuantity(selection,[a,b,c],"uniform",0);assert.equal(selection.get(a.s.id).qty,0);applyUniformQuantity(selection,[a,b,c],"stock");assert.equal(selection.get(a.s.id).qty,2);assert.equal(selection.get(b.s.id).qty,0);assert.equal(selection.get(a.s.id).manual,false);assert.throws(()=>applyUniformQuantity(new Map(),[a],"uniform",1),/勾选/);assert.throws(()=>applyUniformQuantity(selection,[a],"uniform",NaN),/整数/);
console.log("Bidirectional label geometry, legacy presets, exact dimensions, asymmetric margins, remaining slack, and selected-only uniform quantity passed");

const rollTemplate={...exampleTemplate,outputMode:"roll",rollW:50,rollH:30,paperW:210,paperH:297,cols:3,rows:10,theme:"wisteria",background:"#f1faf6",ink:"#49435b",accent:"#8165a2",fields:["sku","price"]};
const roll=deriveLabelGeometry(rollTemplate);assert.equal(roll.capacity,1);assert.equal(roll.paperW,50);assert.equal(roll.paperH,30);assert.equal(roll.left,0);assert.equal(roll.top,0);assert.equal(roll.cols,1);assert.equal(roll.rows,1);
const thermal=planLabelPages([{row:a,qty:200},{row:b,qty:100}],rollTemplate,1);
assert.equal(thermal.pages.length,300);assert.equal(thermal.total,300);assert.ok(thermal.pages.every(p=>p.length===1&&p[0].slot===0&&p[0].x===0&&p[0].y===0));assert.equal(thermal.pages[199][0].row.s.id,a.s.id);assert.equal(thermal.pages[200][0].row.s.id,b.s.id);
assert.equal(thermal.v.appearance.ink,"#000000");assert.equal(thermal.v.appearance.background,"#ffffff");assert.equal(thermal.v.appearance.accent,"#000000");
const thermalHtml=renderLabelPages(thermal);assert.equal((thermalHtml.match(/class="label-page label-roll-page"/g)||[]).length,300);assert.equal((thermalHtml.match(/<svg /g)||[]).length,300);assert.ok(thermalHtml.includes("width:50mm;height:30mm"));
assert.throws(()=>validateTemplate(rollTemplate,2),/起印/);assert.throws(()=>validateTemplate({...rollTemplate,rollW:10},1),/14–300/);assert.throws(()=>validateTemplate({...rollTemplate,rollH:500},1),/14–300/);
const again=deriveLabelGeometry({...rollTemplate,outputMode:"sheet"});assert.equal(again.paperW,210);assert.equal(again.width,63.5);assert.ok(again.capacity>1);
console.log("300-label thermal queue: exact 50 x 30 dimensions, mono design, one page each, original order, stock-independent generation, sheet mode retained");

assert.ok(admin.includes('viewport-fit=cover')&&admin.includes('aria-expanded="false"')&&admin.includes('id="adminMenuShade"')&&admin.includes('env(safe-area-inset-top)'));
assert.ok(admin.includes('@media screen and (max-width:390px)')&&admin.includes('min-height:44px')&&admin.includes('overflow:auto;overscroll-behavior-inline:contain'));
assert.ok(labelSource.includes('热敏卷纸 · 每张独立标签')&&labelSource.includes('grid-template-columns:26px minmax(0,1fr) 76px')&&labelSource.includes('@page{size:')&&labelSource.includes('break-after:page'));

const designOrder=normalizeFieldOrder(["shop","price","sku"],["shop","price","sku"]);assert.deepEqual(designOrder.slice(0,4),["shop","qr","price","sku"]);
const moved=moveLabelField(designOrder,["shop","price","sku"],"sku",-1);assert.deepEqual(moved.filter(k=>["shop","price","sku"].includes(k)),["shop","sku","price"]);
const styles=normalizeFieldStyles({shop:{size:7,color:"#a86477",weight:"700"},price:{size:18,color:"#123456",weight:"600"},sku:{size:99,color:"javascript:bad",weight:"x"}});
assert.equal(styles.shop.size,7);assert.equal(styles.price.size,18);assert.equal(styles.sku,undefined);
const customized={...exampleTemplate,fieldOrder:moved,fields:["shop","price","sku"],fieldStyles:styles,textPt:10,textWeight:"600",shop:"My Shop"};
const customV=validateTemplate(customized),roundtrip=validateTemplate(JSON.parse(JSON.stringify(customized)));
assert.deepEqual(customV.fields,["shop","sku","price"]);assert.deepEqual(customV.fields,roundtrip.fields);assert.deepEqual(customV.fieldStyles,roundtrip.fieldStyles);assert.equal(effectiveLabelFieldStyle(customV,"sku").size,10);assert.equal(effectiveLabelFieldStyle(customV,"sku").weight,"600");
const art=renderLabelPages(planLabelPages([{row:a,qty:1}],customized));assert.ok(art.indexOf("My Shop")<art.indexOf("$2.80"));assert.ok(art.includes("font-size:7pt;color:#a86477;font-weight:700"));assert.ok(art.includes("font-size:18pt;color:#123456;font-weight:600"));
const mono=validateTemplate({...customized,outputMode:"roll",rollW:50,rollH:30});assert.equal(effectiveLabelFieldStyle(mono,"price").color,"#000000");
assert.ok(labelSource.includes('oldTop=preview.scrollTop')&&labelSource.includes('if(document.activeElement!==n)')&&labelSource.includes('b.focus({preventScroll:true})')&&labelSource.includes('if(!batchOpen)'));
console.log("Master design field ordering, independent colors and size/weight, template roundtrip, mono thermal, and stable preview controls passed");

const decorated={...customized,designLayout:"columns",layoutZone:"left",borderStyle:"dashed",borderWidth:.4,borderColor:"#aa3366",custom2:"✿ custom",fields:["shop","price","sku","custom2"],fieldStyles:{...styles,shop:{...styles.shop,align:"left"},custom2:{size:9,align:"right"}}};
const dv=validateTemplate(decorated),dh=renderLabelPages(planLabelPages([{row:a,qty:1}],decorated));assert.equal(dv.direction,"row-reverse");assert.equal(dv.borderWidth,.4);assert.ok(dh.includes("border:0.4mm dashed #aa3366"));assert.ok(dh.includes("text-align:left"));assert.ok(dh.includes("✿ custom"));assert.equal(validateTemplate({...decorated,outputMode:"roll",rollW:50,rollH:30}).borderColor,"#000000");
assert.ok(labelSource.includes("label-design-left")&&labelSource.includes("position:sticky;top:66px")&&labelSource.includes("应用并预览整批"));

const stack={...exampleTemplate,outputMode:"roll",rollW:30,rollH:40,designLayout:"stack",fields:["shop","price","sku"],fieldOrder:["shop","qr","sku","price"],fieldStyles:{shop:{size:7,font:"script",align:"center"},price:{size:9,weight:"700"}},qrSize:14};
const stackV=validateTemplate(stack),stackH=renderLabelPages(planLabelPages([{row:a,qty:1}],stack));assert.deepEqual(stackV.elements,["shop","qr","sku","price"]);assert.ok(stackH.indexOf('data-label-element="shop"')<stackH.indexOf('data-label-element="qr"'));assert.ok(stackH.indexOf('data-label-element="qr"')<stackH.indexOf('data-label-element="sku"'));assert.ok(stackH.includes("Snell Roundhand"));assert.equal(stackV.qrMM,14);
const qrFirst=moveLabelField(stack.fieldOrder,stack.fields,"qr",-1);assert.equal(qrFirst[0],"qr");const qrNext=moveLabelField(qrFirst,stack.fields,"qr",1);assert.deepEqual(qrNext.slice(0,2),["shop","qr"]);
for(const side of ["right","left"]){const col={...stack,designLayout:"columns",layoutZone:side,rollW:40,rollH:30,qrSize:12};const cv=validateTemplate(col);assert.equal(cv.horizontal,true);assert.equal(cv.direction,side==="left"?"row-reverse":"row");assert.equal(cv.qrMM,12);}
const zones={...stack,designLayout:"zones",rollW:40,rollH:40,qrSize:12,fieldStyles:{shop:{zone:1,font:"script"},qr:{zone:3},sku:{zone:2},price:{zone:4}}};
const zv=validateTemplate(zones),zh=renderLabelPages(planLabelPages([{row:a,qty:1}],zones));assert.deepEqual(zv.positions,{shop:1,qr:3,sku:2,price:4});assert.equal((zh.match(/class="label-zone" data-zone=/g)||[]).length,4);assert.ok(zh.includes('data-zone="3"><div class="label-qr" data-label-element="qr"'));assert.throws(()=>validateTemplate({...zones,rollH:20},1),/二维码区太小/);
const zoneBack=validateTemplate(JSON.parse(JSON.stringify(zones)));assert.deepEqual(zoneBack.positions,zv.positions);assert.equal(zoneBack.fieldStyles.shop.font,"script");
const oldLayout={...exampleTemplate,fieldOrder:["shop","price","sku"],fields:["shop","price","sku"]};delete oldLayout.designLayout;const legacyV=validateTemplate(oldLayout);assert.equal(legacyV.designLayout,"auto");assert.equal(legacyV.elements[0],"shop");assert.equal(legacyV.elements[1],"qr");assert.equal(legacyV.qrMM>=12,true);
assert.ok(labelSource.includes("data-field-font")&&labelSource.includes("data-field-zone")&&labelSource.includes("label-design-right")&&labelSource.includes('labelOverflow(label)'));
console.log("Mandatory sortable QR, brand above QR, left/right columns, four independent zones, font families, legacy layout, and unsafe QR size rejection passed");

const automatic={...exampleTemplate,designLayout:"auto",layoutZone:"left",fields:["shop","price","sku","custom"],fieldOrder:["shop","custom","qr","sku","price"],custom:"Top line",shop:"Rita Brand"};
const autoV=validateTemplate(automatic),autoHtml=renderLabelPages(planLabelPages([{row:a,qty:2}],automatic));
assert.equal(autoV.autoHybrid,true);assert.deepEqual(autoV.beforeQr,["shop","custom"]);assert.deepEqual(autoV.afterQr,["sku","price"]);assert.equal(autoV.direction,"row");
assert.ok(autoHtml.includes('class="label-auto-prefix"'));assert.ok(autoHtml.indexOf('data-label-element="shop"')<autoHtml.indexOf('data-label-element="qr"'));assert.ok(autoHtml.indexOf('data-label-element="custom"')<autoHtml.indexOf('data-label-element="qr"'));assert.ok(autoHtml.indexOf('data-label-element="qr"')<autoHtml.indexOf('data-label-element="sku"'));
const oldSaved={...automatic,fieldOrder:["shop","brand","sku","price"],fields:["shop","brand","sku","price"]};delete oldSaved.designLayout;const savedV=validateTemplate(JSON.parse(JSON.stringify(oldSaved)));assert.deepEqual(savedV.beforeQr,["shop","brand"]);assert.equal(savedV.elements[2],"qr");const savedHtml=renderLabelPages(planLabelPages([{row:a,qty:1}],oldSaved));assert.ok(savedHtml.indexOf('data-label-element="shop"')<savedHtml.indexOf('data-label-element="qr"'));
const narrow={...automatic,outputMode:"roll",rollW:30,rollH:40,qrSize:12};const narrowH=renderLabelPages(planLabelPages([{row:a,qty:1}],narrow));assert.ok(narrowH.includes("label-stack"));assert.ok(narrowH.indexOf('data-label-element="shop"')<narrowH.indexOf('data-label-element="qr"'));
assert.ok(labelSource.includes('class="label-element-options"')&&labelSource.includes('row.style.order=String')&&labelSource.includes('纸张与标签尺寸 · 可收起'));
console.log("Automatic order beats old hidden placement; prefix above QR and suffix after QR for wide and narrow templates, compact field controls passed");

const bg="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
assert.equal(safeLabelBackground(bg),bg);assert.equal(safeLabelBackground("https://example.com/a.png"),"");assert.equal(safeLabelBackground("data:image/svg+xml;base64,PHN2Zz4="),"");assert.equal(safeLabelBackground("data:image/png;base64,"+"a".repeat(160001)),"");
const artT={...automatic,backgroundImage:bg,backgroundOpacity:35,backgroundFit:"contain",backgroundX:20,backgroundY:80};
const artV=validateTemplate(artT),artHtml=renderLabelPages(planLabelPages([{row:a,qty:300}],artT));assert.equal(artV.appearance.backgroundArt.opacity,.35);assert.equal(artV.appearance.backgroundArt.fit,"contain");assert.equal(artHtml.split(bg).length-1,1);assert.equal((artHtml.match(/class="label-bg-art"/g)||[]).length,300);assert.ok(artHtml.includes("--label-bg-position:20% 80%")&&artHtml.includes("--label-bg-opacity:0.35"));
const rollArt=validateTemplate({...artT,outputMode:"roll",rollW:40,rollH:50});assert.equal(rollArt.appearance.backgroundArt.image,"");assert.ok(!renderLabelPages(planLabelPages([{row:a,qty:2}],{...artT,outputMode:"roll",rollW:40,rollH:50})).includes(bg));
assert.ok(labelSource.includes(".sku-label.has-label-bg .label-field")&&labelSource.includes("background:#fff")&&labelSource.includes('accept="image/png,image/jpeg,image/webp"')&&labelSource.includes("label-selection-panel .label-filters{display:flex"));
console.log("Local raster background validation, shared 300-label image, opacity/position, opaque QR/text, thermal removal, and compact desktop controls passed");
