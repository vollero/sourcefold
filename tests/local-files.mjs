import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function verifyLocalFiles(context, id) {
  const dir = await mkdtemp(path.join(tmpdir(), 'sourcefold-local-'));
  const name = 'café #1.YAML';
  const yaml = 'title: café\nenabled: true\n';
  const url = pathToFileURL(path.join(dir, name)).href;
  const viewer = 'chrome-extension://' + id + '/local.html#';
  const manager = await context.newPage();
  const page = await context.newPage();
  const downloads = [];
  page.on('download', item => downloads.push(item.suggestedFilename()));
  page.setDefaultTimeout(10_000);
  async function setAccess(allowed) {
    await manager.evaluate(async ({ id, allowed }) => {
      await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, fileAccess: allowed });
    }, { id, allowed });
    await manager.waitForFunction(async ({ id, allowed }) => {
      const ext = await chrome.developerPrivate.getExtensionInfo(id);
      return ext.state === 'ENABLED' && ext.fileAccess.isActive === allowed;
    }, { id, allowed });
  }
  try {
    await writeFile(path.join(dir, name), yaml);
    await writeFile(path.join(dir, 'index.html'), '<a download href="' + url + '">Open YAML</a>');
    await manager.goto('chrome://extensions');
    await setAccess(true);
    // Cold extension startup can finish registering its persistent rules after the settings change.
    await page.goto('chrome-extension://' + id + '/manifest.json');
    await page.waitForFunction(async () => (await chrome.declarativeNetRequest.getDynamicRules()).length > 0);
    await page.goto(url);
    await page.getByRole('heading', { name }).waitFor();
    assert.equal(page.url(), viewer + url);
    assert.equal(await page.locator('code').textContent(), yaml);
    assert.ok(await page.locator('.token').count() > 0);
    await page.getByRole('button', { name: 'Copy code' }).click();
    await page.getByRole('button', { name: 'Copied' }).waitFor();

    await page.goto(pathToFileURL(path.join(dir, 'index.html')).href);
    await page.getByRole('link', { name: 'Open YAML' }).click();
    await page.getByRole('heading', { name }).waitFor();
    assert.deepEqual(downloads, []);

    const missing = pathToFileURL(path.join(dir, 'missing.yml')).href;
    await page.goto(missing);
    await page.getByText('Could not read missing.yml.', { exact: false }).waitFor();

    await page.goto('about:blank');
    await setAccess(false);
    await page.goto(viewer + url);
    await page.getByText('Enable “Allow access to file URLs”', { exact: false }).waitFor();
    assert.equal(await page.locator('code').count(), 0);
    await page.goto('about:blank');
    try {
      await page.goto(url);
    } catch (error) {
      // Chrome can download an unhandled YAML file depending on the OS MIME database.
      if (!/Download is starting|ERR_ABORTED/.test(error.message)) throw error;
    }
    assert.ok(!page.url().startsWith(viewer));
    assert.equal(await page.locator('#sourcefold-viewer').count(), 0);
    console.log('Passed local YAML navigation, file links, copy, missing-file and access-toggle checks.');
  } catch (error) {
    console.error('Local fixture page:', page.url(), (await page.content()).slice(0, 1000));
    throw error;
  } finally {
    await page.close();
    await manager.close();
    await rm(dir, { recursive: true, force: true });
  }
}
