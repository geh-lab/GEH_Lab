let currentMenu;
let finishPreviousExit;
const morphDuration = 325;
const rowsAppearAt = .34;
const viewportInset = 6;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

export function menuTrigger(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'context-menu-trigger';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', label);
  button.title = label;
  button.textContent = '⋯';
  return button;
}

function menuIcon(icon) {
  if (typeof icon !== 'string') return icon.cloneNode(true);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icon);
  svg.append(path);
  return svg;
}

function placeMenu(panel, triggerBox, x, y, atPointer) {
  const { left: originX, top: originY, width, height } = panel.getBoundingClientRect();
  const viewportWidth = document.documentElement.clientWidth;
  const viewportHeight = window.innerHeight;
  const edge = viewportInset;
  const start = atPointer ? y : triggerBox.top;
  const end = atPointer ? y : triggerBox.bottom;
  const above = start + height > viewportHeight - edge && end > viewportHeight - start;
  let left = atPointer ? x : triggerBox.right - width;
  if (atPointer && left + width > viewportWidth - edge) left -= width;
  left = clamp(left, edge, viewportWidth - width - edge);
  const top = clamp(above ? end - height : start, edge, viewportHeight - height - edge);
  panel.style.left = (left - originX) + 'px';
  panel.style.top = (top - originY) + 'px';
  panel.style.transformOrigin = atPointer
    ? clamp(x - left, 0, width) + 'px ' + clamp(y - top, 0, height) + 'px'
    : 'center';
  return { left, top, width, height, above };
}

// Keep the labels at their final width while the glass itself changes shape.
function morphFrames(button, menu, radius) {
  const fromX = button.left - menu.left;
  const fromY = button.top - menu.top;
  const w = button.width;
  const h = button.height;
  const towardEnd = fromX + w / 2 > menu.width / 2 ? -1 : 1;
  const down = menu.above ? -1 : 1;
  const drop = Math.min(h * .65, Math.max(0, menu.height - h) * .28);
  const frame = (offset, width, height, left, top, rotation, corners) => ({
    offset, width: width + 'px', height: height + 'px',
    transform: 'translate(' + left + 'px, ' + top + 'px) rotate(' + rotation + 'deg)',
    borderRadius: corners, easing: 'ease-in-out'
  });
  return [
    frame(0, w, h, fromX, fromY, 0, '50%'),
    frame(.16, w * .77, h * .88, fromX + w * .115, fromY + h * .06, 0, '50%'),
    frame(.34, w * .97, h * 1.19, fromX + towardEnd * w * .18, fromY + down * drop - h * .095,
      towardEnd * down * 8, '50% 50% 46% 46%'),
    frame(.71, w + (menu.width - w) * .81, h + (menu.height - h) * .83,
      fromX * .19, fromY * .17 + down * drop * .14, towardEnd * down * 1.4, (radius + 9) + 'px'),
    frame(1, menu.width, menu.height, 0, 0, 0, radius + 'px')
  ];
}

function openMotion(panel, rows, button, menu, morph) {
  if (reducedMotion() || !panel.animate) return [];
  if (!morph) {
    return [panel.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 155, easing: 'ease-out', fill: 'both' })];
  }
  const style = getComputedStyle(panel);
  const radius = parseFloat(style.borderTopLeftRadius) || 18;
  rows.style.width = (panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)) + 'px';
  panel.style.overflow = 'hidden';
  const glyph = document.createElement('span');
  glyph.className = 'record-menu-glyph';
  glyph.setAttribute('aria-hidden', 'true');
  // The top-layer glass occupies the trigger's box on its very first frame.
  glyph.textContent = '⋯';
  panel.append(glyph);
  const timing = { duration: morphDuration, fill: 'both' };
  const shape = panel.animate(morphFrames(button, menu, radius), timing);
  const contents = rows.animate([
    { opacity: 0, transform: 'scale(.93)', offset: 0 },
    { opacity: 0, transform: 'scale(.93)', offset: rowsAppearAt },
    { opacity: 1, transform: 'scale(1)', offset: .89 },
    { opacity: 1, transform: 'scale(1)' }
  ], timing);
  const dots = glyph.animate([{ opacity: 1 }, { opacity: 1, offset: .17 }, { opacity: 0, offset: .38 }, { opacity: 0 }], timing);
  shape.onfinish = () => { panel.style.overflow = ''; };
  return [shape, contents, dots];
}

