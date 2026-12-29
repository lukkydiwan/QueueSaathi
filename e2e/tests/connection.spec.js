import { expect, test } from '@playwright/test';
import { demoPage } from './helpers.js';

const MINUTES = Number(process.env.OPEN_MINUTES ?? 6.5);

// Vercel closes every connection when its function reaches the time limit (300 seconds on the
// free plan). This keeps the demo open past that and checks that live updates still arrive.
test('live updates survive a dropped connection @slow', async ({ page }) => {
  test.setTimeout((MINUTES + 2) * 60_000);
  const startedAt = Date.now();
  const seconds = () => Math.round((Date.now() - startedAt) / 1000);
  let closed = 0;
  let opened = 0;
  page.on('websocket', (socket) => {
    if (!socket.url().includes('/api/socket.io')) return;
    opened += 1;
    console.log(`${seconds()} s: websocket opened`);
    socket.on('close', () => {
      closed += 1;
      console.log(`${seconds()} s: websocket closed`);
    });
  });

  const demo = demoPage(page);
  await demo.start();
  await page.waitForTimeout(MINUTES * 60_000);
  await expect(demo.live).toBeVisible();

  await demo.book('After The Drop');
  await expect(demo.waiting.getByRole('article', { name: /After The Drop/ })).toBeVisible();
  console.log(`${seconds()} s: booking arrived. Connections opened ${opened}, closed ${closed}`);
  if (process.env.BASE_URL?.includes('vercel.app')) expect(closed).toBeGreaterThan(0);
});
