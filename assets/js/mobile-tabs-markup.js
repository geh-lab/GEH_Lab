// Both the HTML build and client fallback use the links in the page's navigation.
export function createMobileTabs(document, links, page, en, glyphs) {
  const root = document.createElement('div');
  root.className = 'mobile-tabs';
  const bar = document.createElement('nav');
  bar.className = 'mobile-tab-bar';
  bar.setAttribute('aria-label', en ? 'Main navigation' : '주 메뉴');
  const menu = document.createElement('div');
  menu.id = 'mobile-more-pages';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', en ? 'More pages' : '더보기');
  menu.setAttribute('popover', 'auto');
  root.append(bar, menu);

  const primary = ['home', 'members', 'publications'];
  function caption(label) {
    const span = document.createElement('span');
    span.className = 'mobile-tab-caption';
    span.textContent = label;
    return span;
  }
  function tabIcon(icon, isPrimary) {
    const name = [...icon.classList].find(value => value.startsWith('ph-'));
    const paths = isPrimary && glyphs?.get(name);
    if (!paths) return icon.cloneNode(true);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('data-mobile-tab-glyph', '');
    svg.setAttribute('viewBox', '0 0 1024 1024');
    svg.setAttribute('width', '22');
    svg.setAttribute('height', '22');
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('aria-hidden', 'true');
    for (const [variant, outlines] of [['regular', paths], ['fill', glyphs.get(name + '-fill') || paths]]) {
      for (const d of outlines) {
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', d);
        path.setAttribute('data-glyph-variant', variant);
        svg.append(path);
      }
    }
    return svg;
  }
  for (const link of links) {
    const key = link.getAttribute('data-nav-page');
    const item = document.createElement('a');
    item.setAttribute('href', link.getAttribute('href'));
    const label = link.getAttribute('aria-label') || link.textContent.trim();
    const isPrimary = primary.includes(key);
    item.append(tabIcon(link.querySelector('i'), isPrimary), caption(label));
    if (key === page) item.setAttribute('aria-current', 'page');
    if (isPrimary) {
      item.setAttribute('data-mobile-tab', key);
      if (key === page) item.setAttribute('data-tab-selected', '');
      bar.append(item);
    } else {
      item.setAttribute('data-mobile-more-page', key);
      item.setAttribute('role', 'menuitem');
      menu.append(item);
    }
  }
  const more = document.createElement('button');
  more.type = 'button';
  more.setAttribute('data-mobile-tab', 'more');
  more.setAttribute('popovertarget', menu.id);
  more.setAttribute('aria-haspopup', 'menu');
  more.setAttribute('aria-controls', menu.id);
  if (!primary.includes(page)) more.setAttribute('data-tab-selected', '');
  const dots = document.createElement('span');
  dots.className = 'mobile-tab-dots';
  dots.setAttribute('aria-hidden', 'true');
  dots.textContent = '⋯';
  more.append(dots, caption(en ? 'More' : '더보기'));
  bar.append(more);
  return root;
}
