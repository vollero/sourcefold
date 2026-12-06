import assert from 'node:assert/strict';

export const readingSample = 'value = """' + 'x'.repeat(300) + '\nsecond line\n\nend"""\n\t# café\n';

export async function verifyReadingControls(page, url) {
  await page.goto(url);
  const wrap = page.getByRole('checkbox', { name: 'Wrap lines' });
  const font = page.getByLabel('Font size');
  const zoom = page.getByLabel('Viewer zoom');
  const panel = page.locator('.panel');
  const code = page.locator('code');
  const first = page.locator('[data-line="1"]');
  const second = page.locator('[data-line="2"]');
  const top = locator => locator.evaluate(node => node.getBoundingClientRect().top);
  const overflows = () => panel.evaluate(node => node.scrollWidth > node.clientWidth + 1);
  const size = () => code.evaluate(node => getComputedStyle(node).fontSize);
  async function selectedSnapshot() {
    await page.getByRole('button', { name: 'Snapshot' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('From line').fill('2');
    await dialog.getByLabel('To line').fill('5');
    const image = await dialog.getByRole('img').evaluate(node => node.toDataURL());
    await dialog.getByRole('button', { name: 'Close' }).click();
    return image;
  }

  assert.equal(await wrap.isChecked(), false);
  assert.equal(await zoom.inputValue(), '100%');
  assert.equal(await font.inputValue(), 'Auto');
  assert.equal(await overflows(), true);
  const row = await top(second) - await top(first);
  const snapshot = await selectedSnapshot();
  await wrap.check();
  assert.equal(await overflows(), false);
  assert.ok(await top(second) - await top(first) > 2 * row);
  assert.equal(await selectedSnapshot(), snapshot);
  assert.equal(await page.locator('.line-number').count(), 5);

  // Compare the gutter positions with glyphs in the actual multiline token.
  const positions = await code.evaluate(node => {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    const offsets = [];
    for (const [line, phrase] of [[1, 'value'], [2, 'second'], [4, 'end'], [5, '#']]) {
      let text;
      while ((text = walker.nextNode()) && !text.data.includes(phrase)) {}
      const range = document.createRange();
      const start = text.data.indexOf(phrase);
      range.setStart(text, start);
      range.setEnd(text, start + 1);
      const marker = node.querySelector('[data-line="' + line + '"]');
      offsets.push(range.getBoundingClientRect().top - marker.getBoundingClientRect().top);
    }
    return offsets;
  });
  assert.ok(positions.every(offset => offset >= -1 && offset < row / 2), JSON.stringify(positions));
  assert.ok(Math.abs((await top(page.locator('[data-line="3"]')) - await top(second)) - row) < 1);
  assert.equal(await code.textContent(), readingSample);
  await page.getByRole('button', { name: 'Copy code' }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), readingSample);

  const button = page.getByRole('button', { name: 'Snapshot' });
  const initialHeight = (await button.boundingBox()).height;
  await font.selectOption('24px');
  assert.equal(await size(), '24px');
  assert.equal((await button.boundingBox()).height, initialHeight);
  await page.setViewportSize({ width: 390, height: 720 });
  await zoom.selectOption('200%');
  assert.ok(Math.abs((await button.boundingBox()).height - 2 * initialHeight) < 1);
  assert.equal(await size(), '24px');
  assert.equal(await overflows(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await wrap.uncheck();
  assert.equal(await overflows(), true);
  await zoom.selectOption('100%');
  await font.selectOption('Auto');
  assert.equal(await size(), '13px');
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.equal(await size(), '14px');
}
