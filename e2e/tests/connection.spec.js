import { expect, test } from '@playwright/test';
import { demoPage } from './helpers.js';

const MINUTES = Number(process.env.OPEN_MINUTES ?? 6.5);

test('live updates come back after the connection drops', async ({ page }) => {
  const sockets = [];
  await page.routeWebSocket(/\/api\/socket\.io/, (socket) => {
    sockets.push({ socket, server: socket.connectToServer() });
  });
  const demo = demoPage(page);
  await demo.start();
  const before = sockets.length;

  for (const { socket, server } of sockets) {
    await server.close();
    await socket.close();
  }
  await expect.poll(() => sockets.length).toBeGreaterThan(before);
  await expect(demo.live).toBeVisible();

  await demo.book('After The Drop');
  await demo.show('Doctor');
  await expect(demo.waiting.getByRole('article', { name: /After The Drop/ })).toBeVisible();
});

// Some hosts close long connections. This keeps the demo open for over six minutes and checks
// that live updates still arrive.
test('live updates still work after six minutes @slow', async ({ page }) => {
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
});
