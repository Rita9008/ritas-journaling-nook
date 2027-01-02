// Local, dependency-free physical-size PDF writer. All product data remains in the owner's browser.
// Coordinates are millimetres measured from the paper's top-left; PDF uses points from bottom-left.
export const mmToPt=mm=>Number(mm)*72/25.4;
const n=x=>{if(!Number.isFinite(x))throw Error("Invalid PDF coordinate");return String(+x.toFixed(6));};
const enc=new TextEncoder(),ascii=s=>enc.encode(s),concat=parts=>{let len=0;for(const p of parts)len+=p.length;const out=new Uint8Array(len);let pos=0;for(const p of parts){out.set(p,pos);pos+=p.length;}return out;};
const stream=(dict,bytes)=>concat([ascii("<< "+dict+" /Length "+bytes.length+" >>\nstream\n"),bytes,ascii("\nendstream")]);
function pdfBytes(objects){
 const header=concat([ascii("%PDF-1.4\n%"),new Uint8Array([0xe2,0xe3,0xcf,0xd3]),ascii("\n")]),parts=[header],offsets=[0];let offset=header.length;
 for(let i=0;i<objects.length;i++){if(!objects[i])throw Error("Missing PDF object");offsets.push(offset);const chunk=concat([ascii((i+1)+" 0 obj\n"),typeof objects[i]==="string"?ascii(objects[i]):objects[i],ascii("\nendobj\n")]);parts.push(chunk);offset+=chunk.length;}
 const xref=offset,table="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 parts.push(ascii(table));return concat(parts);
}
function validSize(value){return Number.isFinite(value)&&value>0&&value<=1000;}
function bounds(x,y,w,h,W,H){return [x,y,w,h].every(Number.isFinite)&&w>0&&h>0&&x>=-1e-6&&y>=-1e-6&&x+w<=W+1e-5&&y+h<=H+1e-5;}
export function printCalibration(plan){const v=plan.v;if(v.printCalibrationEnabled!==true)return {enabled:false,scale:1,x:0,y:0};const scale=Number(v.printScale)/100,x=Number(v.printOffsetX),y=Number(v.printOffsetY);if(![scale,x,y].every(Number.isFinite)||scale<.9||scale>1.1||Math.abs(x)>30||Math.abs(y)>30||v.printScale===""||v.printOffsetX===""||v.printOffsetY==="")throw Error("打印校准需为 90–110% 缩放及 ±30 mm 偏移");return {enabled:true,scale,x,y};}
export function calibratedLabelPlacement(plan,item,enabled=true){const v=item.design||plan.v,c=enabled?printCalibration(plan):{scale:1,x:0,y:0};const x=c.x+Number(item.x)*c.scale,y=c.y+Number(item.y)*c.scale,w=Number(v.width)*c.scale,h=Number(v.height)*c.scale;if(!bounds(x,y,w,h,Number(plan.v.paperW),Number(plan.v.paperH)))throw Error("打印校准后 "+item.row.s.id+" 标签超出纸张；请减少偏移或缩放");return {x,y,w,h,scale:c.scale};}
export function validatePrintCalibration(plan){const c=printCalibration(plan);for(const page of plan.pages)for(const item of page)calibratedLabelPlacement(plan,item);return c;}
function qrContent(matrix,x,y,side,pageH){
 if(!Array.isArray(matrix)||matrix.length!==29||matrix.some(row=>!Array.isArray(row)||row.length!==29))throw Error("Invalid version-3 QR matrix");
 const total=37,mod=side/total,rect=(xx,yy,ww,hh)=>[mmToPt(xx),mmToPt(pageH-yy-hh),mmToPt(ww),mmToPt(hh)].map(n).join(" ")+" re";
 let out="q\n1 g "+rect(x,y,side,side)+" f\n0 g\n";
 // Black modules are lossless PDF vector rectangles; the white four-module quiet zone is explicit.
 for(let row=0;row<29;row++)for(let col=0;col<29;){if(!matrix[row][col]){col++;continue;}const start=col;while(col<29&&matrix[row][col])col++;out+=rect(x+(start+4)*mod,y+(row+4)*mod,(col-start)*mod,mod)+"\n";}
 return out+"f\nQ\n";
}
export function buildPhysicalLabelPdf(plan,rasters){
 const W=Number(plan.v.paperW),H=Number(plan.v.paperH);if(!validSize(W)||!validSize(H)||!plan.pages.length||plan.errors?.length)throw Error("Invalid print plan");
 validatePrintCalibration(plan);const objects=["<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None /PickTrayByPDFSize true >> >>",""],images=new Map(),pageIds=[];
 for(const page of plan.pages){
  const resources=new Set();let contents="";
  for(const item of page){
   const sku=item.row.s.id,v=item.design||plan.v,placement=calibratedLabelPlacement(plan,item),{x,y,w,h,scale}=placement,r=rasters.get(sku);
   if(!bounds(x,y,w,h,W,H)||!r||!Number.isInteger(r.widthPx)||!Number.isInteger(r.heightPx)||r.widthPx<1||r.heightPx<1||!(r.jpeg instanceof Uint8Array)||r.jpeg[0]!==255||r.jpeg[1]!==216||!bounds(r.qr.x,r.qr.y,r.qr.side,r.qr.side,Number(v.width),Number(v.height)))throw Error("Invalid label raster or placement: "+sku);
   let imageId=images.get(sku);if(!imageId){imageId=objects.length+1;images.set(sku,imageId);objects.push(stream("/Type /XObject /Subtype /Image /Width "+r.widthPx+" /Height "+r.heightPx+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",r.jpeg));}
   resources.add(imageId);
   contents+="q\n"+[mmToPt(w),0,0,mmToPt(h),mmToPt(x),mmToPt(H-y-h)].map(n).join(" ")+" cm\n/Im"+imageId+" Do\nQ\n";
   contents+=qrContent(r.qr.matrix,x+r.qr.x*scale,y+r.qr.y*scale,r.qr.side*scale,H);
  }
  const contentId=objects.length+1;objects.push(stream("",ascii(contents)));
  const pageId=objects.length+1,box="[0 0 "+n(mmToPt(W))+" "+n(mmToPt(H))+"]";pageIds.push(pageId);
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox "+box+" /CropBox "+box+" /Rotate 0 /Resources << /XObject << "+[...resources].map(id=>"/Im"+id+" "+id+" 0 R").join(" ")+" >> >> /Contents "+contentId+" 0 R >>");
 }
 objects[1]="<< /Type /Pages /Count "+pageIds.length+" /Kids ["+pageIds.map(id=>id+" 0 R").join(" ")+"] >>";return pdfBytes(objects);
}
export function buildCalibrationPdf(W,H){
 W=Number(W);H=Number(H);if(!validSize(W)||!validSize(H))throw Error("Invalid paper size");
 const inset=Math.min(5,W/5,H/5),length=Math.min(W,H)-inset*2>=100?100:Math.min(W,H)-inset*2>=50?50:Math.min(W,H)-inset*2>=10?10:Math.floor(Math.min(W,H)-inset*2);
 if(length<1)throw Error("Paper is too small");
 const p=(x,y)=>n(mmToPt(x))+" "+n(mmToPt(H-y)),line=(a,b,c,d)=>p(a,b)+" m "+p(c,d)+" l S\n";
 let data="0 G 0.6 w\n"+line(inset,inset,inset+length,inset)+line(inset,inset,inset,inset+length);
 for(let i=0;i<=length;i+=1){const tick=i%5===0?2:1;data+=line(inset+i,inset,inset+i,inset+tick)+line(inset,inset+i,inset+tick,inset+i);}
 for(const [x,y] of [[inset,inset],[W-inset,inset],[inset,H-inset],[W-inset,H-inset]]){data+=line(x-1,y,x+1,y)+line(x,y-1,x,y+1);}
 const caption=length+" mm ruler; marks "+n(inset)+" mm from edges";data+="BT /F1 6 Tf "+p(inset+2,inset+length+2< H-inset?inset+length+2:inset+4)+" Td ("+caption+") Tj ET\n";
 const box="[0 0 "+n(mmToPt(W))+" "+n(mmToPt(H))+"]";
 return pdfBytes(["<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None /PickTrayByPDFSize true >> >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>","<< /Type /Page /Parent 2 0 R /MediaBox "+box+" /CropBox "+box+" /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",stream("",ascii(data)),"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]);
}
function visibleColor(c){return !!c&&c!=="transparent"&&!/rgba\([^)]*,\s*0\s*\)$/.test(c);}
function localRect(el,base){const p=el.getBoundingClientRect();return {x:p.left-base.left,y:p.top-base.top,w:p.width,h:p.height};}
const safeImage=/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/i;
function loadImage(win,src){return new Promise((resolve,reject)=>{const img=new win.Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("标签背景图无法读取"));img.src=src;});}
function drawTextRuns(ctx,element,base,win){
 const doc=element.ownerDocument,style=win.getComputedStyle(element),box=localRect(element,base);
 if(visibleColor(style.backgroundColor)){ctx.fillStyle=style.backgroundColor;ctx.fillRect(box.x,box.y,box.w,box.h);}
 if(element.childNodes.length!==1||element.firstChild.nodeType!==3)throw Error("标签文字结构不支持 PDF 输出");
 const node=element.firstChild,text=node.textContent,range=doc.createRange(),runs=[];let offset=0;
 // DOM Range character boxes preserve the exact browser-computed wrapping and alignment.
 for(const ch of Array.from(text)){range.setStart(node,offset);offset+=ch.length;range.setEnd(node,offset);const rect=range.getBoundingClientRect();if(rect.width<.01||rect.height<.01)continue;const prior=runs[runs.length-1];if(prior&&Math.abs(prior.top-rect.top)<.75&&rect.left>=prior.right-.75){prior.text+=ch;prior.right=rect.right;prior.height=Math.max(prior.height,rect.height);}else runs.push({text:ch,left:rect.left,right:rect.right,top:rect.top,height:rect.height});}
 ctx.font=style.fontStyle+" "+style.fontWeight+" "+style.fontSize+" "+style.fontFamily;ctx.fillStyle=style.color;ctx.textBaseline="alphabetic";ctx.textAlign="left";
 for(const run of runs){const m=ctx.measureText(run.text),fs=parseFloat(style.fontSize),ascent=m.fontBoundingBoxAscent??fs*.8,descent=m.fontBoundingBoxDescent??fs*.2,y=run.top-base.top+(run.height-ascent-descent)/2+ascent;ctx.fillText(run.text,run.left-base.left,y,Math.max(.1,run.right-run.left+.25));}
}
function jpegBytes(canvas){return new Promise((resolve,reject)=>canvas.toBlob(async blob=>{if(!blob){reject(Error("无法编码标签图像"));return;}try{resolve(new Uint8Array(await blob.arrayBuffer()));}catch(e){reject(e);}},"image/jpeg",.98));}
/** Draw exactly the measured DOM label into a local 600-DPI image; QR remains vector in the PDF. */
export async function rasterizePhysicalLabel(element,design,matrix,dpi=600){
 const doc=element.ownerDocument,win=doc.defaultView,base=element.getBoundingClientRect(),style=win.getComputedStyle(element),W=Number(design.width),H=Number(design.height);
 if(!validSize(W)||!validSize(H)||base.width<=0||base.height<=0||dpi<300)throw Error("标签实际尺寸无效");
 const canvas=doc.createElement("canvas"),widthPx=Math.ceil(W/25.4*dpi),heightPx=Math.ceil(H/25.4*dpi);if(widthPx*heightPx>35e6)throw Error("标签尺寸过大，请分开导出");
 canvas.width=widthPx;canvas.height=heightPx;const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("浏览器无法创建 PDF 图像");
 ctx.scale(widthPx/base.width,heightPx/base.height);ctx.fillStyle="#fff";ctx.fillRect(0,0,base.width,base.height);
 if(visibleColor(style.backgroundColor)){ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,base.width,base.height);}
 const art=design.appearance.backgroundArt;if(art?.image){if(!safeImage.test(art.image))throw Error("标签背景图不支持本地 PDF");const img=await loadImage(win,art.image),ratio=art.fit==="contain"?Math.min(base.width/img.width,base.height/img.height):Math.max(base.width/img.width,base.height/img.height),w=img.width*ratio,h=img.height*ratio;ctx.save();ctx.globalAlpha=art.opacity;ctx.drawImage(img,(base.width-w)*art.x/100,(base.height-h)*art.y/100,w,h);ctx.restore();}
 const border=parseFloat(style.borderTopWidth)||0;if(border>0&&style.borderTopStyle!=="none"){ctx.save();ctx.strokeStyle=style.borderTopColor;ctx.lineWidth=border;if(style.borderTopStyle==="dashed")ctx.setLineDash([border*3,border*2]);if(style.borderTopStyle==="dotted")ctx.setLineDash([border,border*2]);ctx.strokeRect(border/2,border/2,base.width-border,base.height-border);ctx.restore();}
 for(const el of element.querySelectorAll(".label-field,.label-theme-icon"))drawTextRuns(ctx,el,base,win);
 const qr=element.querySelector(".label-qr");if(!qr)throw Error("标签二维码不存在");const q=localRect(qr,base),x=q.x/base.width*W,y=q.y/base.height*H,side=q.w/base.width*W,vertical=q.h/base.height*H;
 if(Math.abs(side-vertical)>.15||Math.abs(side-design.qrMM)>.3||!bounds(x,y,side,side,W,H))throw Error("实际二维码大小或位置不符合设计");
 ctx.fillStyle="#fff";ctx.fillRect(q.x,q.y,q.w,q.h);const jpeg=await jpegBytes(canvas);canvas.width=canvas.height=1;return {jpeg,widthPx,heightPx,qr:{x,y,side,matrix}};
}
export function downloadPhysicalPdf(doc,bytes,filename){
 const win=doc.defaultView,blob=new win.Blob([bytes],{type:"application/pdf"}),url=win.URL.createObjectURL(blob),a=doc.createElement("a");a.href=url;a.download=filename;doc.body.append(a);a.click();a.remove();win.setTimeout(()=>win.URL.revokeObjectURL(url),60000);
}
