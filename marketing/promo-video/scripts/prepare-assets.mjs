import { build } from 'esbuild';
import QRCode from 'qrcode';
import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const assets = join(root, 'assets');
const gsap = dirname(require.resolve('gsap/package.json'));
const font = dirname(require.resolve('@fontsource-variable/instrument-sans/package.json'));
const three = dirname(dirname(require.resolve('three')));

await mkdir(assets, { recursive: true });
await Promise.all([
  copyFile(join(gsap, 'dist', 'gsap.min.js'), join(assets, 'gsap.min.js')),
  copyFile(join(three, 'LICENSE'), join(assets, 'THREE-LICENSE.txt')),
  copyFile(join(font, 'LICENSE'), join(assets, 'INSTRUMENT-SANS-LICENSE.txt')),
  copyFile(join(font, 'files', 'instrument-sans-latin-wght-normal.woff2'), join(assets, 'instrument-sans.woff2')),
  build({
    entryPoints: [join(root, 'scripts/optics.mjs')],
    outfile: join(assets, 'optics.js'),
    bundle: true, minify: true, format: 'iife', globalName: 'NexvraOptics',
    legalComments: 'inline',
  }),
  QRCode.toFile(join(assets, 'demo-qr.svg'), 'NexvraPay demo: sample order NP-DEMO-024. No payment link.', {
    type: 'svg', errorCorrectionLevel: 'M', margin: 4,
    color: { dark: '#101c34', light: '#ffffff' },
  }),
]);
