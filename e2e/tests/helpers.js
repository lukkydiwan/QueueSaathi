import { expect } from '@playwright/test';

/** Both sides of the demo, hiding whether the screen shows them together or as two tabs. */
export function demoPage(page) {
  const chat = page.getByRole('region', { name: 'Patient’s chat' });
  const dashboard = page.getByRole('region', { name: 'Doctor’s dashboard' });
  const show = async (side) => {
    const tab = page.getByRole('group', { name: 'Choose a side' }).getByRole('button', { name: new RegExp(`^${side}`) });
    if (await tab.isVisible()) await tab.click();
  };
  return {
    page,
    chat,
    dashboard,
    show,
    current: dashboard.getByRole('region', { name: 'With the doctor now' }),
    waiting: dashboard.getByRole('region', { name: /^Waiting/ }),
    live: page.getByRole('status').filter({ hasText: /^Live$/ }),
    async start() {
      await page.goto('/');
      await page.getByRole('button', { name: 'Try the live demo' }).click();
      await expect(page).toHaveURL(/\/demo$/);
      await expect(page.getByRole('status').filter({ hasText: /^Live$/ })).toBeVisible();
    },
    quickReply: (name) => chat.getByRole('button', { name, exact: true }).click(),
    async book(patientName, doctor = 'Dr. Sharma') {
      await show('Patient');
      await this.quickReply('Book');
      await this.quickReply(doctor);
      await expect(chat.getByText('Please type the patient’s')).toBeVisible();
      await chat.getByLabel('Message to the clinic').fill(patientName);
      await chat.getByRole('button', { name: 'Send' }).click();
      await this.quickReply('Yes');
    },
  };
}

/** Collects anything that should not appear in a working page's console. */
export function watchForErrors(page) {
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  return problems;
}
