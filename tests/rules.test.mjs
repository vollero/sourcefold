import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formats } from '../src/formats.mjs';
import { createRules } from '../src/rules.mjs';

const rules = createRules();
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
