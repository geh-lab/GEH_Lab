import { createSurfaceMaps, createHeaderDisplacement, GLASS_DOCK, GLASS_DIALOG, GLASS_SURFACE, HEADER_DISPLACEMENT_SCALE } from './glass-surface-model.js';

const svgNS = 'http://www.w3.org/2000/svg';
const svg = (tag, attributes) => {
  const element = document.createElementNS(svgNS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
};

// WebKit can bend source pixels with an SVG filter, but cannot apply that
// filter to a CSS backdrop. Only sample bounded text and images behind the
// bar. The filter passes the original pixels through outside the capsule.
function mapImage(width, height, radius, profile) {
  const map = profile ? createSurfaceMaps(width, height, radius, profile) : createHeaderDisplacement();
  if (profile) {
    for (let alpha = 3; alpha < map.mask.length; alpha += 4) map.displacement[alpha] = map.mask[alpha];
  }
  const canvas = document.createElement('canvas');
  canvas.width = map.width;
  canvas.height = map.height;
  canvas.getContext('2d').putImageData(new ImageData(map.displacement, map.width, map.height), 0, 0);
  const url = canvas.toDataURL();
  canvas.width = canvas.height = 0;
  return url;
}

function sourceFilter(id) {
  const filter = svg('filter', { id, primitiveUnits: 'objectBoundingBox', 'color-interpolation-filters': 'sRGB' });
  const image = svg('feImage', { result: 'map', preserveAspectRatio: 'none' });
  // WebKit locates user-space filter primitives in a page/layer coordinate
  // system. Object-box units stay aligned in scrolled and transformed cards.
  const across = svg('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', xChannelSelector: 'R', yChannelSelector: 'B', result: 'across' });
  const down = svg('feDisplacementMap', { in: 'across', in2: 'map', xChannelSelector: 'B', yChannelSelector: 'G', result: 'bent' });
  const frost = svg('feGaussianBlur', { in: 'bent', result: 'soft' });
  filter.append(image, across, down, frost,
    svg('feComposite', { in: 'soft', in2: 'map', operator: 'in', result: 'inside' }),
    svg('feComposite', { in: 'SourceGraphic', in2: 'map', operator: 'out', result: 'outside' }),
    svg('feComposite', { in: 'inside', in2: 'outside', operator: 'arithmetic', k2: 1, k3: 1 }));
  return { id, filter, image, across, down, frost };
}

function sourcesBehind(box) {
  const candidates = new Set();
  for (const fraction of [.07, .29, .5, .71, .93]) {
    const x = box.left + fraction * box.width;
    for (const row of [.12, .5, .88]) {
      for (const hit of document.elementsFromPoint(x, box.top + row * box.height)) {
        if (!hit.matches('h1,h2,h3,h4,p,strong,small,time,dt,dd,span,img')) continue;
        if (hit.closest('main,.site-footer') && !hit.closest('dialog,[popover],form,[contenteditable],[role="textbox"]')) candidates.add(hit);
      }
    }
  }
  return candidates;
}