export function openContextMenu({ x, y, trigger, label, items }) {
  const atPointer = Number.isFinite(x) && Number.isFinite(y);
  if (currentMenu && !atPointer && currentMenu.trigger === trigger) {
    currentMenu.close();
    return;
  }
  currentMenu?.close(false, true);
  finishPreviousExit?.();
  if (!items.length || (!atPointer && !trigger)) return;

  const panel = document.createElement('div');
  panel.className = 'record-context-menu';
  panel.setAttribute('role', 'menu');
  panel.setAttribute('aria-label', label);
  panel.dataset.state = 'open';
  panel.tabIndex = -1;
  const rows = document.createElement('div');
  rows.className = 'record-menu-items';
  rows.setAttribute('role', 'none');
  panel.append(rows);
  const controller = new AbortController();
  let closing = false;
  const buttons = [];
  for (const item of items) {
    if (item === 'separator') {
      const separator = document.createElement('div');
      separator.setAttribute('role', 'separator');
      rows.append(separator);
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.tabIndex = -1;
    if (item.icon) {
      const icon = menuIcon(item.icon);
      icon.setAttribute('aria-hidden', 'true');
      button.append(icon);
    }
    const text = document.createElement('span');
    text.textContent = item.label;
    button.append(text);
    button.disabled = Boolean(item.disabled);
    if (item.destructive) button.classList.add('is-destructive');
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (closing) return;
      close();
      item.action?.(); // Preserve user activation for file pickers, clipboard and sharing.
    });
    rows.append(button);
    if (!button.disabled) buttons.push(button);
  }

  const boundTrigger = trigger?.getAttribute('aria-haspopup') === 'menu';
  const dialog = trigger?.closest('[role="dialog"], dialog');
  const buttonBox = trigger?.getBoundingClientRect();
  panel.style.left = '0px';
  panel.style.top = '0px';
  if (panel.showPopover) panel.popover = 'manual';
  (dialog || document.body).append(panel);
  panel.showPopover?.();
  const menuBox = placeMenu(panel, buttonBox, x, y, atPointer);
  panel.toggleAttribute('data-scrollable', panel.scrollHeight > panel.clientHeight);
  const morph = !atPointer && boundTrigger;
  if (morph) trigger.classList.add('is-menu-morphed');
  const motion = openMotion(panel, rows, buttonBox, menuBox, morph);
  if (boundTrigger) trigger.setAttribute('aria-expanded', 'true');
  (buttons[0] || panel).focus({ preventScroll: true });
  currentMenu = { trigger, close };

  function dispose() {
    if (controller.signal.aborted) return;
    controller.abort();
    panel.remove();
    for (const animation of motion) animation.cancel();
    trigger?.classList.remove('is-menu-morphed');
    if (finishPreviousExit === dispose) finishPreviousExit = null;
  }

  function close(restore = true, immediate = false) {
    if (closing) {
      if (immediate) dispose();
      return;
    }
    closing = true;
    currentMenu = null;
    if (boundTrigger) trigger.setAttribute('aria-expanded', 'false');
    if (restore && trigger?.isConnected) trigger.focus({ preventScroll: true });
    panel.inert = true;
    panel.style.pointerEvents = 'none';
    panel.style.overflow = 'hidden';
    panel.dataset.state = 'closing';
    const phase = motion[0]?.currentTime;
    if (immediate || !phase || reducedMotion() || !panel.isConnected) {
      dispose();
      return;
    }
    finishPreviousExit = dispose;
    motion[0].onfinish = () => {
      if (finishPreviousExit === dispose && motion[0].playState === 'finished') dispose();
    };
    for (const animation of motion) {
      animation.playbackRate = -1.6;
      animation.currentTime = phase;
      animation.play();
    }
  }

  const rowsVisible = () => !morph || !motion.length || motion[0].currentTime >= morphDuration * rowsAppearAt;
  let pressedPointer = null;
  let highlightedRow = null;
  let handledPointer = false;
  function rowAt(event) {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[role="menuitem"]');
    return row && !row.disabled && rows.contains(row) ? row : null;
  }
  function highlightRow(row) {
    if (highlightedRow === row) return;
    highlightedRow = row;
    rows.toggleAttribute('data-highlight', Boolean(row));
    if (!row) return;
    rows.style.setProperty('--menu-row-y', row.offsetTop + 'px');
    rows.style.setProperty('--menu-row-height', row.offsetHeight + 'px');
  }
  panel.addEventListener('pointerdown', event => {
    event.stopPropagation();
    if (!event.isPrimary || event.button !== 0 || closing) return;
    handledPointer = false;
    const row = rowAt(event);
    if (!row || !rowsVisible()) return;
    pressedPointer = event.pointerId;
    panel.setPointerCapture(pressedPointer);
    highlightRow(row);
    panel.dataset.tracking = '';
  });
  panel.addEventListener('pointermove', event => {
    if (event.pointerId === pressedPointer) highlightRow(rowAt(event));
  });
  function finishPress(event) {
    if (event.pointerId !== pressedPointer) return;
    const chosen = event.type === 'pointerup' && !closing ? rowAt(event) : null;
    pressedPointer = null;
    handledPointer = true;
    delete panel.dataset.tracking;
    highlightRow(null);
    // Run inside the release event to preserve activation for clipboard and file actions.
    chosen?.click();
  }
  panel.addEventListener('pointerup', finishPress);
  panel.addEventListener('pointercancel', finishPress);
  panel.addEventListener('lostpointercapture', event => {
    if (event.target === panel) finishPress(event);
  });
  // A second tap on the shrinking dots dismisses the menu. Invisible rows
  // under that tap must never run an action.
  panel.addEventListener('click', event => {
    if (!event.detail || (!handledPointer && rowsVisible())) return;
    event.stopImmediatePropagation();
    event.preventDefault();
    if (handledPointer) return;
    const anchor = trigger.getBoundingClientRect();
    if (event.clientX >= anchor.left && event.clientX <= anchor.right &&
        event.clientY >= anchor.top && event.clientY <= anchor.bottom) close();
  }, true);
  panel.addEventListener('keydown', event => {
    // Restore the trigger before the enclosing dialog handles its tab boundary.
    if (event.key === 'Tab') { close(); return; }
    const i = buttons.indexOf(document.activeElement);
    event.stopPropagation();
    switch (event.key) {
      case 'Escape': close(); break;
      case 'ArrowDown': buttons[(i + 1) % buttons.length]?.focus(); break;
      case 'ArrowUp': buttons[(i + buttons.length - 1) % buttons.length]?.focus(); break;
      case 'Home': buttons[0]?.focus(); break;
      case 'End': buttons.at(-1)?.focus(); break;
      default: return;
    }
    event.preventDefault();
  });
  const options = { signal: controller.signal, capture: true };
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target) && !(boundTrigger && trigger.contains(event.target))) close(false);
  }, options);
  document.addEventListener('focusin', event => {
    if (!panel.contains(event.target) && !trigger?.contains(event.target)) close(false);
  }, options);
  // Lists can refresh in place while the menu is in the browser's top layer.
  const ownerWatch = new MutationObserver(() => {
    if (!panel.isConnected || (trigger && !trigger.isConnected)) close(false, true);
  });
  ownerWatch.observe(document.body, { childList: true, subtree: true });
  controller.signal.addEventListener('abort', () => ownerWatch.disconnect(), { once: true });
  if (!atPointer && trigger) {
    const visibleAnchor = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) close(false, true);
    });
    visibleAnchor.observe(trigger);
    controller.signal.addEventListener('abort', () => visibleAnchor.disconnect(), { once: true });
  }
  dialog?.addEventListener('close', () => close(false, true), { signal: controller.signal });
  window.addEventListener('resize', () => close(true, true), options);
  window.addEventListener('pagehide', () => close(false, true), options);
  function dismissOnOutsideScroll(event) {
    if (!panel.contains(event.target)) close(false, true);
  }
  for (const type of ['wheel', 'touchmove']) {
    document.addEventListener(type, dismissOnOutsideScroll, { ...options, passive: true });
  }
  document.addEventListener('scroll', event => {
    if (closing || panel.contains(event.target)) return;
    const anchor = trigger?.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    if (atPointer || !anchor || anchor.bottom <= 0 || anchor.right <= 0 ||
        anchor.top >= height || anchor.left >= width) {
      close(false, true);
      return;
    }
    // Focus and smooth scrolling can keep moving the button after a tap. Move
    // its menu independently of the transform that animates the glass shape.
    const left = clamp(menuBox.left + anchor.right - buttonBox.right, viewportInset, width - menuBox.width - viewportInset);
    const top = clamp(menuBox.top + anchor.top - buttonBox.top, viewportInset, height - menuBox.height - viewportInset);
    panel.style.translate = (left - menuBox.left) + 'px ' + (top - menuBox.top) + 'px';
  }, options);
}
