import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const binarySample = Buffer.from(Array.from({ length: 531 }, (_, i) => i % 256));

export async function verifyHex(page, origin, id) {
  await page.context().addCookies([{ name: 'test_session', value: 'sample', url: origin }]);
  await page.goto(origin);
  const normalDownload = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Firmware' }).click();
  const firmware = await normalDownload;
  assert.equal(firmware.suggestedFilename(), 'firmware.BIN');
  assert.deepEqual(await readFile(await firmware.path()), binarySample);
  assert.equal(page.url(), origin + '/');
  const viewer = 'chrome-extension://' + id + '/hex.html';
  await page.goto(viewer + '#' + origin + '/firmware.BIN?rev=1');
  await page.getByRole('heading', { name: 'firmware.BIN' }).waitFor();
  const rows = page.locator('tbody tr');
  await rows.first().waitFor();
  assert.equal(await rows.count(), 32);
  assert.equal(await rows.nth(2).locator('td').last().textContent(), ' !"#$%&\'()*+,-./');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await rows.first().waitFor();
  assert.equal(await rows.first().locator('td').first().textContent(), '00000200');
  assert.equal(await rows.last().locator('td').nth(1).textContent(), '10 11 12');
  assert.equal(await page.getByRole('button', { name: 'Next', exact: true }).isDisabled(), true);
  await page.getByLabel('Byte offset').fill('0xF0');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await rows.first().waitFor();
  assert.equal(await rows.first().locator('td').nth(1).textContent(), 'F0 F1 F2 F3 F4 F5 F6 F7  F8 F9 FA FB FC FD FE FF');
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save binary' }).click();
  const download = await saving;
  assert.equal(download.suggestedFilename(), 'firmware.BIN');
  assert.deepEqual(await readFile(await download.path()), binarySample);
  await page.goto(viewer + '#' + origin + '/module.wasm');
  await page.getByRole('heading', { name: 'module.wasm' }).waitFor();
  assert.equal(await rows.first().locator('td').nth(1).textContent(), '00 61 73 6D 01 00 00 00');
  await page.goto(origin + '/repo/firmware.rom');
  await page.getByRole('heading', { name: 'Firmware repository' }).waitFor();
  await page.goto(viewer + '#' + origin + '/not-present.zip');
  await page.getByText('The server returned HTTP 404.', { exact: false }).waitFor();
  const picker = 'chrome-extension://' + id + '/open.html';
  await page.goto(picker);
  await page.evaluate(() => { window.showOpenFilePicker = undefined; });
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open file', exact: true }).click();
  await (await choosing).setFiles({ name: 'custom.xyz', mimeType: 'application/octet-stream',
    buffer: Buffer.from([0, 60, 127, 128, 255]) });
  assert.equal(await page.getByRole('region', { name: 'File bytes' }).count(), 0);
  await page.getByRole('button', { name: 'View as hex', exact: true }).click();
  await page.getByRole('heading', { name: 'custom.xyz' }).waitFor();
  assert.equal(await rows.first().locator('td').last().textContent(), '.<...');
  await page.getByRole('button', { name: 'Copy page hex' }).click();
  await page.getByText('Page bytes copied as hex.').waitFor();
  const explicit = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open file as hex' }).click();
  await (await explicit).setFiles({ name: 'empty', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) });
  await page.getByText('This file is empty.').waitFor();
  assert.equal(await rows.count(), 0);

  await page.locator('#picker').setInputFiles({ name: 'résumé #1.YAML', mimeType: 'application/octet-stream', buffer: Buffer.from('enabled: true\n') });
  await page.getByRole('heading', { name: 'résumé #1.YAML' }).waitFor();
  assert.equal(await page.locator('.source code .token.key').textContent(), 'enabled');
  assert.equal(await page.locator('.source code').textContent(), 'enabled: true\n');
  await page.getByRole('button', { name: 'Snapshot' }).click();
  await page.getByRole('dialog').getByRole('img').waitFor();

  await page.goto(picker);
  await page.locator('#picker').setInputFiles({ name: 'README.md', mimeType: 'text/plain',
    buffer: Buffer.from('# Guide\n\n[Top](#guide) [Web](https://example.org/) [Notes](notes.md)\n') });
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const article = page.getByRole('article');
  await article.getByRole('heading', { name: 'Guide' }).waitFor();
  assert.equal(await article.getByRole('link', { name: 'Web' }).getAttribute('href'), 'https://example.org/');
  await article.getByRole('link', { name: 'Top' }).click();
  assert.equal(await article.getByRole('link', { name: 'Notes' }).count(), 0);
  await page.getByRole('button', { name: 'Source', exact: true }).click();

  await page.goto(picker);
  await page.locator('#picker').setInputFiles({ name: 'NOTES', mimeType: '', buffer: Buffer.from('café\n') });
  assert.equal(await page.locator('.source code').textContent(), 'café\n');
  assert.equal(await page.getByLabel('Auto-refresh').count(), 0);
  const reselect = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await (await reselect).setFiles({ name: 'NOTES', mimeType: '', buffer: Buffer.from('new text\n') });
  await page.getByText('Source updated.').waitFor();
  assert.equal(await page.locator('.source code').textContent(), 'new text\n');
}
