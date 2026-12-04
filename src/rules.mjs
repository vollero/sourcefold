import { formats } from './formats.mjs';

export function createRules() {
  const extensions = formats.flatMap(format => format.extensions).join('|');
  const contentType = 'content-type';
  // A slash after the hostname is required. A filename in a query doesn't identify the response.
  const path = '^https?://[^/?#]+/[^?#]*\\.(' + extensions + ')([?#]|$)';
  const condition = { regexFilter: path, isUrlFilterCaseSensitive: false, resourceTypes: ['main_frame'], requestMethods: ['get'] };
  const displayInline = [
    { header: 'content-disposition', operation: 'remove' },
    { header: 'x-content-type-options', operation: 'set', value: 'nosniff' },
  ];
  const declaredTextEncoding = { header: contentType, values: ['text/plain*;*charset=*'] };
  // Code-hosting pages and binary media sometimes end in a source suffix (e.g. .ts).
  const sourceMedia = { header: contentType, values: [
    'text/plain*', 'text/x-*', 'text/javascript*', 'text/css*', 'text/yaml*',
    'text/typescript*', 'application/octet-stream*', 'binary/octet-stream*',
    'application/x-download*', 'application/force-download*', 'application/x-python*',
    'application/javascript*', 'application/x-javascript*', 'application/typescript*',
    'application/json*', 'application/*+json*', 'application/yaml*', 'application/x-yaml*',
    'application/toml*', 'application/x-sh*', 'application/x-shellscript*',
  ] };
  return [
    { id: 1, priority: 1, condition: { ...condition, responseHeaders: [sourceMedia], excludedResponseHeaders: [declaredTextEncoding] },
      action: { type: 'modifyHeaders', responseHeaders: [
        ...displayInline, { header: contentType, operation: 'set', value: 'text/plain; charset=utf-8' },
      ] } },
    { id: 2, priority: 1, condition: { ...condition, responseHeaders: [declaredTextEncoding] },
      action: { type: 'modifyHeaders', responseHeaders: displayInline } },
  ];
}
