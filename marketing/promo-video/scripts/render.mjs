import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import ffmpeg from '@ffmpeg-installer/ffmpeg';
import { openPreview, takeFrame, root } from './browser.mjs';

const output = join(root, 'output');
const reviewMode = process.argv.includes('--review');
const reviewTimes = [
  0.40, 1.95, 3.55, 5.65, 8.10, 9.28, 10.16, 12.65, 14.35, 15.35,
  16.95, 18.47, 19.55, 20.68, 21.92, 23.31, 24.69, 27.44, 29.35,
  30.61, 32.17, 33.70, 35.28, 36.65, 38.12, 39.98,
];
const name = 'NexvraPay-One-Payment-Two-Signals';
const encoder = process.env.FFMPEG_PATH || ffmpeg.path;

async function exportFilm(page, duration, fps, webglAvailable) {
  const temporaryPath = join(output, name + '.part.mp4');
  const finalPath = join(output, name + '.mp4');
  const args = [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-y',
    '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', 'pipe:0',
    '-i', join(root, 'assets', 'soundtrack.wav'), '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'libx264', '-preset', 'fast', '-crf', '15', '-pix_fmt', 'yuv420p',
    '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-movflags', '+faststart',
    '-t', String(duration), temporaryPath,
  ];
  const process = spawn(encoder, args, { stdio: ['pipe', 'ignore', 'inherit'] });
  // Attach the listeners up front so early ffmpeg or pipe failures cannot get lost.
  let pipeError;
  process.stdin.on('error', (error) => { pipeError = error; });
  const closed = once(process, 'close');
  closed.catch(() => {});
  const count = Math.round(duration * fps);
  console.log('Exporting ' + count + ' frames at ' + fps + ' fps (WebGL ' + (webglAvailable ? 'on' : 'fallback') + ').');

  try {
    for (let index = 0; index < count; index++) {
      const pixels = await takeFrame(page, index / fps, { type: 'jpeg', quality: 98, optimizeForSpeed: true });
      if (pipeError) throw pipeError;
      await new Promise((resolve, reject) => {
        process.stdin.write(pixels, (error) => error ? reject(error) : resolve());
      });
      if ((index + 1) % (fps * 2) === 0) console.log('Frames ' + (index + 1) + '/' + count);
    }
    process.stdin.end();
    const [code] = await closed;
    if (code !== 0) throw new Error('FFmpeg stopped with exit code ' + code);
    await rename(temporaryPath, finalPath);
    console.log(finalPath);
  } catch (error) {
    process.stdin.destroy();
    process.kill();
    await closed.catch(() => {});
    await rm(temporaryPath, { force: true });
    throw error;
  }
}

await mkdir(output, { recursive: true });
const { browser, page, errors } = await openPreview();
try {
  const film = await page.evaluate(() => ({
    duration: OPENER.DURATION, fps: OPENER.FPS, webglAvailable: OPENER.webglAvailable,
  }));
  if (reviewMode) {
    const frames = join(output, 'review');
    await mkdir(frames, { recursive: true });
    console.log('Capturing ' + reviewTimes.length + ' review frames (WebGL ' + (film.webglAvailable ? 'on' : 'fallback') + ').');
    for (const time of reviewTimes) {
      const file = join(frames, 'frame-' + time.toFixed(2).padStart(5, '0') + '.png');
      await takeFrame(page, time, { path: file, optimizeForSpeed: true });
    }
    console.log(frames);
  } else {
    await exportFilm(page, film.duration, film.fps, film.webglAvailable);
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser.close();
}
