'use strict';

// Shared by Static, Lite and Pages. Load before map.js, bind after the toolbar mounts.
// Touch browsers can leave :hover on a button until the next tap, even on hybrid devices.
function wireMapToolbar(zoomButtons) {
  for (const button of [$('map-measure'), $('map-scale-toggle'), ...zoomButtons]) {
    button.addEventListener('pointerenter', event => {
      button.dataset.pointer = event.pointerType;
    });
  }
  for (const button of zoomButtons) {
    // Include the level and padding so the entire readout is a touch target.
    const readout = button.parentElement;
    let start, previous, touch = false;
    const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const cancel = () => { start = previous = null; };
    readout.addEventListener('pointerdown', event => {
      touch = event.pointerType === 'touch';
      if (!touch || !event.isPrimary || button.disabled) return cancel();
      start = event;
    });
    readout.addEventListener('pointercancel', cancel);
    readout.addEventListener('pointermove', event => {
      if (start && distance(event, start) > 12) cancel();
    });
    readout.addEventListener('pointerup', event => {
      if (!start || start.pointerId !== event.pointerId || button.disabled ||
          event.timeStamp - start.timeStamp > 350 || distance(event, start) > 12) return cancel();
      start = null;
      if (previous && event.timeStamp - previous.timeStamp <= 350 && distance(event, previous) <= 24) {
        previous = null;
        zoomToNative();
      } else {
        previous = event;
      }
    });
    // Chromium can also synthesize dblclick for the same two taps. WebKit may emit none.
    button.addEventListener('dblclick', () => { if (!touch) zoomToNative(); });
    button.addEventListener('click', event => {
      if (event.detail === 0 && !event.pointerType) zoomToNative();
    });
  }
}

function wireMeasureButton() {
  // Mouse/pen keep Lite's toggle and Shift-drag. A touch click cycles through
  // line, radius and off, with the same button staying in place on narrow screens.
  const measureButton = $('map-measure');
  const rulerTitle = measureButton.title;
  const rulerIcon = measureButton.querySelector('svg').innerHTML;
  if (matchMedia('(pointer:coarse)').matches) measureButton.title = '点按启用直线测量';
  const compassIcon = '<circle cx="12" cy="6" r="2.5"/><path d="M12 2v1.5M10.8 8.3 5 21M13.2 8.3 19 21M4 12q8 8 16 0"/>';

  // WebKit can report click.pointerType === 'mouse' after a touch pointerup.
  // Remember the original contact but advance the tool only on a completed click.
  let measurePointer = '';
  measureButton.addEventListener('pointerdown', event => {
    measurePointer = event.pointerType;
  });
  measureButton.addEventListener('pointercancel', () => { measurePointer = ''; });
  measureButton.addEventListener('keydown', () => { measurePointer = ''; });

  measureButton.addEventListener('click', event => {
    const pointer = measurePointer || event.pointerType;
    measurePointer = '';
    const touch = pointer === 'touch' ||
      (!pointer && matchMedia('(pointer:coarse)').matches);
    const tool = !measure.on ? 'line' :
      touch && measureButton.dataset.tool !== 'circle' ? 'circle' : 'off';
    measure.shape = null;
    measure.drag = null;
    measureButton.dataset.tool = tool;
    measureButton.querySelector('svg').innerHTML = tool === 'circle' ? compassIcon : rulerIcon;
    const label = touch && tool !== 'off' ? (tool === 'circle' ? '画圆测量' : '直线测量') : '测量';
    measureButton.setAttribute('aria-label',label);
    measureButton.title = !touch ? rulerTitle : {
      off:'点按启用直线测量',
      line:'单指拖动测距，再点切换画圆',
      circle:'从圆心拖动测量半径，再点关闭测量'
    }[tool];
    setMapMeasure(tool !== 'off');
    if (touch && measure.on) event.stopPropagation();
  });
}

