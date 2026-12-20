function identifyFile(url) {
  const segment = url.pathname.split('/').pop();
  const language = languageForName(segment);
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
    refresh: 'M20 7v5h-5 M4 17v-5h5 M6 8a7 7 0 0 1 12-2l2 3 M4 15l2 3a7 7 0 0 0 12-2',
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

function fenceFormat(info) {
  const name = info.trim().split(/\s+/, 1)[0].toLowerCase();
  return formats.find(({ id, label, extensions }) =>
    id === name || label.toLowerCase() === name || extensions.includes(name));
}

// Prism normally highlights fenced code when generating HTML. Keep it in the
// token tree so copy, line numbering, and snapshots all use the same source.
function highlightMarkdownFences(prism, tokens) {
  for (const token of tokens) {
    if (token.type !== 'code' || !Array.isArray(token.content)) continue;
    const info = token.content.find(part => part.type === 'code-language');
    const block = token.content.find(part => part.type === 'code-block');
    if (!info || !block) continue;
    const format = fenceFormat(info.content);
    if (format) block.content = prism.tokenize(block.content, prism.languages[format.id]);
  }
}

function addLineNumbers(code, lines) {
  let number = 0;
  function marker() {
    const node = element('span', 'line-number');
    node.dataset.line = ++number;
    node.setAttribute('aria-hidden', 'true');
    return node;
  }
  // An empty marker follows each hard break. The browser positions it alongside
  // the first visual row, even inside a highlighted token spanning several lines.
  code.prepend(marker());
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node && number < lines) {
    const next = walker.nextNode();
    const value = node.data;
    let newline = value.indexOf('\n');
    if (newline >= 0) {
      const fragment = document.createDocumentFragment();
      let start = 0;
      while (newline >= 0 && number < lines) {
        fragment.append(value.slice(start, newline + 1), marker());
        start = newline + 1;
        newline = value.indexOf('\n', start);
      }
      if (start < value.length) fragment.append(value.slice(start));
      node.replaceWith(fragment);
    }
    node = next;
  }
}

