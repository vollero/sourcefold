import { languageForName, fileExtension, binaryExtensions, sourceMediaPatterns } from './formats.mjs';

export function webURL(raw) {
  const url = URL.parse(raw);
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Enter an HTTP or HTTPS file URL without an embedded username or password.');
  }
  return url;
}

export function sourcePageURL(url, name) {
  const page = new URL(chrome.runtime.getURL('open.html'));
  if (name) page.searchParams.set('name', name);
  page.hash = url.href;
  return page.href;
}

function basename(value) {
  return value?.split(/[/\\]/).pop()?.replace(/[\u0000-\u001f\u007f]/g, '').trim();
}

function attachmentName(header) {
  let fallback;
  // Match whole parameters so quoted semicolons are part of the filename.
  const parameters = /;\s*([^=;\s]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;]*))/g;
  for (const [, key, quoted, token] of header.matchAll(parameters)) {
    const value = quoted === undefined ? token.trim() : quoted.replace(/\\(["\\])/g, '$1');
    if (key.toLowerCase() === 'filename') fallback = basename(value);
    if (key.toLowerCase() === 'filename*') {
      const encoded = /^utf-8'[^']*'(.*)$/i.exec(value);
      if (encoded) {
        try {
          const name = basename(decodeURIComponent(encoded[1]));
          if (name) return name;
        } catch { /* Use the ordinary filename if the extended value is malformed. */ }
      }
    }
  }
  return fallback;
}

function pathName(url) {
  const segment = url.pathname.split('/').pop();
  try { return basename(decodeURIComponent(segment)); } catch { return basename(segment); }
}

const sourceTypes = sourceMediaPatterns.map(pattern => new RegExp('^' +
  pattern.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i'));

const mediaSuffix = {
  'text/markdown': '.md', 'text/x-markdown': '.md', 'application/markdown': '.md', 'application/x-markdown': '.md',
  'text/x-c++src': '.cc', 'text/x-c++hdr': '.hh', 'text/x-csrc': '.c', 'text/x-chdr': '.h',
  'text/yaml': '.yaml', 'application/yaml': '.yaml', 'application/x-yaml': '.yaml', 'application/json': '.json',
};

export async function readWebSource(response, requested, suggestedName) {
  const url = webURL(response.url || requested.href);
  const type = response.headers.get('content-type') || '';
  const mime = type.split(';')[0].trim().toLowerCase();
  if (mime === 'text/html' || mime === 'application/xhtml+xml') {
    throw new Error('This URL returned a web page. Open the raw file link to view its source.');
  }
  const names = [attachmentName(response.headers.get('content-disposition') || ''), basename(suggestedName),
    pathName(url), pathName(requested)].filter(Boolean);
  const name = names[0] || 'source';
  const language = names.map(languageForName).find(Boolean) || languageForName(mediaSuffix[mime]) ||
    { id: 'plain', label: 'Plain text' };
  const binary = binaryExtensions.includes(fileExtension(name));
  const binaryError = 'This resource is not a supported text file. Use the hex view to inspect its bytes.';
  if (binary || (mime && !sourceTypes.some(pattern => pattern.test(type)))) throw new Error(binaryError);

  const blob = await response.blob();
  const sample = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  let encoding = /;\s*charset\s*=\s*"?([^;"\s]+)/i.exec(type)?.[1] || 'utf-8';
  if (sample[0] === 0xff && sample[1] === 0xfe) encoding = 'utf-16le';
  else if (sample[0] === 0xfe && sample[1] === 0xff) encoding = 'utf-16be';
  else if (sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) encoding = 'utf-8';
  const decoder = new TextDecoder(encoding);
  if (/[\u0000-\u0008\u000e-\u001f]/.test(decoder.decode(sample))) throw new Error(binaryError);
  return { file: { name, language }, sourceURL: url.href, originLabel: url.host,
    encoding: decoder.encoding.toUpperCase(), source: decoder.decode(await blob.arrayBuffer()) };
}

export async function fetchWebSource(url, suggestedName, options) {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', ...options });
  if (!response.ok) throw new Error('The server returned HTTP ' + response.status + '. If this file requires sign-in, open the original URL.');
  return readWebSource(response, url, suggestedName);
}
