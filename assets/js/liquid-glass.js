import { GLASS_SURFACE, GLASS_CONTROL, GLASS_DOCK, GLASS_DIALOG, HEADER_DISPLACEMENT_SCALE, createHeaderDisplacement, createSurfaceMaps } from './glass-surface-model.js';

const NS='http://www.w3.org/2000/svg';
const filters=new Map();
const MAX_FILTERS=24;
const MAX_FILTER_PIXELS=500000;
const MAX_TOTAL_FILTER_PIXELS=2000000;
// Only the open search panes and the public detail window use this budget.
// Their scrollable contents do not allocate backdrop filters.
const MAX_PANE_FILTER_PIXELS=3500000;
const MAX_TOTAL_PANE_PIXELS=4200000;
// Reuse encoded maps after a card leaves the viewport. No SVG node, decoded
// canvas, or GPU filter is kept alive by this cache.
const recentMapImages=new Map();
const MAX_RECENT_MAPS=12;
const MAX_MAP_URL_CHARS=64*1024;
const nativeMedia=window.matchMedia('(max-width: 980px), (hover: none), (pointer: coarse)');
const desktopHeaderMedia=window.matchMedia('(min-width: 981px)');
const accessibleMaterial=window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
const nativePlatform=()=>navigator.maxTouchPoints>0||(/AppleWebKit/.test(navigator.userAgent)&&!/(Chrome|Chromium|Edg|OPR)\//.test(navigator.userAgent));
// WebKit accepts the syntax even when it cannot paint an SVG backdrop.
const liveSvgSupported=/(?:Chrome|Chromium|Edg|OPR)\//.test(navigator.userAgent)
  && !!window.CSS?.supports('backdrop-filter','url("#geh-glass")');
const profiles={
  surface:GLASS_SURFACE,
  control:GLASS_CONTROL,
  dock:GLASS_DOCK,
  pane:GLASS_DIALOG
};
let nextFilterId=0;
let definitions;
const svgNode=(name,attributes={})=>{
  const node=document.createElementNS(NS,name);
  Object.entries(attributes).forEach(([key,value])=>node.setAttribute(key,String(value)));
  return node;
};
function imageUrl(data,width,height) {
  const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height;
  try {
    canvas.getContext('2d').putImageData(new ImageData(data,width,height),0,0);
    return canvas.toDataURL();
  } finally { canvas.width=0; canvas.height=0; }
}
function mapImages(key,width,height,radius,profile) {
  let images=recentMapImages.get(key);
  if(images) {
    recentMapImages.delete(key);
  } else {
    const withMask=profile!=='dock'&&profile!=='pane';
    const maps=createSurfaceMaps(width,height,radius,profiles[profile],{withMask,maxDimension:profile==='pane'?240:480});
    images={displacement:imageUrl(maps.displacement,maps.width,maps.height)};
    // Rounded navigation and popup panes clip their own backdrops.
    if(withMask) images.mask=imageUrl(maps.mask,maps.width,maps.height);
    if(images.displacement.length+(images.mask?.length||0)>MAX_MAP_URL_CHARS) return images;
    if(recentMapImages.size===MAX_RECENT_MAPS) recentMapImages.delete(recentMapImages.keys().next().value);
  }
  recentMapImages.set(key,images);
  return images;
}
function appendFilter(filter) {
  if(!definitions) {
    definitions=svgNode('svg',{width:0,height:0,'aria-hidden':true,focusable:false});
    definitions.classList.add('liquid-glass-definitions');document.body.append(definitions);
  }
  definitions.append(filter);
}
function surfaceFilter(key,width,height,radius,blur,profile,pixels) {
  const shared=filters.get(key);
  if(shared) { shared.users++; return shared; }
  const pane=profile==='pane';
  const peers=[...filters.values()].filter(resource=>resource.pane===pane);
  const totalPixels=peers.reduce((sum,resource)=>sum+resource.pixels,0);
  if(peers.length>=(pane?3:MAX_FILTERS)||pixels>(pane?MAX_PANE_FILTER_PIXELS:MAX_FILTER_PIXELS)
    ||totalPixels+pixels>(pane?MAX_TOTAL_PANE_PIXELS:MAX_TOTAL_FILTER_PIXELS)) return null;
  const images=mapImages(key,width,height,radius,profile);
  const id=`geh-surface-${nextFilterId++}`;
  const filter=svgNode('filter',{id,x:0,y:0,width:'100%',height:'100%',filterUnits:'objectBoundingBox','color-interpolation-filters':'sRGB'});
  const add=(name,attrs)=>{const node=svgNode(name,attrs);filter.append(node);return node;};
  for(const [name,href] of Object.entries(images)) add('feImage',{href,x:0,y:0,width,height,preserveAspectRatio:'none',result:name});
  add('feDisplacementMap',{in:'SourceGraphic',in2:'displacement',scale:GLASS_SURFACE.scale*1.5,xChannelSelector:'R',yChannelSelector:'G',result:'refracted'});
  if(blur>0) add('feGaussianBlur',{in:'refracted',stdDeviation:blur,result:'soft'});
  if(images.mask) {
    add('feComposite',{in:blur>0?'soft':'refracted',in2:'mask',operator:'in',result:'inside'});
    add('feComposite',{in:'SourceGraphic',in2:'mask',operator:'out',result:'outside'});
    // Complementary masks add exactly: no alpha seam and no warped exterior.
    add('feComposite',{in:'inside',in2:'outside',operator:'arithmetic',k2:1,k3:1});
  }
  appendFilter(filter);
  const result={key,node:filter,url:`url("#${id}")`,users:1,pixels,pane,width,height};
  filters.set(key,result);
  return result;
}

function releaseFilter(resource) {
  if(!resource||--resource.users>0) return;
  resource.node.remove();
  filters.delete(resource.key);
}

const attached=new WeakMap();
function attachHeaderGlass(host) {
  let filter,bevel;
  let lastWidth=0,lastHeight=0;
  const fitBevel=()=>{
    if(!bevel) return;
    // Percentage feImage heights can resolve against the viewport in Chromium.
    // A viewport-wide column also covers every frame of the sidebar transition.
    const width=Math.max(document.documentElement.clientWidth,host.clientWidth);
    const height=host.clientHeight;
    if(width!==lastWidth) {bevel.setAttribute('width',width);lastWidth=width;}
    if(height!==lastHeight) {bevel.setAttribute('height',height);lastHeight=height;}
  };
  const sizeObserver=new ResizeObserver(fitBevel);
  const clear=()=>{
    sizeObserver.disconnect();
    filter?.remove();filter=null;bevel=null;lastWidth=lastHeight=0;
    host.style.removeProperty('--header-glass-filter');
    host.dataset.liquidGlass='native';
  };
  const refresh=()=>{
    if(!desktopHeaderMedia.matches||accessibleMaterial.matches||!liveSvgSupported) {clear();return;}
    if(filter) return;
    try {
      const map=createHeaderDisplacement();
      const href=imageUrl(map.displacement,map.width,map.height);
      const id=`geh-header-${nextFilterId++}`;
      filter=svgNode('filter',{id,x:0,y:0,width:'100%',height:'100%','color-interpolation-filters':'sRGB'});
      bevel=svgNode('feImage',{href,x:0,y:0,preserveAspectRatio:'none',result:'bevel'});
      fitBevel();
      filter.append(
        bevel,
        svgNode('feDisplacementMap',{in:'SourceGraphic',in2:'bevel',scale:HEADER_DISPLACEMENT_SCALE,xChannelSelector:'R',yChannelSelector:'G'})
      );
      appendFilter(filter);
      host.style.setProperty('--header-glass-filter',`url("#${id}")`);
      host.dataset.liquidGlass='ready';
      sizeObserver.observe(host);
    } catch {clear();}
  };
  const dispose=()=>{
    desktopHeaderMedia.removeEventListener('change',refresh);
    clear();attached.delete(host);
  };
  attached.set(host,{resize:refresh,dispose});
  desktopHeaderMedia.addEventListener('change',refresh);
  refresh();
}
export function attachLiquidGlass(host) {
  if(attached.has(host)) return;
  if(host.classList.contains('site-header')) {attachHeaderGlass(host);return;}
  const dock=host.classList.contains('mobile-tab-bar');
  const detailWindow=host.classList.contains('site-modal__dialog');
  let filterProperty='--glass-filter';
  if(detailWindow) filterProperty='--detail-glass-filter';
  if(host.classList.contains('site-search-field')) filterProperty='--search-field-filter';
  if(host.classList.contains('site-search-panel')) filterProperty='--search-panel-filter';
  const pane=filterProperty!=='--glass-filter';
  if(!dock&&(!pane||detailWindow)) {
    if(getComputedStyle(host).position==='static') host.classList.add('liquid-glass--positioned');
    host.classList.add('liquid-glass');
  }
  // Inner cards share the window's backdrop. Each only needs a fill and rim.
  if(!pane&&host.closest('.site-modal,.admin-editor-modal,.admin-dialog__panel')) {
    host.dataset.liquidGlass='material';
    attached.set(host,{dispose:()=>attached.delete(host),resize:()=>{}});
    return;
  }
  host.dataset.liquidGlass='native';
  let visible=false;
  let resource=null;
  const sidebarControl=host.matches('.public-body .menu-toggle,.public-body .search-trigger');
  const control=sidebarControl||host.matches('.brand,.dock-shell,[data-glass-profile="control"]');
  let profile=control?'control':'surface';
  if(dock) profile='dock';
  if(pane) profile='pane';
  const nativeOnly=()=>accessibleMaterial.matches||((dock||pane)?!liveSvgSupported:(nativeMedia.matches||nativePlatform()));
  const animatedSize=pane||sidebarControl||host.classList.contains('accordion');
  let resizeTimer=0;
  const clearFilter=()=>{
    host.style.removeProperty(filterProperty);
    releaseFilter(resource);
    resource=null;
  };
  const dispose=()=>{
    if(resizeTimer) window.clearTimeout(resizeTimer);
    clearFilter();
    sizeObserver.disconnect();
    visibilityObserver.disconnect();
    attached.delete(host);
  };
  const resize=()=>{
    if(!host.isConnected) {dispose();return;}
    if(!visible) {clearFilter();host.dataset.liquidGlass='material';return;}
    // CSS dimensions, not the temporarily scaled entrance animation.
    const width=host.clientWidth,height=host.clientHeight;
    if(width<1||height<1) {clearFilter();host.dataset.liquidGlass='material';return;}
    const style=getComputedStyle(host);
    // Full-height navigation uses the compositor's native blur at every size.
    if(!pane&&style.getPropertyValue('--glass-backdrop').trim()) {
      clearFilter();host.dataset.liquidGlass='native';return;
    }
    const corner=style.borderTopLeftRadius;
    const radius=Math.min((Number.parseFloat(corner)||0)*(corner.includes('%')?Math.min(width,height)/100:1),width/2,height/2);
    // A long accordion is a material backing; its individual cards carry lenses.
    // Avoid allocating a several-screen-high backdrop texture for that wrapper.
    if(height>1400) {clearFilter();host.dataset.liquidGlass='material';return;}
    // iOS browsers and Safari use native CSS blur. A syntactically accepted SVG
    // backdrop filter is not evidence that the device can render it reliably.
    if(nativeOnly()) {
      clearFilter();host.dataset.liquidGlass='native';return;
    }
    const customBlur=pane?0:Number.parseFloat(style.getPropertyValue('--glass-blur'));
    const blur=Number.isFinite(customBlur)?Math.max(0,customBlur):(control?0:GLASS_SURFACE.blur);
    const pixelRatio=Math.max(1,window.devicePixelRatio||1);
    const key=[width,height,radius,blur,profile,pixelRatio].join(':');
    if(resource?.key!==key) {
      clearFilter();
      try { resource=surfaceFilter(key,width,height,radius,blur,profile,width*height*pixelRatio*pixelRatio); }
      catch { resource=null; }
    }
    if(!resource) {host.dataset.liquidGlass='native';return;}
    host.style.setProperty(filterProperty,resource.url);
    host.dataset.glassOptics=profile;
    host.dataset.liquidGlass='ready';
  };
  const sizeObserver=new ResizeObserver(()=>{
    if(pane) {
      const width=host.clientWidth,height=host.clientHeight;
      if(!width||!height||(!resource&&!resizeTimer)) {resize();return;}
      if(resource?.width===width&&resource.height===height) return;
    }
    if(!animatedSize||!visible||nativeOnly()) {resize();return;}
    // A keyboard, sidebar or accordion transition passes through many sizes.
    // Use native glass until there is one settled lens to generate.
    clearFilter();host.dataset.liquidGlass='native';
    window.clearTimeout(resizeTimer);
    resizeTimer=window.setTimeout(()=>{resizeTimer=0;resize();},110);
  });
  const visibilityObserver=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resize();},{rootMargin:'80px'});
  attached.set(host,{dispose,resize});
  sizeObserver.observe(host);visibilityObserver.observe(host);
}

