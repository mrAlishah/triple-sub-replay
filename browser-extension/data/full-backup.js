// Fork-owned. A full backup is the Android-format words backup (format 'DualSubReplay', version 1) plus one optional section,
// `tripleSubExtension`, for what lives outside the words: settings, the translator, source titles and what was sent to Anki.
// parseBackup here and the Android app's importer read only format, version and words, so an older file imports as before and a full
// file still imports as words in an older build. API keys are left out unless the caller asks for them.
//
// Restoring is all or nothing: the whole file is read and checked before anything is written, a file with any damaged or newer part is
// refused whole, and if a write still fails the values it had changed are put back.
// (docs/specs/2026-12-16-triplesub-extension-distribution-and-identity.md)
(() => {
  const SECTION = 'tripleSubExtension';
  const SECTION_VERSION = 1;
  const SYNC_KEYS = ['target', 'translator', 'slots', 'overlay', 'blurTranslations', 'shortcuts'];
  const MAX_ENTRIES = 20_000;
  const MAX_SYNC_ITEM_JSON = 8000; // chrome.storage.sync allows 8,192 bytes per item
  const MAX_TITLE = 200;
  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

  class BackupError extends Error {}

  const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
  const plain = (text, max) => (typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : undefined);

  // Each returns the value as it may be stored, or undefined when the value is not acceptable. The exporter drops what is
  // undefined (so a file always restores); the reader refuses the file for it.
  const settingValue = (key, value) => {
    if (key === 'target') return typeof value === 'string' && (value === '' || LANGUAGE_TAG.test(value)) ? value : undefined;
    if (key === 'translator') return value === 'google' || value === 'ai' ? value : undefined;
    if (key === 'blurTranslations' || key === 'shortcuts') return typeof value === 'boolean' ? value : undefined;
    return isObject(value) && JSON.stringify(value).length <= MAX_SYNC_ITEM_JSON ? value : undefined; // slots, overlay
  };
  const titleValue = (videoId, title) => (VIDEO_ID.test(videoId) ? plain(title, MAX_TITLE) || undefined : undefined);
  const idValue = (id) => (typeof id === 'string' && id.length > 0 && id.length <= 128 ? id : undefined);
  const aiValue = (ai) => {
    if (!isObject(ai) || typeof ai.service !== 'string' || !/^[a-z]{2,20}$/.test(ai.service)) return undefined;
    const model = ai.model === undefined ? '' : plain(ai.model, 100);
    if (model === undefined || (ai.model !== undefined && model !== ai.model.trim())) return undefined;
    if (ai.key !== undefined && !(typeof ai.key === 'string' && ai.key.trim() && ai.key.length <= 512)) return undefined;
    return { service: ai.service, model, ...(ai.key !== undefined ? { key: ai.key.trim() } : {}) };
  };

  const refuse = (what) => {
    throw new BackupError(`${what}. Nothing was changed.`);
  };

  // The section of a parsed file, checked completely: null when the file has none, a BackupError when any part is damaged or newer.
  function readSection(json) {
    const raw = isObject(json) ? json[SECTION] : undefined;
    if (raw === undefined) return null;
    if (!isObject(raw)) refuse('The settings part of this backup is damaged');
    if (raw.version !== SECTION_VERSION) refuse('This backup was made by a different version of the extension; update the extension and try again');
    const section = { settings: {}, videoTitles: {}, ankiSent: [], ankiDeck: '', ai: null };
    if (raw.settings !== undefined) {
      if (!isObject(raw.settings)) refuse('The settings in this backup are damaged');
      for (const key of SYNC_KEYS) {
        if (!(key in raw.settings)) continue;
        const value = settingValue(key, raw.settings[key]);
        if (value === undefined) refuse(`The setting "${key}" in this backup is damaged`);
        section.settings[key] = value;
      }
    }
    if (raw.videoTitles !== undefined) {
      if (!isObject(raw.videoTitles) || Object.keys(raw.videoTitles).length > MAX_ENTRIES) refuse('The source titles in this backup are damaged');
      for (const [videoId, title] of Object.entries(raw.videoTitles)) {
        const clean = titleValue(videoId, title);
        if (clean === undefined) refuse('A source title in this backup is damaged');
        section.videoTitles[videoId] = clean;
      }
    }
    if (raw.ankiSent !== undefined) {
      if (!Array.isArray(raw.ankiSent) || raw.ankiSent.length > MAX_ENTRIES || raw.ankiSent.some((id) => idValue(id) === undefined)) refuse('The Anki-sent list in this backup is damaged');
      section.ankiSent = raw.ankiSent;
    }
    if (raw.ankiDeck !== undefined) {
      const deck = plain(raw.ankiDeck, 100);
      if (deck === undefined || deck !== raw.ankiDeck.trim()) refuse('The Anki deck in this backup is damaged');
      section.ankiDeck = deck;
    }
    if (raw.ai !== undefined) {
      section.ai = aiValue(raw.ai);
      if (!section.ai) refuse('The AI connection in this backup is damaged');
    }
    return section;
  }

  // The section for what [sync] and [local] hold now. Only values a restore would accept go in.
  function buildSection(sync, local, { includeAiKey = false } = {}) {
    const settings = {};
    for (const key of SYNC_KEYS) {
      const value = sync[key] === undefined || sync[key] === null ? undefined : settingValue(key, sync[key]);
      if (value !== undefined) settings[key] = value;
    }
    const videoTitles = {};
    for (const [videoId, title] of Object.entries(isObject(local.videoTitles) ? local.videoTitles : {})) {
      const clean = titleValue(videoId, title);
      if (clean !== undefined) videoTitles[videoId] = clean;
    }
    const sent = isObject(local.ankiSent) ? local.ankiSent : {};
    const deck = plain(local.ankiDeck, 100);
    const ai = isObject(local.ai) && local.ai.service
      ? aiValue({ service: local.ai.service, model: typeof local.ai.model === 'string' ? local.ai.model : '', ...(includeAiKey && local.ai.key ? { key: local.ai.key } : {}) })
      : undefined;
    return {
      version: SECTION_VERSION, settings, videoTitles, ankiSent: Object.keys(sent).filter((id) => sent[id] && idValue(id) !== undefined).slice(0, MAX_ENTRIES),
      ankiDeck: deck || '', ...(ai ? { ai } : {}),
    };
  }

  async function exportFullBackup(options = {}) {
    const [sync, local] = await Promise.all([chrome.storage.sync.get(null), chrome.storage.local.get(['ai', 'videoTitles', 'ankiSent', 'ankiDeck'])]);
    const base = JSON.parse(globalThis.DualSub.exportBackup(await globalThis.DualSub.savedWords()));
    const text = JSON.stringify({ ...base, [SECTION]: buildSection(sync, local, options) }, null, 2);
    readSection(JSON.parse(text)); // a file that would not restore is never written
    return text;
  }

  // Everything a restore will write, worked out from the file and the data now, with nothing written. Throws BackupError for a file
  // that is no backup, or that has a damaged or newer part.
  async function prepareRestore(text, partOfSpeech, defaults) {
    const D = globalThis.DualSub;
    const clean = text.replace(/^﻿/, '');
    const isJson = clean.trimStart().startsWith('{');
    const existing = await D.savedWords();
    let parsed;
    let section = null;
    try {
      parsed = isJson ? D.parseBackup(clean, partOfSpeech) : await D.parseTsvTransfer(clean, partOfSpeech, defaults, existing);
      section = isJson ? readSection(JSON.parse(clean)) : null;
    } catch (error) {
      if (error instanceof BackupError) throw error;
      refuse(`${error.message}`.replace(/\.$/, ''));
    }
    // A file made by this extension has no damaged word; in a plain words file they are skipped and counted, as Import backup does.
    if (section && parsed.invalid) refuse(`${parsed.invalid} saved words in this backup are damaged`);
    const merged = D.mergeImport(existing, parsed.words);

    const current = await chrome.storage.local.get(['ai', 'videoTitles', 'ankiSent', 'ankiDeck']);
    const local = { words: merged.words };
    const restored = { section: !!section, settings: 0, titles: 0, ankiSent: 0, ankiDeck: false, ai: false };
    if (section) {
      restored.settings = Object.keys(section.settings).length;
      const titles = isObject(current.videoTitles) ? current.videoTitles : {};
      restored.titles = Object.keys(section.videoTitles).filter((id) => !(id in titles)).length;
      if (restored.titles) local.videoTitles = { ...section.videoTitles, ...titles };
      const sent = isObject(current.ankiSent) ? current.ankiSent : {};
      const newlySent = section.ankiSent.filter((id) => !sent[id]);
      restored.ankiSent = newlySent.length;
      if (newlySent.length) local.ankiSent = { ...sent, ...Object.fromEntries(newlySent.map((id) => [id, true])) };
      if (section.ankiDeck && !plain(current.ankiDeck, 100)) (local.ankiDeck = section.ankiDeck), (restored.ankiDeck = true);
      const hasConnection = isObject(current.ai) && typeof current.ai.key === 'string' && current.ai.key.trim();
      if (section.ai && !hasConnection) (local.ai = section.ai), (restored.ai = true);
    }
    return { sync: section ? section.settings : {}, local, result: { added: merged.added, duplicates: merged.duplicates, invalid: parsed.invalid, restored } };
  }

  // Writes the plan; if a write fails, puts every value it may have changed back (or removes it, if it was not there) before throwing.
  async function writePlan({ sync, local }) {
    const syncKeys = Object.keys(sync);
    const localKeys = Object.keys(local);
    const before = { sync: await chrome.storage.sync.get(syncKeys), local: await chrome.storage.local.get(localKeys) };
    const putBack = async (area, keys, saved) => {
      const absent = keys.filter((key) => !(key in saved));
      if (Object.keys(saved).length) await area.set(saved);
      if (absent.length) await area.remove(absent);
    };
    try {
      if (syncKeys.length) await chrome.storage.sync.set(sync);
      await chrome.storage.local.set(local);
    } catch (error) {
      try {
        await putBack(chrome.storage.sync, syncKeys, before.sync);
        await putBack(chrome.storage.local, localKeys, before.local);
      } catch {
        throw new BackupError(`Restore stopped (${error.message}) and could not put everything back. Restore the backup again, or export what you have first.`);
      }
      throw new BackupError(`Restore stopped (${error.message}). Your data was put back as it was.`);
    }
  }

  async function importFullBackup(text, partOfSpeech, defaults = {}) {
    const plan = await prepareRestore(text, partOfSpeech, defaults);
    await writePlan(plan);
    return plan.result;
  }

  globalThis.DualSub = Object.assign(globalThis.DualSub || {}, {
    exportFullBackup, importFullBackup, readFullBackupSection: readSection, buildFullBackupSection: buildSection, FullBackupError: BackupError,
  });
})();
