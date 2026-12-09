import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export const binarySample = Buffer.from(Array.from({ length: 531 }, (_, i) => i % 256));

export async function verifyHex(page, origin, id) {
  await page.context().addCookies([{ name: 'test_session', value: 'sample', url: origin }]);
  await page.goto(origin);
  await page.getByRole('link', { name: 'Firmware' }).click();
  await page.getByRole('heading', { name: 'firmware.BIN' }).waitFor();
  const viewer = 'chrome-extension://' + id + '/hex.html';
  assert.equal(page.url(), viewer + '#' + origin + '/firmware.BIN?rev=1');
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
  await page.goto(origin + '/module.wasm');
  await page.getByRole('heading', { name: 'module.wasm' }).waitFor();
  assert.equal(await rows.first().locator('td').nth(1).textContent(), '00 61 73 6D 01 00 00 00');
  await page.goto(origin + '/repo/firmware.rom');
  await page.getByRole('heading', { name: 'Firmware repository' }).waitFor();
  await page.goto(viewer + '#' + origin + '/not-present.zip');
  await page.getByText('The server returned HTTP 404.', { exact: false }).waitFor();
  await page.goto(viewer);
  await page.locator('input[type=file]').setInputFiles({ name: 'custom.xyz', mimeType: 'application/octet-stream',
    buffer: Buffer.from([0, 60, 127, 128, 255]) });
  await page.getByRole('heading', { name: 'custom.xyz' }).waitFor();
  assert.equal(await rows.first().locator('td').last().textContent(), '.<...');
  await page.getByRole('button', { name: 'Copy page hex' }).click();
  await page.getByText('Page bytes copied as hex.').waitFor();
  await page.locator('input[type=file]').setInputFiles({ name: 'empty', mimeType: 'application/octet-stream', buffer: Buffer.alloc(0) });
  await page.getByText('This file is empty.').waitFor();
  assert.equal(await rows.count(), 0);
}
