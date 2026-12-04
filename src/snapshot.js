// Use the viewer's text nodes and their computed styles so the PNG follows the
// current theme and preserves Prism's nested token colors without parsing again.
function drawCodeSnapshot(code, source, name, first, last) {
  const maxSide = 8192;
  const maxPixels = 16 * 1024 * 1024;
  const tooLarge = 'This range is too large for a PNG. Choose fewer lines.';
  const canvas = element('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Chrome could not create the snapshot canvas.');
  const style = getComputedStyle(code);
  const font = style.fontSize + ' ' + style.fontFamily;
  const lineHeight = Math.ceil(parseFloat(style.lineHeight));
  const pad = 20;
  const header = 52;
  const height = header + pad * 2 + (last - first + 1) * lineHeight;
  if (height > maxSide) throw new Error(tooLarge);

  // Find the requested slice even when the viewer uses a single large plain-text node.
  let start = 0;
  for (let line = 1; line < first; line++) start = source.indexOf('\n', start) + 1;
  let end = start;
  for (let line = first; line <= last; line++) {
    const next = source.indexOf('\n', end);
    end = next < 0 ? source.length : next + 1;
  }
  if (end - start > 240_000) throw new Error(tooLarge);

  ctx.font = font;
  const space = ctx.measureText(' ').width;
  const tab = space * (parseFloat(style.tabSize) || 4);
  const gutter = Math.ceil(ctx.measureText(String(last)).width + pad * 2);
  const runs = [];
  let x = 0;
  let line = 0;
  let widest = 0;
  let offset = 0;
  const nodes = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  while (offset < end && nodes.nextNode()) {
    const node = nodes.currentNode;
    const base = offset;
    offset += node.length;
    if (offset <= start) continue;
    const text = node.substringData(Math.max(0, start - base), Math.min(end, offset) - Math.max(start, base));
    const token = getComputedStyle(node.parentElement);
    const tokenFont = token.fontStyle + ' ' + token.fontWeight + ' ' + font;
    ctx.font = tokenFont;
    for (const part of text.split(/([\n\t])/)) {
      if (part === '\n') { x = 0; line++; }
      else if (part === '\t') x = (Math.floor(x / tab + 0.00001) + 1) * tab;
      else if (part) {
        runs.push({ text: part, x, line, font: tokenFont, color: token.color });
        x += ctx.measureText(part).width;
      }
      widest = Math.max(widest, x);
    }
  }
  const titleFont = '600 16px system-ui, sans-serif';
  ctx.font = titleFont;
  const width = Math.ceil(Math.max(280, ctx.measureText(name).width + pad * 2, gutter + pad * 2 + widest));
  if (width > maxSide) throw new Error('This range is too wide for a PNG. Choose a range with shorter lines.');
  if (width * height > maxPixels) throw new Error(tooLarge);
  const scale = Math.min(2, maxSide / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
  canvas.width = Math.floor(width * scale);
  canvas.height = Math.floor(height * scale);
  ctx.scale(scale, scale);
  const color = key => style.getPropertyValue('--' + key).trim();
  ctx.fillStyle = color('surface');
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = color('rail');
  ctx.fillRect(0, 0, width, header);
  ctx.fillRect(0, header, gutter, height - header);
  ctx.fillStyle = color('line');
  ctx.fillRect(0, header - 1, width, 1);
  ctx.fillRect(gutter - 1, header, 1, height - header);
  ctx.fillStyle = color('ink');
  ctx.font = titleFont;
  ctx.textBaseline = 'middle';
  ctx.fillText(name, pad, header / 2);
  const y = header + pad + lineHeight / 2;
  ctx.fillStyle = color('number');
  ctx.font = font;
  ctx.textAlign = 'right';
  for (let i = first; source && i <= last; i++) ctx.fillText(String(i), gutter - pad, y + (i - first) * lineHeight);
  ctx.textAlign = 'left';
  for (const run of runs) {
    ctx.fillStyle = run.color;
    ctx.font = run.font;
    ctx.fillText(run.text, gutter + pad + run.x, y + run.line * lineHeight);
  }
  canvas.setAttribute('aria-label', name + ', lines ' + first + ' to ' + last);
  canvas.setAttribute('role', 'img');
  return canvas;
}

function openSnapshot(root, code, source, name, lines, opaqueOrigin) {
  const dialog = element('dialog', 'snapshot');
  dialog.setAttribute('aria-labelledby', 'snapshot-title');
  const title = element('h2', '', 'PNG snapshot');
  title.id = 'snapshot-title';
  const controls = element('div', 'snapshot-controls');
  const total = Math.max(1, lines);
  function lineInput(label, value) {
    const field = element('label', '', label);
    const input = element('input');
    input.type = 'number';
    input.min = 1;
    input.max = total;
    input.value = value;
    field.append(input);
    controls.append(field);
    return input;
  }
  const first = lineInput('From line', 1);
  const last = lineInput('To line', total > 200 ? 40 : total);
  const preview = element('div', 'snapshot-preview');
  const status = element('p', 'snapshot-status');
  status.setAttribute('role', 'status');
  const actions = element('div', 'actions');
  const close = element('button', 'secondary', 'Close');
  const save = button('Save PNG', 'save', 'primary');
  actions.append(close);
  if (!opaqueOrigin) actions.append(save);
  dialog.append(title, controls, preview, status, actions);
  root.append(dialog);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  close.addEventListener('click', () => dialog.close());

  let canvas;
  function refresh() {
    canvas = null;
    preview.replaceChildren();
    save.disabled = true;
    const from = first.valueAsNumber;
    const to = last.valueAsNumber;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to > total || from > to) {
      status.textContent = 'Choose a line range between 1 and ' + total + '.';
      return;
    }
    try {
      canvas = drawCodeSnapshot(code, source, name, from, to);
      preview.append(canvas);
      save.disabled = false;
      status.textContent = opaqueOrigin ? 'Right-click the preview and choose “Save image as…” to save the PNG.' : '';
    } catch (error) {
      status.textContent = error.message;
    }
  }
  controls.addEventListener('input', refresh);
  save.addEventListener('click', () => {
    if (!canvas) return;
    const filename = name + (first.valueAsNumber === 1 && last.valueAsNumber === total
      ? '' : '-L' + first.value + '-L' + last.value) + '.png';
    canvas.toBlob(blob => {
      if (!blob) {
        status.textContent = 'Chrome could not encode this image. Try a smaller line range.';
        return;
      }
      downloadBlob(blob, filename);
      if (dialog.open) dialog.close();
    }, 'image/png');
  });
  refresh();
  dialog.showModal();
}
