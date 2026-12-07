import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { formats } from '../src/formats.mjs';
import { createRules } from '../src/rules.mjs';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');
const out = new URL('../dist/extension/', import.meta.url);
await mkdir(out, { recursive: true });

const manifest = JSON.parse(await read('src/manifest.json'));
manifest.version = JSON.parse(await read('package.json')).version;
const components = ['core', 'markup', 'clike', ...formats.map(format => format.id)];
const grammars = await Promise.all(components.map(id => read('node_modules/prismjs/components/prism-' + id + '.js')));
const viewer = [
  'const formats = ' + JSON.stringify(formats) + ';',
  'const viewerCSS = ' + JSON.stringify(await read('src/viewer.css')) + ';',
  'function loadPrism() {',
  'window.Prism = { manual: true, disableWorkerMessageHandler: true };',
  ...grammars,
  'return Prism;',
  '}',
  await read('src/viewer.js'),
  await read('src/snapshot.js'),
].join('\n');
await Promise.all([
  writeFile(new URL('viewer.js', out), viewer),
  writeFile(new URL('content.js', out), '(() => {\n' + await read('src/entry.js') + '\n})();\n'),
  ...['background.js', 'formats.mjs', 'local.html', 'local.js'].map(file =>
    cp(new URL('../src/' + file, import.meta.url), new URL(file, out))),

  writeFile(new URL('manifest.json', out), JSON.stringify(manifest, null, 2) + '\n'),
  writeFile(new URL('rules.json', out), JSON.stringify(createRules(), null, 2) + '\n'),
  cp(new URL('../icons/', import.meta.url), new URL('icons/', out), {
    recursive: true, filter: path => !path.endsWith('.svg'),
  }),
  writeFile(new URL('Prism-LICENSE.txt', out), await read('node_modules/prismjs/LICENSE')),
]);
console.log('Built Sourcefold ' + manifest.version + ' in dist/extension');
