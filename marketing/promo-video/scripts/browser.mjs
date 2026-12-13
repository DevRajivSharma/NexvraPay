import { pathToFileURL, fileURLToPath } from 'node:url';
import { join } from 'node:path';
import puppeteer from 'puppeteer';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const WIDTH = 1920;
export const HEIGHT = 1080;

export async function openPreview({ query = '?clean=1', width = WIDTH, height = HEIGHT } = {}) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
    args: [
      '--allow-file-access-from-files',
      '--disable-background-timer-throttling',
      '--mute-audio',
      '--enable-unsafe-swiftshader',
    ],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('requestfailed', (request) => {
      if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(join(root, 'index.html')).href + query, { waitUntil: 'load' });
    await page.waitForFunction('window.OPENER?.ready', { timeout: 30_000 });
    if (errors.length) throw new Error(errors.join('\n'));
    return { browser, page, errors };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export async function takeFrame(page, time, options) {
  await page.evaluate(async (position) => {
    window.OPENER.seekFrame(position);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, time);
  return page.screenshot({ captureBeyondViewport: false, ...options });
}
