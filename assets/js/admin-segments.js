import { mountSegmentGlass } from './segment-glass.js';

const lensMovement = new Set(['left', 'top', 'transform', 'width', 'height']);

// Check live animations so cancelling one slide cannot turn off the next one.
function syncSegmentMotion(track, lens) {
  const moving = lens.getAnimations().some(animation =>
    (animation.pending || animation.playState === 'running' || animation.playState === 'paused') &&
    (!('transitionProperty' in animation) || lensMovement.has(animation.transitionProperty))
  );
  track.toggleAttribute('data-segment-moving', moving);
}

export function renderFilterSegments(track, kind, options, value) {
  const key = kind + 'Filter';
  const buttons = [...track.querySelectorAll(':scope > button')];
  const selected = options.some(([id]) => String(id) === String(value)) ? String(value) : String(options[0][0]);
  // Preserve button identity (and keyboard focus) as results reload.
  const oldButtons = new Map(buttons.map(button => [button.dataset[key], button]));
  const choices = options.map(([id, label]) => {
    const choice = String(id);
    const button = oldButtons.get(choice) || document.createElement('button');
    button.type = 'button';
    button.classList.add('admin-subtab');
    button.dataset[key] = choice;
    if (button.textContent !== label) button.textContent = label;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(choice === selected));
    button.tabIndex = choice === selected ? 0 : -1;
    button.classList.toggle('is-active', choice === selected);
    return button;
  });
  const changed = choices.length !== buttons.length || choices.some((button, index) => button !== buttons[index]);
  if (changed) {
    const hadFocus = track.contains(document.activeElement);
    const lens = track.querySelector('.segment-lens');
    track.replaceChildren(...(lens ? [lens, ...choices] : choices));
    if (hadFocus) choices.find(button => button.tabIndex === 0)?.focus({ preventScroll: true });
  }
  return selected;
}