function readingControls(host, panel) {
  const controls = element('div', 'reading-controls');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Reading settings');
  const wrapLabel = element('label');
  const wrap = element('input');
  wrap.type = 'checkbox';
  wrapLabel.append(wrap, 'Wrap lines');
  wrap.addEventListener('change', () => panel.classList.toggle('wrapped', wrap.checked));
  controls.append(wrapLabel);

  function addSelect(label, choices, initial, apply) {
    const field = element('label', '', label);
    const select = element('select');
    for (const choice of choices) select.append(element('option', '', choice));
    select.value = initial;
    select.addEventListener('change', () => apply(select.value));
    field.append(select);
    controls.append(field);
  }
  addSelect('Font size', ['Auto', '10px', '12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px'], 'Auto',
    value => panel.style.setProperty('--reading-font-size', value === 'Auto' ? '' : value));
  addSelect('Viewer zoom', ['50%', '75%', '90%', '100%', '110%', '125%', '150%', '175%', '200%'], '100%',
    value => host.style.setProperty('--viewer-zoom', parseInt(value, 10) / 100));
  return controls;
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

function copyButton(label, variant, getText, code, status) {
  const copy = button(label, 'copy', variant);
  let resetCopyLabel;
  copy.addEventListener('click', async () => {
    clearTimeout(resetCopyLabel);
    status.classList.remove('visible');
    try {
      await copySource(getText());
      copy.replaceChildren(glyph('check'), element('span', '', 'Copied'));
      status.textContent = label === 'Copy block' ? 'Block copied to clipboard.' : 'Source copied to clipboard.';
      resetCopyLabel = setTimeout(() => {
        copy.replaceChildren(glyph('copy'), element('span', '', label));
      }, 2000);
    } catch {
      const selection = code.getRootNode().getSelection?.() || window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Text selected. Use your keyboard copy shortcut.';
      status.classList.add('visible');
    }
  });
  return copy;
}

function renderViewer(initial, readSource, canWatch = true) {
  let current;
  let lines;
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
  const originText = element('span');
  origin.append(glyph('globe'), originText);
  header.append(brand, origin);

  const main = element('main');
  const summary = element('div', 'summary');
  const details = element('div', 'details');
  const title = element('h1');
  const meta = element('div', 'meta');
  details.append(title, meta);
  const actions = element('div', 'actions');
  const opaqueOrigin = window.origin === 'null';
  const save = button(opaqueOrigin ? 'Save options' : 'Save text', 'save', 'secondary');
  save.title = opaqueOrigin ? 'Show how to save this file' : 'Save the displayed source as UTF-8 text';
  const snapshot = button('Snapshot', 'camera', 'secondary');
  summary.append(details, actions);

  const status = element('div', 'status');
  status.setAttribute('role', 'status');
  const panel = element('section', 'panel');
  panel.tabIndex = 0;
  const pre = element('pre', 'source');
  const code = element('code');
  pre.append(code);
  panel.append(pre);
  const controls = readingControls(host, panel);
  actions.append(snapshot, save, copyButton('Copy code', 'primary', () => current.source, code, status));
  main.append(summary, status, controls, panel);
  root.append(header, main);
  document.body.style.margin = '0';
  document.body.replaceChildren(host);

  snapshot.addEventListener('click', () => openSnapshot(root, code, current.source, current.file.name, lines, opaqueOrigin));

  save.addEventListener('click', () => {
    const { file: { name }, source } = current;
    if (opaqueOrigin) {
      const originalLink = element('a', '', name);
      originalLink.href = location.href;
      status.replaceChildren('Right-click ', originalLink, ' and choose “Save link as…” to save the original file.');
      status.classList.add('visible');
      return;
    }
    downloadBlob(new Blob([source], { type: 'text/plain;charset=utf-8' }), name);
  });

  let markdown;
  let prism;
  function display(next) {
    current = next;
    const { file: { name, language }, source, encoding, originLabel } = next;
    title.textContent = name;
    originText.textContent = originLabel;
    document.title = name + ' · Sourcefold';
    panel.setAttribute('aria-label', name + ' source code');
    code.textContent = source;
    pre.classList.remove('numbered');
    meta.replaceChildren();
    lines = source.length ? 1 : 0;
    for (let i = 0; i < source.length; i++) {
      if (source.charCodeAt(i) === 10 && i < source.length - 1) lines++;
    }
    const highlighting = source.length <= 160_000 && lines <= 5_000;
    meta.append(element('span', 'language', language.label),
      element('span', '', lines.toLocaleString() + (lines === 1 ? ' line' : ' lines')),
      element('span', '', encoding));
    if (!highlighting) meta.append(element('span', '', 'Plain text preview'));
    if (highlighting && source) {
      try {
        prism ||= loadPrism();
        const tokens = prism.tokenize(source, prism.languages[language.id]);
        if (language.id === 'markdown') highlightMarkdownFences(prism, tokens);
        const fragment = document.createDocumentFragment();
        appendTokens(fragment, tokens);
        code.replaceChildren(fragment);
      } catch {
        meta.append(element('span', '', 'Plain text preview'));
      }
    }
    if (lines > 0 && lines <= 10_000) {
      pre.classList.add('numbered');
      pre.style.setProperty('--number-width', String(lines).length + 'ch');
      addLineNumbers(code, lines);
    }
    if (language.id === 'markdown' && !markdown) markdown = addMarkdownViews(controls, panel, pre, status);
    markdown?.(language.id === 'markdown' ? next : null, highlighting ? prism : null);
  }
  display(initial);

  const refresh = button('Refresh', 'refresh', 'secondary');
  refresh.title = canWatch ? 'Read the latest source' : 'Select the file again to read the latest source';
  controls.append(refresh);
  const watch = element('input');
  watch.type = 'checkbox';
  let timer;
  let refreshFailed = false;
  if (canWatch) {
    const label = element('label');
    label.append(watch, 'Auto-refresh');
    label.title = 'Check every 5 seconds while this tab is visible';
    controls.append(label);
    watch.addEventListener('change', () => {
      clearInterval(timer);
      if (watch.checked) timer = setInterval(() => {
        if (!document.hidden && !root.querySelector('dialog[open]')) update(false);
      }, 5000);
    });
  }
  async function update(manual) {
    if (refresh.disabled) return;
    refresh.disabled = true;
    try {
      const next = await readSource();
      if (!next) return; // File selection was cancelled.
      const changed = next.source !== current.source || next.file.name !== current.file.name ||
        next.file.language.id !== current.file.language.id || next.encoding !== current.encoding ||
        next.sourceURL !== current.sourceURL;
      if (changed) display(next);
      if (manual || refreshFailed) {
        status.textContent = changed ? 'Source updated.' : 'Source is up to date.';
        status.classList.add('visible');
      }
      refreshFailed = false;
    } catch (error) {
      refreshFailed = true;
      const paused = watch.checked;
      watch.checked = false;
      clearInterval(timer);
      status.textContent = 'Could not refresh. ' + error.message + (paused ? ' Auto-refresh is paused.' : '');
      status.classList.add('visible');
    } finally {
      refresh.disabled = false;
    }
  }
  refresh.addEventListener('click', () => update(true));
}
