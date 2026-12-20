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
  page.on('framenavigated', frame => console.log('Local navigation:', frame.url()));
  async function setAccess(allowed) {
    const info = await manager.evaluate(id => chrome.developerPrivate.getExtensionInfo(id), id);
    if (info.fileAccess.isActive === allowed) return;
    // Changing file access reloads the extension. The preference can change before the reload finishes.
    await manager.evaluate(async ({ id, allowed }) => {
      const api = chrome.developerPrivate;
      window.sourcefoldReloaded = false;
      const onReload = event => {
        if (event.item_id === id && event.event_type === 'LOADED') {
          api.onItemStateChanged.removeListener(onReload);
          window.sourcefoldReloaded = true;
        }
      };
      api.onItemStateChanged.addListener(onReload);
      await api.updateExtensionConfiguration({ extensionId: id, fileAccess: allowed });
    }, { id, allowed });
    await manager.waitForFunction(() => window.sourcefoldReloaded, undefined, { timeout: 10_000 });
  }
  try {
    await writeFile(path.join(dir, name), yaml);
    await writeFile(path.join(dir, 'index.html'), '<a download href="' + url + '">Open YAML</a>');
    await manager.goto('chrome://extensions');
    // Command-line unpacked installs initially work without developer mode. A settings reload needs it.
    await manager.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    await setAccess(true);
    // Cold extension startup can finish registering its persistent rules after the settings change.
    await page.goto('chrome-extension://' + id + '/manifest.json');
    await page.waitForFunction(async () => (await chrome.declarativeNetRequest.getDynamicRules()).length > 0);
    await page.goto(url);
    await page.getByRole('heading', { name }).waitFor();
    assert.equal(page.url(), viewer + url);
    assert.equal(await page.locator('code').textContent(), yaml);
    assert.ok(await page.locator('.token').count() > 0);
    await page.getByRole('checkbox', { name: 'Wrap lines' }).check();
    await page.getByLabel('Font size').selectOption('18px');
    await page.getByLabel('Viewer zoom').selectOption('125%');
    assert.equal(await page.locator('code').textContent(), yaml);
    await page.getByRole('button', { name: 'Copy code' }).click();
    await page.getByRole('button', { name: 'Copied' }).waitFor();
    await writeFile(path.join(dir, name), 'title: changed on disk\n');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.getByText('Source updated.').waitFor();
    assert.equal(await page.locator('code').textContent(), 'title: changed on disk\n');
    assert.equal(await page.getByLabel('Viewer zoom').inputValue(), '125%');

    await page.goto(pathToFileURL(path.join(dir, 'index.html')).href);
    await page.getByRole('link', { name: 'Open YAML' }).click();
    await page.getByRole('heading', { name }).waitFor();
    assert.deepEqual(downloads, []);

    await page.emulateMedia({ colorScheme: 'dark' });
    await page.getByRole('button', { name: 'Snapshot' }).click();
    const snapshot = page.getByRole('dialog', { name: 'PNG snapshot' });
    const ink = await snapshot.locator('canvas').evaluate(canvas => {
      const ctx = canvas.getContext('2d');
      return [...ctx.getImageData(0, 0, 1, 1).data];
    });
    assert.deepEqual(ink, [32, 47, 39, 255]);
    const saving = page.waitForEvent('download');
    await snapshot.getByRole('button', { name: 'Save PNG' }).click();
    const image = await saving;
    assert.equal(image.suggestedFilename(), name + '.png');
    assert.equal(await image.failure(), null);

    const markdown = new URL('fixtures/guide.markdown', import.meta.url);
    await page.goto(markdown.href);
    await page.getByRole('heading', { name: 'guide.markdown' }).waitFor();
    assert.equal(page.url(), viewer + markdown.href);
    assert.equal(await page.locator('code .token.title').textContent(), '# Guide');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const article = page.getByRole('article', { name: 'Markdown preview' });
    await article.getByRole('heading', { name: 'Guide' }).waitFor();
    assert.equal(await article.getByRole('link', { name: 'notes' }).getAttribute('href'), new URL('notes.md', markdown).href);
    assert.equal(await article.locator('img').getAttribute('data-src'), new URL('diagram.png', markdown).href);

    const configPath = path.join(dir, 'build.tfvars');
    await writeFile(configPath, 'project = "demo"\n');
    await page.goto(pathToFileURL(configPath).href);
    await page.getByRole('heading', { name: 'build.tfvars' }).waitFor();
    assert.equal(await page.locator('.language').textContent(), 'HCL');

    const romPath = path.join(dir, 'chip.ROM');
    await writeFile(romPath, Buffer.from([0, 255, 13, 10]));
    const rom = pathToFileURL(romPath).href;
    const hexURL = 'chrome-extension://' + id + '/hex.html#' + rom;
    await page.goto(hexURL);
    await page.getByRole('heading', { name: 'chip.ROM' }).waitFor();
    assert.equal(await page.locator('tbody tr td').nth(1).textContent(), '00 FF 0D 0A');

    const missing = pathToFileURL(path.join(dir, 'missing.yml')).href;
    await page.goto(missing);
    await page.getByText('Could not read missing.yml.', { exact: false }).waitFor();

    await page.goto('about:blank');
    await setAccess(false);
    await page.goto(hexURL);
    await page.getByText('Enable “Allow access to file URLs”', { exact: false }).waitFor();
    assert.equal(await page.locator('tbody tr').count(), 0);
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
    console.error('Local fixture page:', page.url(), error.message);
    console.error('File access diagnostics:', await manager.evaluate(async id => {
      const ext = await chrome.developerPrivate.getExtensionInfo(id);
      return { state: ext.state, access: ext.fileAccess, disabled: ext.disableReasons };
    }, id));
    throw error;
  } finally {
    await page.close();
    await manager.close();
    await rm(dir, { recursive: true, force: true });
  }
}
