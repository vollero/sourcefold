import { binaryExtensions } from './formats.mjs';
import { webURL, sourcePageURL, fetchWebSource } from './source-url.mjs';

const byId = id => document.getElementById(id);
const pageSize = 512;
let file;
let fileName;
let start = 0;
let pageHex = '';
let loading;
let pendingBinary;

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
  byId('meta').hidden = false;
  byId('size').textContent = blob.size.toLocaleString() + (blob.size === 1 ? ' byte' : ' bytes');
  byId('save').hidden = false;
  byId('copy').hidden = false;
  byId('view').hidden = false;
  byId('offset').value = '';
  showPage(0);
}

async function textEncoding(selected, language) {
  if (!language && selected.type !== 'image/svg+xml' && /^(?:image\/|audio\/|video\/|font\/|application\/(?:pdf|zip|wasm)$)/.test(selected.type)) return null;
  const sample = new Uint8Array(await selected.slice(0, 4096).arrayBuffer());
  if (sample[0] === 0xff && sample[1] === 0xfe) return 'utf-16le';
  if (sample[0] === 0xfe && sample[1] === 0xff) return 'utf-16be';
  if (language || selected.type.startsWith('text/')) return 'utf-8';
  if (sample.some(byte => byte < 32 && ![9, 10, 12, 13].includes(byte))) return null;
  try {
    // A multibyte character can straddle the sample boundary.
    new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: selected.size > sample.length });
    return 'utf-8';
  } catch {
    return null;
  }
}

async function readPickedSource(selected) {
  const language = languageForName(selected.name);
  const binary = binaryExtensions.includes(fileExtension(selected.name));
  const encoding = binary ? null : await textEncoding(selected, language);
  if (!encoding) return null;
  const source = encoding === 'utf-8' ? await selected.text() : new TextDecoder(encoding).decode(await selected.arrayBuffer());
  return { file: { name: selected.name, language: language || { id: 'plain', label: 'Plain text' } },
    source, originLabel: 'Local file', sourceURL: null, encoding: encoding.toUpperCase() };
}

// An HTML file input supplies a snapshot. A fresh selection is needed after a disk edit.
function selectAgain() {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.onchange = () => resolve(input.files[0]);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function chooseFile(selected, asHex, handle) {
  if (!selected) return;
  loading?.abort();
  const controller = new AbortController();
  loading = controller;
  history.replaceState(null, '', chrome.runtime.getURL('open.html'));
  byId('recovery').hidden = true;
  file = null;
  pendingBinary = null;
  byId('choose-hex').textContent = 'Open file as hex';
  for (const id of ['view', 'save', 'copy', 'meta']) byId(id).hidden = true;
  byId('name').textContent = selected.name;
  byId('origin').textContent = 'Local file';
  byId('message').textContent = 'Opening file…';
  try {
    if (asHex) {
      openBlob(selected, selected.name, 'Local file');
      return;
    }
    const initial = await readPickedSource(selected);
    if (controller.signal.aborted) return;
    if (!initial) {
      pendingBinary = selected;
      byId('choose-hex').textContent = 'View as hex';
      byId('message').textContent = 'Binary file. Choose View as hex to inspect its bytes.';
      return;
    }
    async function readCurrent() {
      const latest = handle ? await handle.getFile() : await selectAgain();
      if (!latest) return null;
      if (!handle && latest.name !== selected.name) throw new Error('Select ' + selected.name + ' to refresh this file.');
      const result = await readPickedSource(latest);
      if (!result) throw new Error('The selected file now contains binary data.');
      return result;
    }
    renderViewer(initial, readCurrent, Boolean(handle));
  } catch {
    if (!controller.signal.aborted) byId('message').textContent = 'Could not open this file. Select it again.';
  }
}

byId('open').onclick = async () => {
  if (!window.showOpenFilePicker) return byId('picker').click();
  try {
    const [handle] = await window.showOpenFilePicker();
    await chooseFile(await handle.getFile(), false, handle);
  } catch (error) {
    if (error.name === 'SecurityError') byId('picker').click();
    else if (error.name !== 'AbortError') byId('message').textContent = 'Could not open the file. ' + error.message;
  }
};
byId('choose-hex').onclick = () => {
  if (!pendingBinary) {
    byId('hex-picker').click();
    return;
  }
  openBlob(pendingBinary, pendingBinary.name, 'Local file');
  pendingBinary = null;
  byId('choose-hex').textContent = 'Open file as hex';
};
for (const id of ['picker', 'hex-picker']) {
  byId(id).onchange = event => {
    const selected = event.target.files[0];
    event.target.value = '';
    chooseFile(selected, id === 'hex-picker');
  };
}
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
  const message = byId('message');
  try {
    await navigator.clipboard.writeText(pageHex);
    message.textContent = 'Page bytes copied as hex.';
  } catch {
    message.textContent = 'Select the bytes and use your keyboard copy shortcut.';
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

byId('open-url').onsubmit = event => {
  event.preventDefault();
  try {
    const target = sourcePageURL(webURL(byId('url').value));
    if (location.href === target) location.reload();
    else location.assign(target);
  } catch (error) {
    byId('message').textContent = error.message;
    byId('url').focus();
  }
};

async function openLink(raw, asHex) {
  const controller = new AbortController();
  loading = controller;
  byId('message').textContent = asHex ? 'Loading bytes…' : 'Opening source…';
  try {
    const url = new URL(raw);
    let blob;
    if (asHex && url.protocol === 'file:') {
      blob = await readLocal(url, controller.signal);
    } else {
      webURL(raw);
      byId('url').value = url.href;
      byId('original').href = url.href;
      byId('hex-url').href = chrome.runtime.getURL('hex.html') + '#' + url.href;
      if (!asHex) {
        const name = new URL(location.href).searchParams.get('name');
        const initial = await fetchWebSource(url, name, { signal: controller.signal });
        if (!controller.signal.aborted) renderViewer(initial, () => fetchWebSource(url, name, { cache: 'no-cache' }));
        return;
      }
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('The server returned HTTP ' + response.status + '. If this file requires sign-in, open the original URL.');
      blob = await response.blob();
    }
    if (controller.signal.aborted) return;
    let name = url.pathname.split('/').pop() || 'binary';
    try { name = decodeURIComponent(name); } catch { /* Keep malformed escapes readable. */ }
    openBlob(blob, name, url.protocol === 'file:' ? 'Local file' : url.host);
  } catch (error) {
    if (!controller.signal.aborted) {
      byId('message').textContent = error.message + ' You can also open a file from your computer.';
      byId('recovery').hidden = !byId('original').hasAttribute('href');
      byId('hex-url').hidden = asHex;
    }
  } finally {
    controller.abort();
    if (loading === controller) loading = null;
  }
}

if (window === window.top) {
  if (location.hash.length > 1) openLink(location.hash.slice(1), location.pathname === '/hex.html');
  window.addEventListener('hashchange', () => location.reload());
}
