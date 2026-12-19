class LocalMapPart {
  constructor(name,id,size,offset=0){Object.assign(this,{name,id,size,offset})}
  slice(a,b=this.size){
    if(a<0 || b<a || b>this.size) throw Error('底图范围错误');
    return new LocalMapPart(this.name,this.id,b-a,this.offset+a);
  }
  async arrayBuffer(signal){
    const res=await fetch('data/'+this.id+'/'+this.offset+'/'+this.size,{signal});
    if(!res.ok) throw Error('底图已变更，请刷新页面');
    const bytes=await res.arrayBuffer();
    if(bytes.byteLength!==this.size) throw Error('底图读取不完整');
    return bytes;
  }
}
async function startLocalMaps(){
  try {
    const res=await fetch('list');
    if(!res.ok) throw Error('无法扫描 kernels');
    const files=(await res.text()).split('\n').filter(Boolean).map(line=>{
      const [id,size,hex]=line.split(' ');
      const name=new TextDecoder().decode(Uint8Array.from(hex.match(/../g),h=>parseInt(h,16)));
      return new LocalMapPart(name,id,Number(size));
    });
    const {atlas,health}=await scanFolder(files,setStatus);
    if(!readHash())readSavedView();
    clampCenter();
    embeddedAtlas=localAtlas=atlas;
    state.health=health;
    installSources(health,true);
    if(!onDisc())state.plate=null;
    $('folder-open').textContent='重新选择底图目录';
    $('base-reset').disabled=false;
    if(health.issues.length && $('map-window-display').hidden)$('display-toggle').click();
    saveViewState();
  } catch(e) {
    showFolderPicker();
    const out=$('folder-result');
    out.hidden=false;
    out.dataset.error='true';
    out.textContent=e.message;
    setStatus('未加载 kernels');
  }
}
