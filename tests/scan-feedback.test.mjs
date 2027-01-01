import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {createScanAudio,createCameraGate} from "../scan-feedback.js";
import {skuQrMatrix} from "../sku-qr.js";
import {scanCode} from "../inventory-core.js";
const events=[],storage={value:null,getItem(){return this.value},setItem(k,v){this.value=v}};
class MockAudio {constructor(){this.state="suspended";this.currentTime=10;this.destination={};}resume(){this.state="running";return Promise.resolve();}createOscillator(){return {frequency:{setValueAtTime:(f,t)=>events.push([f,t])},connect(){},disconnect(){},start(){},stop(){}};}createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}}
const audio=createScanAudio({Context:MockAudio,storage});assert.equal(audio.enabled,true);assert.equal(await audio.cue(true),false);assert.equal(events.length,0);assert.equal(await audio.unlock(),true);assert.equal(await audio.cue(true),true);assert.equal(events.length,1);assert.equal(events[0][0],1000);await audio.cue(false);assert.equal(events.length,3);assert.deepEqual(events.slice(1).map(x=>x[0]),[550,450]);audio.setEnabled(false);assert.equal(await audio.cue(true),false);assert.equal(events.length,3);assert.equal(createScanAudio({Context:MockAudio,storage}).enabled,false);assert.equal(await createScanAudio({}).unlock(),false);
const gate=createCameraGate();assert.equal(gate.observe("SKU",0),"accept");gate.markAccepted(true);assert.equal(gate.observe("SKU",100),"none");assert.equal(gate.observe("SKU",560),"duplicate");assert.equal(gate.observe("SKU",700),"none");assert.equal(gate.observe("",1400),"none");assert.equal(gate.observe("SKU",1500),"accept");gate.markAccepted(false);assert.equal(gate.observe("SKU",1600),"none");assert.equal(gate.observe("SKU",2100),"none");assert.equal(gate.observe("OTHER",2200),"accept");
const source=readFileSync(new URL("../vendor/jsQR.js",import.meta.url),"utf8"),box={self:{},Uint8ClampedArray};vm.runInNewContext(source,box);const decode=box.self.jsQR;
for(const sku of ["Molinta_003-N75D13BC53EF9","Nature-020","Food-028","Molinta_001-B"]){const matrix=skuQrMatrix(sku),scale=6,N=(matrix.length+8)*scale,data=new Uint8ClampedArray(N*N*4);data.fill(255);for(let y=0;y<matrix.length;y++)for(let x=0;x<matrix.length;x++)if(matrix[y][x])for(let j=0;j<scale;j++)for(let i=0;i<scale;i++){const k=((y+4)*scale+j)*N+(x+4)*scale+i;data[k*4]=data[k*4+1]=data[k*4+2]=0;}const got=decode(data,N,N,{inversionAttempts:"attemptBoth"})?.data;assert.equal(got,sku);assert.equal(scanCode(got,[{id:sku,parent:"PARENT"}])[0].id,sku);}
assert.equal(scanCode("unknown",[{id:"SKU",parent:"PARENT"}]).length,0);
const inv=readFileSync(new URL("../inventory-ui.js",import.meta.url),"utf8"),labels=readFileSync(new URL("../sku-labels.js",import.meta.url),"utf8");
assert.ok(inv.includes("old.quantity+n")&&inv.includes("if(scan)void scanCue(true)")&&inv.includes("if(scan)void scanCue(false)")&&inv.includes("未重复计数"));
assert.ok(labels.includes("该 SKU 已选，未重复添加")&&labels.includes("bindQrCamera"));
console.log("Audio mock single/double cues, gesture-unlocked default, mute, held-camera duplicate then intentional rescan, and four real QR decoder fixtures passed");
