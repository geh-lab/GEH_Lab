const collapsedKey = 'geh-sidebar-collapsed';

function setupSearchTooltip(button) {
  const tooltip = document.createElement('div');
  tooltip.id = 'sidebar-search-tip';
  tooltip.setAttribute('role', 'tooltip');
  tooltip.hidden = true;
  const shortcut = document.createElement('kbd');
  const platform = navigator.userAgentData?.platform || navigator.platform;
  shortcut.textContent = /Mac|iPhone|iPad|iPod/i.test(platform) ? '⌘K' : 'Ctrl K';
  tooltip.append(document.documentElement.lang === 'en' ? 'Search' : '검색', shortcut);
  document.body.append(tooltip);
  button.setAttribute('aria-describedby', tooltip.id);
  let timer;
  const hide = () => { clearTimeout(timer); tooltip.hidden = true; };
  const show = () => {
    clearTimeout(timer);
    if (button.getAttribute('aria-expanded') === 'true' || !button.getClientRects().length) return;
    tooltip.hidden = false;
    const rect = button.getBoundingClientRect();
    const bounds = tooltip.getBoundingClientRect();
    const left = Math.max(6, Math.min(rect.left, document.documentElement.clientWidth - bounds.width - 6));
    const below = rect.bottom + 6;
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${below + bounds.height <= window.innerHeight - 6 ? below : rect.top - bounds.height - 6}px`;
  };
  const leave = () => {
    clearTimeout(timer);
    if (!button.matches(':focus-visible')) timer = setTimeout(hide, 140);
  };
  button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    clearTimeout(timer);
    timer = setTimeout(show, 280);
  });
  button.addEventListener('pointerleave', leave);
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(); });
  button.addEventListener('blur', hide);
  button.addEventListener('click', hide);
  tooltip.addEventListener('pointerenter', () => clearTimeout(timer));
  tooltip.addEventListener('pointerleave', leave);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  document.addEventListener('scroll', hide, { capture: true, passive: true });
  window.addEventListener('resize', hide);
  window.addEventListener('pagehide', hide);
}

export function setupSidebar(header, nav) {
  const root = document.documentElement;
  setupSearchTooltip(header.querySelector('[data-global-search-toggle]'));
  header.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const links = [...nav.querySelectorAll(':scope > a')];
    const index = links.indexOf(document.activeElement);
    if (index < 0 || event.shiftKey) return;
    let next;
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % links.length; break;
      case 'ArrowUp': next = (index + links.length - 1) % links.length; break;
      case 'Home': next = 0; break;
      case 'End': next = links.length - 1; break;
      default: return;
    }
    event.preventDefault();
    links[next].focus();
  });
  window.addEventListener('storage', event => {
    if (event.key === collapsedKey || event.key === null) root.dataset.sidebarCollapsed = String(event.newValue === 'true');
  });
  return {
    toggleCollapsed() {
      const value = String(root.dataset.sidebarCollapsed !== 'true');
      root.dataset.sidebarCollapsed = value;
      try { localStorage.setItem(collapsedKey, value); } catch { /* Keep the change on this page. */ }
    }
  };
}