export function attachSegments(track, { actions = false } = {}) {
  const navigation = track.classList.contains('mobile-tab-bar');
  if (!navigation) track.classList.add(actions ? 'glass-action-group' : 'geh-segments');
  const adminFilter = track.classList.contains('admin-subtabs');
  const scrollFrame = track.closest('.member-directory-tools');
  const filters = adminFilter || track.matches('.patent-status-control,.publication-index-control,.member-group-control');
  if (adminFilter) {
    track.setAttribute('role', 'radiogroup');
    const name = track.closest('.admin-card')?.querySelector('.eyebrow')?.textContent.trim();
    track.setAttribute('aria-label', (name ? name + ' ' : '') + '필터');
  }
  const lens = document.createElement('span');
  lens.className = 'segment-lens';
  lens.setAttribute('aria-hidden', 'true');
  track.prepend(lens);
  mountSegmentGlass(lens, track);
  const onLensTransition = event => {
    if (event.target === lens && lensMovement.has(event.propertyName)) syncSegmentMotion(track, lens);
  };
  for (const type of ['transitionrun', 'transitionend', 'transitioncancel']) {
    lens.addEventListener(type, onLensTransition);
  }
  let gesture;
  let suppressClick = false;
  let preview;

  function position(button, x = button.offsetLeft) {
    const width = button.offsetWidth;
    if (!width) return;
    const y = button.offsetTop, height = button.offsetHeight;
    // A track revealed inside a dialog has no previous visible selection to slide from.
    const firstLayout = !track.hasAttribute('data-segment-ready');
    if (firstLayout) lens.style.transition = 'none';
    lens.style.setProperty('--segment-x', x + 'px');
    lens.style.setProperty('--segment-y', y + 'px');
    lens.style.setProperty('--segment-w', width + 'px');
    lens.style.setProperty('--segment-h', height + 'px');
    if (firstLayout) {
      track.dataset.segmentReady = '';
      lens.getBoundingClientRect();
      lens.style.removeProperty('transition');
    }
  }
  function align() {
    if (gesture) return;
    const active = actions
      ? track.querySelector(':scope > [aria-expanded="true"]') || track.querySelector(':scope > :is(a,button):focus-visible')
      : track.querySelector('[data-tab-selected],button[aria-pressed="true"],button[aria-selected="true"],button[aria-checked="true"]') || track.querySelector('button.is-active');
    if (filters && !adminFilter) {
      for (const button of track.querySelectorAll(':scope > button')) button.tabIndex = button === active ? 0 : -1;
    }
    if (scrollFrame) {
      // Leave room to start a native swipe, even when large text fills the viewport.
      track.toggleAttribute('data-segment-pan', Boolean(active && active.offsetWidth + 44 > scrollFrame.clientWidth));
    }
    if (active?.offsetWidth) position(active);
    else delete track.dataset.segmentReady;
  }
  function mark(button) {
    if (button === preview) return;
    preview?.removeAttribute('data-segment-preview');
    preview = button;
    button?.setAttribute('data-segment-preview', '');
  }
  const resize = new ResizeObserver(() => {
    if (scrollFrame) track.toggleAttribute('data-segment-overflow', track.offsetWidth > scrollFrame.clientWidth + 1);
    align();
  });
  resize.observe(track);
  if (scrollFrame) resize.observe(scrollFrame);
  new MutationObserver(records => {
    if (records.some(({ target }) => target === track || (!lens.contains(target) && track.contains(target)))) align();
  }).observe(track, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['aria-checked', 'aria-selected', 'aria-pressed', 'aria-expanded', 'data-tab-selected']
  });
  if (actions) {
    track.addEventListener('focusin', align);
    track.addEventListener('focusout', () => queueMicrotask(align));
  }
  if (scrollFrame) {
    function reveal(button) {
      if (!button || button.parentElement !== track) return;
      const frame = scrollFrame.getBoundingClientRect(), item = button.getBoundingClientRect();
      const showStart = item.width > frame.width - 8 || item.left < frame.left + 4;
      const delta = showStart ? item.left - frame.left - 4 : Math.max(0, item.right - frame.right + 4);
      if (delta) scrollFrame.scrollLeft += delta;
    }
    track.addEventListener('click', event => reveal(event.target.closest('button')));
    track.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) reveal(event.target); });
  }
  document.fonts?.ready.then(align);
  align();

  track.addEventListener('pointerdown', event => {
    const button = event.target.closest('a[href],button');
    if (button?.parentElement !== track || button.disabled || event.button !== 0 || !event.isPrimary ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    suppressClick = false;
    // On an overflowing touch strip the selected thumb is the drag handle.
    // Swiping elsewhere scrolls the choices natively without activating one.
    if (event.pointerType === 'touch' && track.hasAttribute('data-segment-overflow') &&
        (track.hasAttribute('data-segment-pan') || !button.matches('[aria-pressed="true"]'))) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
      grab: event.clientX - button.getBoundingClientRect().left };
    // Keep the current page selected until a tap commits or becomes a drag.
    if (navigation) return;
    track.dataset.segmentHeld = '';
    position(button);
    mark(button);
  });
  function hit(event) {
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest('a[href],button');
    return button?.parentElement === track && !button.disabled ? button : null;
  }
  track.addEventListener('dragstart', event => {
    if (gesture && event.target.closest('a[href]')?.parentElement === track) event.preventDefault();
  });
  window.addEventListener('pointermove', event => {
    if (event.pointerId !== gesture?.id) return;
    if (!gesture.moved) {
      const dx = event.clientX - gesture.x;
      const dy = event.clientY - gesture.y;
      if (Math.hypot(dx, dy) < 6) return;
      if (event.pointerType !== 'mouse' && Math.abs(dy) > Math.abs(dx)) {
        suppressClick = true;
        release();
        return;
      }
      gesture.moved = true;
      track.setPointerCapture(event.pointerId);
      track.dataset.segmentHeld = '';
      track.dataset.segmentDragging = '';
    }
    const button = hit(event);
    if (!button) return;
    mark(button);
    const bounds = track.getBoundingClientRect();
    const x = event.clientX - bounds.left - track.clientLeft + track.scrollLeft - Math.min(gesture.grab, button.offsetWidth);
    position(button, Math.max(3, Math.min(track.scrollWidth - button.offsetWidth - 3, x)));
  });
  function release(restore = true) {
    if (!gesture) return;
    const { id } = gesture;
    gesture = null;
    if (track.hasPointerCapture(id)) track.releasePointerCapture(id);
    delete track.dataset.segmentHeld;
    delete track.dataset.segmentDragging;
    mark(null);
    if (restore) align();
  }
  window.addEventListener('pointerup', event => {
    if (event.pointerId !== gesture?.id) return;
    const moved = gesture.moved;
    const target = hit(event);
    release(!(navigation && moved && target));
    if (!moved) return; // A native tap/click activates the button.
    suppressClick = true;
    if (target) {
      target.focus({ preventScroll: true });
      target.click();
    }
  });
  window.addEventListener('pointercancel', event => {
    if (event.pointerId === gesture?.id) release();
  });
  track.addEventListener('lostpointercapture', event => {
    if (event.target === track && event.pointerId === gesture?.id) release();
  });
  window.addEventListener('blur', () => release());
  track.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  if (filters) track.addEventListener('keydown', event => {
    const directions = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
    if (!(event.key in directions) && event.key !== 'Home' && event.key !== 'End') return;
    const choices = [...track.querySelectorAll(':scope > button:not(:disabled)')];
    const from = choices.indexOf(event.target);
    if (from === -1) return;
    event.preventDefault();
    let to = (from + (directions[event.key] || 0) + choices.length) % choices.length;
    if (event.key === 'Home') to = 0;
    if (event.key === 'End') to = choices.length - 1;
    choices[to].focus({ preventScroll: Boolean(scrollFrame) });
    choices[to].click();
  });
  return align;
}

export function setupSegmentedControls() {
  document.querySelectorAll('.admin-tabs, .member-editor-tabs, .admin-subtabs, .board-tabs, .patent-status-control, .publication-index-control, .member-group-control, .theme-options, .site-search-filters, .board-view-switch').forEach(track => attachSegments(track));
}
