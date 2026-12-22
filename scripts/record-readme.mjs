// Films the SAP-1 running for the top of the README: docs/media/sap1.gif (and an .mp4 for posts).
//
//   npm run record        (needs ffmpeg on the PATH)
//
// It builds the app, serves it, opens it in Playwright with the page's clock
// frozen, then steps the clock a fixed amount per frame and screenshots the
// bench. Every run gives the same clip, so it can be remade after a look change.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const PORT = 4319;
const FPS = 10;
const SECONDS = 8;
const WIDTH = 960; // of the GIF
// Fibonacci, forever: the bus and registers stay busy and the display keeps changing.
const PROGRAM = '514e50e02e4f1e4d1f4e1d7063000000';
const HZ = '32';

const out = join(process.cwd(), 'docs', 'media');
mkdirSync(out, { recursive: true });
const frames = mkdtempSync(join(tmpdir(), 'flatbread-frames-'));

execFileSync('npx', ['vite', 'build'], { stdio: 'inherit' });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 2500));
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  const page = await browser.newPage({ viewport: { width: 1900, height: 1200 }, deviceScaleFactor: 1 });
  await page.clock.install({ time: new Date('2026-01-01T12:00:00') });
  await page.goto(`http://127.0.0.1:${PORT}/`);
  await page.evaluate(() => localStorage.clear());
  await page.goto(`http://127.0.0.1:${PORT}/#sap1=${PROGRAM}`);
  await page.reload();
  await page.clock.runFor(1500); // load, fit the view, let the toast and highlights settle
  await page.getByLabel('Clock speed').first().selectOption(HZ);
  await page.mouse.move(0, 0);
  // Just the bench: no zoom buttons, legend or add-a-board buttons over it.
  await page.addStyleTag({ content: '.fb-zoom, .fb-legend, .fb-benchadd, .fb-toast { display: none !important; }' });
  await page.clock.runFor(6000); // past the first few numbers, so the loop starts mid-run
  // Cropped to the boards and parts, with a little margin.
  const box = await page.evaluate(() => {
    const r = [...document.querySelectorAll('svg.fb-canvas > g')].map((g) => g.getBoundingClientRect()).filter((q) => q.width > 50);
    const x = Math.min(...r.map((q) => q.left)) - 16;
    const y = Math.min(...r.map((q) => q.top)) - 16;
    return { x, y, width: Math.max(...r.map((q) => q.right)) + 16 - x, height: Math.max(...r.map((q) => q.bottom)) + 16 - y };
  });
  for (let i = 0; i < FPS * SECONDS; i++) {
    await page.clock.runFor(1000 / FPS);
    await page.screenshot({ path: join(frames, `f${String(i).padStart(4, '0')}.png`), clip: box });
  }
  await browser.close();

  const input = ['-y', '-framerate', String(FPS), '-i', join(frames, 'f%04d.png')];
  const scale = `scale=${WIDTH}:-2:flags=lanczos`;
  execFileSync('ffmpeg', [...input, '-vf', `${scale},split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, '-loop', '0', join(out, 'sap1.gif')], { stdio: 'inherit' });
  execFileSync('ffmpeg', [...input, '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '22', '-movflags', '+faststart', join(out, 'sap1.mp4')], { stdio: 'inherit' });
} finally {
  server.kill();
  rmSync(frames, { recursive: true, force: true });
}
