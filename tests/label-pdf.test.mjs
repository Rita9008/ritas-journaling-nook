import assert from "node:assert/strict";
import {buildPhysicalLabelPdf,buildCalibrationPdf,mmToPt} from "../label-pdf.js";
import {planLabelPages,exampleTemplate,deriveLabelGeometry} from "../sku-labels.js";
import {skuQrMatrix} from "../sku-qr.js";
// Valid compact baseline JPEG fixture (one neutral-grey RGB pixel, all-zero coefficients).
const jpg=new Uint8Array([255,216,255,219,0,67,0,...Array(64).fill(1),255,192,0,17,8,0,1,0,1,3,1,17,0,2,17,0,3,17,0,255,196,0,20,0,1,...Array(15).fill(0),0,255,196,0,20,16,1,...Array(15).fill(0),0,255,218,0,12,3,1,0,2,0,3,0,0,63,0,3,255,217]);
const latin=bytes=>{let out="";for(let i=0;i<bytes.length;i+=16384)out+=String.fromCharCode(...bytes.subarray(i,i+16384));return out;};
const n=x=>String(+x.toFixed(6)),mm=x=>n(mmToPt(x)),r={p:{id:"Nature",name:"Nature"},s:{id:"Nature-021",stock:6,style:"Lemon Light Notes 2",pack:"整包"},detail:{material:"Mixed paper"},spec:"25枚",pricing:{price:6}},b={...r,s:{...r.s,id:"Nature-020"},pricing:{price:4.5}};
function checkXref(bytes){
 const str=latin(bytes),start=Number(str.match(/startxref\n(\d+)\n%%EOF/)[1]);assert.equal(str.slice(start,start+4),"xref");const rows=str.slice(start).split("\n"),count=Number(rows[1].split(" ")[1]);for(let i=1;i<count;i++){const off=Number(rows[i+2].slice(0,10));assert.equal(str.slice(off,off+String(i).length+6),i+" 0 obj");}return str;
}
function imageFor(item,v){return {widthPx:1,heightPx:1,jpeg:jpg,qr:{x:.5,y:.5,side:v.qrMM,matrix:skuQrMatrix(item.row.s.id)}};}
const fixed={...exampleTemplate,layoutMode:"grid",paperPreset:"Letter",paperW:215.9,paperH:279.4,left:5,right:5,top:21,bottom:21,gapX:1,gapY:1,cols:8,rows:7,fields:["sku"],qrSize:"",textPt:6};
const g=deriveLabelGeometry(fixed);assert.equal(g.width,24.8625);assert.ok(Math.abs(g.height-33.057142857)<1e-8);
const plan=planLabelPages([{row:r,qty:55},{row:b,qty:1}],fixed,1);assert.equal(plan.pages.length,1);assert.equal(plan.pages[0].length,56);assert.equal(plan.pages[0][0].x,5);assert.equal(plan.pages[0][0].y,21);const last=plan.pages[0][55];assert.ok(Math.abs(last.x-186.0375)<1e-7);assert.ok(Math.abs(last.y-225.342857)<1e-6);assert.ok(Math.abs(215.9-last.x-g.width-5)<1e-7);assert.ok(Math.abs(279.4-last.y-g.height-21)<1e-7);
const raster=new Map([[r.s.id,imageFor(plan.pages[0][0],plan.pages[0][0].design)],[b.s.id,imageFor(last,last.design)]]),bytes=buildPhysicalLabelPdf(plan,raster),str=checkXref(bytes);
assert.ok(str.includes("/MediaBox [0 0 612 792] /CropBox [0 0 612 792]"));assert.ok(str.includes("/PrintScaling /None"));assert.equal((str.match(/\/Subtype \/Image/g)||[]).length,2);assert.equal((str.match(/\/Im\d+ Do/g)||[]).length,56);assert.ok(str.includes([mm(g.width),0,0,mm(g.height),mm(5),mm(279.4-21-g.height)].join(" ")+" cm"));assert.ok(str.includes([mm(g.width),0,0,mm(g.height),mm(last.x),mm(279.4-last.y-g.height)].join(" ")+" cm"));
assert.equal((str.match(/1 g /g)||[]).length,56);assert.equal((str.match(/0 g\n/g)||[]).length,56);assert.ok(str.includes([mm(5.5),mm(279.4-21.5-12.5),mm(12.5),mm(12.5)].join(" ")+" re"));
assert.ok(checkXref(buildCalibrationPdf(215.9,279.4)).includes("50 mm ruler"));
for(const [w,h] of [[20,30],[30,40],[30,20],[40,30]]){const t={...exampleTemplate,outputMode:"roll",rollW:w,rollH:h,fields:["sku"],textPt:6,skuOverrides:{[b.s.id]:{qrSize:12}}},p=planLabelPages([{row:r,qty:2},{row:b,qty:1}],t),map=new Map([[r.s.id,imageFor(p.pages[0][0],p.pages[0][0].design)],[b.s.id,imageFor(p.pages[2][0],p.pages[2][0].design)]]),s=checkXref(buildPhysicalLabelPdf(p,map));assert.equal((s.match(/\/MediaBox/g)||[]).length,3);assert.ok(s.includes("/MediaBox [0 0 "+mm(w)+" "+mm(h)+"]"));assert.ok(s.includes([mm(w),0,0,mm(h),0,0].join(" ")+" cm"));assert.equal((s.match(/\/Im\d+ Do/g)||[]).length,3);}
assert.throws(()=>buildPhysicalLabelPdf(plan,new Map()),/Invalid label raster/);
const moved={...plan,pages:[[...plan.pages[0].slice(0,55),{...last,x:215.9}]]};assert.throws(()=>buildPhysicalLabelPdf(moved,raster),/Invalid label raster or placement/);
console.log("Actual binary PDF: valid xref offsets, user Letter 612×792 pt 56-slot fixture with exact first/last placements, vector QR quiet zone, multipage rolls, calibration PDF, missing/out-of-bounds labels rejected.");
