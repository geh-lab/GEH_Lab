import '../css/segment-glass.css';

const accessibility = '(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)';
let renderer;
function loadRenderer() {
  renderer ??= Promise.all([import('react'), import('react-dom/client'), import('glisse')])
    .then(([{ createElement }, { createRoot }, { Glass }]) => ({ createRoot, glass: props => createElement(Glass, props) }));
  return renderer;
}

// Sample the laid-out labels once per gesture. The GPU moves this texture with
// the lens; dragging does not measure or redraw the text on each pointermove.
function paintLabels(ink, track, bounds) {
  const range = document.createRange();
  function draw(text, box, style) {
    if (!box.width || !box.height || !text) return;
    ink.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    ink.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    ink.fillStyle = style.color;
    ink.textAlign = 'center';
    ink.textBaseline = 'alphabetic';
    const metrics = ink.measureText(text);
    const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
    const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
    ink.fillText(text, box.left - bounds.left + box.width / 2,
      box.top - bounds.top + (box.height + ascent - descent) / 2);
  }
  for (const button of track.querySelectorAll(':scope > :is(button,a)')) {
    if (!button.getClientRects().length) continue;
    ink.save();
    ink.globalAlpha = Number(getComputedStyle(button).opacity);
    const glyph = button.querySelector('svg[data-mobile-tab-glyph]');
    if (glyph) {
      const box = glyph.getBoundingClientRect();
      const view = glyph.viewBox.baseVal;
      ink.save();
      ink.translate(box.left - bounds.left, box.top - bounds.top);
      ink.scale(box.width / view.width, box.height / view.height);
      ink.fillStyle = getComputedStyle(glyph).color;
      for (const path of glyph.querySelectorAll('path')) {
        if (getComputedStyle(path).display !== 'none') ink.fill(new Path2D(path.getAttribute('d')));
      }
      ink.restore();
    }
    for (const icon of button.querySelectorAll('.ph')) {
      const face = getComputedStyle(icon, '::before');
      if (face.content.startsWith('"') || face.content.startsWith("'")) {
        draw(face.content.slice(1, -1), icon.getBoundingClientRect(), face);
      }
    }
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('svg,[hidden],.sr-only,.visually-hidden')) continue;
      const style = getComputedStyle(node.parentElement);
      for (const word of node.data.matchAll(/\S+/gu)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const boxes = range.getClientRects();
        if (boxes.length === 1) draw(word[0], boxes[0], style);
        else {
          // A long label can wrap in the middle of a word at larger type sizes.
          let offset = word.index;
          for (const letter of word[0]) {
            range.setStart(node, offset);
            range.setEnd(node, offset += letter.length);
            draw(letter, range.getBoundingClientRect(), style);
          }
        }
      }
    }
    ink.restore();
  }
}

