import { attachSegments } from './admin-segments.js';
import { createMobileTabs } from './mobile-tabs-markup.js';

export function setupMobileTabs({ links, page, en, mobile, beforeMore }) {
  const root = document.querySelector('.mobile-tabs') || createMobileTabs(document, links, page, en);
  if (!root.isConnected) document.body.append(root);
  const bar = root.querySelector('.mobile-tab-bar');
  const morePages = root.querySelector('#mobile-more-pages');
  const controls = new Map([...bar.querySelectorAll('[data-mobile-tab]')].map(el => [el.dataset.mobileTab, el]));
  const more = controls.get('more');
  const activePage = controls.has(page) ? page : 'more';
  let moreOpen = Boolean(morePages.hidePopover && morePages.matches(':popover-open'));
  if (moreOpen) morePages.hidePopover();
  more.removeAttribute('popovertarget');
  morePages.removeAttribute('popover');
  morePages.inert = !moreOpen;
  more.setAttribute('aria-expanded', String(moreOpen));
  root.toggleAttribute('data-more-open', moreOpen);
  document.documentElement.dataset.mobileTabs = '';
  let departure;
  // Larger text can wrap the destinations onto two rows. Reserve their actual height under the page.
  new ResizeObserver(() => {
    if (bar.offsetHeight) document.documentElement.style.setProperty('--mobile-tab-height', bar.offsetHeight + 'px');
  }).observe(bar);

  function select() {
    const selected = departure?.tab || (moreOpen ? 'more' : activePage);
    for (const [key, el] of controls) el.toggleAttribute('data-tab-selected', key === selected);
  }
  function setMore(open, restoreFocus = false) {
    if (open === moreOpen) return;
    moreOpen = open;
    more.setAttribute('aria-expanded', String(open));
    morePages.inert = !open;
    root.toggleAttribute('data-more-open', open);
    select();
    if (restoreFocus) more.focus({ preventScroll: true });
  }
  select();
  const align = attachSegments(bar);
  more.addEventListener('click', event => {
    cancelDeparture();
    if (!moreOpen) beforeMore();
    setMore(!moreOpen);
    if (moreOpen && event.detail === 0) morePages.querySelector('a')?.focus({ preventScroll: true });
  });
  document.addEventListener('pointerdown', event => {
    if (moreOpen && !root.contains(event.target)) setMore(false);
  }, true);
  document.addEventListener('focusin', event => {
    if (moreOpen && !root.contains(event.target)) setMore(false);
  });
  document.addEventListener('keydown', event => {
    if (moreOpen && event.key === 'Escape') {
      event.preventDefault();
      setMore(false, true);
    }
  });
  root.addEventListener('keydown', event => {
    const menu = morePages.contains(event.target);
    const items = menu ? [...morePages.querySelectorAll('a')] : [...controls.values()];
    const index = items.indexOf(event.target);
    if (index < 0) return;
    let next;
    if (event.key === (menu ? 'ArrowDown' : 'ArrowRight')) next = (index + 1) % items.length;
    if (event.key === (menu ? 'ArrowUp' : 'ArrowLeft')) next = (index + items.length - 1) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      items[next].focus({ preventScroll: true });
    }
  });

  // Finish a single slide on the departing page. The next page already has
  // the destination selected in its HTML, including before scripts run.
  function cancelDeparture() {
    if (departure) window.clearTimeout(departure.timeout);
    departure = null;
  }
  function finishDeparture(job) {
    if (departure !== job) return;
    job.ready = true;
    if (job.pointer != null) return;
    cancelDeparture();
    location.assign(job.href);
  }
  // If a second finger press starts during the slide, give its click the
  // chance to choose the final destination, even when the user holds it.
  root.addEventListener('pointerdown', event => {
    if (departure && event.isPrimary && event.button === 0 && event.target.closest('a,button')) {
      departure.pointer = event.pointerId;
    }
  }, true);
  function endRetarget(event) {
    const job = departure;
    if (!job || job.pointer == null || (event.pointerId != null && event.pointerId !== job.pointer)) return;
    job.pointer = null;
    if (job.ready) window.setTimeout(() => finishDeparture(job), 0);
  }
  window.addEventListener('pointerup', endRetarget);
  window.addEventListener('pointercancel', endRetarget);
  window.addEventListener('blur', endRetarget);
  root.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || !mobile.matches || event.defaultPrevented || event.button || event.altKey ||
        event.metaKey || event.ctrlKey || event.shiftKey || link.target || link.hasAttribute('download')) return;
    const destination = new URL(link.href);
    if (destination.origin !== location.origin) return;
    cancelDeparture();
    if (destination.href === location.href) {
      event.preventDefault();
      setMore(false);
      select(); align();
      return;
    }
    const job = { href: destination.href, tab: link.dataset.mobileTab || 'more' };
    departure = job;
    select(); align();
    const slide = bar.querySelector('.segment-lens').getAnimations().filter(animation =>
      animation.transitionProperty === 'left' || animation.transitionProperty === 'top');
    if (!slide.length) return; // The thumb is already there, or motion is reduced.
    event.preventDefault();
    // Keep navigation responsive if a browser suspends a transition.
    job.timeout = window.setTimeout(() => finishDeparture(job), 210);
    Promise.allSettled(slide.map(animation => animation.finished)).then(() => finishDeparture(job));
  });
  function syncViewport() {
    root.inert = !mobile.matches;
    if (!mobile.matches) { cancelDeparture(); setMore(false); select(); }
    const input = document.activeElement?.matches('textarea,input:not([readonly]),[contenteditable="true"]');
    const keyboard = mobile.matches && input && window.visualViewport &&
      window.innerHeight - window.visualViewport.height > 130;
    root.toggleAttribute('data-keyboard', Boolean(keyboard));
  }
  mobile.addEventListener('change', syncViewport);
  window.visualViewport?.addEventListener('resize', syncViewport, { passive: true });
  document.addEventListener('focusin', syncViewport);
  document.addEventListener('focusout', () => requestAnimationFrame(syncViewport));
  window.addEventListener('pagehide', cancelDeparture);
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    setMore(false); select();
    bar.removeAttribute('data-segment-ready');
    align();
  });
  syncViewport();
  return {
    root, closeMore: () => setMore(false),
    focusCurrent: () => controls.get(activePage)?.focus({ preventScroll: true })
  };
}
