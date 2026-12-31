/* Owner homepage editor; all writes use the existing authenticated Worker. */
(function(){
const api="/api/admin/homepage";
const fields=[["titleEn","英文标题",60],["titleZh","中文标题",35],["subtitleEn","英文副标题（可留空）",110],["subtitleZh","中文副标题（可留空）",65],["ctaEn","英文按钮文字",25],["ctaZh","中文按钮文字",14]];
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n};
async function req(method="GET",body){const r=await fetch(api,{method,credentials:"same-origin",cache:"no-store",...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({error:"接口未就绪，请刷新或核实部署"}));if(!r.ok)throw Error(d.error||"请求失败");return d}
async function compress(file){if(!file||file.size>30*1024*1024)throw Error("请选择小于30MB的图片");const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();if(!im.naturalWidth||!im.naturalHeight)throw Error("无法读取图片");const cv=document.createElement("canvas");let size=1200;while(size>=360){const scale=Math.min(1,size/Math.max(im.naturalWidth,im.naturalHeight));cv.width=Math.max(1,Math.round(im.naturalWidth*scale));cv.height=Math.max(1,Math.round(im.naturalHeight*scale));const ctx=cv.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(im,0,0,cv.width,cv.height);for(const quality of [.9,.8,.7,.58]){const data=cv.toDataURL("image/jpeg",quality);if(data.length<=200000)return data}size=Math.floor(size*.78)}throw Error("图片无法压缩，请换一张")}finally{URL.revokeObjectURL(url)}}
window.mountHomepageEditor=async function(root){
 if(!root)return;
 const note=el("p","note","正在读取首页活动…"),controls=el("div","actions"),refresh=el("button","","重新读取"),save=el("button","primary","保存并发布设置"),view=el("a","primary","打开顾客商城 ↗"),area=el("div");
 view.href="/";view.target="_blank";view.rel="noopener";refresh.type=save.type="button";save.disabled=true;controls.append(refresh,save,view);root.replaceChildren(note,controls,area);
 let config=null,dirty=false,busy=false,pending=0;
 const types={seasonal:"季度限定",new:"新品上线",featured:"本月主推",sale:"优惠专题",custom:"自定义专题"};
 const makeSlide=()=>({id:"campaign-"+crypto.randomUUID(),type:"custom",enabled:false,template:"wisteria",titleEn:"Curated collection",titleZh:"主题精选",subtitleEn:"",subtitleZh:"",ctaEn:"Explore",ctaZh:"去看看",product:"",start:"",end:"",image:"",fit:"contain",transition:"gradient",strength:65,decor:"auto",motion:"float",targetMode:"all",ids:[],category:"",keywords:"",sort:"default"});
 const changed=()=>{dirty=true;note.textContent="未保存修改 · 保存后所有主题共享；启用且日期有效的活动才会展示。"};
 const toggle=()=>{save.disabled=busy||pending>0||!config;refresh.disabled=busy||pending>0;area.inert=busy;};
 const control=(parent,label,node)=>{const wrap=el("label","",label);wrap.append(node);parent.append(wrap);return node};
 function render(){
  area.replaceChildren();
  const global=el("div","panel"),settings=el("div","fields"),auto=el("input"),speed=el("select"),add=el("button","primary","＋ 新增宣传页（"+config.slides.length+"/5）");
  auto.type="checkbox";auto.checked=config.autoplay!==false;auto.onchange=()=>{config.autoplay=auto.checked;changed()};control(settings,"自动播放",auto);
  for(const n of [5,7,10]){const o=el("option","",n+" 秒 / 页");o.value=n;speed.append(o)}speed.value=config.seconds||7;speed.onchange=()=>{config.seconds=Number(speed.value);changed()};control(settings,"轮播速度",speed);
  add.type="button";add.disabled=config.slides.length>=5;add.onclick=()=>{if(pending||busy||config.slides.length>=5)return;config.slides.push(makeSlide());changed();render()};global.append(el("h2","","轮播设置"),settings,add);area.append(global);
  config.slides.forEach((s,i)=>{
   const section=el("section","panel"),title=el("h2","",String(i+1).padStart(2,"0")+" · "+(types[s.type]||"活动")),status=el("p","muted"),form=el("div","fields"),preview=el("div"),desktop=el("div"),mobile=el("div"),uploadRow=el("div","actions");
   const update=()=>{desktop.replaceChildren(window.RitaCampaignUI.card(s,"en",{preview:true}));mobile.replaceChildren(window.RitaCampaignUI.card(s,"zh",{compact:true,preview:true}));status.textContent=(s.enabled?"已勾选启用":"草稿 / 不展示")+" · "+(s.start||"不限开始")+" 至 "+(s.end||"不限结束");};
   const input=(key,label,max,type="text")=>{const n=el("input");n.type=type;n.value=s[key]||"";if(max)n.maxLength=max;n.oninput=()=>{s[key]=n.value;changed();update()};control(form,label,n);return n};
   const enable=el("input");enable.type="checkbox";enable.checked=s.enabled;enable.onchange=()=>{s.enabled=enable.checked;changed();update()};const enabledLabel=el("label");enabledLabel.style.cssText="display:flex;gap:8px;align-items:center";enabledLabel.append(enable,document.createTextNode("启用此活动（按日期自动显示）"));
   const ops=el("div","actions");for(const [label,action,disabled] of [["↑ 上移",()=>{[config.slides[i-1],config.slides[i]]=[config.slides[i],config.slides[i-1]]},i===0],["↓ 下移",()=>{[config.slides[i+1],config.slides[i]]=[config.slides[i],config.slides[i+1]]},i===config.slides.length-1],["复制",()=>{config.slides.splice(i+1,0,{...JSON.parse(JSON.stringify(s)),id:makeSlide().id,enabled:false})},config.slides.length>=5],["删除",()=>{if(!confirm("删除此宣传页？保存后生效。"))return false;config.slides.splice(i,1)},false]]){const b=el("button","",label);b.type="button";b.disabled=disabled;b.onclick=()=>{if(pending||busy)return;if(action()===false)return;changed();render()};ops.append(b)}
   const selectField=(key,label,choices,after)=>{const n=el("select");for(const [v,name] of choices){const o=el("option","",name);o.value=v;n.append(o)}n.value=s[key];n.onchange=()=>{s[key]=n.value;changed();update();if(after)after()};control(form,label,n);return n};
   selectField("type","活动类型",Object.entries(types),()=>{title.textContent=String(i+1).padStart(2,"0")+" · "+types[s.type]});
   selectField("transition","图片与文案融合",[["none","无过渡"],["gradient","柔和渐变"],["glass","毛玻璃"],["veil","透明雾化"],["glow","柔焦光斑"]]);
   const strength=el("input");strength.type="range";strength.min=0;strength.max=100;strength.value=s.strength??65;const strengthText=el("span","muted",strength.value+"%");strength.oninput=()=>{s.strength=Number(strength.value);strengthText.textContent=strength.value+"%";changed();update()};control(form,"融合强度",strength).after(strengthText);
   selectField("decor","装饰元素",[["auto","跟随模板"],["none","无"],["petals","花瓣"],["stars","星月"],["houses","小屋"],["paper","纸片"]]);
   selectField("motion","动效",[["static","静态"],["float","轻微漂浮"],["tilt","手机重力感应（允许权限时）"]]);
   const template=el("select");for(const [k,name] of Object.entries(window.RitaCampaignUI.names)){const o=el("option","",name);o.value=k;template.append(o)}template.value=s.template;template.onchange=()=>{s.template=template.value;changed();update()};control(form,"海报模板",template);
   const fit=el("select");for(const [k,name] of [["contain","完整展示（推荐）"],["cover","填满图片框（会裁切）"]]){const o=el("option","",name);o.value=k;fit.append(o)}fit.value=s.fit;fit.onchange=()=>{s.fit=fit.value;changed();update()};control(form,"图片排版",fit);
   for(const [k,label,max] of fields)input(k,label,max);
   input("start","开始日期 · 多伦多时间",null,"date");input("end","结束日期（含当天）",null,"date");
   const list=(typeof SNAP!=="undefined"&&Array.isArray(SNAP.products)?SNAP.products:[]);
   selectField("targetMode","主推按钮展示规则",[["all","全部商品"],["selected","手动多选商品"],["filter","分类 / 关键词"],["collection","专题：指定商品置顶＋筛选结果"]],()=>targetVisibility());
   const targetBox=el("div",""),cat=el("select"),empty=el("option","","不限分类");empty.value="";cat.append(empty);const categoryNames={tab:"主分类",sub:"子分类",kind:"商品类型"};
   const labels={hot:"热销",jp:"日本文具",tw:"台湾文具",molinta:"ZZOTON / Molinta",sanrio:"Sanrio",tapes:"胶带",memos:"便签",stickers:"贴纸",mixed:"混合素材",bundles:"素材包"};for(const dim of ["tab","sub","kind"]){for(const key of [...new Set(list.map(p=>p[dim]).filter(Boolean))].sort()){const o=el("option","",categoryNames[dim]+" · "+(labels[key]||key));o.value=dim+":"+key;cat.append(o)}}if(s.category&&!Array.from(cat.options).some(o=>o.value===s.category)){const o=el("option","",s.category);o.value=s.category;cat.append(o)}cat.value=s.category||"";cat.onchange=()=>{s.category=cat.value;changed();updateCount()};const catLabel=el("label","","分类范围");catLabel.append(cat);targetBox.append(catLabel);
   const words=el("input");words.value=s.keywords||"";words.maxLength=200;words.placeholder="例如：天鹅, 花, PET（逗号分隔，任一匹配）";words.oninput=()=>{s.keywords=words.value;changed();updateCount()};const wordLabel=el("label","","关键词");wordLabel.append(words);targetBox.append(wordLabel);
   const picks=el("div",""),search=el("input"),pickList=el("div",""),pickNote=el("small","muted"),count=el("p","muted");search.placeholder="搜索商品编号或名称";pickList.style.cssText="max-height:220px;overflow:auto;border:1px solid #b8a5ce50;border-radius:8px;padding:8px;display:grid;gap:5px";picks.append(search,pickNote,pickList);targetBox.append(picks,count);form.append(targetBox);
   const productRows=list.map(p=>({...p,zh:p.name||p.zh,en:p.en||p.name,variants:p.style?String(p.style).split(/[|｜]/):[]}));
   function updateCount(){count.textContent="按当前管理表估算匹配 "+window.RitaCampaignUI.selectProducts(s,productRows).length+" 件；前台以当前可展示目录为准。"}
   function drawPicks(){pickNote.textContent="已选 "+s.ids.length+" 件（按勾选顺序置顶）";const q=search.value.trim().toLowerCase();pickList.replaceChildren();for(const p of list.filter(p=>[p.id,p.name].join(" ").toLowerCase().includes(q))){const l=el("label");l.style.cssText="display:flex;gap:8px;align-items:center";const b=el("input");b.type="checkbox";b.checked=s.ids.includes(p.id);b.onchange=()=>{if(b.checked&&s.ids.length>=100){b.checked=false;return} s.ids=b.checked?[...s.ids,p.id]:s.ids.filter(x=>x!==p.id);pickNote.textContent="已选 "+s.ids.length+" 件（按勾选顺序置顶）";changed();updateCount()};l.append(b,document.createTextNode(p.id+" · "+p.name));pickList.append(l)}}
   search.oninput=drawPicks;
   function targetVisibility(){const filter=s.targetMode==="filter"||s.targetMode==="collection";catLabel.hidden=!filter;wordLabel.hidden=!filter;picks.hidden=!(s.targetMode==="selected"||s.targetMode==="collection");updateCount()}
   selectField("sort","专题排序（手选置顶优先）",[["default","目录默认顺序"],["low","价格低到高"],["high","价格高到低"],["stock","库存多到少"],["name","名称 A–Z"]],updateCount);
   drawPicks();targetVisibility();
   const file=el("input");file.type="file";file.accept="image/*";const clear=el("button","","移除图片"),fileNote=el("small","muted","可上传原图，自动等比例缩放和压缩，不需要提前做海报。");clear.type="button";file.onchange=async()=>{const f=file.files[0];if(!f)return;pending++;toggle();file.disabled=true;clear.disabled=true;fileNote.textContent="正在处理图片…";try{s.image=await compress(f);changed();update();fileNote.textContent="已准备图片 · 保存后同步到商城。"}catch(e){fileNote.textContent=e.message}finally{pending--;file.disabled=false;clear.disabled=false;file.value="";toggle()}};clear.onclick=()=>{s.image="";changed();update();fileNote.textContent="已移除图片 · 尚未保存。"};
   uploadRow.append(file,clear);preview.style.cssText="display:grid;gap:12px;margin-top:16px";mobile.style.cssText="max-width:390px;width:100%";preview.append(el("p","muted","电脑端预览 · English"),desktop,el("p","muted","手机端预览 · 中文"),mobile);
   section.append(title,ops,enabledLabel,status,form,uploadRow,fileNote,preview);area.append(section);update();
  });
 }
 async function load(){if(dirty&&!confirm("放弃尚未保存的修改并重新读取？"))return;busy=true;toggle();note.textContent="正在读取…";try{config=await req();dirty=false;render();note.textContent="已读取云端活动。可按月换图、改文字，或提前设置季度活动时间。"}catch(e){config=null;area.replaceChildren();note.textContent="读取失败："+e.message}finally{busy=false;toggle()}}
 refresh.onclick=load;
 save.onclick=async()=>{if(!config||busy||pending)return;if(!confirm("保存首页配置？启用且日期有效的活动会公开显示，其他保持草稿。"))return;busy=true;toggle();note.textContent="正在保存到云端…";try{const body=JSON.parse(JSON.stringify(config));const d=await req("PUT",body);config=d;dirty=false;render();note.textContent="保存成功 · 所有主题将在刷新首页后读取新活动。"}catch(e){note.textContent="保存未确认："+e.message+"。请核实后重新读取；不会自动重复提交。"}finally{busy=false;toggle()}};
 await load();
};
})();