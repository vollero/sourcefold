async function openLocalFile() {
  const status = document.querySelector('[role="status"]');
  const path = location.hash.slice(1);
  if (window !== window.top || !/^file:\/\/\/[^/]/i.test(path)) {
    status.textContent = 'Open a local source file in Chrome to preview it.';
    return;
  }
  const url = new URL(path);
  const file = identifyFile(url);
  if (url.protocol !== 'file:' || url.host || url.pathname.startsWith('//') || !file) {
    status.textContent = 'Choose a supported local source file.';
    return;
  }
  url.search = '';
  url.hash = '';
  document.title = file.name + ' · Sourcefold';
  // XMLHttpRequest supports local file URLs with the user's file-access grant.
  async function readCurrent() {
    if (!await chrome.extension.isAllowedFileSchemeAccess()) {
      throw new Error('Enable “Allow access to file URLs” in the Sourcefold extension details, then reopen the file.');
    }
    const source = await new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('GET', url.href);
      request.overrideMimeType('text/plain; charset=utf-8');
      request.onload = () => resolve(request.responseText);
      request.onerror = () => reject(new Error('Could not read ' + file.name + '. Check that the file exists and Chrome can open it.'));
      request.send();
    });
    return { file, source, sourceURL: url.href, originLabel: 'Local file', encoding: 'UTF-8' };
  }
  renderViewer(await readCurrent(), readCurrent);
}

openLocalFile().catch(error => {
  document.querySelector('[role="status"]').textContent = error.message;
});
