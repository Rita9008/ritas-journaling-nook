/**
 * Add as a NEW .gs file in the Apps Script project bound to MAIN.
 * Run syncRitaProductMedia or configure a time-driven trigger for it.
 * Does not change doGet(), prices, stock, status, main image, or Drive sharing.
 */
function syncRitaProductMedia() {
  const root = DriveApp.getFolderById('1C6aPvQ8oXWrvYKwVVFGvCrvyvd7VjXTo');
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('MAIN');
  if (!sheet) throw new Error('MAIN sheet not found');
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(s=>s.trim());
  const idCol = headers.indexOf('id'), variantCol = headers.indexOf('variant');
  if(idCol < 0 || variantCol < 0) throw new Error('Missing id or variant header');
  const rows = sheet.getRange(2,1,lastRow-1,headers.length).getDisplayValues();
  const folders = new Map(), it = root.getFolders();
  while(it.hasNext()){
    const folder = it.next(), m = folder.getName().match(/^(Molinta_\d{3})(?:_|$)/i);
    if(!m) continue;
    const key = m[1].toLowerCase();
    if(folders.has(key)) folders.set(key,null);
    else folders.set(key,folder);
  }
  const ensure = name => {
    let i=headers.indexOf(name);
    if(i>=0) return i+1;
    let col=headers.length+1;
    if(col>sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(),col-sheet.getMaxColumns());
    sheet.getRange(1,col).setValue(name);
    headers.push(name);
    return col;
  };
  const galleryCol=ensure('gallery'), variantImagesCol=ensure('variant_images');
  const gallery=sheet.getRange(2,galleryCol,lastRow-1,1).getDisplayValues();
  const variantImages=sheet.getRange(2,variantImagesCol,lastRow-1,1).getDisplayValues();
  const url = id => 'https://drive.google.com/thumbnail?id='+id+'&sz=w1200';
  const rank = name => /_main-/i.test(name)?0:/_SKU-/i.test(name)?1:/_detail-/i.test(name)?3:2;
  let matched=0, imageCount=0, unmatched=[];
  for(let r=0;r<rows.length;r++){
    const id=rows[r][idCol].trim();
    if(!id) continue;
    const folder=folders.get(id.toLowerCase());
    if(!folder){unmatched.push(id);continue;}
    const files=[], iter=folder.getFiles();
    while(iter.hasNext()){
      const f=iter.next();
      if(f.getMimeType().startsWith('image/')&&f.getName().toLowerCase().startsWith(id.toLowerCase()+'_'))files.push({name:f.getName(),id:f.getId()});
    }
    files.sort((a,b)=>rank(a.name)-rank(b.name)||a.name.localeCompare(b.name,undefined,{numeric:true}));
    if(!files.length){unmatched.push(id);continue;}
    gallery[r][0]=files.map(f=>url(f.id)).join(' || ');
    const old=new Map(variantImages[r][0].split('||').map(x=>x.trim()).filter(x=>x.includes('::')).map(x=>[x.slice(0,x.indexOf('::')).trim(),x.slice(x.indexOf('::')+2).trim()]));
    const variants=rows[r][variantCol].split('|').map(x=>x.trim()).filter(Boolean);
    for(const v of variants){
      if(old.has(v))continue;
      const key=v.replace(/[（(].*?[）)]/g,'').trim();
      const f=files.find(f=>key&&f.name.includes(key)&&!/_main-|_detail-/i.test(f.name));
      if(f) old.set(v,url(f.id));
    }
    variantImages[r][0]=Array.from(old,([v,u])=>v+'::'+u).join(' || ');
    matched++;imageCount+=files.length;
  }
  sheet.getRange(2,galleryCol,lastRow-1,1).setValues(gallery);
  sheet.getRange(2,variantImagesCol,lastRow-1,1).setValues(variantImages);
  Logger.log(JSON.stringify({matched,imageCount,unmatched}));
}
