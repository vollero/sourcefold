function handleDownloadLink(event) {
  if (!event.isTrusted || event.defaultPrevented || event.altKey) return;
  const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
  if (!link?.hasAttribute('download')) return;
  const localLink = location.protocol === 'file:' && link.protocol === 'file:';
  if (!localLink && !/^https?:$/.test(link.protocol)) return;
  const url = new URL(link.href);
  if (!identifyFile(url) && !binaryExtensions.includes(fileExtension(url))) return;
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
