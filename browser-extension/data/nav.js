// The extension's pages and how they link to each other: one list drives the shared navigation (ui/nav.js), the toolbar popup's
// shortcuts and the service worker's "open settings" requests. Fork-owned. Routes are paths relative to the extension root turned into
// addresses by chrome.runtime.getURL, so the extension's id is never written anywhere. No DOM here, so Node can test it.

const NAV_ITEMS = [
  { id: 'settings', label: 'Settings', page: 'ui/options.html', hash: '' },
  { id: 'languages', label: 'Languages', page: 'ui/options.html', hash: 'languages' },
  { id: 'appearance', label: 'Appearance', page: 'ui/options.html', hash: 'appearance' },
  { id: 'ai', label: 'AI connection', page: 'ui/options.html', hash: 'ai' },
  { id: 'saved-words', label: 'Saved words', page: 'ui/saved-words.html', hash: '' },
  { id: 'practice', label: 'Practice', page: 'ui/saved-words.html', hash: 'practice' },
  { id: 'guide', label: 'Guide & Help', page: 'ui/guide.html', hash: '' },
];

// The address of destination [id] ('settings' when it is unknown), built with [getUrl] (chrome.runtime.getURL).
function pageUrl(id, getUrl) {
  const item = NAV_ITEMS.find((i) => i.id === id) || NAV_ITEMS[0];
  return getUrl(item.page) + (item.hash ? `#${item.hash}` : '');
}

// Which destination the page at [pathname] with [hash] is, for the highlighted link.
function navItemFor(pathname, hash) {
  const section = String(hash || '').replace(/^#/, '');
  if (/\/options\.html$/.test(pathname)) return NAV_ITEMS.some((i) => i.page.endsWith('options.html') && i.hash === section) && section ? section : 'settings';
  if (/\/saved-words\.html$/.test(pathname)) return section === 'practice' ? 'practice' : 'saved-words';
  if (/\/guide\.html$/.test(pathname)) return 'guide';
  return '';
}

globalThis.DualSub = Object.assign(globalThis.DualSub || {}, { NAV_ITEMS, pageUrl, navItemFor });
