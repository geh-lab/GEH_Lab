// Run as the header is parsed so its controls are ready for the first paint.
(() => {
  // Older browsers expose the length of the tab's history, but not its current index.
  // Stamp each visited entry and remember which entries were followed in this tab.
  function trackLocalVisits(update) {
    const stamp = 'gehPageVisit';
    const departureKey = 'geh-history:departing';
    const nextKey = id => 'geh-history:next:' + id;
    let visit;
    function sync(previousHashEntry) {
      try {
        const departing = JSON.parse(sessionStorage.getItem(departureKey));
        sessionStorage.removeItem(departureKey);
        visit = history.state?.[stamp];
        if (!visit) {
          // pagehide distinguishes a same-tab visit from a link opened in a new tab.
          const from = previousHashEntry || (history.length > 1 && departing?.url === document.referrer.split('#')[0] && departing.id);
          visit = { id: crypto.getRandomValues(new Uint32Array(3)).join('-'), back: Boolean(from) };
          history.replaceState({ ...history.state, [stamp]: visit }, '');
          if (from) sessionStorage.setItem(nextKey(from), visit.id);
        }
        update(visit.back, Boolean(sessionStorage.getItem(nextKey(visit.id))));
      } catch {
        update(false, false);
      }
    }
    let followingExternalLink = false;
    window.addEventListener('click', event => {
      const link = event.target.closest?.('a[href]');
      followingExternalLink = Boolean(link && (!link.target || link.target === '_self') && !link.hasAttribute('download')
        && link.origin !== location.origin && !event.defaultPrevented && event.button === 0
        && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey);
    });
    window.addEventListener('pagehide', () => {
      try {
        if (!visit) return;
        if (followingExternalLink) sessionStorage.removeItem(nextKey(visit.id));
        sessionStorage.setItem(departureKey, JSON.stringify({ id: visit.id, url: location.href.split('#')[0] }));
      } catch { /* Browser storage can be disabled. */ }
    });
    window.addEventListener('pageshow', () => { followingExternalLink = false; sync(); });
    window.addEventListener('popstate', () => sync(visit?.id));
    window.addEventListener('hashchange', () => sync(visit?.id));
    sync();
  }

  const header = document.currentScript.closest('.site-header');
  const brand = header.querySelector('.brand');
  if (document.body.dataset.page === 'home') {
    brand.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey
          || brand.hasAttribute('download') || (brand.target && brand.target !== '_self')) return;
      const home = new URL(brand.href);
      const homeDirectory = home.pathname.replace(/index\.html$/, '');
      const isCurrentHome = location.pathname === home.pathname || location.pathname === homeDirectory
        || location.pathname + '/' === homeDirectory;
      if (!isCurrentHome || home.origin !== location.origin || location.search || location.hash) return;
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    });
  }

  const backButton = header.querySelector('[data-history-direction="back"]');
  const forwardButton = header.querySelector('[data-history-direction="forward"]');
  backButton.addEventListener('click', () => history.back());
  forwardButton.addEventListener('click', () => history.forward());
  function update(back, forward) {
    backButton.disabled = !back;
    forwardButton.disabled = !forward;
  }
  const navigation = window.navigation;
  if (!navigation?.currentEntry) {
    trackLocalVisits(update);
    return;
  }
  const sync = () => {
    const entries = navigation.entries();
    const index = navigation.currentEntry.index;
    const local = entry => entry?.url && new URL(entry.url).origin === location.origin;
    update(local(entries[index - 1]), local(entries[index + 1]));
  };
  navigation.addEventListener('currententrychange', sync);
  window.addEventListener('pageshow', sync);
  sync();
})();
