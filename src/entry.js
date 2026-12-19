function handleDownloadLink(event) {
  if (!event.isTrusted || event.defaultPrevented || event.altKey || event.button > 1) return;
  const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
  if (!link?.hasAttribute('download')) return;
  const localLink = location.protocol === 'file:' && link.protocol === 'file:';
  if (!localLink && !/^https?:$/.test(link.protocol)) return;
  if (!identifyFile(new URL(link.href))) {
    // Same-origin download links can supply a filename independently of the URL.
    if (localLink || link.origin !== window.origin || !languageForName(link.download)) return;
    if (link.username || link.password) return;
    event.preventDefault();
    chrome.runtime.sendMessage({ type: 'open-source-download', url: link.href, name: link.download,
      background: event.button === 1 || event.ctrlKey || event.metaKey });
    return;
  }
  // Let Chrome follow its normal navigation path, including target and modifier keys.
  const value = link.getAttribute('download');
  link.removeAttribute('download');
  setTimeout(() => {
    if (!link.hasAttribute('download')) link.setAttribute('download', value);
  }, 0);
}

const file = identifyFile(new URL(location.href));
if (file && document.contentType === 'text/plain' && document.body) {
  // Chromium omits the native <pre> for an empty response.
  const original = document.querySelector('body > pre') || document.body;
  renderViewer(file, original.textContent);
} else {
  document.addEventListener('click', handleDownloadLink, true);
  document.addEventListener('auxclick', handleDownloadLink, true);
}
