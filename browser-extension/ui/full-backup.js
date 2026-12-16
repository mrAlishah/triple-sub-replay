// Fork-owned. The Saved words page's full backup buttons (data/full-backup.js holds the logic). They sit beside the Android-format
// buttons and leave saved-words.js alone; the list refreshes itself because it listens for changes to the saved words.
(() => {
  const $ = (id) => document.getElementById(id);
  const note = $('transfer-note');
  const MAX_FILE_BYTES = 8 * 1024 * 1024;

  $('full-include-key').onchange = () => ($('full-key-warning').hidden = !$('full-include-key').checked);

  $('export-full').onclick = async () => {
    try {
      const includeAiKey = $('full-include-key').checked;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([await DualSub.exportFullBackup({ includeAiKey })], { type: 'application/json' }));
      link.download = `triplesub-full-backup-${new Date().toISOString().slice(0, 10)}${includeAiKey ? '-CONTAINS-AI-KEY' : ''}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      note.textContent = includeAiKey
        ? 'Full backup saved. WARNING: it contains your AI key as plain text. Keep the file private and delete it after restoring.'
        : 'Full backup saved: words, settings, translator, source titles and Anki-sent state. Your AI key is not in it.';
    } catch (error) {
      note.textContent = `Export failed: ${error.message}`;
    }
  };

  $('import-full').onclick = () => $('import-full-file').click();
  $('import-full-file').onchange = async () => {
    const file = $('import-full-file').files[0];
    $('import-full-file').value = '';
    if (!file) return;
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('Import is larger than 8 MiB.');
      const result = await DualSub.importFullBackup(await file.text(), DualSub.partOfSpeech, {}); // checks the whole file before it writes anything
      const words = `${result.added} words added, ${result.duplicates} already saved and kept, ${result.invalid} invalid and skipped.`;
      const { restored } = result;
      note.textContent = restored.section
        ? `Restored. ${words} Settings: ${restored.settings} replaced. ${restored.titles} source titles, ${restored.ankiSent} Anki-sent marks${restored.ankiDeck ? ', the Anki deck' : ''}${restored.ai ? ', the AI connection' : ''} added. Reload your YouTube tabs.`
        : `This file has no settings, so only the words were imported. ${words}`;
    } catch (error) {
      note.textContent = error instanceof DualSub.FullBackupError ? error.message : `Restore failed: ${error.message.replace(/\.$/, '')}. Nothing was changed.`;
    }
  };
})();
