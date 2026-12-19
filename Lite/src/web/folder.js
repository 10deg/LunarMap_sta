'use strict';

// LRC1: four-byte signature, little-endian JSON length, UTF-8 index,
// then the original 64P AVIF tile stream. Offsets start at the payload.
async function readLrocPack(file) {
  const invalid=()=>{throw new Error('LROC 图包无效或不完整')};
  const header=new DataView(await filePart(file,0,8));
  const length=header.getUint32(4,true);
  if (header.getUint32(0,false)!==0x4c524331 || length>65536) invalid();
  const {size,center,scale,origin,levels}=JSON.parse(new TextDecoder().decode(await filePart(file,8,length)));
  const data=file.slice(8+length);
  if (![0,180].includes(center) || size!==7334 || !Number.isFinite(scale) ||
      !Number.isFinite(origin) || Math.abs(origin-size/2)>.01 || Math.abs(scale-473.80235)>.001 ||
      !Array.isArray(levels) || levels.length!==6) invalid();
  let next=0;
  const layers=[];
  for (const {w,tile,offsets} of levels) {
    if (w!==Math.floor(size/2**layers.length) || tile!==512 || !Array.isArray(offsets) ||
        offsets.length!==Math.ceil(w/tile)**2+1 || offsets[0]!==next) invalid();
    for (const end of offsets.slice(1)) {
      if (!Number.isSafeInteger(end) || end-next<12 || end-next>4194304 || end>data.size) invalid();
      next=end;
    }
    if (new TextDecoder().decode(await filePart(data,offsets[0]+4,8))!=='ftypavif') invalid();
    layers.push({w,tile,offsets,tiled:true});
  }
  if (next!==data.size) invalid();
  return {id:center===0?'near':'far',size,center,scale,origin,code:'064P',avif:true,
    directory:true,embedded:true,tiled:true,file:data,name:file.name,levels:layers};
}

async function scanFolder(files,report) {
  const plates=new Map(),packs=[],extra=[],issues=[];
  const supported=files.filter(f=>!f.name.startsWith('.') && /\.(lmap|atlas|lroc|tiff?|zip)$/i.test(f.name));
  supported.sort((a,b)=>a.name.localeCompare(b.name));
  for (const [i,file] of supported.entries()) {
    report((i+1)+' / '+supported.length+' · '+file.name);
    try {
      if (/\.lroc$/i.test(file.name)) {
        const p=await readLrocPack(file);
        if (plates.has(p.id)) throw new Error('重复的 LROC 图包');
        plates.set(p.id,p);
      } else if (/\.tiff?$/i.test(file.name)) {
        const p=await openPlate(file,n=>report(file.name+' · '+n+'%'));
        const tiled=p.levels[0].tiled;
        const id=['tif',p.center,p.code,tiled?'pyr':'plain'].join('-');
        if (plates.has(id)) throw new Error('重复的 LROC 影像');
        plates.set(id,{...p,id,tiled,directory:true,name:file.name});
      } else if (/\.atlas$/i.test(file.name)) {
        const levels=await openAtlas([file]);
        levels.forEach((level,z)=>{
          if (extra[z]) throw new Error('重复层 z'+z);
          extra[z]=level;
        });
      } else {
        packs.push(await openAtlas(await packedAtlas(file),true));
      }
    } catch (e) {issues.push(file.name+' · '+e.message)}
  }
  // Prefer the most detailed complete base. Merge optional layers by
  // their validated level number. Sparse z6–z8 installs are supported.
  packs.sort((a,b)=>b.at(-1).width-a.at(-1).width);
  const atlas=packs[0] || [];
  if (packs.length>1) issues.push('已采用 '+atlas[0].file.name);
  extra.forEach((level,z)=>{
    if (!atlas[z]) atlas[z]=level;
    else issues.push('已忽略重复层 z'+z);
  });
  if (![0,1,2,3,4,5].every(z=>atlas[z])) {
    if (atlas.length) issues.push('全月图缺少基础层 z0–z5');
    atlas.length=0;
  }
  if (!atlas.length && !plates.size) throw new Error(issues.join(' · ') || '未找到可用底图，请选择 kernels 文件夹');
  const levels=[],widths={};
  atlas.forEach((a,z)=>{levels.push(z);widths[z]=a.width});
  const width=atlas.at(-1)?.width || 0;
  const ordered=[...plates.values()].sort((a,b)=>a.center-b.center || b.size-a.size || Number(b.avif===true)-Number(a.avif===true));
  return {atlas:atlas.length?atlas:null,health:{wac:state.health.wac,levels,widths,size:[width,width/2],plates:ordered,issues}};
}

function showFolderPicker() {
  $('folder-result').hidden=true;
  $('folder-dialog').showModal();
}

function wireFolderPicker() {
  const dialog=$('folder-dialog'),folder=$('kernel-directory'),files=$('kernel-files');
  const result=$('folder-result');
  dialog.querySelector('img').src=document.querySelector('link[rel=icon]').href;
  $('folder-open').onclick=showFolderPicker;
  $('folder-pick').hidden=!('webkitdirectory' in folder);
  $('folder-pick').onclick=()=>folder.click();
  $('folder-files').onclick=()=>files.click();
  $('folder-cancel').onclick=()=>dialog.close();
  let busy=false;
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
  const report=text=>{result.hidden=false;result.textContent=text};
  for (const input of [folder,files]) input.addEventListener('change',async()=>{
    const chosen=Array.from(input.files);
    input.value='';
    if (!chosen.length || busy) return;
    busy=true;
    for (const button of dialog.querySelectorAll('button')) button.disabled=true;
    result.dataset.error='false';
    try {
      const {atlas,health}=await scanFolder(chosen,report);
      const first=!localAtlas && !availablePlates.size;
      if (first) {if (!readHash()) readSavedView();clampCenter()}
      embeddedAtlas=localAtlas=atlas;
      state.health=health;
      installSources(health,true);
      if (!onDisc()) state.plate=null;
      $('folder-open').textContent='重新选择底图目录';
      $('base-reset').disabled=false;
      dialog.close();
      if (health.issues.length && $('map-window-display').hidden) $('display-toggle').click();
      saveViewState();
      scheduleFeatures();
    } catch (e) {
      result.dataset.error='true';
      report(e.message || '读取目录失败');
    } finally {
      busy=false;
      for (const button of dialog.querySelectorAll('button')) button.disabled=false;
    }
  });
}
