import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { formats, fileExtension, languageForName, sourceMediaPatterns, binaryExtensions } from '../src/formats.mjs';
import { createRules } from '../src/rules.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const out = new URL('../dist/extension/', import.meta.url);
await mkdir(out, { recursive: true });

const manifest = JSON.parse(await read('src/manifest.json'));
manifest.version = JSON.parse(await read('package.json')).version;
const components = ['core', 'markup', 'clike', ...formats.map(format => format.id)];
const grammars = await Promise.all(components.map(id => read('node_modules/prismjs/components/prism-' + id + '.js')));
const markdownBundle = await read('node_modules/markdown-it/dist/browser/markdown-it.umd.min.js');
const markdownLicenses = ['markdown-it/LICENSE', 'mdurl/LICENSE', 'entities/LICENSE', 'linkify-it/LICENSE',
  'uc.micro/LICENSE.txt', 'punycode.js/LICENSE-MIT.txt'];
const viewer = [
  'const formats = ' + JSON.stringify(formats) + ';',
  fileExtension.toString(), languageForName.toString(),
  'const viewerCSS = ' + JSON.stringify(await read('src/viewer.css')) + ';',
  'function loadPrism() {',
  'window.Prism = { manual: true, disableWorkerMessageHandler: true };',
  ...grammars,
  'return Prism;',
  '}',
  'function loadMarkdownParser() {',
  'const module = { exports: {} }, exports = module.exports;',
  markdownBundle.replace(/^\/\/# sourceMappingURL=.*$/m, ''),
  'return module.exports({ html: false });',
  '}',
  await read('src/viewer.js'),
  await read('src/markdown.js'),
  await read('src/snapshot.js'),
].join('\n');
await Promise.all([
  writeFile(new URL('viewer.js', out), viewer),
  // Chrome content scripts are classic scripts. Include the same web reader as the toolbar.
  writeFile(new URL('content.js', out), ['(() => {',
    'const binaryExtensions = ' + JSON.stringify(binaryExtensions) + ';',
    'const sourceMediaPatterns = ' + JSON.stringify(sourceMediaPatterns) + ';',
    (await read('src/source-url.mjs')).replace(/^import .*;$/m, '').replace(/^export /gm, ''),
    await read('src/entry.js'), '})();\n'].join('\n')),
  // Keep the explicit hex entry point used by context-menu links and existing tabs.
  cp(new URL('../src/open.html', import.meta.url), new URL('hex.html', out)),
  ...['background.js', 'formats.mjs', 'source-url.mjs', 'local.html', 'local.js', 'open.html', 'hex.js', 'hex.css', 'viewer.css'].map(file =>
    cp(new URL('../src/' + file, import.meta.url), new URL(file, out))),

  writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n'),
  writeFile(new URL('rules.json', out), JSON.stringify(createRules(), null, 2) + '\n'),
  cp(new URL('../icons/', import.meta.url), new URL('icons/', out), {
    recursive: true, filter: path => !path.endsWith('.svg'),
  }),
  writeFile(new URL('Prism-LICENSE.txt', out), await read('node_modules/prismjs/LICENSE')),
  writeFile(new URL('Markdown-LICENSES.txt', out), (await Promise.all(markdownLicenses.map(async path =>
    path.split('/')[0] + '\n\n' + await read('node_modules/' + path)))).join('\n\n')),
]);
console.log('Built Sourcefold ' + manifest.version + ' in dist/extension');
