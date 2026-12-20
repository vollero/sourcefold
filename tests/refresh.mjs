import assert from 'node:assert/strict';

export async function verifyRefresh(page, origin, id, sources) {
  const file = '/refresh.md';
  const url = origin + file + '?rev=live';
  const initial = '# Original\n';
  const updated = '# Updated\n\n```py\nprint("café")\n```\n\n~~~\n  a < b\n~~~\n\n    indented\n';
  const refresh = page.getByRole('button', { name: 'Refresh', exact: true });
  const watch = page.getByLabel('Auto-refresh');
  const article = page.getByRole('article');
  for (const address of [url, 'chrome-extension://' + id + '/open.html#' + url + '&from=toolbar']) {
    sources[file] = ['text/markdown', initial];
    await page.goto(address);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await article.getByRole('heading', { name: 'Original' }).waitFor();
    await page.getByLabel('Wrap lines').check();
    await page.getByLabel('Font size').selectOption('18px');
    await page.evaluate(() => { window.stillInViewer = true; });
    assert.equal(await watch.isChecked(), false);
    sources[file][1] = updated;
    await refresh.click();
    await article.getByRole('heading', { name: 'Updated' }).waitFor();
    assert.equal(await page.evaluate(() => window.stillInViewer), true);
    assert.equal(await page.getByLabel('Wrap lines').isChecked(), true);
    assert.equal(await page.getByLabel('Font size').inputValue(), '18px');
    const blocks = article.locator('.markdown-block');
    assert.equal(await blocks.count(), 3);
    assert.equal(await blocks.first().locator('.token').count() > 0, true);
    for (const [i, expected] of ['print("café")\n', '  a < b\n', 'indented\n'].entries()) {
      await blocks.nth(i).getByRole('button', { name: 'Copy block' }).click();
      await blocks.nth(i).getByRole('button', { name: 'Copied' }).waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected);
    }
    await page.getByRole('button', { name: 'Copy code' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), updated);
    // A login page or server error must leave the last successful reading available.
    sources[file] = ['text/html', '<h1>Sign in</h1>'];
    await refresh.click();
    await page.getByText('Could not refresh.', { exact: false }).waitFor();
    assert.equal(await article.getByRole('heading', { name: 'Updated' }).isVisible(), true);
  }
  sources[file] = ['text/markdown', '# Watching\n'];
  await page.bringToFront();
  await watch.check();
  await article.getByRole('heading', { name: 'Watching' }).waitFor({ timeout: 15_000 });
  await watch.uncheck();
}

export async function verifyPickedRefresh(page, id) {
  await page.goto('chrome-extension://' + id + '/open.html');
  // Use a real writable test file and FileSystemFileHandle behind the native chooser.
  await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('picked.cc', { create: true });
    window.writePicked = async text => {
      const writer = await handle.createWritable();
      await writer.write(text);
      await writer.close();
    };
    await window.writePicked('int before;\n');
    window.showOpenFilePicker = async () => [handle];
  });
  await page.getByRole('button', { name: 'Open file', exact: true }).click();
  await page.getByRole('heading', { name: 'picked.cc' }).waitFor();
  await page.evaluate(() => window.writePicked('int after;\n'));
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.getByText('Source updated.').waitFor();
  assert.equal(await page.locator('.source code').textContent(), 'int after;\n');
  assert.equal(await page.getByLabel('Auto-refresh').isVisible(), true);
}
