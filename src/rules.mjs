import { formats } from './formats.mjs';

export function createRules() {
  const contentType = 'content-type';
  const displayInline = [
    { header: 'content-disposition', operation: 'remove' },
    { header: 'x-content-type-options', operation: 'set', value: 'nosniff' },
  ];
  const declaredTextEncoding = { header: contentType, values: ['text/plain*;*charset=*'] };
  // Code-hosting pages and binary media sometimes end in a source suffix (e.g. .ts).
  const sourceMedia = { header: contentType, values: [
    'text/plain*', 'text/x-*', 'text/javascript*', 'text/css*', 'text/yaml*',
    'text/typescript*', 'text/markdown*', 'application/octet-stream*', 'binary/octet-stream*',
    'application/x-download*', 'application/force-download*', 'application/x-python*',
    'application/javascript*', 'application/x-javascript*', 'application/typescript*',
    'application/json*', 'application/*+json*', 'application/yaml*', 'application/x-yaml*',
    'application/toml*', 'application/x-sh*', 'application/x-shellscript*',
    'application/markdown*', 'application/x-markdown*',
  ] };
  // Each compiled expression must fit Chrome's per-rule RE2 memory limit.
  return formats.flatMap(({ extensions }, index) => {
    const regexFilter = '^https?://[^/?#]+/[^?#]*\\.(' + extensions.join('|') + ')([?#]|$)';
    const condition = { regexFilter, isUrlFilterCaseSensitive: false, resourceTypes: ['main_frame'], requestMethods: ['get'] };
    return [
      {
        id: index * 2 + 1, priority: 1,
        condition: { ...condition, responseHeaders: [sourceMedia], excludedResponseHeaders: [declaredTextEncoding] },
        action: { type: 'modifyHeaders', responseHeaders: [
          ...displayInline, { header: contentType, operation: 'set', value: 'text/plain; charset=utf-8' },
        ] },
      },
      {
        id: index * 2 + 2, priority: 1,
        condition: { ...condition, responseHeaders: [declaredTextEncoding] },
        action: { type: 'modifyHeaders', responseHeaders: displayInline },
      },
    ];
  });
}
