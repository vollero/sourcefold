import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { verifyLocalFiles } from './local-files.mjs';
import { readingSample, verifyReadingControls } from './reading-controls.mjs';
import { verifyHex, binarySample } from './hex.mjs';
import { verifyRefresh, verifyPickedRefresh } from './refresh.mjs';

const sample = await readFile(new URL('fixtures/word_count.py', import.meta.url), 'utf8');
const markdown = await readFile(new URL('fixtures/guide.markdown', import.meta.url), 'utf8');
const sources = {
  '/word_count.py': ['text/x-python', sample],
  '/wrap.py': ['text/plain; charset=utf-8', readingSample],
  '/file.CPP': ['application/octet-stream', '#include <string>\nint main() { return 0; }\n'],
  '/hello.cc': ['text/x-c++src', 'int main() { return 42; }\n'],
  '/settings.yaml': ['text/plain; charset=utf-8', 'title: "café <example>"\nenabled: true\n'],
  '/schema.YML': ['application/vnd.example+yaml; charset=utf-8', 'enabled: true\n'],
  '/untyped.yaml': [null, 'title: Untyped\n'],
  '/api.RAML': ['application/raml+yaml', 'title: Example API\n'],
  '/syntax.sublime-syntax': ['application/octet-stream', 'name: Example\n'],
  '/app.ini': ['text/plain', '[main]\nmode=debug\n'],
  '/app.properties': ['text/plain', 'app.name=Sourcefold\n'],
  '/main.tf': ['application/hcl', 'variable "project" {}\n'],
  '/schema.proto': ['application/octet-stream', 'message Test {}\n'],
  '/firmware.BIN': ['application/octet-stream', binarySample],
  '/module.wasm': ['application/wasm', Buffer.from([0, 97, 115, 109, 1, 0, 0, 0])],
  '/repo/firmware.rom': ['text/html', '<h1>Firmware repository</h1>'],
  '/README.MD': ['text/markdown; charset=utf-8', markdown],
  '/diagram.png': ['image/png', await readFile(new URL('../icons/16.png', import.meta.url))],
  '/repo/README.md': ['text/html', '<h1>Repository Markdown page</h1>'],
  '/unsafe.c': ['text/plain', '/* <img src=x onerror=alert(1)> */\nint x = 1;\n'],
  '/latin.c': ['text/plain; charset=iso-8859-1', Buffer.from('/* café */\n', 'latin1')],
  '/large.py': ['text/plain', '# many lines\n'.repeat(13_000)],
  '/page.py': ['text/html', '<h1>Repository page</h1>'],
  '/blank.py': ['text/plain', ''],
  '/app.js': ['text/javascript', 'window.fixtureLoaded = true;'],
  '/archive.zip': ['application/zip', 'fixture archive'],
};
const requests = new Map();
let imageReferrer;
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  requests.set(url.pathname, (requests.get(url.pathname) || 0) + 1);
  if (url.pathname === '/export' || url.pathname === '/files/download') {
    if (url.search !== '?key=a%2Bb' || req.headers.cookie || req.headers.referer) {
      res.writeHead(403);
      return res.end();
    }
    if (url.pathname === '/export') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
      return res.end('int main() { return 0; }\n');
    }
    res.writeHead(200, { 'Content-Type': 'text/markdown', 'Content-Disposition': "attachment; filename*=UTF-8''my%20guide.md" });
    return res.end('# Guide\n\n[Next](notes.md)\n');
  }
  if (url.pathname === '/manual') {
    res.writeHead(302, { Location: '/files/download?key=a%2Bb' });
    return res.end();
  }
  if (url.pathname === '/firmware.BIN' && (url.search !== '?rev=1' ||
      (req.headers['sec-fetch-mode'] !== 'navigate' && (req.headers.cookie || req.headers.referer)))) {
    res.writeHead(403);
    return res.end();
  }
  if (url.pathname === '/diagram.png') imageReferrer = req.headers.referer || '';
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<a download href="/file.CPP?sig=ok">C++ attachment</a><a download href="/README.MD?raw=1">Markdown attachment</a><a download="main.cc" href="/export?key=a%2Bb">Export C++</a><a download href="/firmware.BIN?rev=1">Firmware</a><a href="/archive.zip">Archive</a><script src="/app.js"></script>');
  }
  const fixture = sources[url.pathname];
  if (!fixture) { res.writeHead(404); return res.end(); }
  const headers = { 'Cache-Control': url.pathname === '/refresh.md' ? 'private, max-age=3600' : 'no-store' };
  if (fixture[0]) headers['Content-Type'] = fixture[0];
  if (['/word_count.py', '/file.CPP', '/hello.cc', '/README.MD', '/schema.YML', '/untyped.yaml', '/firmware.BIN', '/archive.zip'].includes(url.pathname)) {
    headers['Content-Disposition'] = 'attachment; filename="' + url.pathname.slice(1) + '"';
  }
  if (url.pathname === '/settings.yaml') {
    headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  }
  res.writeHead(200, headers);
  res.end(fixture[1]);
});
const profile = await mkdtemp(path.join(tmpdir(), 'sourcefold-browser-'));
let context;
let page;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const extension = path.resolve('dist/extension');
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', executablePath: process.env.CHROMIUM_PATH,
    ignoreDefaultArgs: ['--disable-extensions'],
    headless: true, viewport: { width: 1280, height: 800 }, colorScheme: 'light',
    args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
  });
  const management = await context.newPage();
  await management.goto('chrome://extensions');
  const id = await management.evaluate(async () =>
    (await chrome.developerPrivate.getExtensionsInfo({})).find(item => item.name === 'Sourcefold').id);
  await management.goto('chrome-extension://' + id + '/manifest.json');
  await management.waitForFunction(async () => (await chrome.declarativeNetRequest.getDynamicRules()).some(
    rule => rule.action.redirect?.regexSubstitution?.includes('local.html')));
  const ruleChecks = await management.evaluate(async () => {
    const rules = await (await fetch(chrome.runtime.getURL('rules.json'))).json();
    const dnr = chrome.declarativeNetRequest;
    const patterns = [...new Set(rules.map(rule => rule.condition.regexFilter))];
    const supported = await Promise.all(patterns.map(regex => dnr.isRegexSupported({ regex, isCaseSensitive: false })));
    return { enabled: await dnr.getEnabledRulesets(), rejected: patterns.filter((_, i) => !supported[i].isSupported) };
  });
  assert.deepEqual(ruleChecks, { enabled: ['source_files'], rejected: [] });
  await management.close();
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('download', item => console.log('Browser download:', item.suggestedFilename()));
  page.on('response', response => {
    if (response.request().isNavigationRequest()) {
      console.log('Navigation:', response.url(), response.headers()['content-type']);
    }
  });
  page.setDefaultTimeout(10_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'chrome-extension://' + id });
  await page.goto(origin + '/settings.yaml');
  await page.getByRole('heading', { name: 'settings.yaml' }).waitFor();
  await page.getByRole('button', { name: 'Copy code' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  await page.getByRole('button', { name: 'Snapshot' }).click();
  const rawSnapshot = page.getByRole('dialog', { name: 'PNG snapshot' });
  await rawSnapshot.getByRole('img').waitFor();
  await rawSnapshot.getByText('Right-click the preview', { exact: false }).waitFor();
  assert.equal(await rawSnapshot.getByRole('button', { name: 'Save PNG' }).count(), 0);
  await rawSnapshot.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Save options' }).click();
  assert.equal(await page.getByRole('status').getByRole('link').getAttribute('href'), origin + '/settings.yaml');
  await page.goto(origin);
  assert.equal(await page.evaluate(() => window.fixtureLoaded), true);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sources['/settings.yaml'][1]);
  await page.getByText('C++ attachment').click();
  await page.getByRole('heading', { name: 'file.CPP' }).waitFor();
  assert.equal(await page.locator('code').textContent(), sources['/file.CPP'][1]);
  assert.ok(await page.locator('.token.keyword').count());
  assert.equal(requests.get('/file.CPP'), 1);
  assert.equal(await page.getByRole('button', { name: 'Preview', exact: true }).count(), 0);

  await page.goto(origin + '/hello.cc?rev=1');
  await page.getByRole('heading', { name: 'hello.cc' }).waitFor();
  assert.ok(await page.locator('code .token.keyword').count());
  assert.equal(requests.get('/hello.cc'), 1);

  for (const [filename, label, token] of [
    ['schema.YML', 'YAML', 'key'], ['untyped.yaml', 'YAML', 'key'], ['api.RAML', 'YAML', 'key'],
    ['syntax.sublime-syntax', 'YAML', 'key'], ['app.ini', 'INI', 'key'], ['app.properties', 'Properties', 'key'],
    ['main.tf', 'HCL', 'keyword'], ['schema.proto', 'Protocol Buffers', 'keyword'],
  ]) {
    await page.goto(origin + '/' + filename);
    await page.getByRole('heading', { name: filename }).waitFor();
    assert.equal(await page.locator('.language').textContent(), label);
    assert.ok(await page.locator('code .token.' + token).count(), filename);
    assert.equal(await page.locator('code').textContent(), sources['/' + filename][1]);
  }
  await verifyHex(page, origin, id);

  const chooser = 'chrome-extension://' + id + '/open.html';
  await page.goto(chooser);
  await page.getByLabel('File URL').fill('file:///etc/hosts');
  await page.getByRole('button', { name: 'Open URL' }).click();
  await page.getByText('Enter an HTTP or HTTPS', { exact: false }).waitFor();
  await page.getByLabel('File URL').fill(origin + '/manual');
  await page.getByRole('button', { name: 'Open URL' }).click();
  await page.getByRole('heading', { name: 'my guide.md' }).waitFor();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  assert.equal(await page.getByRole('link', { name: 'Next' }).getAttribute('href'), origin + '/files/notes.md');
  assert.equal(requests.get('/files/download'), 1);

  await page.goto(chooser + '#' + origin + '/repo/README.md');
  await page.getByText('This URL returned a web page.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Open original URL' }).getAttribute('href'), origin + '/repo/README.md');
  await page.goto(chooser + '#' + origin + '/module.wasm');
  await page.getByText('This resource is not a supported text file.', { exact: false }).waitFor();
  assert.equal(await page.getByRole('region', { name: 'File bytes' }).count(), 0);

  await page.goto(origin);
  const newTab = context.waitForEvent('page');
  await page.getByRole('link', { name: 'Export C++' }).click();
  const exported = await newTab;
  await exported.getByRole('heading', { name: 'main.cc' }).waitFor();
  assert.ok(await exported.locator('code .token.keyword').count());
  assert.equal(await exported.locator('code').textContent(), 'int main() { return 0; }\n');
  assert.equal(requests.get('/export'), 1);
  await exported.close();

  await page.goto(origin);
  await page.getByRole('link', { name: 'Markdown attachment' }).click();
  await page.getByRole('heading', { name: 'README.MD' }).waitFor();
  await page.getByText('Markdown', { exact: true }).waitFor();
  assert.equal(await page.locator('code .token.title').textContent(), '# Guide');
  assert.equal(await page.locator('code .token.code-block .token.keyword').first().textContent(), 'def');
  assert.equal(await page.locator('code img, code a').count(), 0);
  assert.equal(requests.get('/diagram.png'), undefined);
  await page.getByRole('checkbox', { name: 'Wrap lines' }).check();
  assert.equal(await page.locator('code').textContent(), markdown);
  const previewButton = page.getByRole('button', { name: 'Preview', exact: true });
  const sourceButton = page.getByRole('button', { name: 'Source', exact: true });
  assert.equal(await sourceButton.getAttribute('aria-pressed'), 'true');
  await previewButton.click();
  const article = page.getByRole('article', { name: 'Markdown preview' });
  await article.getByRole('heading', { name: 'Guide' }).waitFor();
  assert.equal(await article.locator('strong').textContent(), 'café');
  assert.equal(await article.getByRole('listitem').count(), 2);
  assert.equal(await article.getByRole('cell', { name: 'Reading' }).count(), 1);
  assert.equal(await article.locator('blockquote').textContent(), 'Read this first.');
  assert.equal(await article.locator('b').count(), 0);
  assert.equal(await article.locator('pre .token.keyword').first().textContent(), 'def');
  assert.equal(await article.getByRole('link', { name: 'notes' }).getAttribute('href'), origin + '/notes.md');
  assert.equal(await article.locator('img').getAttribute('src'), null);
  assert.equal(requests.get('/diagram.png'), undefined);
  const loadingImage = page.waitForResponse(origin + '/diagram.png');
  await page.getByLabel('Show images').check();
  await article.getByRole('img', { name: 'Diagram' }).scrollIntoViewIfNeeded();
  await loadingImage;
  assert.equal(imageReferrer, '');
  await page.getByLabel('Font size').selectOption('18px');
  assert.equal(await article.evaluate(el => getComputedStyle(el).fontSize), '18px');
  await page.getByRole('button', { name: 'Snapshot' }).click();
  await page.getByRole('dialog').getByRole('img').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Copy code' }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), markdown);
  await sourceButton.click();
  assert.equal(await article.isVisible(), false);
  assert.equal(await page.locator('.source code').textContent(), markdown);
  await previewButton.click();
  assert.equal(await article.isVisible(), true);
  assert.equal(requests.get('/README.MD'), 1);
  await page.goto(origin + '/repo/README.md');
  await page.getByRole('heading', { name: 'Repository Markdown page' }).waitFor();
  assert.equal(await page.locator('#sourcefold-viewer').count(), 0);

  await page.goto(origin + '/word_count.py');
  await page.getByRole('heading', { name: 'word_count.py' }).waitFor();
  assert.ok(await page.locator('.token.function').count());
  assert.equal(await page.locator('code').textContent(), sample);
  await mkdir('local/store', { recursive: true });
  await page.screenshot({ path: 'local/store/viewer-1280x800.png' });
  await page.getByRole('button', { name: 'Snapshot' }).click();
  const snapshot = page.getByRole('dialog', { name: 'PNG snapshot' });
  const canvas = snapshot.locator('canvas');
  const fullHeight = await canvas.evaluate(node => node.height);
  await snapshot.getByLabel('To line').fill('5');
  await snapshot.getByLabel('From line').fill('6');
  assert.equal(await snapshot.getByRole('button', { name: 'Save PNG' }).isDisabled(), true);
  await snapshot.getByLabel('From line').fill('3');
  assert.ok(await canvas.evaluate(node => node.height) < fullHeight);
  const expectedPixels = await canvas.evaluate(node => {
    const data = node.getContext('2d').getImageData(0, 0, node.width, node.height).data;
    const keyword = node.getRootNode().querySelector('code .token.keyword');
    const rgb = getComputedStyle(keyword).color.match(/\d+/g).map(Number);
    let highlighted = false;
    for (let i = 0; i < data.length; i += 4) {
      if (rgb.every((channel, j) => Math.abs(data[i + j] - channel) <= 2)) {
        highlighted = true;
        break;
      }
    }
    if (!highlighted) throw new Error('The rendered snapshot is missing its keyword color.');
    return crypto.subtle.digest('SHA-256', data).then(hash => [...new Uint8Array(hash)]);
  });
  const imageSaving = page.waitForEvent('download');
  await snapshot.getByRole('button', { name: 'Save PNG' }).click();
  const image = await imageSaving;
  assert.equal(image.suggestedFilename(), 'word_count.py-L3-L5.png');
  const bytes = await readFile(await image.path());
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  const actualPixels = await page.evaluate(async base64 => {
    const data = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
    const image = await createImageBitmap(new Blob([data], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', pixels))];
  }, bytes.toString('base64'));
  assert.deepEqual(actualPixels, expectedPixels);
  await page.getByRole('button', { name: 'Copy code' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sample);
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save text' }).click();
  const download = await saving;
  assert.equal(download.suggestedFilename(), 'word_count.py');
  assert.equal(await readFile(await download.path(), 'utf8'), sample);
  assert.equal(requests.get('/word_count.py'), 1);
  await verifyReadingControls(page, origin + '/wrap.py');
  await verifyRefresh(page, origin, id, sources);
  await verifyPickedRefresh(page, id);

  await page.goto(origin + '/settings.yaml');
  await page.getByRole('heading', { name: 'settings.yaml' }).waitFor();
  sources['/settings.yaml'][1] = 'updated: true\n';
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.getByText('Source updated.').waitFor();
  assert.equal(await page.locator('.source code').textContent(), sources['/settings.yaml'][1]);

  for (const filename of ['/settings.yaml', '/unsafe.c', '/latin.c', '/large.py', '/blank.py']) {
    await page.goto(origin + filename);
    await page.getByRole('heading', { name: filename.slice(1) }).waitFor();
    assert.equal(await page.locator('code').textContent(), sources[filename][1].toString('latin1'));
    if (filename === '/large.py') {
      await page.getByText('Plain text preview').waitFor();
      await page.getByRole('checkbox', { name: 'Wrap lines' }).check();
      assert.equal(await page.locator('.line-number').count(), 0);
      await page.getByRole('button', { name: 'Snapshot' }).click();
      assert.equal(await snapshot.getByLabel('To line').inputValue(), '40');
      await snapshot.getByLabel('To line').fill('13000');
      await snapshot.getByText('This range is too large', { exact: false }).waitFor();
      await snapshot.getByRole('button', { name: 'Close' }).click();
    }
    if (filename === '/unsafe.c') assert.equal(await page.locator('img').count(), 0);
  }
  await page.goto(origin + '/page.py');
  await page.getByRole('heading', { name: 'Repository page' }).waitFor();
  await page.goto(origin);
  const other = page.waitForEvent('download');
  await page.getByText('Archive').click();
  assert.equal((await other).suggestedFilename(), 'archive.zip');
  await verifyLocalFiles(context, id);
  assert.deepEqual(errors, []);
  console.log('Passed browser checks for attachments, navigation, copy, saving, encodings, HTML, and large files.');
} catch (error) {
  if (page) {
    console.error('Fixture page:', page.url(), (await page.content()).slice(0, 1000));
    const extensions = await context.newPage();
    await extensions.goto('chrome://extensions');
    console.error('Extension diagnostics:', await extensions.evaluate(async () => {
      const items = await chrome.developerPrivate.getExtensionsInfo({});
      return items.map(({ name, state, installWarnings, manifestErrors, runtimeErrors }) =>
        ({ name, state, installWarnings, manifestErrors, runtimeErrors }));
    }));
  }
  throw error;
} finally {
  await context?.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
