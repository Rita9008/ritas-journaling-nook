/* Shared storefront style directory. Add future designs to STYLES. */
(() => {
  'use strict';
  const STYLES = [
    {path:'index.html', en:'Atelier', zh:'法式纸品工作室', descriptionEn:'Warm cream · botanical details', descriptionZh:'奶油色 · 法式花草', color:'#eee5d7', accent:'#69765e', symbol:'✿'},
    {path:'snow.html', en:'Snow Edition', zh:'冬日余白', descriptionEn:'Misty blue · snowy pines', descriptionZh:'雾蓝色 · 雪地松林', color:'#e2edf3', accent:'#638497', symbol:'❄'},
    {path:'sakura.html', en:'Sakura Edition', zh:'樱花留白', descriptionEn:'Ivory · soft blush · cherry blossoms', descriptionZh:'米白 · 雾粉 · 樱花留白', color:'#f4e8e8', accent:'#96727c', symbol:'✿'},
    {path:'teddy.html', en:'Cozy Teddy Edition', zh:'小熊礼物铺', descriptionEn:'English vintage · navy · dusty rose', descriptionZh:'英式古董礼物店 · 海军蓝 · 暗玫瑰粉', color:'#e9d6dc', accent:'#243c59', symbol:'♡'}
,
    {path:'wisteria.html', en:'Wisteria Romance', zh:'紫藤花语', descriptionEn:'Icy mint · lavender · romantic stationery', descriptionZh:'清透水绿 · 浅紫藤 · 浪漫纸品', color:'#d8f5eb', accent:'#8768ae', symbol:'✧'}
,
    {path:'rose.html', en:'Le Jardin des Roses', zh:'玫瑰花房', descriptionEn:'French romance · forest green · rose pink', descriptionZh:'法式浪漫 · 墨绿 · 玫瑰粉', color:'#f2d8df', accent:'#234839', symbol:'❀'}
  ];
  const sheet=document.createElement('style');
  sheet.textContent=`
    .style-switch{position:relative;margin-left:auto;flex:none;z-index:10;font-size:12px;color:inherit}
    .style-switch summary{display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;border:1px solid #b8a99a70;border-radius:20px;padding:6px 10px;white-space:nowrap;background:rgba(255,255,255,.55)}
    .style-switch summary::-webkit-details-marker{display:none}
    .style-switch summary svg{width:15px;height:15px;flex:none}
    .style-switch summary .style-caret{font-size:10px}
    .style-switch[open] summary{border-color:currentColor}
    .style-menu{position:absolute;right:0;top:calc(100% + 7px);width:264px;max-width:calc(100vw - 24px);padding:9px;border:1px solid #b8a99a70;border-radius:11px;background:#fffdf9;box-shadow:0 12px 32px #302c2425;z-index:11}
    .snow-edition .style-menu{background:#f8fbfd;border-color:#c7d8e1}
    .style-menu-title{font-size:10px;letter-spacing:1.5px;text-transform:uppercase;opacity:.7;padding:4px 7px 8px}
    .social-line .style-menu a.style-option{display:flex;gap:10px;align-items:center;padding:8px 7px;border-radius:7px;color:inherit;text-decoration:none;white-space:normal;width:100%}
    .social-line .style-menu a.style-option:hover,.social-line .style-menu a.style-option:focus-visible{background:#c1b7a41c;text-decoration:none;outline:1px solid #a99b8970}
    .style-swatch{width:42px;height:37px;border-radius:5px;display:flex;align-items:center;justify-content:center;flex:none;font-size:22px}
    .style-option-copy{flex:1;min-width:0}
    .style-option-copy strong{display:block;font-size:13px;font-weight:600;white-space:normal}
    .style-option-copy small{display:block;font-size:10px;opacity:.72;margin-top:3px;white-space:normal}
    .style-current{font-size:13px;flex:none}
    .style-switch a[aria-current=page]{background:#b6afa016}
    @media(max-width:600px){.style-switch{margin-left:auto;font-size:11px}.style-switch summary{padding:5px 8px}.style-menu{width:246px}}
  `;
  document.head.append(sheet);
  const root=document.querySelector('.social-line');
  if(!root||document.getElementById('styleSwitch'))return;
  const el=document.createElement('details');
  el.id='styleSwitch';el.className='style-switch';
  const summary=document.createElement('summary');
  summary.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 1.8 1.8 0 0 1 1-3.3h2a4 4 0 0 0 4-4c0-4-4-7-9-7Z"/><circle cx="7.5" cy="9" r="1" fill="currentColor"/><circle cx="12" cy="6.5" r="1" fill="currentColor"/><circle cx="16.5" cy="9" r="1" fill="currentColor"/><circle cx="6.5" cy="13.5" r="1" fill="currentColor"/></svg><span class="style-label"></span><span class="style-caret" aria-hidden="true">⌄</span>';
  const menu=document.createElement('div');menu.className='style-menu';
  el.append(summary,menu);root.append(el);
  const normalize=p=>p.replace(/\/$/,'').replace(/\.html$/i,'').split('/').pop()||'index';
  const current=normalize(location.pathname);
  function render(){
    const zh=document.documentElement.lang.toLowerCase().startsWith('zh');
    summary.querySelector('.style-label').textContent=zh?'更换风格':'Change style';
    menu.replaceChildren();
    const title=document.createElement('div');title.className='style-menu-title';title.textContent=zh?'选择你喜欢的风格':'Choose your style';menu.append(title);
    for(const style of STYLES){
      const active=current===normalize(style.path);
      const a=document.createElement('a');a.className='style-option';a.href='./'+style.path+(['sku','customer'].includes(new URLSearchParams(location.search).get('preview'))?location.search:'');
      a.addEventListener('click',()=>{if(new URLSearchParams(location.search).get('preview')==='sku')a.href='./'+style.path+location.search;});
      if(active)a.setAttribute('aria-current','page');
      const swatch=document.createElement('span');swatch.className='style-swatch';swatch.style.background=style.color;swatch.style.color=style.accent;swatch.textContent=style.symbol;swatch.setAttribute('aria-hidden','true');
      const copy=document.createElement('div');copy.className='style-option-copy';
      const name=document.createElement('strong');name.textContent=zh?style.zh:style.en;
      const sub=document.createElement('small');sub.textContent=zh?style.descriptionZh:style.descriptionEn;copy.append(name,sub);a.append(swatch,copy);
      if(active){const check=document.createElement('span');check.className='style-current';check.textContent='✓';check.setAttribute('aria-label',zh?'当前风格':'Current style');a.append(check);a.addEventListener('click',e=>{e.preventDefault();el.open=false;summary.focus();});}
      menu.append(a);
    }
  }
  render();
  new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  document.addEventListener('click',e=>{if(el.open&&!el.contains(e.target))el.open=false;});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&el.open){el.open=false;summary.focus();}});
})();
