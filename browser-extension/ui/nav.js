// The header shared by the extension's full pages (Settings, Saved words, Guide): the same seven destinations everywhere, the
// current one marked, built from data/nav.js so the list and the routes live in one place. It also applies the person's Persian
// font choice to the page. Fork-owned. Loaded after data/nav.js, data/slots.js and theme.css, nav.css.

function dsNavRender() {
  const bar = document.createElement('div');
  bar.className = 'ds-nav';
  bar.setAttribute('role', 'navigation');
  bar.setAttribute('aria-label', 'TripleSub Replay');
  const brand = document.createElement('a');
  brand.className = 'ds-nav-brand';
  brand.href = chrome.runtime.getURL('ui/options.html');
  const logo = document.createElement('img');
  logo.src = chrome.runtime.getURL('icons/icon32.png');
  logo.alt = '';
  logo.width = 24;
  logo.height = 24;
  brand.append(logo, 'TripleSub Replay');
  const list = document.createElement('ul');
  for (const item of DualSub.NAV_ITEMS) {
    const entry = document.createElement('li');
    const link = document.createElement('a');
    link.href = DualSub.pageUrl(item.id, chrome.runtime.getURL);
    link.dataset.nav = item.id;
    link.textContent = item.label;
    entry.append(link);
    list.append(entry);
  }
  bar.append(brand, list);
  document.body.prepend(bar);
  dsNavMark();
}

// Marks the page being shown (and, on the settings page, its section) with aria-current.
function dsNavMark() {
  const current = DualSub.navItemFor(location.pathname, location.hash);
  for (const link of document.querySelectorAll('.ds-nav a[data-nav]')) {
    if (link.dataset.nav === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

dsNavRender();
window.addEventListener('hashchange', dsNavMark);

// The Persian font the person chose, for text marked lang="fa" on this page (theme.css).
chrome.storage.sync.get({ slots: null }, ({ slots }) => {
  document.documentElement.style.setProperty('--ds-font-fa', DualSub.persianFontStack(DualSub.normalizeSlots(slots).persianFont));
});
