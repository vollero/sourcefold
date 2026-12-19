export const formats = [
  { id: 'c', label: 'C', extensions: ['c', 'h'] },
  { id: 'cpp', label: 'C++', extensions: ['cc', 'cpp', 'cxx', 'hh', 'hpp', 'hxx', 'ipp', 'tpp'] },
  { id: 'python', label: 'Python', extensions: ['py', 'pyi', 'pyw'] },
  { id: 'yaml', label: 'YAML', extensions: ['yaml', 'yml', 'raml', 'eyaml', 'sublime-syntax', 'clang-format', 'clang-tidy'] },
  { id: 'javascript', label: 'JavaScript', extensions: ['js', 'mjs', 'cjs'] },
  { id: 'typescript', label: 'TypeScript', extensions: ['ts', 'mts', 'cts'] },
  { id: 'json', label: 'JSON', extensions: ['json'] },
  { id: 'css', label: 'CSS', extensions: ['css'] },
  { id: 'bash', label: 'Shell', extensions: ['sh', 'bash'] },
  { id: 'toml', label: 'TOML', extensions: ['toml'] },
  { id: 'markdown', label: 'Markdown', extensions: ['md', 'markdown', 'mdown', 'mkd', 'mkdn', 'mdwn'] },
  { id: 'ini', label: 'INI', extensions: ['ini'] },
  { id: 'properties', label: 'Properties', extensions: ['properties'] },
  { id: 'hcl', label: 'HCL', extensions: ['hcl', 'tf', 'tfvars'] },
  { id: 'protobuf', label: 'Protocol Buffers', extensions: ['proto'] },
];

export const binaryExtensions = ['bin', 'rom', 'wasm'];

export const sourceMediaPatterns = [
  'text/plain*', 'text/x-*', 'text/javascript*', 'text/css*', 'text/yaml*', 'text/yml*',
  'text/typescript*', 'text/markdown*', 'application/octet-stream*', 'binary/octet-stream*',
  'application/x-download*', 'application/force-download*', 'application/x-python*',
  'application/javascript*', 'application/x-javascript*', 'application/typescript*',
  'application/json*', 'application/*+json*', 'application/yaml*', 'application/x-yaml*',
  'application/toml*', 'application/x-sh*', 'application/x-shellscript*',
  'application/markdown*', 'application/x-markdown*',
  'application/*+yaml', 'application/*+yaml;*', 'application/yml*', 'application/x-yml*',
  'application/hcl*', 'application/x-protobuf-schema*',
];

export function fileExtension(name) {
  return /\.([a-z0-9-]+)$/i.exec(name)?.[1].toLowerCase();
}

export function languageForName(name) {
  const suffix = fileExtension(name);
  return formats.find(format => format.extensions.includes(suffix));
}