export function setupLiquidGlass() {
  const selectors=[
    '.page-hero-card','.home-overview','.stat-card:not(.stat-card--summary)','.project-card','.member-card','.pi-card','.contact-card',
    // Member overview totals are glass cards too; home totals share their outer panel.
    '.page-stat-grid .stat-card--summary',
    '.home-publication-card','.home-news-card','.home-contact-card','.publication-card',
    '.board-card','.news-card','.accordion','.archive-item','.patent-card','.login-card',
    '.admin-card','.admin-item-card','.summary-card','.admin-dialog__panel',
    '.public-body .site-header','.brand','.dock-shell','.site-nav','.mobile-tab-bar','.chrome-popover','.global-search',
    '.public-body .menu-toggle','.public-body .search-trigger',
    '.site-search-field','.site-search-panel','.search-field-surface','.global-search form','.global-search [data-search-close]',
    '.floating-tools > .chrome-icon','.text-size-control > button',
    '.site-modal__dialog','.site-modal__close','.photo-preview-grid__remove','.admin-tab',
    '.detail-block','.member-education-item','.member-experience-item','.linked-card',
    '.member-publication-item','.publication-members__item','.archive-project-item','.publication-item',
    '.admin-editor-modal','.admin-editor-modal .editor-title-row','.admin-editor-modal .admin-card-head',
    '.admin-editor-modal .degree-section','.admin-editor-modal .experience-editor-row',
    '.admin-editor-modal .schedule-editor-row','.admin-editor-modal .admin-inline-panel'
  ].join(',');
  const visit=root=>{
    if(!(root instanceof Element)) return;
    if(root.matches(selectors)) attachLiquidGlass(root);
    root.querySelectorAll(selectors).forEach(attachLiquidGlass);
  };
  visit(document.body);
  const refreshMaterial=()=>{
    if(nativeMedia.matches||accessibleMaterial.matches) recentMapImages.clear();
    document.querySelectorAll('[data-liquid-glass]').forEach(host=>attached.get(host)?.resize());
  };
  nativeMedia.addEventListener('change',refreshMaterial);
  accessibleMaterial.addEventListener('change',refreshMaterial);
  new MutationObserver(records=>{
    // Removed modal content and refreshed rosters must release their observers
    // and shared filter images. Moved nodes still connected to the page stay live.
    for(const record of records) for(const node of record.removedNodes) {
      if(!(node instanceof Element)||node.isConnected) continue;
      attached.get(node)?.dispose();
      node.querySelectorAll('[data-liquid-glass]').forEach(host=>attached.get(host)?.dispose());
    }
    for(const record of records) for(const node of record.addedNodes) {
      if(node instanceof Element&&!node.matches('.liquid-glass-definitions,svg *'))visit(node);
    }
  }).observe(document.body,{childList:true,subtree:true});
}
