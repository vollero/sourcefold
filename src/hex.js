import { binaryExtensions } from './formats.mjs';
import { webURL, sourcePageURL, readWebSource } from './source-url.mjs';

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

async function chooseFile(input, asHex) {
  const selected = input.files[0];
  if (!selected) return;
  input.value = '';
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
    const language = languageForName(selected.name);
    const binary = binaryExtensions.includes(fileExtension(selected.name));
    const encoding = binary ? null : await textEncoding(selected, language);
    if (controller.signal.aborted) return;
    if (!encoding) {
      pendingBinary = selected;
      byId('choose-hex').textContent = 'View as hex';
      byId('message').textContent = 'Binary file. Choose View as hex to inspect its bytes.';
      return;
    }
    const source = encoding === 'utf-8' ? await selected.text() : new TextDecoder(encoding).decode(await selected.arrayBuffer());
    if (controller.signal.aborted) return;
    renderViewer({ name: selected.name, language: language || { id: 'plain', label: 'Plain text' } },
      source, 'Local file', null, encoding.toUpperCase());
  } catch {
    if (!controller.signal.aborted) byId('message').textContent = 'Could not open this file. Select it again.';
  }
}

byId('open').onclick = () => byId('picker').click();
byId('choose-hex').onclick = () => {
  if (!pendingBinary) {
    byId('hex-picker').click();
    return;
  }
  openBlob(pendingBinary, pendingBinary.name, 'Local file');
  pendingBinary = null;
  byId('choose-hex').textContent = 'Open file as hex';
};
byId('picker').onchange = event => chooseFile(event.target, false);
byId('hex-picker').onchange = event => chooseFile(event.target, true);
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
      const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('The server returned HTTP ' + response.status + '. If this file requires sign-in, open the original URL.');
      if (!asHex) {
        const result = await readWebSource(response, url, new URL(location.href).searchParams.get('name'));
        if (!controller.signal.aborted) {
          renderViewer(result.file, result.source, result.url.host, result.url.href, result.encoding.toUpperCase());
        }
        return;
      }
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
