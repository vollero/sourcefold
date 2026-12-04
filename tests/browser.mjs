import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { verifyLocalFiles } from './local-files.mjs';

const sample = await readFile(new URL('fixtures/word_count.py', import.meta.url), 'utf8');
const sources = {
  '/word_count.py': ['text/x-python', sample],
  '/file.CPP': ['application/octet-stream', '#include <string>\nint main() { return 0; }\n'],
  '/settings.yaml': ['text/plain; charset=utf-8', 'title: "café <example>"\nenabled: true\n'],
  '/unsafe.c': ['text/plain', '/* <img src=x onerror=alert(1)> */\nint x = 1;\n'],
  '/latin.c': ['text/plain; charset=iso-8859-1', Buffer.from('/* café */\n', 'latin1')],
  '/large.py': ['text/plain', '# many lines\n'.repeat(13_000)],
  '/page.py': ['text/html', '<h1>Repository page</h1>'],
  '/blank.py': ['text/plain', ''],
  '/app.js': ['text/javascript', 'window.fixtureLoaded = true;'],
  '/archive.zip': ['application/zip', 'fixture archive'],
};
const requests = new Map();
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  requests.set(url.pathname, (requests.get(url.pathname) || 0) + 1);
  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end('<a download href="/file.CPP?sig=ok">C++ attachment</a><a href="/archive.zip">Archive</a><script src="/app.js"></script>');
  }
  const fixture = sources[url.pathname];
  if (!fixture) { res.writeHead(404); return res.end(); }
  const headers = { 'Content-Type': fixture[0], 'Cache-Control': 'no-store' };
  if (['/word_count.py', '/file.CPP', '/archive.zip'].includes(url.pathname)) {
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
  await page.goto(origin + '/settings.yaml');
  await page.getByRole('heading', { name: 'settings.yaml' }).waitFor();
  await page.getByRole('button', { name: 'Copy code' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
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

  await page.goto(origin + '/word_count.py');
  await page.getByRole('heading', { name: 'word_count.py' }).waitFor();
  assert.ok(await page.locator('.token.function').count());
  assert.equal(await page.locator('code').textContent(), sample);
  await mkdir('local/store', { recursive: true });
  await page.screenshot({ path: 'local/store/viewer-1280x800.png' });
  await page.getByRole('button', { name: 'Copy code' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sample);
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save text' }).click();
  const download = await saving;
  assert.equal(download.suggestedFilename(), 'word_count.py');
  assert.equal(await readFile(await download.path(), 'utf8'), sample);
  assert.equal(requests.get('/word_count.py'), 1);

  for (const filename of ['/settings.yaml', '/unsafe.c', '/latin.c', '/large.py', '/blank.py']) {
    await page.goto(origin + filename);
    await page.getByRole('heading', { name: filename.slice(1) }).waitFor();
    assert.equal(await page.locator('code').textContent(), sources[filename][1].toString('latin1'));
    if (filename === '/large.py') await page.getByText('Plain text preview').waitFor();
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
