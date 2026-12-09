const byId = id => document.getElementById(id);
const pageSize = 512;
let file;
let fileName;
let start = 0;
let pageHex = '';
let loading;

const hex = (value, digits) => value.toString(16).toUpperCase().padStart(digits, '0');

async function showPage(offset) {
  const blob = file;
  start = offset;
  byId('copy').disabled = true;
  byId('message').textContent = '';
  byId('prev').disabled = offset === 0;
  byId('next').disabled = offset + pageSize >= blob.size;
  byId('range').textContent = blob.size ? 'Bytes ' + offset.toLocaleString() + '–' +
    (Math.min(offset + pageSize, blob.size) - 1).toLocaleString() : '0 bytes';
  byId('rows').replaceChildren();
  let bytes;
  try {
    bytes = new Uint8Array(await blob.slice(offset, offset + pageSize).arrayBuffer());
  } catch {
    if (blob === file && start === offset) byId('message').textContent = 'Could not read this file. Open it again.';
    return;
  }
  if (blob !== file || start !== offset) return;
  const rows = document.createDocumentFragment();
  const lines = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const chunk = bytes.subarray(i, i + 16);
    const values = Array.from(chunk, byte => hex(byte, 2));
    const row = document.createElement('tr');
    row.insertCell().textContent = hex(offset + i, 8);
    row.insertCell().textContent = [values.slice(0, 8).join(' '), values.slice(8).join(' ')].join('  ').trimEnd();
    row.insertCell().textContent = Array.from(chunk, byte => byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '.').join('');
    rows.append(row);
    lines.push(values.join(' '));
  }
  byId('rows').replaceChildren(rows);
  pageHex = lines.join('\n');
  byId('copy').disabled = !bytes.length;
  if (!blob.size) byId('message').textContent = 'This file is empty.';
}

function openBlob(blob, name, origin) {
  file = blob;
  fileName = name;
  document.title = name + ' · Sourcefold';
  byId('name').textContent = name;
  byId('origin').textContent = origin;
  byId('size').hidden = false;
  byId('size').textContent = blob.size.toLocaleString() + (blob.size === 1 ? ' byte' : ' bytes');
  byId('save').disabled = false;
  byId('view').hidden = false;
  byId('offset').value = '';
  showPage(0);
}

byId('open').onclick = () => byId('picker').click();
byId('picker').onchange = event => {
  const selected = event.target.files[0];
  if (!selected) return;
  loading?.abort();
  history.replaceState(null, '', location.pathname);
  openBlob(selected, selected.name, 'Local file');
  event.target.value = '';
};
byId('prev').onclick = () => showPage(Math.max(0, start - pageSize));
byId('next').onclick = () => showPage(start + pageSize);
byId('jump').onsubmit = event => {
  event.preventDefault();
  const input = byId('offset');
  const value = input.value.trim();
  const offset = Number(value);
  if (!/^(?:0x[0-9a-f]+|[0-9]+)$/i.test(value) || !Number.isSafeInteger(offset) || offset >= file.size) {
    byId('message').textContent = 'Enter a decimal or 0x hexadecimal offset within the file.';
    return;
  }
  showPage(Math.floor(offset / 16) * 16);
};
byId('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(pageHex);
    byId('message').textContent = 'Page bytes copied as hex.';
  } catch {
    byId('message').textContent = 'Select the bytes and use your keyboard copy shortcut.';
  }
};
byId('save').onclick = () => {
  const link = document.createElement('a');
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = fileName.replace(/[/\\\u0000-\u001f]/g, '_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};

async function readLocal(url, signal) {
  if (url.host || url.pathname.startsWith('//') || !await chrome.extension.isAllowedFileSchemeAccess()) {
    throw new Error('Enable “Allow access to file URLs” in Sourcefold, or choose Open file.');
  }
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url.href);
    xhr.responseType = 'blob';
    xhr.onload = () => xhr.response instanceof Blob ? resolve(xhr.response) : reject(new Error('Could not read the file.'));
    xhr.onerror = () => reject(new Error('Could not read the local file. Choose Open file to select it.'));
    xhr.onabort = () => reject(signal.reason);
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send();
  });
}

async function openLink(raw) {
  const controller = new AbortController();
  loading = controller;
  byId('message').textContent = 'Loading bytes…';
  try {
    const url = new URL(raw);
    let blob;
    if (url.protocol === 'file:') {
      blob = await readLocal(url, controller.signal);
    } else {
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Choose a local file or an HTTP(S) link.');
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('The server returned HTTP ' + response.status + '. Choose Open file to inspect a downloaded copy.');
      blob = await response.blob();
    }
    if (controller.signal.aborted) return;
    let name = url.pathname.split('/').pop() || 'binary';
    try { name = decodeURIComponent(name); } catch { /* Keep malformed escapes readable. */ }
    openBlob(blob, name, url.protocol === 'file:' ? 'Local file' : url.host);
  } catch (error) {
    if (!controller.signal.aborted) byId('message').textContent = error.message + ' You can also open a file from your computer.';
  } finally {
    loading = null;
  }
}

if (window === window.top && location.hash.length > 1) openLink(location.hash.slice(1));
