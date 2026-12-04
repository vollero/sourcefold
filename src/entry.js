// formats, renderViewer and the local Prism loader are bundled by scripts/build.mjs.
function identifyFile(url) {
  const segment = url.pathname.split('/').pop();
  const suffix = /\.([a-z0-9]+)$/i.exec(segment)?.[1].toLowerCase();
  const language = formats.find(format => format.extensions.includes(suffix));
  if (!language) return null;
  let name = segment;
  try { name = decodeURIComponent(segment); } catch { /* Keep malformed escapes readable. */ }
  return { name, language };
}

function handleDownloadLink(event) {
  if (!event.isTrusted || event.defaultPrevented || event.altKey) return;
  const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
  if (!link?.hasAttribute('download') || !/^https?:$/.test(link.protocol)) return;
  if (!identifyFile(new URL(link.href))) return;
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
