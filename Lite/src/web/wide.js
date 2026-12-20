// The wide build moves the existing controls before their listeners are wired.
window.liteWide = {
  coordinate(lon,lat) { this.lastCoordinate={lon,lat}; },
  mount() {
    const header=$('map-header'), shell=$('map-shell'), layer=$('map-window-layer');
    const display=$('map-window-display'), info=$('map-window-info');
    const left=$('map-left'), right=$('map-right'), bar=document.createElement('div');
    const icon=(id,title,path)=>{
      const button=document.createElement('button');
      button.type='button';
      button.id=id;
      button.className='map-icon-button';
      button.title=title;
      button.setAttribute('aria-label',title);
      button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
      return button;
    };
    const closePath='M6 6l12 12M6 18L18 6';
    const pinPath='M9 3h6l-1 8 4 3v1H6v-1l4-3zM12 15v6';
    const settings=icon('display-toggle','月面显示设置','M3 6h4m4 0h10M3 12h10m4 0h4M3 18h6m4 0h8M7 4h4v4H7zM13 10h4v4h-4zM9 16h4v4H9z');
    settings.setAttribute('aria-controls',display.id);
    settings.setAttribute('aria-expanded','false');
    bar.className='wide-sources moon-bar';
    const brand=left.querySelector('.brand');
    header.prepend(brand);
    $('map-version').remove();
    const reset=$('map-layout-reset');
    reset.className='';
    reset.textContent='布局复位';
    const actions=document.createElement('div');
    actions.className='wide-actions';
    actions.append($('map-copy-link'),reset);
    $('map-display').append(actions);
    bar.append(...display.querySelectorAll('.projection-field'),settings);
    header.querySelector('.map-find').after(bar);
    const panels=[display,info];
    layer.append(...panels);
    for (const side of [left,right]) {
      $(side.id+'-divider').remove();
      side.remove();
    }
    const more=icon('wide-more','地图工具','M4 12h2m5 0h2m5 0h2');
    more.setAttribute('aria-controls','measure-home');
    more.setAttribute('aria-expanded','false');
    header.querySelector('.map-find').append(more);
    const tools=open=>{
      more.setAttribute('aria-expanded',String(open));
      $('measure-home').classList.toggle('open',open);
    };
    more.onclick=()=>tools(more.getAttribute('aria-expanded')!=='true');
    $('measure-home').addEventListener('click',e=>{
      if (e.target.closest('#fit,#map-measure,#map-fullscreen,#export-map')) tools(false);
    });
    $('position-info').previousElementSibling.remove();
    $('position-info').remove();
    const readout=$('map-coords').parentElement;
    const copy=$('copy-coords');
    copy.className='map-icon-button';
    copy.setAttribute('aria-label','复制坐标');
    copy.title='复制当前读数（C）';
    copy.innerHTML=icon('','', 'M8 8h12v13H8zM15 5V3H4v13h1').innerHTML;
    readout.append(copy);
    const corner=$('map-corner');
    info.setAttribute('aria-label','地貌详情');
    $('map-window-info-head').title='拖动标题移动地貌详情';
    $('map-window-info-reset').title='复位地貌详情位置';
    $('map-window-info-reset').setAttribute('aria-label','复位地貌详情位置');
    const closeInfo=$('clear-selection');
    closeInfo.setAttribute('aria-label','取消选中');
    closeInfo.className='map-icon-button';
    closeInfo.innerHTML=icon('','',closePath).innerHTML;
    const copyFeature=document.createElement('button');
    copyFeature.textContent='复制坐标';
    copyFeature.title='复制选中对象的坐标';
    copyFeature.onclick=async()=>{
      const item=state.selected || state.selectedMark;
      if (!item) return;
      try { await navigator.clipboard.writeText(formatCoord(item.lon,item.lat)); setStatus('坐标已复制'); }
      catch { setStatus('复制失败'); }
    };
    $('right-actions').prepend(copyFeature);
    const isPinned=panel=>panel.querySelector('.wide-pin').getAttribute('aria-pressed')==='true';
    const compact=matchMedia('(max-width:900px)');
    const storageKey=()=> 'lite.wide.'+(compact.matches?'compact':'desktop');
    const fold=panel=>$(panel.id+'-fold');
    const setPin=(panel,value)=>{
      const pin=panel.querySelector('.wide-pin');
      pin.setAttribute('aria-pressed',String(value));
      pin.title=value?'取消固定':'固定窗口';
      pin.setAttribute('aria-label',pin.title);
      panel.classList.toggle('wide-pinned',value);
      if (!value && panel.dataset.pinHome) {
        panel.style.left=panel.style.top='';
        delete panel.dataset.pinHome;
      }
    };
    const showSettings=open=>{
      display.hidden=!open;
      settings.setAttribute('aria-expanded',String(open));
      if (open) {
        tools(false);
        setMapDisclosure($('map-label-options-toggle'),false);
        setMapDisclosure(fold(display),true);
        this.raise(display);
        position();
      }
    };
    for (const panel of panels) {
      panel.classList.add('wide-panel');
      panel.hidden=true;
      const group=panel.querySelector('.map-window-actions');
      const pin=icon(panel.id+'-pin','固定窗口',pinPath);
      pin.classList.add('wide-pin');
      group.prepend(pin);
      setPin(panel,false);
      pin.onclick=()=>{
        if (!isPinned(panel) && !panel.style.left) {
          panel.style.left=panel.offsetLeft+'px';
          panel.style.top=panel.offsetTop+'px';
          panel.dataset.pinHome='true';
        }
        setPin(panel,!isPinned(panel));
      };
      const name=panel.getAttribute('aria-label');
      const close=panel===info?closeInfo:icon(panel.id+'-close','关闭'+name,closePath);
      group.append(close);
      if (panel===display) close.onclick=()=>{showSettings(false);settings.focus()};
      $(panel.id+'-reset').addEventListener('click',()=>setPin(panel,false));
    }
    settings.onclick=()=>showSettings(display.hidden);

    // Keep custom coordinates separate from automatic placement on each screen size.
    function save() {
      const layout={};
      for (const panel of panels) {
        layout[panel.id]={x:parseFloat(panel.style.left),y:parseFloat(panel.style.top),
          pinned:isPinned(panel),pinHome:!!panel.dataset.pinHome};
      }
      try { localStorage.setItem(storageKey(),JSON.stringify(layout)); } catch {}
    }
    this.restore=(defaults=false)=>{
      let layout={};
      if (!defaults) {
        try { layout=JSON.parse(localStorage.getItem(storageKey())) || {}; } catch {}
      }
      for (const panel of panels) {
        const saved=layout[panel.id] || {};
        delete panel.dataset.pinHome;
        if (saved.pinHome) panel.dataset.pinHome='true';
        panel.style.left=Number.isFinite(saved.x)?saved.x+'px':'';
        panel.style.top=Number.isFinite(saved.y)?saved.y+'px':'';
        setPin(panel,!!saved.pinned);
      }
      position();
      if (!display.hidden) this.raise(display);
      if (!info.hidden) this.raise(info);
    };
    compact.addEventListener('change',()=>this.restore());
    reset.addEventListener('click',()=>{
      showSettings(false);
      tools(false);
      queueMicrotask(()=>{this.restore(true); save()});
    });
    shell.addEventListener('click',e=>{
      if (e.target.closest('.wide-panel')) {
        position();
        save();
      }
    });
    shell.addEventListener('pointerup',e=>{
      if (e.target===shell) { position(); save(); }
    });
    window.addEventListener('pagehide',save);

    function position() {
      if (!layer.clientWidth) return;
      const w=layer.clientWidth,h=layer.clientHeight;
      const top=Math.ceil((header.hidden?$('map-header-grip'):header).getBoundingClientRect().bottom)+8;
      const limit=corner.offsetTop-8;
      wideUI.top=top;
      wideUI.limit=limit;
      shell.style.setProperty('--wide-bottom',(h-limit)+'px');
      shell.style.setProperty('--wide-top',top+'px');
      for (const panel of panels) wideUI.fit?.(panel);
      const home=(panel,x,y)=>{
        if (panel.hidden || panel.style.left) return;
        panel.style.setProperty('--home-x',Math.max(6,Math.min(x,w-panel.offsetWidth-6))+'px');
        panel.style.setProperty('--home-y',Math.max(top,Math.min(y,limit-panel.offsetHeight))+'px');
      };
      const item=state.selected || state.selectedMark;
      const settingX=settings.getBoundingClientRect().right-display.offsetWidth;
      const beside=w-display.offsetWidth-info.offsetWidth-18;
      home(display,Math.max(10,beside<10?settingX:Math.min(beside,settingX)),top);
      if (!item || info.hidden || info.style.left) return;
      const {lon, lat} = labelPosition(item);
      const point=lonlatToScreen(lon,lat);
      const iw=info.offsetWidth,ih=info.offsetHeight,rightX=w-iw-10,bottom=limit-ih;
      const candidates=[[rightX,top],[10,top],[rightX,bottom],[10,bottom]];
      function score([x,y]) {
        let cost=y>bottom || y<top?1e6:0;
        if (point.x>x-20 && point.x<x+iw+20 && point.y>y-20 && point.y<y+ih+20) cost+=5e5;
        if (!display.hidden) {
          const dx=Math.min(x+iw,display.offsetLeft+display.offsetWidth)-Math.max(x,display.offsetLeft);
          const dy=Math.min(y+ih,display.offsetTop+display.offsetHeight)-Math.max(y,display.offsetTop);
          cost+=Math.max(0,dx)*Math.max(0,dy);
        }
        return cost;
      }
      home(info,...candidates.sort((a,b)=>score(a)-score(b))[0]);
    }
    this.selection=item=>{
      info.hidden=!item;
      if (!item) return;
      if (!isPinned(info)) setMapDisclosure(fold(info),true);
      $('right-selection').scrollTop=0;
      this.raise(info);
      position();
    };
    const resize=new ResizeObserver(position);
    for (const node of [header,layer,corner,...panels]) resize.observe(node);
    const outside=e=>{
      // Keep the tool accessible for the next tap in the touch measurement cycle.
      if (e.pointerType==='touch' && measure.on && (e.target===canvas || e.target===stage)) return;
      if (!more.contains(e.target) && !$('measure-home').contains(e.target)) tools(false);
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',e=>{
      if (e.isComposing || $('mark-editor').open || $('source-picker').open || state.fullscreen) return;
      if (e.key==='Escape') {
        if (!display.hidden) { showSettings(false); settings.focus(); }
        else if ($('measure-home').classList.contains('open')) tools(false);
        else if (!$('search-results').hidden || !$('annot-detail').hidden) return;
        else if (!info.hidden) selectFeature(null);
        else return;
        e.stopPropagation();
        e.preventDefault();
      } else if (e.key.toLowerCase()==='c' && !e.metaKey && !e.ctrlKey && !e.altKey &&
          !e.target.closest('input,textarea,select,[contenteditable]')) copy.click();
    },true);
    $('map-header-grip').addEventListener('click',()=>{
      if (!isPinned(display)) showSettings(false);
      tools(false);
    });
    position();
  }
};
