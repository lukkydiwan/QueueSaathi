import { expect, test } from '@playwright/test';
import { demoPage, timeBooking, watchForErrors } from './helpers.js';

test('book as a patient, get called, and finish the visit', async ({ page }) => {
  const problems = watchForErrors(page);
  const demo = demoPage(page);
  await demo.start();

  // The clinic opens with patients in different states.
  await demo.show('Doctor');
  await expect(demo.current.getByRole('article', { name: 'Token 2, Ramesh Gupta' })).toBeVisible();

  // Book, and see the token on the doctor's side.
  const elapsed = await timeBooking(page, 'Token 5, Asha Verma');
  await demo.book('Asha Verma');
  await demo.show('Doctor');
  const mine = demo.waiting.getByRole('article', { name: 'Token 5, Asha Verma' });
  await expect(mine).toBeVisible();
  const ms = await elapsed();
  console.log(`Token on the doctor's side ${ms} ms after pressing Yes`);
  expect(ms).toBeLessThan(2000);
  await expect(mine.getByText('You', { exact: true })).toBeVisible();
  await expect(mine.getByText('WhatsApp', { exact: true })).toBeVisible();

  // Pay, clearly labelled as simulated.
  await demo.show('Patient');
  await expect(demo.chat.getByText('Token no: 5')).toBeVisible();
  await demo.quickReply('Pay ₹200 (simulated)');
  await expect(demo.chat.getByText('Simulated payment received')).toBeVisible();
  await demo.show('Doctor');
  await expect(mine.getByText('Paid', { exact: true })).toBeVisible();

  // Refreshing either side loses nothing.
  await page.reload();
  await demo.show('Doctor');
  await expect(demo.current.getByRole('article', { name: 'Token 2, Ramesh Gupta' })).toBeVisible();
  await expect(mine).toBeVisible();
  await demo.show('Patient');
  await expect(demo.chat.getByText('Token no: 5')).toBeVisible();

  // Calling next with a patient in the room asks what to do with them first.
  await demo.show('Doctor');
  await demo.dashboard.getByRole('button', { name: 'Call next: token 3' }).click();
  const dialog = page.getByRole('dialog', { name: 'Token 2 is still with the doctor' });
  await dialog.getByRole('button', { name: 'Visit is done' }).click();
  await expect(demo.current.getByRole('article', { name: 'Token 3, Meera Nair' })).toBeVisible();
  await demo.current.getByRole('button', { name: 'Done' }).click();
  await demo.dashboard.getByRole('button', { name: 'Call next: token 5' }).click();
  await expect(demo.current.getByRole('article', { name: 'Token 5, Asha Verma' })).toBeVisible();

  // The alert is in the chat.
  await demo.show('Patient');
  await expect(demo.chat.getByText('It’s your turn!')).toBeVisible();

  // Finish the visit.
  await demo.show('Doctor');
  await demo.current.getByRole('button', { name: 'Done' }).click();
  await expect(demo.current.getByText('No patient called yet')).toBeVisible();
  await expect(page.getByText('That’s the whole visit.')).toBeVisible();

  expect(problems).toEqual([]);
});

test('hold, resume, walk-in, break, cancel and reset', async ({ page }) => {
  const problems = watchForErrors(page);
  const demo = demoPage(page);
  await demo.start();

  await demo.show('Doctor');
  await demo.current.getByRole('button', { name: 'Hold' }).click();
  const held = demo.dashboard.getByRole('region', { name: /^On hold/ });
  await held.getByRole('article', { name: /Ramesh Gupta/ }).getByRole('button', { name: 'Resume' }).click();
  await expect(demo.waiting.getByRole('article', { name: /Ramesh Gupta/ })).toBeVisible();

  await demo.dashboard.getByRole('button', { name: 'Add walk-in' }).click();
  await page.getByLabel('Patient name').fill('Farah Sheikh');
  await page.getByRole('button', { name: 'Add to queue' }).click();
  await expect(demo.waiting.getByRole('article', { name: 'Token 5, Farah Sheikh' }).getByText('Walk-in')).toBeVisible();

  await demo.dashboard.getByRole('button', { name: 'Take a break' }).click();
  await page.getByRole('button', { name: 'Start break' }).click();
  await expect(demo.dashboard.getByText(/^On a break until/)).toBeVisible();
  await expect(demo.dashboard.getByRole('button', { name: /^Call next/ })).toBeDisabled();
  await demo.dashboard.getByRole('button', { name: 'End break' }).click();
  await expect(demo.dashboard.getByRole('button', { name: /^Call next/ })).toBeEnabled();

  await demo.book('Asha Verma', 'Dr. Priya');
  await demo.show('Doctor'); // follows the visitor to the doctor they chose
  await expect(demo.waiting.getByRole('article', { name: 'Token 2, Asha Verma' })).toBeVisible();
  await demo.show('Patient');
  await demo.quickReply('Cancel');
  await expect(demo.chat.getByText('has been cancelled')).toBeVisible();
  await demo.show('Doctor');
  await expect(demo.waiting.getByRole('article', { name: /Asha Verma/ })).toBeHidden();

  await page.getByRole('button', { name: 'Reset demo' }).click();
  await demo.show('Patient');
  await expect(demo.chat.getByText('Press Book below')).toBeVisible();
  expect(problems).toEqual([]);
});

test('two visitors get separate clinics', async ({ browser }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  const [one, two] = await Promise.all(contexts.map(async (context) => demoPage(await context.newPage())));
  await Promise.all([one.start(), two.start()]);
  await one.book('Only In One');
  await one.show('Doctor');
  await expect(one.waiting.getByRole('article', { name: /Only In One/ })).toBeVisible();
  await two.page.reload();
  await two.show('Doctor');
  await expect(two.waiting.getByRole('article', { name: /Meera Nair/ })).toBeVisible();
  await expect(two.page.getByText('Only In One')).toHaveCount(0);
  await Promise.all(contexts.map((context) => context.close()));
});

test('nothing overflows sideways, and unknown pages offer a way home', async ({ page }) => {
  for (const path of ['/', '/login', '/demo', '/no-such-page']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await page.getByRole('link', { name: 'Go to the home page' }).click();
  await expect(page.getByRole('button', { name: 'Try the live demo' })).toBeVisible();
});

test('the demo can be driven with the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no Tab key');
  await page.goto('/');
  const press = async (name) => {
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab');
      const focused = await page.evaluate(() => document.activeElement.textContent.trim());
      if (focused === name) return page.keyboard.press('Enter');
    }
    throw new Error(`Tab never reached "${name}"`);
  };
  await press('Try the live demo');
  await expect(page.getByRole('button', { name: 'Book', exact: true })).toBeVisible();
  await press('Book');
  await expect(page.getByText('Choose a doctor:')).toBeVisible();
});
