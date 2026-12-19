import { formats, sourceMediaPatterns } from './formats.mjs';

export function createRules() {
  const contentType = 'content-type';
  const displayInline = [
    { header: 'content-disposition', operation: 'remove' },
    { header: 'x-content-type-options', operation: 'set', value: 'nosniff' },
  ];
  const declaredTextEncoding = { header: contentType, values: ['text/plain*;*charset=*'] };
  // Code-hosting pages and binary media sometimes end in a source suffix (e.g. .ts).
  const sourceMedia = { header: contentType, values: sourceMediaPatterns };
  const plainText = { type: 'modifyHeaders', responseHeaders: [
    ...displayInline, { header: contentType, operation: 'set', value: 'text/plain; charset=utf-8' },
  ] };
  // Each compiled expression must fit Chrome's per-rule RE2 memory limit.
  return formats.flatMap(({ extensions }, index) => {
    const regexFilter = '^https?://[^/?#]+/[^?#]*\\.(' + extensions.join('|') + ')([?#]|$)';
    const condition = { regexFilter, isUrlFilterCaseSensitive: false, resourceTypes: ['main_frame'], requestMethods: ['get'] };
    return [
      {
        id: index * 3 + 1, priority: 1,
        condition: { ...condition, responseHeaders: [sourceMedia], excludedResponseHeaders: [declaredTextEncoding] },
        action: plainText,
      },
      {
        id: index * 3 + 2, priority: 1,
        condition: { ...condition, responseHeaders: [declaredTextEncoding] },
        action: { type: 'modifyHeaders', responseHeaders: displayInline },
      },
      {
        id: index * 3 + 3, priority: 1,
        condition: { ...condition, excludedResponseHeaders: [{ header: contentType }],
          responseHeaders: [{ header: 'content-disposition', values: ['attachment', 'attachment;*', 'attachment ;*'] }] },
        action: plainText,
      },
    ];
  });
}