// Glisse uses the same marked image for its optical renderer on WebKit and Chromium.
function trackTexture(track, image, withLabels) {
  const bounds = image.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return '';
  const canvas = document.createElement('canvas');
  // Glisse's optical surface is at most 2x. The resting texture is a vertical
  // gradient, so its entire width can be sampled from a single pixel column.
  const density = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = withLabels ? Math.ceil(bounds.width * density) : 1;
  canvas.height = Math.ceil(bounds.height * density);
  const ink = canvas.getContext('2d');
  if (!ink) return '';
  ink.scale(density, density);
  // Behind the dock is live content. Blend the moving ink on neutral white
  // (multiply) or black (screen), so the texture never paints over that content.
  if (track.classList.contains('mobile-tab-bar')) {
    ink.fillStyle = document.documentElement.dataset.theme === 'dark' ? '#000' : '#fff';
    ink.fillRect(0, 0, bounds.width, bounds.height);
    if (withLabels) paintLabels(ink, track, bounds);
    return canvas.toDataURL();
  }
  const trackStyle = getComputedStyle(track);
  ink.fillStyle = trackStyle.getPropertyValue('--lab-paper').trim();
  ink.fillRect(0, 0, bounds.width, bounds.height);
  ink.fillStyle = trackStyle.backgroundColor;
  ink.fillRect(0, 0, bounds.width, bounds.height);

  const sheen = ink.createLinearGradient(0, 0, 0, bounds.height);
  sheen.addColorStop(0, 'rgba(255,255,255,.32)');
  sheen.addColorStop(.18, 'rgba(255,255,255,.08)');
  sheen.addColorStop(.78, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(20,34,44,.10)');
  ink.fillStyle = sheen;
  ink.fillRect(0, 0, bounds.width, bounds.height);
  if (withLabels) paintLabels(ink, track, bounds);
  return canvas.toDataURL();
}

export function mountSegmentGlass(host, track) {
  const media = matchMedia(accessibility);
  let visible = false;
  let api, loading, root, image, attributes, choices, size;
  let paintFrame = 0;
  let material, lettered, labelColors, opticalState;
  // A tap keeps the mobile icons in the foreground. Only a deliberate drag
  // samples their ink, through the narrow bevel around the thumb.
  const bendsLabels = track.classList.contains('geh-segments');
  const dockBevel = track.classList.contains('mobile-tab-bar') &&
    (CSS.supports('mask-composite', 'exclude') || CSS.supports('-webkit-mask-composite', 'xor'));
  const moving = () => (dockBevel && track.hasAttribute('data-segment-dragging')) ||
    (bendsLabels && (track.hasAttribute('data-segment-held') || track.hasAttribute('data-segment-moving')));
  function updateSource() {
    if (!image) return;
    let url;
    if (moving()) {
      const colors = Array.from(track.querySelectorAll(':scope > :is(button,a)'), button => {
        const style = getComputedStyle(button);
        return style.color + '/' + style.opacity + '/' + button.hasAttribute('data-tab-selected');
      }).join('|');
      if (!lettered || colors !== labelColors) {
        lettered = trackTexture(track, image, true);
        labelColors = colors;
      }
      url = lettered;
    } else {
      url = material ||= trackTexture(track, image, false);
    }
    if (url && image.getAttribute('src') !== url) image.src = url;
  }
  function schedulePaint() {
    if (paintFrame) return;
    paintFrame = requestAnimationFrame(() => {
      paintFrame = 0;
      if (!image) return;
      if (image.parentElement !== track) track.insertBefore(image, host);
      updateSource();
      render();
    });
  }
  function invalidate() {
    material = lettered = undefined;
    schedulePaint();
  }
  function paintSelectionColor(event) {
    if (moving() && event.propertyName === 'color' && event.target.parentElement === track) schedulePaint();
  }
  function render() {
    const held = track.hasAttribute('data-segment-held');
    const zoom = moving() ? 1 : held ? 1.45 : 1.29;
    const shine = held ? 1 : .8;
    const state = zoom + '/' + shine;
    if (state === opticalState) return;
    opticalState = state;
    // Each Glass render refits and rasterizes the rim. Only change the optical
    // preset at its endpoints; the track already animates the lift and slide.
    root.render(api.glass({
      className: 'segment-lens-optics', 'aria-hidden': true,
      style: {
        // The shader bends only its bevel at 1x. The face keeps the exact type size.
        '--lg-glass-zoom': zoom,
        '--lg-rim-shine': shine
      }
    }));
  }
  function sync() {
    if (visible && !media.matches && !root) {
      if (!api) {
        if (!loading) {
          loading = true;
          loadRenderer().then(ready => { api = ready; sync(); }).catch(() => {
            // The native buttons and selection rim remain usable offline.
            loading = false;
            renderer = undefined;
          });
        }
        return;
      }
      image = document.createElement('img');
      image.className = 'segment-optical-source';
      image.alt = '';
      image.draggable = false;
      image.setAttribute('aria-hidden', 'true');
      image.setAttribute('data-glisse-backdrop', '');
      track.insertBefore(image, host);
      material = lettered = undefined;
      updateSource();
      root = api.createRoot(host);
      render();
      size = new ResizeObserver(invalidate);
      size.observe(track);
      attributes = new MutationObserver(schedulePaint);
      attributes.observe(track, { attributes: true, attributeFilter: ['data-segment-held', 'data-segment-moving', 'data-segment-dragging'] });
      choices = new MutationObserver(records => {
        const contentChanged = records.some(record => {
          if (record.type === 'attributes') return record.target === document.documentElement;
          const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
          return element === track || element?.closest('button,a');
        });
        if (contentChanged) invalidate();
        else if (moving() && records.some(record => record.type === 'attributes')) schedulePaint();
      });
      choices.observe(track, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['data-segment-preview', 'aria-checked', 'aria-selected', 'aria-pressed', 'data-tab-selected']
      });
      track.addEventListener('transitionend', paintSelectionColor);
      document.fonts?.addEventListener('loadingdone', invalidate);
      choices.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-text-size'] });
    } else if ((!visible || media.matches) && root) {
      size.disconnect(); attributes.disconnect(); choices.disconnect();
      document.fonts?.removeEventListener('loadingdone', invalidate);
      track.removeEventListener('transitionend', paintSelectionColor);
      material = lettered = opticalState = undefined;
      cancelAnimationFrame(paintFrame); paintFrame = 0;
      root.unmount(); root = null; image.remove(); image = null;
    }
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
    if (!track.isConnected) {
      visibility.disconnect();
      media.removeEventListener('change', sync);
    }
  });
  visibility.observe(track);
  media.addEventListener('change', sync);
}
