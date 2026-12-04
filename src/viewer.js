function identifyFile(url) {
  const segment = url.pathname.split('/').pop();
  const suffix = /\.([a-z0-9]+)$/i.exec(segment)?.[1].toLowerCase();
  const language = formats.find(format => format.extensions.includes(suffix));
  if (!language) return null;
  let name = segment;
  try { name = decodeURIComponent(segment); } catch { /* Keep malformed escapes readable. */ }
  return { name, language };
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function glyph(name) {
  const paths = {
    fold: 'M6 3.5h8l4 4v13H6z M14 3.5v5h4 M9 13l-2 2 2 2 M15 13l2 2-2 2 M13 12l-2 6',
    camera: 'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    copy: 'M8 8h12v13H8z M16 8V3H3v13h5',
    save: 'M12 3v12 M7 10l5 5 5-5 M4 16v4h16v-4',
    globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18 M12 3c-6 5-6 13 0 18 6-5 6-13 0-18',
    check: 'M4 12l5 5L20 6',
  };
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

function button(label, icon, variant) {
  const node = element('button', variant);
  node.type = 'button';
  node.append(glyph(icon), element('span', '', label));
  return node;
}

function appendTokens(parent, tokens) {
  for (const token of tokens) {
    if (typeof token === 'string') {
      parent.append(document.createTextNode(token));
      continue;
    }
    const span = element('span', ['token', token.type, ...[token.alias || []].flat()].join(' '));
    if (typeof token.content === 'string') span.textContent = token.content;
    else appendTokens(span, token.content);
    parent.append(span);
  }
}

async function copySource(text) {
  // The trusted click can copy immediately, including on HTTP and sandboxed raw-file hosts.
  let handled = false;
  const onCopy = event => {
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
    handled = true;
  };
  document.addEventListener('copy', onCopy, true);
  try {
    if (document.execCommand('copy') && handled) return;
  } finally {
    document.removeEventListener('copy', onCopy, true);
  }
  await navigator.clipboard.writeText(text);
}

function downloadBlob(blob, name) {
  const blobURL = URL.createObjectURL(blob);
  const link = element('a');
  link.href = blobURL;
  link.download = name.replace(/[/\\\u0000-\u001f]/g, '_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(blobURL), 30_000);
}

function renderViewer({ name, language }, source, originLabel = location.host) {
  const host = element('div');
  host.id = 'sourcefold-viewer';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(viewerCSS);
  root.adoptedStyleSheets = [sheet];

  const header = element('header');
  const brand = element('div', 'brand');
  const mark = element('span', 'mark');
  mark.append(glyph('fold'));
  brand.append(mark, 'Sourcefold');
  const origin = element('div', 'origin');
  origin.append(glyph('globe'), element('span', '', originLabel));
  header.append(brand, origin);

  const main = element('main');
  const summary = element('div', 'summary');
  const details = element('div', 'details');
  const title = element('h1', '', name);
  const meta = element('div', 'meta');
  let lines = source.length ? 1 : 0;
  for (let i = 0; i < source.length; i++) {
    if (source.charCodeAt(i) === 10 && i < source.length - 1) lines++;
  }
  const highlighting = source.length <= 160_000 && lines <= 5_000;
  meta.append(element('span', 'language', language.label),
    element('span', '', lines.toLocaleString() + (lines === 1 ? ' line' : ' lines')),
    element('span', '', document.characterSet));
  if (!highlighting) meta.append(element('span', '', 'Plain text preview'));
  details.append(title, meta);
  const actions = element('div', 'actions');
  const copy = button('Copy code', 'copy', 'primary');
  const opaqueOrigin = window.origin === 'null';
  const save = button(opaqueOrigin ? 'Save options' : 'Save text', 'save', 'secondary');
  save.title = opaqueOrigin ? 'Show how to save this file' : 'Save the displayed source as UTF-8 text';
  const snapshot = button('Snapshot', 'camera', 'secondary');
  actions.append(snapshot, save, copy);
  summary.append(details, actions);

  const status = element('div', 'status');
  status.setAttribute('role', 'status');
  const panel = element('section', 'panel');
  panel.setAttribute('aria-label', name + ' source code');
  panel.tabIndex = 0;
  const sheetBody = element('div', 'listing');
  if (lines <= 10_000) {
    const gutter = element('pre', 'gutter');
    gutter.setAttribute('aria-hidden', 'true');
    gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
    sheetBody.append(gutter);
  }
  const pre = element('pre', 'source');
  const code = element('code');
  code.textContent = source;
  pre.append(code);
  sheetBody.append(pre);
  panel.append(sheetBody);
  main.append(summary, status, panel);
  root.append(header, main);
  document.title = name + ' · Sourcefold';
  document.body.style.margin = '0';
  document.body.replaceChildren(host);

  snapshot.addEventListener('click', () => openSnapshot(root, code, source, name, lines, opaqueOrigin));

  let resetCopyLabel;
  copy.addEventListener('click', async () => {
    clearTimeout(resetCopyLabel);
    status.classList.remove('visible');
    try {
      await copySource(source);
      copy.replaceChildren(glyph('check'), element('span', '', 'Copied'));
      status.textContent = 'Source copied to clipboard.';
      resetCopyLabel = setTimeout(() => {
        copy.replaceChildren(glyph('copy'), element('span', '', 'Copy code'));
      }, 2000);
    } catch {
      const selection = root.getSelection?.() || window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Source selected. Use your keyboard copy shortcut.';
      status.classList.add('visible');
    }
  });
  save.addEventListener('click', () => {
    if (opaqueOrigin) {
      const originalLink = element('a', '', name);
      originalLink.href = location.href;
      status.replaceChildren('Right-click ', originalLink, ' and choose “Save link as…” to save the original file.');
      status.classList.add('visible');
      return;
    }
    downloadBlob(new Blob([source], { type: 'text/plain;charset=utf-8' }), name);
  });

  if (highlighting && source) {
    try {
      const prism = loadPrism();
      const tokens = prism.tokenize(source, prism.languages[language.id]);
      const fragment = document.createDocumentFragment();
      appendTokens(fragment, tokens);
      code.replaceChildren(fragment);
    } catch {
      meta.append(element('span', '', 'Plain text preview'));
    }
  }
}