// Capture only touches that start on the map. Mouse and pen keep their original handlers.
function wireMapTouch() {
  const fingers = new Map();
  const holdMs = 480, slop = 10;
  const distance = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
  let start, mode, timer, previousShape, lastTouch = -Infinity;

  function pair() {
    const [a,b] = fingers.values();
    return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, span:Math.max(12,distance(a,b))};
  }

  function pan(from, to, anchor) {
    const dx = to.x-from.x, dy = to.y-from.y;
    if (anchor) recenterAfterZoom(anchor,to);
    else if (onDisc()) {
      state.disc.x -= dx/discRadius();
      state.disc.y -= dy/discRadius();
    } else {
      state.centerLon -= dx/ppd();
      state.centerLat = latitude(ordinate(state.centerLat)+dy/ppd());
    }
    // In portrait the whole map can be shorter than the viewport. The
    // mouse clamp would snap latitude back to zero on each pinch frame.
    if (onDisc()) clampCenter();
    else {
      state.centerLon = wrapLon(state.centerLon);
      state.centerLat = clamp(state.centerLat,-latLimit(),latLimit());
    }
    renderSoon(true);
    scheduleFeatures();
    scheduleViewSave();
  }

  function pickFeature(longPress) {
    const manual = manualAt(start.x,start.y);
    if (manual) {
      if (longPress) selectManualMark(manual.mark);
      return;
    }
    const feature = featureAt(start.x,start.y);
    if (!feature) {
      if (!longPress && (state.selected || state.selectedMark)) selectFeature(null);
      return;
    }
    // Two taps on the same feature also cover a double-tap, without delaying the highlight.
    const open = longPress || state.selected?.id === feature.id;
    if (open) setMapDisclosure($('map-window-info-fold'),true);
    selectFeature(feature,open);
  }

  function hold() {
    if (mode !== 'pending' || state.fullscreen || measure.on) return;
    mode = 'held';
    pickFeature(true);
  }

  function cancelMeasurement() {
    if (mode !== 'measure') return;
    measure.drag = null;
    measure.shape = measure.on ? previousShape : null;
    previousShape = null;
    renderSoon();
  }

  function down(event) {
    const point = stagePoint(event);
    fingers.set(event.pointerId,point);
    stage.setPointerCapture(event.pointerId);
    if (fingers.size > 1) {
      clearTimeout(timer);
      cancelMeasurement();
      mode = 'pinch';
      beginInteraction();
      return;
    }
    if ($('scale-close')) $('scale-close').hidden = true;
    hideTooltip();
    dismissSearch();
    if (document.activeElement === $('search-input')) $('search-input').blur();
    start = point;
    mode = 'pending';
    if (measure.on && !state.fullscreen) {
      // A second finger may arrive after the first has moved a measurement.
      previousShape = structuredClone(measure.shape);
      // Reuse the map's spherical measurement and handle editing for both tools.
      const circle = $('map-measure').dataset.tool === 'circle';
      if (measureDown({shiftKey:circle},point)) mode = 'measure';
    } else if (!state.fullscreen) {
      timer = setTimeout(hold,holdMs);
    }
  }

  function move(event) {
    const point = stagePoint(event);
    const before = fingers.size === 2 ? pair() : fingers.get(event.pointerId);
    fingers.set(event.pointerId,point);
    if (fingers.size > 2) return;
    if (fingers.size === 2) {
      const after = pair();
      // Zoom around the old midpoint, then move that ground point with both fingers.
      const anchor = screenToLonLat(before.x,before.y);
      zoomBy(after.span/before.span,before,true);
      pan(before,after,anchor);
      return;
    }
    const geo = screenToLonLat(point.x,point.y);
    if (geo) updatePositionReadout(geo.lon,geo.lat,point);
    if (mode === 'measure') {
      measureMove(point);
      renderSoon();
      return;
    }
    if (mode !== 'pan') {
      if (distance(start,point) < slop) return;
      clearTimeout(timer);
      mode = 'pan';
      beginInteraction();
      pan(start,point);
    } else pan(before,point);
  }

  function finish(event) {
    clearTimeout(timer);
    fingers.delete(event.pointerId);
    if (fingers.size) {
      // One finger left after a pinch can continue dragging, never tap or hold.
      if (fingers.size === 1) mode = 'pan';
      return;
    }
    if (event.type !== 'pointerup') cancelMeasurement();
    else if (mode === 'measure') {
      measureMove(stagePoint(event));
      measureUp();
      previousShape = null;
      flushRender();
    } else if (mode === 'pending' && distance(start,stagePoint(event)) < slop) {
      const geo = screenToLonLat(start.x,start.y);
      if (geo) updatePositionReadout(geo.lon,geo.lat,start);
      if (!state.fullscreen && !measure.on) pickFeature(false);
    }
    if (mode === 'pan' || mode === 'pinch') {
      endInteraction();
      flushRender();
      scheduleFeatures();
    }
    mode = null;
  }

  function handle(event) {
    if (event.pointerType !== 'touch') {
      if (event.type === 'pointerdown') lastTouch = -Infinity;
      return;
    }
    if (event.type === 'pointerdown') {
      if (event.target !== canvas && event.target !== stage) return;
    } else if (!fingers.has(event.pointerId)) return;
    if (event.type === 'lostpointercapture' && event.target !== stage) return;
    lastTouch = performance.now();
    event.stopImmediatePropagation();
    if (event.cancelable) event.preventDefault();
    if (event.type === 'pointerdown') down(event);
    else if (event.type === 'pointermove') move(event);
    else finish(event);
  }
  for (const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'])
    stage.addEventListener(type,handle,{capture:true,passive:false});
  // Ignore the compatibility double-click, except for the fullscreen exit.
  stage.addEventListener('dblclick',event => {
    if (!state.fullscreen && performance.now()-lastTouch < 600) event.stopImmediatePropagation();
  },true);
  stage.addEventListener('contextmenu',event => {
    if (event.pointerType === 'touch' || fingers.size) event.preventDefault();
  });
  window.addEventListener('blur',() => {
    if (!fingers.size) return;
    fingers.clear();
    finish({type:'cancel'});
  });
}
