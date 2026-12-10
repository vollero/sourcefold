import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formats } from '../src/formats.mjs';
import { createRules } from '../src/rules.mjs';

const rules = createRules();
test('upgrading replaces old binary redirects and keeps hex on the explicit menu command', async t => {
  const listener = () => ({ addListener: t.mock.fn() });
  const chrome = {
    action: { onClicked: listener() },
    contextMenus: { onClicked: listener(), create: t.mock.fn() },
    tabs: { create: t.mock.fn() },
    runtime: { onInstalled: listener(), getURL: path => 'chrome-extension://test/' + path },
    declarativeNetRequest: {
      getDynamicRules: async () => [{ id: 1 }, { id: 16 }, { id: 17 }],
      updateDynamicRules: t.mock.fn(),
    },
  };
  globalThis.chrome = chrome;
  t.after(() => { delete globalThis.chrome; });
  await import('../src/background.js');
  await chrome.runtime.onInstalled.addListener.mock.calls[0].arguments[0]();
  const { removeRuleIds, addRules } = chrome.declarativeNetRequest.updateDynamicRules.mock.calls[0].arguments[0];
  assert.deepEqual(removeRuleIds, [1, 16, 17]);
  assert.ok(addRules.every(rule => rule.action.redirect.regexSubstitution.includes('local.html')));
  for (const ext of ['wasm', 'rom', 'bin']) {
    assert.ok(!addRules.some(rule => new RegExp(rule.condition.regexFilter, 'i').test('file:///tmp/test.' + ext)));
  }
  chrome.action.onClicked.addListener.mock.calls[0].arguments[0]();
  chrome.contextMenus.onClicked.addListener.mock.calls[0].arguments[0]({ menuItemId: 'open-hex', linkUrl: 'https://example.test/a.bin' });
  assert.deepEqual(chrome.tabs.create.mock.calls.map(call => call.arguments[0].url),
    [chrome.runtime.getURL('open.html'), chrome.runtime.getURL('hex.html#https://example.test/a.bin')]);
});

test('every viewer format matches a direct navigation, including signed links', () => {
  for (const ext of formats.flatMap(format => format.extensions)) {
    const url = 'https://files.example/a%20file.' + ext.toUpperCase() + '?sig=abc';
    assert.equal(rules.filter(rule => new RegExp(rule.condition.regexFilter, 'i').test(url)).length, 3, ext);
  }
  for (const rule of rules) {
    const pattern = new RegExp(rule.condition.regexFilter, 'i');
    for (const url of ['https://example.com/a?file=s.py', 'https://code.py/', 'https://a/b.py/file',
      'https://a/b.cpp.zip', 'file:///tmp/test.c', 'blob:https://a/b.py']) {
      assert.doesNotMatch(url, pattern);
    }
    assert.deepEqual(rule.condition.resourceTypes, ['main_frame']);
    assert.deepEqual(rule.condition.requestMethods, ['get']);
  }
});
test('preserves explicit plain-text encodings; HTML and media keep browser behavior', () => {
  const [normal, encoded] = rules;
  const [media] = normal.condition.responseHeaders;
  const [charset] = normal.condition.excludedResponseHeaders;
  assert.deepEqual(encoded.condition.responseHeaders, [charset]);
  assert.ok(!encoded.action.responseHeaders.some(change => change.header === 'content-type'));
  const patterns = media.values.map(value => new RegExp('^' + value.split('*').map(
    part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i'));
  for (const mime of ['text/html', 'application/xhtml+xml', 'application/pdf', 'video/mp2t', 'image/png']) {
    assert.ok(!patterns.some(pattern => pattern.test(mime)), mime);
  }
  for (const mime of ['text/x-python', 'text/javascript', 'application/octet-stream', 'application/json',
    'application/vnd.example+yaml; charset=utf-8', 'application/raml+yaml', 'text/yml',
    'text/markdown; charset=utf-8', 'text/x-markdown', 'application/markdown', 'application/x-markdown']) {
    assert.ok(patterns.some(pattern => pattern.test(mime)), mime);
  }
});
