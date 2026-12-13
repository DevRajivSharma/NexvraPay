import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import ffprobe from '@ffprobe-installer/ffprobe';
import { openPreview, root, takeFrame } from './browser.mjs';

const file = join(root, 'output', 'NexvraPay-One-Payment-Two-Signals.mp4');
const states = [
  [15.2, ['Pending Payment'], ['Awaiting', 'Awaiting']],
  [17.2, ['Partial Success (1 Evidence)'], ['✓ Matched', 'Awaiting']],
  [19.6, ['Partial Success (1 Evidence)'], ['✓ Matched', 'Awaiting']],
  [21.3, ['Verified Success (Dual-Source)'], ['✓ Matched', '✓ Matched']],
];

const { browser, page, errors } = await openPreview();
try {
  const mode = await page.evaluate(() => ({
    paused: OPENER.tl.paused(), controlsHidden: document.querySelector('#controls').hidden,
  }));
  assert.deepEqual(mode, { paused: true, controlsHidden: true });
  const brand = await page.evaluate(() => {
    const logos = [...document.querySelectorAll('.brand-lock img, .companion-icon')];
    const sourceHosts = [...document.querySelectorAll('.product-host, .api-host, .address')]
      .map((node) => node.textContent.trim());
    return {
      correctAspectRatios: logos.every((image) => {
        const { width, height } = getComputedStyle(image);
        return image.complete && image.naturalWidth > 0 &&
          Math.abs(parseFloat(width) / parseFloat(height) - image.naturalWidth / image.naturalHeight) < 0.01;
      }),
      usesOfficialLocalAssets: logos.every((image) => image.getAttribute('src').startsWith('assets/brand/')),
      sourceHosts,
      text: document.querySelector('#stage').textContent,
    };
  });
  assert(brand.correctAspectRatios);
  assert(brand.usesOfficialLocalAssets);
  assert.deepEqual(brand.sourceHosts, [
    'checkout.nexvrapay.online', 'app.nexvrapay.online',
    'developers.nexvrapay.online', 'https://api.nexvrapay.online', 'nexvrapay.online',
  ]);
  assert.doesNotMatch(brand.text, /\bRGS\s*(Ledger|Pay)\b|rajivsharma\.online|docs\.nexvrapay\.online/i);
  console.log('Official local artwork, intrinsic logo proportions and on-screen addresses verified.');
  for (const [t, status, evidence] of [...states, ...states.slice().reverse()]) {
    const appearance = await page.evaluate((time) => {
      OPENER.seek(time);
      const visibleText = (selector) => [...document.querySelectorAll(selector)]
        .filter((node) => Number(getComputedStyle(node).opacity) > 0.99)
        .map((node) => node.textContent);
      return { status: visibleText('.proof-status .status'), evidence: visibleText('.proof-row em') };
    }, t);
    assert.deepEqual(appearance, { status, evidence });
  }
  const shotSettings = { type: 'png', optimizeForSpeed: true };
  const proofStill = await takeFrame(page, 21.3, shotSettings);
  await page.evaluate(() => OPENER.seek(31.5));
  const repeatedStill = await takeFrame(page, 21.3, shotSettings);
  const visualDifference = await page.evaluate(async (first, second) => {
    async function pixels(encoded) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + encoded;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, canvas.width, canvas.height).data;
    }
    const [a, b] = await Promise.all([pixels(first), pixels(second)]);
    let total = 0;
    for (let index = 0; index < a.length; index++) total += Math.abs(a[index] - b[index]);
    return total / a.length;
  }, Buffer.from(proofStill).toString('base64'), Buffer.from(repeatedStill).toString('base64'));
  // Chromium can rasterize glyph edges differently after a compositor layer changes.
  assert(visualDifference < 0.22, 'The repeated frame differs visually: ' + visualDifference);
  const closing = await page.evaluate(() => {
    OPENER.seek(39.98);
    const address = document.querySelector('.address');
    return { url: address.href, text: address.textContent, opacity: getComputedStyle(address).opacity };
  });
  assert.deepEqual(closing, { url: 'https://nexvrapay.online/', text: 'nexvrapay.online', opacity: '1' });
  assert.deepEqual(errors, []);
  console.log('Clean preview, chronological and reverse seeks, status transitions, repeatable visuals and end card verified.');
} finally {
  await browser.close();
}

const mobile = await openPreview({ query: '?debug=1', width: 390, height: 844 });
try {
  await mobile.page.waitForFunction(() => OPENER.tl.time() > 0.08 && !OPENER.tl.paused());
  await mobile.page.click('#play');
  assert(await mobile.page.evaluate(() => OPENER.tl.paused()));
  await mobile.page.$eval('#scrub', (input) => {
    input.value = '1260';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const mobileState = await mobile.page.evaluate(() => {
    const bounds = document.querySelector('#stage').getBoundingClientRect();
    return { time: OPENER.tl.time(), ratio: bounds.width / bounds.height, width: bounds.width };
  });
  assert.equal(mobileState.time, 21);
  assert(Math.abs(mobileState.width - 390) < 0.1 && Math.abs(mobileState.ratio - 16 / 9) < 0.01);
  await mobile.page.click('#restart');
  assert(await mobile.page.evaluate(() => !OPENER.tl.paused() && OPENER.tl.time() < 3));
  await mobile.page.click('#mute');
  await mobile.page.waitForFunction(() => !document.querySelector('#audio').paused);
  await mobile.page.click('#mute');
  assert(await mobile.page.$eval('#audio', (audio) => audio.paused));
  await mobile.page.evaluate(() => { OPENER.seek(39.8); OPENER.play(); });
  await mobile.page.waitForFunction(() => OPENER.tl.time() < 2);
  assert.deepEqual(mobile.errors, []);
  console.log('Mobile fit, autoplay, pause, exact slider seek, restart, sound toggle and loop verified.');
} finally {
  await mobile.browser.close();
}

if (!process.argv.includes('--preview-only')) {
  const data = JSON.parse(execFileSync(process.env.FFPROBE_PATH || ffprobe.path, [
    '-v', 'error', '-show_streams', '-show_format', '-of', 'json', file,
  ], { encoding: 'utf8' }));
  const video = data.streams.find((stream) => stream.codec_type === 'video');
  const audio = data.streams.find((stream) => stream.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.equal(video.width, 1920);
  assert.equal(video.height, 1080);
  assert.equal(video.avg_frame_rate, '60/1');
  assert.equal(Number(video.nb_frames), 2400);
  assert.equal(video.pix_fmt, 'yuv420p');
  assert.equal(video.color_space, 'bt709');
  assert.equal(Number(video.duration), 40);
  assert.equal(audio.codec_name, 'aac');
  assert.equal(Number(audio.sample_rate), 48000);
  assert.equal(audio.channels, 2);
  assert(Math.abs(Number(audio.duration) - 40) < 0.03);
  assert.equal(Number(data.format.duration), 40);
  console.log('MP4 verified: 1920 × 1080 H.264, 60 fps, 2,400 frames, 40.000 s, Rec. 709, 48 kHz stereo AAC.');
}
