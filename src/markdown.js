function markdownURL(destination, base, image) {
  try {
    // The native file picker supplies a name and contents, but no directory URL.
    if (!base && !image && destination.startsWith('#')) return new URL(destination, location.href);
    const url = new URL(destination, base || undefined);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url;
    if (!image && url.protocol === 'mailto:') return url;
    if (url.protocol === 'file:' && base?.startsWith('file:') && !url.host && !url.pathname.startsWith('//')) return url;
  } catch { /* Leave an invalid destination as text. */ }
  return null;
}

function renderMarkdown(source, base, prism, status) {
  const article = element('article', 'markdown-document');
  article.setAttribute('aria-label', 'Markdown preview');
  const parser = loadMarkdownParser();
  const headings = new Map();
  function append(parent, tokens) {
    const stack = [parent];
    for (const token of tokens) {
      if (token.hidden) continue; // Tight lists omit the paragraph wrapper.
      const current = stack.at(-1);
      if (token.nesting === -1) {
        if (token.type === 'heading_close') {
          const slug = current.textContent.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');
          let id = slug;
          for (let n = 1; headings.has(id); n++) id = slug + '-' + n;
          headings.set(id, current);
        }
        stack.pop();
      } else if (token.nesting === 1) {
        // Tag names come from the parser. Raw HTML is disabled.
        const node = element(token.tag);
        if (token.type === 'link_open') {
          const href = token.attrGet('href');
          const url = markdownURL(href, base, false);
          if (url) {
            node.href = url.href;
            node.rel = 'noreferrer';
            if (href.startsWith('#')) node.addEventListener('click', event => {
              if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
              event.preventDefault();
              try { headings.get(decodeURIComponent(href.slice(1)))?.scrollIntoView(); } catch { /* Malformed fragment. */ }
            });
          }
          if (token.attrGet('title')) node.title = token.attrGet('title');
        } else if (token.tag === 'ol' && token.attrGet('start')) {
          node.start = Number(token.attrGet('start'));
        } else if (token.tag === 'th' || token.tag === 'td') {
          const align = /^text-align:\s*(left|center|right)$/.exec(token.attrGet('style'));
          if (align) node.style.textAlign = align[1];
        }
        current.append(node);
        stack.push(node);
      } else if (token.type === 'inline') {
        append(current, token.children);
      } else if (token.type === 'image') {
        const label = parser.renderer.renderInlineAsText(token.children, parser.options, {});
        const placeholder = element('span', 'image-label', label || 'Image');
        current.append(placeholder);
        const url = markdownURL(token.attrGet('src'), base, true);
        if (url) {
          const img = element('img');
          img.alt = label;
          img.hidden = true;
          img.referrerPolicy = 'no-referrer';
          img.loading = 'lazy';
          img.dataset.src = url.href;
          if (token.attrGet('title')) img.title = token.attrGet('title');
          current.append(img);
        }
      } else if (token.type === 'fence' || token.type === 'code_block') {
        const pre = element('pre');
        const code = element('code');
        const format = fenceFormat(token.info);
        if (prism && format) appendTokens(code, prism.tokenize(token.content, prism.languages[format.id]));
        else code.textContent = token.content;
        pre.append(code);
        const block = element('div', 'markdown-block');
        block.append(copyButton('Copy block', 'secondary', () => token.content, code, status), pre);
        current.append(block);
      } else if (token.type === 'code_inline') {
        current.append(element('code', '', token.content));
      } else if (token.type === 'hardbreak' || token.type === 'hr') {
        current.append(element(token.tag));
      } else {
        current.append(token.type === 'softbreak' ? '\n' : token.content);
      }
    }
  }
  append(article, parser.parse(source, {}));
  if (!article.hasChildNodes()) article.append(element('p', '', 'This Markdown file is empty.'));
  return article;
}

function addMarkdownViews(controls, panel, pre, status) {
  const modes = element('div', 'view-modes');
  modes.setAttribute('role', 'group');
  modes.setAttribute('aria-label', 'Markdown view');
  const raw = element('button', '', 'Source');
  const formatted = element('button', '', 'Preview');
  modes.append(raw, formatted);
  controls.prepend(modes);

  const images = element('input');
  images.type = 'checkbox';
  const imageLabel = element('label');
  imageLabel.append(images, 'Show images');
  imageLabel.hidden = true;
  controls.append(imageLabel);

  let documentSource, prism, preview;
  let showingPreview = false;
  let previewImages = [];
  function displayImages() {
    for (const img of previewImages) {
      img.hidden = !images.checked;
      img.previousElementSibling.hidden = images.checked;
      if (images.checked) img.src = img.dataset.src;
      else img.removeAttribute('src');
    }
  }
  images.addEventListener('change', displayImages);
  function select(showPreview) {
    showingPreview = showPreview;
    if (showPreview && !preview) {
      preview = renderMarkdown(documentSource.source, documentSource.sourceURL, prism, status);
      panel.append(preview);
      previewImages = preview.querySelectorAll('img[data-src]');
      if (images.checked) displayImages();
    }
    pre.hidden = showPreview;
    if (preview) preview.hidden = !showPreview;
    imageLabel.hidden = !showPreview || !previewImages.length;
    panel.setAttribute('aria-label', showPreview ? 'Formatted Markdown' : 'Markdown source code');
    raw.setAttribute('aria-pressed', String(!showPreview));
    formatted.setAttribute('aria-pressed', String(showPreview));
  }
  raw.addEventListener('click', () => select(false));
  formatted.addEventListener('click', () => select(true));
  return (next, highlighter) => {
    if (documentSource?.sourceURL !== next?.sourceURL) images.checked = false;
    documentSource = next;
    prism = highlighter;
    preview?.remove();
    preview = null;
    previewImages = [];
    modes.hidden = !next;
    if (next) select(showingPreview);
    else {
      showingPreview = false;
      pre.hidden = false;
      imageLabel.hidden = true;
    }
  };
}
