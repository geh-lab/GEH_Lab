import { openContextMenu } from './context-menu.js';
import { menuIcons } from './menu-icons.js';

const pages = {
  member: 'members', project: 'projects', publication: 'publications', patent: 'patents', board: 'news'
};
const recordSelector = Object.keys(pages).map(kind => '[data-' + kind + '-id]').join(',');

export function setupRecordSharing(lang) {
  const en = lang === 'en';
  const label = en ? 'More actions' : '더보기';
  let status;
  let timer;
  async function copyText(value, titleOnly = false) {
    try {
      await navigator.clipboard.writeText(value);
      if (!status) {
        status = document.createElement('div');
        status.setAttribute('role', 'status');
        status.className = 'record-copy-status';
        document.body.append(status);
      }
      status.hidden = false;
      status.textContent = titleOnly ? (en ? 'Title copied' : '제목을 복사했습니다') : (en ? 'Link copied' : '링크를 복사했습니다');
      clearTimeout(timer);
      timer = setTimeout(() => { status.hidden = true; }, 2000);
    } catch {
      const prompt = titleOnly ? (en ? 'Copy this title' : '이 제목을 복사하세요') : (en ? 'Copy this link' : '이 링크를 복사하세요');
      window.prompt(prompt, value);
    }
  }
  function open(record, trigger, x, y) {
    const kind = record.dataset.shareKind || Object.keys(pages).find(key => record.hasAttribute('data-' + key + '-id'));
    const id = record.dataset.shareId || record.dataset[kind + 'Id'];
    if (!Object.hasOwn(pages, kind)) return;
    const items = [];
    const card = record.closest('.publication-card, .member-related-paper, .detail-modal--publication');
    const source = card?.querySelector('.publication-doi-link, .member-publication-link, .publication-detail-summary a[href]');
    let href = source?.href;
    if (id) {
      const url = new URL((en ? '/en/' : '/') + pages[kind] + '.html', location.origin);
      url.searchParams.set('item', id);
      href = url.href;
    }
    if ((kind === 'publication' || kind === 'patent') && source) {
      items.push({ label: en ? 'Open original' : '원문 열기', icon: menuIcons.open, action: () => source.click() });
    }
    if (href) items.push({ label: en ? 'Copy item link' : '항목 링크 복사', icon: menuIcons.copy, action: () => copyText(href) });
    else {
      const title = card?.querySelector('.member-publication-main strong')?.textContent;
      if (!title) return;
      items.push({ label: en ? 'Copy title' : '제목 복사', icon: menuIcons.copy, action: () => copyText(title, true) });
    }
    if (href && typeof navigator.share === 'function') {
      items.push({ label: en ? 'Share…' : '공유…', icon: menuIcons.share, action: async () => {
        try { await navigator.share({ url: href }); }
        catch (error) { if (error.name !== 'AbortError') await copyText(href); }
      } });
    }
    openContextMenu({ x, y, trigger, label, items });
  }
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-share-kind]');
    if (!button) return;
    open(button, button);
  });
  document.addEventListener('contextmenu', event => {
    if (event.defaultPrevented || window.getSelection()?.toString()) return;
    const node = event.target;
    if (node.closest('a, input, textarea, select, summary, [contenteditable="true"]')) return;
    const record = node.closest('[data-share-kind],' + recordSelector)
      || node.closest('.detail-modal, .publication-card')?.querySelector('[data-share-kind]');
    if (!record) return;
    event.preventDefault();
    const trigger = record.matches('button,[tabindex]') ? record : record.querySelector('button,a[href]') || record;
    const atPointer = event.clientX !== 0 || event.clientY !== 0;
    if (atPointer) open(record, trigger, event.clientX, event.clientY);
    else open(record, trigger);
  });
}
