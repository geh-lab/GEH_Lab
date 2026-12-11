import { attachSegments, setupSegmentedControls } from './admin-segments.js';
import { PUBLIC_DATA_CHANGED } from './public-data-cache.js';
import { escapeHTML } from './utils.js';
import { setupImageFallbacks } from './portraits.js';
import { setupReadingPreferences } from './reading-preferences.js';
import { setupMobileTabs } from './mobile-tabs.js';
import { setupSidebar } from './sidebar.js';
import { setupLiquidGlass } from './liquid-glass.js';
import '../css/liquid-glass.css';

// C direction: native links, an expanding glass dock, and separate preferences.
// This is a web glass treatment, not Apple's platform Liquid Glass renderer.
export function setupPublicChrome({ lang, page, loadSearch }) {
  document.documentElement.classList.add('js');
  setupImageFallbacks(document.body.dataset.root || '.');
  const en = lang === 'en';
  const header = document.querySelector('.site-header');
  const nav = header?.querySelector('[data-nav-panel]');
  if (!header || !nav) return;
  const mobile = matchMedia('(max-width: 980px)');
  const sidebarPage = document.documentElement.dataset.navPosition === 'left';
  const isSidebar = () => sidebarPage && !mobile.matches;
  const utilities = header.querySelector('.site-utilities');
  // Glisse 1.0.2 Toolbar, adapted to native links and buttons. MIT, /licenses/glisse.txt.
  const toolbar = utilities.querySelector('[role="toolbar"]');
  toolbar?.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !event.target.matches('.lg-toolbar-item')) return;
    const rtl = getComputedStyle(toolbar).direction === 'rtl';
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    const items = [...toolbar.querySelectorAll('.lg-toolbar-item:not(:disabled)')];
    let next;
    switch (event.key) {
      case forward: next = items[items.indexOf(event.target) + 1]; break;
      case back: next = items[items.indexOf(event.target) - 1]; break;
      case 'Home': next = items[0]; break;
      case 'End': next = items[items.length - 1]; break;
      default: return;
    }
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
  });
  const floatingTools = document.createElement('div');
  floatingTools.className = 'floating-tools';
  const toTop = document.createElement('button');
  toTop.type = 'button';
  toTop.className = 'chrome-icon scroll-top';
  toTop.setAttribute('aria-label', en ? 'Back to top' : '맨 위로');
  toTop.innerHTML = '<span aria-hidden="true">↑</span>';
  floatingTools.append(toTop);
  document.body.append(floatingTools);
  // The site assistant is not needed for first paint; load it once the page is idle.
  const startAssistant = () => import('./lab-chat.js').then(module => module.setupLabChat({ lang, tools: floatingTools })).catch(() => {});
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(startAssistant, { timeout: 2500 });
  else window.setTimeout(startAssistant, 1200);
  const syncScroll = () => {
    toTop.hidden = window.scrollY < 180;
    header.classList.toggle('is-scrolled', window.scrollY > 40);
  };
  window.addEventListener('scroll', syncScroll, { passive: true });
  toTop.addEventListener('click', () => {
    setPreferences(false);
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  });
  syncScroll();
  const links = [...nav.querySelectorAll(':scope > a')];
  const labels = links.map(link => link.querySelector('.nav-label'));
  const labelText = labels.map(label => {
    const text = document.createElement('span');
    text.className = 'nav-label__text';
    text.textContent = label.textContent;
    label.replaceChildren(text);
    return text;
  });
  const current = links.find(link => link.dataset.navPage === page) || links[0];
  current?.classList.add('is-active');
  current?.setAttribute('aria-current', 'page');
  nav.setAttribute('aria-label', en ? 'Main navigation' : '주 메뉴');
  const lens = document.createElement('span');
  lens.className = 'site-nav__lens';
  lens.setAttribute('aria-hidden', 'true');
  nav.prepend(lens);
  let target = current;
  const dockReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let trackingFrame = 0;
  let trackingUntil = 0;
  let previousFrame = 0;
  let pointerMotion = false;
  let lensBox;
  let press = null;
  let discardPointerClick = false;
  const velocity = { x: 0, y: 0, width: 0, height: 0 };
  const targetBox = () => {
    if (!target?.isConnected || !target.getClientRects().length || getComputedStyle(lens).display === 'none') return null;
    const label = target.querySelector('.nav-label');
    const width = pointerMotion && !sidebarPage
      ? target.offsetWidth - label.offsetWidth + label.querySelector('.nav-label__text').scrollWidth + 8
      : target.offsetWidth;
    return { x: target.offsetLeft, y: target.offsetTop, width, height: target.offsetHeight };
  };
  const paintLens = () => {
    lens.style.width = `${lensBox.width}px`;
    lens.style.height = `${lensBox.height}px`;
    lens.style.transform = `translate3d(${lensBox.x}px,${lensBox.y}px,0)`;
  };
  // Critical damping keeps position and width continuous when hover changes direction.
  // Stop drawing once both the label layout and the lens have settled.
  const follow = now => {
    trackingFrame = 0;
    const goal = targetBox();
    if (!goal) return;
    const dt = Math.min(previousFrame ? (now - previousFrame) / 1000 : 1 / 60, .05);
    previousFrame = now;
    const frequency = 14;
    const decay = Math.exp(-frequency * dt);
    let settled = true;
    for (const key of Object.keys(velocity)) {
      const offset = lensBox[key] - goal[key];
      const step = (velocity[key] + frequency * offset) * dt;
      lensBox[key] = goal[key] + (offset + step) * decay;
      velocity[key] = (velocity[key] - frequency * step) * decay;
      if (Math.abs(lensBox[key] - goal[key]) > .1 || Math.abs(velocity[key]) > .5) settled = false;
    }
    if (settled && now >= trackingUntil) {
      lensBox = goal;
      Object.keys(velocity).forEach(key => { velocity[key] = 0; });
    } else trackingFrame = requestAnimationFrame(follow);
    paintLens();
  };
  const align = () => {
    if (press) return;
    if (pointerMotion && trackingFrame) return;
    const goal = targetBox();
    if (!goal) return;
    if (!pointerMotion || !lensBox) {
      cancelAnimationFrame(trackingFrame);
      trackingFrame = 0;
      lensBox = goal;
      Object.keys(velocity).forEach(key => { velocity[key] = 0; });
      paintLens();
    } else {
      previousFrame = 0;
      trackingFrame = requestAnimationFrame(follow);
    }
  };
  const select = (link, animate = false) => {
    target = link || current;
    pointerMotion = animate && !dockReducedMotion.matches && (sidebarPage || !header.classList.contains('is-compact'));
    nav.classList.toggle('is-pointer-motion', pointerMotion);
    links.forEach(item => item.classList.toggle('is-lens-target', item === target));
    trackingUntil = performance.now() + 360;
    align();
  };
  const clearLensLight = () => {
    nav.classList.remove('is-lens-hovered');
    lens.style.removeProperty('--lens-light-x');
  };
  const lightAtPointer = (event, row) => {
    if (!sidebarPage || dockReducedMotion.matches) return;
    const bounds = row.getBoundingClientRect();
    if (!bounds.width) return;
    const percent = Math.round(100 * (event.clientX - bounds.left) / bounds.width);
    lens.style.setProperty('--lens-light-x', `${Math.max(0, Math.min(100, percent))}%`);
  };
  links.forEach(link => {
    link.addEventListener('focus', () => {
      if (press) return;
      const keyboard = link.matches(':focus-visible');
      if (keyboard) clearLensLight();
      select(link, !keyboard);
    });
  });
  const linkAt = event => {
    // Captured events still target the pressed link; hit-test the actual release.
    const link = document.elementFromPoint(event.clientX, event.clientY)?.closest('a');
    return link?.parentElement === nav ? link : null;
  };
  const endPress = (discard = true, restingLink = current) => {
    if (!press) return;
    const { link, id, candidate } = press;
    press = null;
    discardPointerClick = discard;
    candidate?.classList.remove('is-drag-target');
    nav.classList.remove('is-lens-pressed', 'is-lens-dragging');
    clearLensLight();
    if (link.hasPointerCapture(id)) link.releasePointerCapture(id);
    select(restingLink);
  };
  nav.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || press) return;
    discardPointerClick = false;
    const link = event.target.closest('a');
    if (link?.parentElement !== nav || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const vertical = header.classList.contains('is-compact') || isSidebar();
    if (vertical && event.pointerType === 'touch' && nav.classList.contains('is-drag-scrollable')) return;
    cancelAnimationFrame(trackingFrame);
    trackingFrame = 0;
    const visibleLinks = links.filter(item => item.getClientRects().length);
    const first = visibleLinks[0];
    const last = visibleLinks.at(-1);
    const box = { x: link.offsetLeft, y: link.offsetTop, width: link.offsetWidth, height: link.offsetHeight };
    press = {
      id: event.pointerId, link, candidate: link, vertical, box, dragging: false,
      origin: vertical ? event.clientY : event.clientX,
      min: vertical ? first.offsetTop : first.offsetLeft,
      max: vertical ? last.offsetTop + last.offsetHeight - box.height : last.offsetLeft + last.offsetWidth - box.width
    };
    link.setPointerCapture(event.pointerId);
    link.classList.add('is-drag-target');
    nav.classList.add('is-lens-pressed');
    lightAtPointer(event, link);
    lensBox = { ...box };
    paintLens();
  });
  const movePress = event => {
    if (event.pointerType !== 'touch') lightAtPointer(event, press.link);
    const delta = (press.vertical ? event.clientY : event.clientX) - press.origin;
    if (!press.dragging && Math.abs(delta) < 6) return;
    press.dragging = true;
    nav.classList.add('is-lens-dragging');
    const candidate = linkAt(event);
    if (candidate !== press.candidate) {
      press.candidate?.classList.remove('is-drag-target');
      candidate?.classList.add('is-drag-target');
      press.candidate = candidate;
    }
    const axis = press.vertical ? 'y' : 'x';
    lensBox[axis] = Math.min(press.max, Math.max(press.min, press.box[axis] + delta));
    lens.style.transform = `translate3d(${lensBox.x}px,${lensBox.y}px,0)`;
  };
  nav.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    movePress(event);
    if (!press) return;
    const destination = linkAt(event);
    const dragged = press.dragging;
    endPress(dragged || destination !== press.link, destination);
    if (dragged && destination && destination !== current) destination.click();
  });
  nav.addEventListener('pointercancel', event => { if (press?.id === event.pointerId) endPress(); });
  nav.addEventListener('lostpointercapture', event => {
    if (press?.id === event.pointerId && event.target === press.link && !press.link.hasPointerCapture(press.id)) endPress();
  });
  window.addEventListener('blur', () => endPress());
  nav.addEventListener('contextmenu', () => endPress());
  nav.addEventListener('dragstart', event => { if (press) event.preventDefault(); });
  nav.addEventListener('click', event => {
    // Keep keyboard and deliberate link.click() activations; consume the
    // compatibility click the browser dispatches after a scrub or cancellation.
    if (discardPointerClick && event.detail > 0) {
      discardPointerClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  let pointerX;
  let pointerY;
  let pointerInNav = false;
  // Expanding labels can move a different link under a stationary pointer.
  // Only physical pointer movement may change the hover selection.
  document.addEventListener('pointermove', event => {
    if (press) {
      if (event.pointerId === press.id) movePress(event);
      return;
    }
    if (!['mouse', 'pen'].includes(event.pointerType) || (event.clientX === pointerX && event.clientY === pointerY)) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    const link = event.target instanceof Element ? event.target.closest('a') : null;
    if (links.includes(link)) {
      pointerInNav = true;
      if (sidebarPage) nav.classList.add('is-lens-hovered');
      lightAtPointer(event, link);
      if (target !== link || (!pointerMotion && !dockReducedMotion.matches)) select(link, true);
    } else if (pointerInNav && (sidebarPage || !nav.contains(event.target))) {
      pointerInNav = false;
      clearLensLight();
      select(nav.contains(document.activeElement) ? document.activeElement.closest('a') : current, true);
    }
  }, { passive: true });
  nav.addEventListener('pointerleave', () => {
    if (!sidebarPage || press) return;
    pointerInNav = false;
    clearLensLight();
    select(links.find(link => link.matches(':focus-visible')) || current, true);
  });
  nav.addEventListener('focusout', event => { if (!nav.contains(event.relatedTarget)) select(current); });
  dockReducedMotion.addEventListener('change', () => { clearLensLight(); select(target); });
  new ResizeObserver(align).observe(nav);
  select(current);
  document.fonts?.ready.then(align);

  const menuButton = header.querySelector('[data-menu-toggle]');
  const dock = header.querySelector('.dock-shell');
  const railSearch = header.querySelector('[data-global-search-toggle]');
  const mobileSearch = toolbar?.querySelector('[data-mobile-search-toggle]');
  const searchButton = mobile.matches && mobileSearch ? mobileSearch : railSearch;
  // Both layouts arrive in the HTML. Keep the visible button and move that
  // same node on later resizes so its focus, tooltip and listeners travel with it.
  if (mobileSearch) {
    (searchButton === mobileSearch ? railSearch : mobileSearch).remove();
    searchButton.removeAttribute('data-mobile-search-toggle');
    searchButton.setAttribute('data-global-search-toggle', '');
  }
  let compact = mobile.matches;
  const sidebarControls = sidebarPage ? setupSidebar(header, nav) : null;
  let mobileTabs;
  const setMenu = (open, restore = false) => {
    const sidebar = isSidebar();
    if (press && ((compact || sidebar) !== press.vertical || (compact && !open))) endPress();
    if (sidebarPage) {
      open = false;
      const keepSearchFocus = document.activeElement === searchButton;
      const inToolbar = compact && !!toolbar;
      searchButton.classList.toggle('lg-toolbar-item', inToolbar);
      if (inToolbar && searchButton.parentElement !== toolbar) toolbar.prepend(searchButton);
      else if (!inToolbar && nav.previousElementSibling !== searchButton) nav.before(searchButton);
      if (keepSearchFocus && document.activeElement !== searchButton) searchButton.focus({ preventScroll: true });
    } else {
      if (compact && nav.parentElement !== header) header.append(nav);
      else if (!compact && nav.parentElement !== dock) menuButton.after(nav);
      if (!compact && nav.nextElementSibling !== searchButton) nav.after(searchButton);
    }
    nav.classList.toggle('is-open', open);
    nav.classList.toggle('is-drag-scrollable', (sidebar || (compact && open)) && nav.scrollHeight > nav.clientHeight + 1);
    const expanded = sidebar ? document.documentElement.dataset.sidebarCollapsed !== 'true' : open;
    menuButton.setAttribute('aria-expanded', String(expanded));
    const toggleLabel = sidebar
      ? (en ? (expanded ? 'Collapse sidebar' : 'Expand sidebar') : (expanded ? '사이드바 접기' : '사이드바 펼치기'))
      : (en ? (open ? 'Close menu' : 'All pages') : (open ? '메뉴 닫기' : '전체 메뉴'));
    menuButton.setAttribute('aria-label', toggleLabel);
    menuButton.title = toggleLabel;
    menuButton.classList.toggle('is-open', open);
    nav.toggleAttribute('inert', compact && !open);
    nav.setAttribute('aria-hidden', String(compact && !open));
    if (restore) menuButton.focus({ preventScroll: true });
    select(current);
  };
  nav.id = 'site-navigation';
  menuButton.setAttribute('aria-controls', nav.id);
  menuButton.addEventListener('click', event => {
    if (isSidebar()) {
      sidebarControls.toggleCollapsed();
      return;
    }
    const open = menuButton.getAttribute('aria-expanded') !== 'true';
    if (open) { setPreferences(false); setSearch(false); }
    setMenu(open);
    if (open && event.detail === 0) current?.focus();
  });
  const updateHeaderSpace = () => {
    const bottom = `${Math.ceil(header.getBoundingClientRect().bottom)}px`;
    if (document.documentElement.style.getPropertyValue('--site-header-bottom') !== bottom) {
      document.documentElement.style.setProperty('--site-header-bottom', bottom);
    }
  };
  const fitHeader = () => {
    const hadNavFocus = nav.contains(document.activeElement);
    compact = mobile.matches;
    header.classList.toggle('is-compact', compact);
    setMenu(false);
    if (hadNavFocus && sidebarPage && compact) mobileTabs?.focusCurrent();
    if (!compact && !isSidebar()) {
      // Reserve room for the longest label, including one opened by keyboard or hover.
      labels.forEach((label, index) => label.style.setProperty('--nav-label-width', `${labelText[index].scrollWidth}px`));
      const shownWidth = labels.reduce((sum, label) => sum + label.getBoundingClientRect().width, 0);
      const longestWidth = Math.max(...labelText.map(text => text.scrollWidth + 8));
      const dockWidth = dock.getBoundingClientRect().width - shownWidth + longestWidth;
      const sideWidth = Math.max(
        header.querySelector('.brand')?.scrollWidth || 0,
        utilities.scrollWidth
      );
      const gap = Number.parseFloat(getComputedStyle(header).columnGap) || 0;
      compact = dockWidth + sideWidth * 2 + gap * 2 > header.clientWidth;
      header.classList.toggle('is-compact', compact);
      setMenu(false, compact && hadNavFocus);
    }
    updateHeaderSpace();
  };
  let headerFrame = 0;
  const scheduleHeaderFit = () => {
    if (headerFrame) return;
    headerFrame = requestAnimationFrame(() => { headerFrame = 0; fitHeader(); });
  };
  window.addEventListener('resize', scheduleHeaderFit, { passive: true });
  new MutationObserver(scheduleHeaderFit).observe(document.documentElement, { attributes: true, attributeFilter: ['data-text-size','data-sidebar-collapsed'] });
  new ResizeObserver(updateHeaderSpace).observe(header);
  document.fonts?.ready.then(scheduleHeaderFit);
  fitHeader();

  const preferences = utilities.querySelector('[data-preferences-panel]');
  setupReadingPreferences(preferences);
  const preferencesButton = utilities.querySelector('[data-preferences-toggle]');
  const setPreferences = (open, restore = false) => {
    preferences.hidden = !open;
    preferencesButton.setAttribute('aria-expanded', String(open));
    if (restore) preferencesButton.focus({ preventScroll: true });
  };
  preferencesButton.addEventListener('click', event => {
    setMenu(false); setSearch(false); setPreferences(preferences.hidden);
    if (!preferences.hidden && event.detail === 0 && sidebarPage && mobile.matches) {
      preferences.querySelector('.mobile-tool-links a')?.focus({ preventScroll: true });
    }
  });
  const systemTheme = matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';
  try { preference = localStorage.getItem('geh-theme') || 'system'; } catch { /* Session preference still works. */ }
  const themeButtons = [...preferences.querySelectorAll('[data-theme-choice]')];
  const applyTheme = () => {
    if (!['light', 'dark', 'system'].includes(preference)) preference = 'system';
    document.documentElement.dataset.themePreference = preference;
    const resolved = preference === 'system' ? (systemTheme.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    themeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preference)));
    const chosen = themeButtons.find(button => button.dataset.themeChoice === preference);
    const themeLabel = sidebarPage && mobile.matches
      ? (en ? 'Tools and display settings' : '도구 및 화면 설정')
      : `${en ? 'Display settings' : '화면 설정'} (${chosen.textContent.trim()})`;
    preferencesButton.setAttribute('aria-label', themeLabel);
    preferencesButton.title = themeLabel;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'dark' ? '#101a20' : '#f5f7f8';
  };
  themeButtons.forEach(button => button.addEventListener('click', () => {
    preference = button.dataset.themeChoice;
    try { localStorage.setItem('geh-theme', preference); } catch { /* Private mode can block storage. */ }
    applyTheme();
  }));
  systemTheme.addEventListener('change', applyTheme);
  window.addEventListener('storage', event => {
    if (event.key === 'geh-theme' || event.key === null) { preference = event.newValue || 'system'; applyTheme(); }
  });
  applyTheme();
  if (sidebarPage && toolbar) {
    const toolLinks = [...toolbar.querySelectorAll(':scope > a')];
    const panelLinks = document.createElement('div');
    panelLinks.className = 'mobile-tool-links';
    preferences.prepend(panelLinks);
    const languageLink = toolbar.querySelector('.header-language');
    const shortLanguage = languageLink?.textContent;
    const panelName = preferences.getAttribute('aria-label');
    const toolbarName = toolbar.getAttribute('aria-label');
    function placeToolLinks() {
      const inPanel = mobile.matches;
      const focusedLink = toolLinks.find(link => link === document.activeElement);
      for (const link of toolLinks) {
        if (inPanel) panelLinks.append(link);
        else toolbar.insertBefore(link, preferencesButton);
      }
      panelLinks.hidden = !inPanel;
      if (languageLink) languageLink.textContent = inPanel ? (en ? '한국어' : 'English') : shortLanguage;
      const panelLabel = en ? 'Tools and display settings' : '도구 및 화면 설정';
      preferences.setAttribute('aria-label', inPanel ? panelLabel : panelName);
      toolbar.setAttribute('aria-label', inPanel ? (en ? 'Search and tools' : '검색 및 도구') : toolbarName);
      applyTheme();
      if (focusedLink) (inPanel && preferences.hidden ? preferencesButton : focusedLink).focus({ preventScroll: true });
      scheduleHeaderFit();
    }
    mobile.addEventListener('change', placeToolLinks);
    placeToolLinks();
  }

  const search = document.querySelector('[data-global-search]');
  const modalSearch = sidebarPage && search.localName === 'dialog';
  const searchIsOpen = () => modalSearch ? search.open : !search.hidden;
  const searchInput = search.querySelector('input');
  const clearSearch = search.querySelector('[data-search-clear]');
  const results = search.querySelector('[data-search-results]');
  const searchStatus = search.querySelector('[data-search-status]');
  const searchFilters = [...search.querySelectorAll('[data-search-filter]')];
  const quickLinks = links.map(link => ({
    category: link.dataset.navPage, title: link.getAttribute('aria-label'), href: link.getAttribute('href'),
    icon: link.querySelector('.ph')?.className || 'ph ph-article'
  }));
  const categoryIcons = new Map(quickLinks.map(link => [link.category, link.icon]));
  let searchCategory = 'all';
  let searchOpener;
  let searchExit;
  let composingSearch = false;
  let renderedResults;
  let searchItems = [];
  let searchLoading = false;
  let partial = false;
  let searchRevision = 0;
  let searchQueued = false;
  let searchTimer = null;
  function renderSearch() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    const showQuickLinks = modalSearch && !query && searchCategory === 'all';
    const matches = showQuickLinks ? quickLinks : searchItems.filter(item => (
      (searchCategory === 'all' || item.category === searchCategory)
      && `${item.title} ${item.search || ''} ${item.group}`.toLocaleLowerCase().includes(query)
    ));
    const markup = modalSearch ? matches.map(item => {
      const icon = item.icon || categoryIcons.get(item.category) || 'ph ph-article';
      const group = item.group ? `<small>${escapeHTML(item.group)}</small>` : '';
      return `<a href="${escapeHTML(item.href)}"><i class="${escapeHTML(icon)}" aria-hidden="true"></i><span>${escapeHTML(item.title)}</span>${group}</a>`;
    }).join('') : matches.slice(0, 6).map(item => `<a href="${escapeHTML(item.href)}"><small>${escapeHTML(item.group)}</small><span>${escapeHTML(item.title)}</span></a>`).join('');
    if (clearSearch) clearSearch.hidden = !searchInput.value;
    if (markup !== renderedResults) {
      const focusedHref = results.contains(document.activeElement) ? document.activeElement.href : null;
      renderedResults = markup;
      results.innerHTML = markup;
      if (focusedHref && searchIsOpen()) {
        const focused = [...results.querySelectorAll('a')].find(link => link.href === focusedHref);
        (focused || searchInput).focus({ preventScroll: true });
      }
    }
    if (showQuickLinks) {
      searchStatus.textContent = en ? 'Quick links' : '바로가기';
      return;
    }
    const capped = !modalSearch && matches.length > 6;
    searchStatus.textContent = searchLoading
      ? (en ? 'Loading research and people…' : '멤버와 연구 정보를 불러오는 중…')
      : partial
        ? (en ? 'Some collections could not be loaded. Available results are shown.' : '일부 자료를 불러오지 못해 확인 가능한 결과를 표시합니다.')
        : matches.length ? (en ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}${capped ? ' · first 6 shown' : ''}` : `${matches.length}건${capped ? ' · 상위 6건 표시' : ''}`)
          : (en ? 'No results found.' : '검색 결과가 없습니다.');
  }
  function refreshSearch() {
    window.clearTimeout(searchTimer);
    if (!searchIsOpen() || document.hidden) return;
    if (searchLoading) { searchQueued = true; return; }
    const revision = searchRevision;
    searchLoading = true;
    renderSearch();
    Promise.resolve().then(loadSearch).then(data => {
      if (revision !== searchRevision) { searchQueued = true; return; }
      searchItems = data.items;
      partial = data.partial;
    }).catch(() => { partial = true; }).finally(() => {
      searchLoading = false;
      if (searchQueued && searchIsOpen() && !document.hidden) {
        searchQueued = false;
        refreshSearch();
      } else {
        searchQueued = false;
        renderSearch();
        if (searchIsOpen() && !document.hidden) searchTimer = window.setTimeout(refreshSearch, 60000);
      }
    });
  }
  function syncSearchState(open) {
    searchButton.setAttribute('aria-expanded', String(open));
    header.classList.toggle('is-searching', open);
  }
  const searchViewport = modalSearch && window.visualViewport;
  function fitSearchViewport() {
    search.style.setProperty('--search-viewport-top', `${searchViewport.offsetTop}px`);
    search.style.setProperty('--search-viewport-height', `${searchViewport.height}px`);
  }
  function finishSearch(restore) {
    searchExit = null;
    search.classList.remove('is-closing');
    syncSearchState(false);
    if (searchViewport) {
      searchViewport.removeEventListener('resize', fitSearchViewport);
      searchViewport.removeEventListener('scroll', fitSearchViewport);
    }
    window.clearTimeout(searchTimer);
    composingSearch = false;
    if (restore) {
      const opener = searchOpener?.isConnected && !searchOpener.closest('[inert]') && searchOpener.getClientRects().length ? searchOpener : null;
      (opener || searchButton).focus({ preventScroll: true });
    }
    searchOpener = null;
  }
  function setSearch(open, restore = false, opener = searchButton) {
    if (open) {
      if (searchIsOpen()) {
        if (searchExit) {
          searchExit = null;
          search.classList.remove('is-closing');
          searchInput.focus({ preventScroll: true });
        }
        return;
      }
      searchOpener = opener instanceof HTMLElement && opener !== document.body ? opener : searchButton;
      if (sidebarPage && compact && nav.contains(searchOpener)) searchOpener = searchButton;
      mobileTabs?.closeMore();
      setPreferences(false);
      setMenu(false);
      if (modalSearch) {
        searchInput.value = '';
        searchCategory = 'all';
        searchFilters.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.searchFilter === 'all')));
        results.scrollTop = 0;
        if (searchViewport) {
          fitSearchViewport();
          searchViewport.addEventListener('resize', fitSearchViewport);
          searchViewport.addEventListener('scroll', fitSearchViewport);
        }
        search.showModal();
      } else search.hidden = false;
      syncSearchState(true);
      searchInput.focus({ preventScroll: true });
      refreshSearch();
    } else if (searchIsOpen() && !searchExit) {
      if (modalSearch) {
        search.classList.add('is-closing');
        // Keep the native modal and its backdrop together until the visible surface settles.
        const fade = search.getAnimations().find(animation => animation.transitionProperty === 'opacity');
        if (fade) {
          searchExit = fade;
          const dismiss = () => {
            if (searchExit === fade && search.open) {
              search.close();
              finishSearch(restore);
            }
          };
          fade.finished.then(dismiss, dismiss);
          return;
        }
        search.close();
      } else search.hidden = true;
      finishSearch(restore);
    }
  }
  window.addEventListener(PUBLIC_DATA_CHANGED, () => {
    searchRevision += 1;
    refreshSearch();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.clearTimeout(searchTimer);
    else refreshSearch();
  });
  window.addEventListener('pagehide', () => window.clearTimeout(searchTimer));
  window.addEventListener('pageshow', event => {
    if (event.persisted) setMenu(false);
    refreshSearch();
  });
  searchButton.addEventListener('click', () => setSearch(!searchIsOpen() || !!searchExit, searchIsOpen()));
  if (sidebarPage) {
    searchButton.setAttribute('aria-keyshortcuts', 'Meta+K Control+K /');
    document.addEventListener('keydown', event => {
      const slash = event.key === '/' && !event.metaKey && !event.ctrlKey;
      const commandK = event.metaKey !== event.ctrlKey && !event.shiftKey && (event.key.toLowerCase() === 'k' || event.code === 'KeyK');
      if ((!commandK && !slash) || event.altKey || event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229) return;
      if (searchIsOpen()) {
        if (commandK) { event.preventDefault(); setSearch(true); searchInput.focus({ preventScroll: true }); }
        return;
      }
      if (event.target.isContentEditable || event.target.closest?.('input,textarea,select,[role="textbox"],[role="menu"],[role="dialog"]')
        || !preferences.hidden || document.body.classList.contains('modal-open') || document.querySelector('dialog[open],.record-context-menu')) return;
      event.preventDefault();
      setSearch(true, false, document.activeElement);
    });
    links.forEach(link => { link.title = link.getAttribute('aria-label') || link.textContent.trim(); });
  }
  search.querySelector('[data-search-close]').addEventListener('click', () => setSearch(false, true));
  search.querySelector('form').addEventListener('submit', event => event.preventDefault());
  searchInput.addEventListener('input', () => { results.scrollTop = 0; renderSearch(); });
  if (modalSearch) {
    searchButton.setAttribute('aria-haspopup', 'dialog');
    searchInput.addEventListener('compositionstart', () => { composingSearch = true; });
    searchInput.addEventListener('compositionend', () => { composingSearch = false; });
    clearSearch?.addEventListener('click', () => {
      searchInput.value = '';
      results.scrollTop = 0;
      renderSearch();
      searchInput.focus({ preventScroll: true });
    });
    searchFilters.forEach(button => button.addEventListener('click', () => {
      searchCategory = button.dataset.searchFilter || button.value;
      searchFilters.forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
      results.scrollTop = 0;
      renderSearch();
    }));
    search.addEventListener('keydown', event => {
      if (event.defaultPrevented || composingSearch || event.isComposing || event.keyCode === 229 || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === 'Tab') {
        const stops = [...search.querySelectorAll('input, button:not([disabled]), a[href]')]
          .filter(element => !element.hidden && element.getClientRects().length);
        const first = stops[0], last = stops.at(-1);
        if ((event.shiftKey && event.target === first) || (!event.shiftKey && event.target === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
        return;
      }
      if (event.shiftKey) return;
      const inputFocused = event.target === searchInput;
      if (!inputFocused && !results.contains(event.target)) return;
      if (event.key === 'Enter' && inputFocused) {
        event.preventDefault();
        results.querySelector('a')?.click();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      // Include the field in the cycle so keyboard users can return to editing the query.
      const stops = [searchInput, ...results.querySelectorAll('a')];
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const index = stops.indexOf(event.target);
      event.preventDefault();
      stops[(index + step + stops.length) % stops.length].focus();
    });
    results.addEventListener('click', event => {
      if (!event.target.closest('a') || event.button !== 0 || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      search.close();
      finishSearch(false);
    });
    // Both the native backdrop and the clear gap between panes target the dialog.
    let backdropPress = false;
    search.addEventListener('pointerdown', event => { backdropPress = event.isPrimary && event.button === 0 && event.target === search; });
    search.addEventListener('pointercancel', () => { backdropPress = false; });
    search.addEventListener('click', event => {
      if (backdropPress && event.target === search) setSearch(false, true);
      backdropPress = false;
    });
    search.addEventListener('cancel', event => {
      event.preventDefault();
      if (!composingSearch) setSearch(false, true);
    });
    search.addEventListener('close', () => {
      if (!search.open && searchButton.getAttribute('aria-expanded') === 'true') finishSearch(true);
    });
  }
  document.addEventListener('click', event => {
    if (!header.contains(event.target) && !search.contains(event.target) && !mobileTabs?.root.contains(event.target)) { setPreferences(false); setMenu(false); setSearch(false); }
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || composingSearch) return;
    if (press) { endPress(); event.preventDefault(); }
    else if (searchIsOpen()) { setSearch(false, true); event.preventDefault(); }
    else if (!preferences.hidden) { setPreferences(false, true); event.preventDefault(); }
    else if (nav.classList.contains('is-open')) { setMenu(false, true); event.preventDefault(); }
  });

  const hero = document.querySelector('.hero');
  if (hero) {
    new IntersectionObserver(([entry]) => header.classList.toggle('over-hero', entry.isIntersecting), { rootMargin: '-100px 0px 0px 0px' }).observe(hero);
    header.classList.add('over-hero');
  }
  if (sidebarPage) mobileTabs = setupMobileTabs({
    links, page, en, mobile,
    beforeMore: () => setPreferences(false)
  });
  if (sidebarPage && /AppleWebKit/.test(navigator.userAgent) && !/(Chrome|Chromium|Edg|OPR)\//.test(navigator.userAgent)) {
    import('./webkit-chrome-optics.js').then(({ setupWebKitChrome }) =>
      setupWebKitChrome(mobileTabs.root.querySelector('.mobile-tab-bar'), header, mobile));
  }
  setupLiquidGlass();
  setupSegmentedControls();
  for (const group of header.querySelectorAll('.header-tools, .page-history')) {
    attachSegments(group, { actions: true });
  }

}