export function setupWebKitChrome(dock, header, mobile) {
  const preferences = matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)');
  const definitions = svg('svg', { width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' });
  definitions.style.position = 'absolute';
  const sources = new Map();
  const search = document.querySelector('dialog[data-global-search]');
  const field = search?.querySelector('.site-search-field');
  let behindSearch;
  let serial = 0, pending = 0, image, size;
  let scrollTop = window.scrollY, settling = 0;

  function release(element, entry) {
    if (element.style.filter === entry.applied) element.style.removeProperty('filter');
    entry.filter.remove();
    sources.delete(element);
  }
  function clear() {
    sources.forEach((entry, element) => release(element, entry));
    definitions.remove();
  }
  function update() {
    pending = 0;
    const searching = Boolean(field && search.open);
    const profile = searching ? GLASS_DIALOG : mobile.matches ? GLASS_DOCK : null;
    const bar = searching ? field : mobile.matches ? dock : header;
    const box = bar.getBoundingClientRect();
    if (settling || preferences.matches || document.hidden || !box.width || !box.height || search?.classList.contains('is-closing') ||
        (!searching && (document.body.classList.contains('modal-open') || document.querySelector('dialog[open]') ||
          (mobile.matches && (dock.parentElement.inert || dock.parentElement.hasAttribute('data-keyboard')))))) {
      clear();
      return;
    }
    const candidates = searching ? behindSearch ?? [] : sourcesBehind(box);
    // Read all geometry before changing filters. No document-wide traversal
    // or animation loop, and no new stacking contexts on containers/controls.
    const next = new Map();
    let pixels = 0;
    for (const element of candidates) {
      if (next.size >= 10) break;
      if (element.childElementCount && !element.matches('h1,h2,h3,h4,p')) continue;
      if ([...candidates].some(other => other !== element && other.contains(element) && other.matches('h1,h2,h3,h4,p'))) continue;
      const rects = element.getClientRects();
      if (rects.length !== 1) continue;
      const bounds = rects[0];
      if (bounds.right <= box.left || bounds.left >= box.right || bounds.bottom <= box.top || bounds.top >= box.bottom) continue;
      const area = bounds.width * bounds.height * devicePixelRatio ** 2;
      if (area > 240000 || pixels + area > 600000) continue;
      if (!sources.has(element) && (element.style.filter || getComputedStyle(element).filter !== 'none')) continue;
      next.set(element, bounds);
      pixels += area;
    }
    sources.forEach((entry, element) => { if (!next.has(element)) release(element, entry); });
    if (!next.size) return;
    const width = Math.round(box.width), height = Math.round(box.height);
    const radius = Math.min(height / 2, parseFloat(getComputedStyle(bar).borderTopLeftRadius) || height / 2);
    const geometry = [width, height, radius, searching, mobile.matches].join('/');
    const key = profile ? geometry : 'header';
    if (size !== key) {
      image = mapImage(width, height, radius, profile);
      size = key;
    }
    if (!definitions.isConnected) document.body.append(definitions);
    for (const [element, bounds] of next) {
      let entry = sources.get(element);
      if (!entry) {
        entry = sourceFilter('geh-chrome-source-' + serial++);
        definitions.append(entry.filter);
        element.style.filter = `url("#${entry.id}")`;
        entry.applied = element.style.filter;
        sources.set(element, entry);
      }
      if (entry.size !== size) {
        entry.image.setAttribute('href', image);
        entry.size = size;
      }
      if (entry.width !== bounds.width || entry.height !== bounds.height || entry.geometry !== geometry) {
        const scale = profile ? GLASS_SURFACE.scale * 1.5 : HEADER_DISPLACEMENT_SCALE;
        entry.image.setAttribute('width', width / bounds.width);
        entry.image.setAttribute('height', height / bounds.height);
        entry.across.setAttribute('scale', profile ? scale / bounds.width : 0);
        entry.down.setAttribute('scale', scale / bounds.height);
        entry.frost.setAttribute('stdDeviation', `${1.1 / bounds.width} ${1.1 / bounds.height}`);
        entry.width = bounds.width;
        entry.height = bounds.height;
        entry.geometry = geometry;
      }
      const x = Math.round(box.left - bounds.left) / bounds.width, y = Math.round(box.top - bounds.top) / bounds.height;
      if (entry.x !== x) entry.image.setAttribute('x', entry.x = x);
      if (entry.y !== y) entry.image.setAttribute('y', entry.y = y);
    }
  }
  function schedule() {
    if (!pending) pending = requestAnimationFrame(update);
  }
  // During a fast fling WebKit's scrolling thread can present a frame before
  // the next JS scroll event. Release the source effect until the scene
  // settles, so the glass never drags a distorted heading along the page.
  function settle() {
    clearTimeout(settling);
    settling = 0;
    schedule();
  }
  window.addEventListener('scroll', () => {
    const distance = Math.abs(window.scrollY - scrollTop);
    scrollTop = window.scrollY;
    if (distance > 32 || settling) {
      if (!settling) clear();
      clearTimeout(settling);
      settling = setTimeout(settle, 90);
    } else {
      cancelAnimationFrame(pending);
      update();
    }
  }, { passive: true });
  window.visualViewport?.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('scroll', () => { if (search?.open) schedule(); }, { passive: true });
  preferences.addEventListener('change', schedule);
  mobile.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', schedule);
  document.addEventListener('toggle', schedule, true);
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', schedule);
  const observer = new ResizeObserver(schedule);
  observer.observe(dock);
  observer.observe(header);
  observer.observe(document.body);
  const main = document.querySelector('main');
  const changes = new MutationObserver(schedule);
  if (main) changes.observe(main, { childList: true, subtree: true });
  changes.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  changes.observe(dock.parentElement, { attributes: true, attributeFilter: ['data-keyboard', 'inert'] });
  if (field) {
    // After showModal() the page underneath is inert and cannot be hit-tested.
    // Measure the hidden, closed dialog during beforetoggle, then retain only
    // the fragments behind its input. The result panel uses native frosting.
    search.addEventListener('beforetoggle', event => {
      behindSearch = null;
      if (event.newState !== 'open' || preferences.matches || document.body.classList.contains('admin-body')) return;
      const previous = search.style.cssText;
      try {
        search.style.cssText += ';display:flex;flex-direction:column;visibility:hidden';
        behindSearch = sourcesBehind(field.getBoundingClientRect());
      } finally {
        search.style.cssText = previous;
      }
    });
    search.addEventListener('transitionend', event => { if (event.target === search) schedule(); });
    observer.observe(field);
    changes.observe(search, { attributes: true, attributeFilter: ['open', 'class'] });
  }
  document.fonts?.ready.then(schedule);
}
