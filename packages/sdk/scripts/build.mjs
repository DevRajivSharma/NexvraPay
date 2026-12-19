import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');
const distDir = path.join(pkgRoot, 'dist');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

const entry = path.join(pkgRoot, 'src', 'index.ts');

// 1. Build ESM bundle
await esbuild.build({
  entryPoints: [entry],
  outfile: path.join(distDir, 'index.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: false
});

// 2. Build CommonJS bundle with clean default + named export compatibility
await esbuild.build({
  entryPoints: [entry],
  outfile: path.join(distDir, 'index.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: false,
  footer: {
    js: [
      'if (module.exports && module.exports.default) {',
      '  const DefaultExport = module.exports.default;',
      '  Object.assign(DefaultExport, module.exports);',
      '  module.exports = DefaultExport;',
      '  module.exports.default = DefaultExport;',
      '}'
    ].join('\n')
  }
});

// 3. Emit TypeScript declarations
execSync('npx tsc -p tsconfig.build.json', { cwd: pkgRoot, stdio: 'inherit' });

console.log('Built nexvrapay SDK (ESM, CJS, DTS) into dist/');
