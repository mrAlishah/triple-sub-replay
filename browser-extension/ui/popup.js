// The toolbar popup, kept small: Subtitle 1's language, the translator, and shortcuts to the full pages (ui/options.html and the others).
const $ = (id) => document.getElementById(id);
let settings = DualSub.normalizeSlots(null);

// The app's languages; until the user picks one, the browser's language (or English) is selected.
for (const [code, name] of DualSub.TRANSLATION_LANGUAGES) $('target').append(new Option(name, code));
chrome.storage.sync.get({ target: '', translator: 'google', slots: null }, (v) => {
  settings = DualSub.normalizeSlots(v.slots, v.target ? DualSub.targetCode(v.target) : '');
  $('target').value = DualSub.targetCode(settings.slots.second.lang || DualSub.defaultTarget(chrome.i18n.getUILanguage()));
  $('translator').value = v.translator;
});
// Subtitle 1's language lives in the slots; `target` is mirrored for older readers (slotsForStorage).
$('target').onchange = () => {
  settings = DualSub.withSlot(settings, 'second', { lang: $('target').value });
  chrome.storage.sync.set(DualSub.slotsForStorage(settings));
};
$('translator').onchange = () => chrome.storage.sync.set({ translator: $('translator').value });

DualSub.savedWords().then((words) => ($('count').textContent = words.length));
const open = (id) => () => chrome.tabs.create({ url: DualSub.pageUrl(id, chrome.runtime.getURL) });
$('open').onclick = open('saved-words');
$('languages').onclick = open('languages');
$('ai').onclick = open('ai');
$('settings').onclick = open('settings');
$('guide').onclick = open('guide');
