import { expect, type Page } from '@playwright/test';

/** Through the welcome and the workshop's opening screen, when they are there, into the chat.
 *  It acts on what is on screen: waiting for each button "in case it shows" cost its whole
 *  time limit every time it did not (15 s twice in one test, until 30 Dec 2026). */
export async function enterChat(page: Page) {
  const doors = [page.getByTestId('button-cbo-welcome-cta'), page.locator('[data-testid^="button-encontro-"][data-testid$="-start"]').first()];
  let settled = 0;
  await expect.poll(async () => {
    for (const door of doors) if (await door.isVisible()) { settled = 0; await door.click({ timeout: 2_000 }).catch(() => {}); return false; }
    // Three times in a row: the chat can be drawn for an instant before the welcome covers it.
    settled = await page.getByTestId('cbo-chat-input').isVisible() ? settled + 1 : 0;
    return settled >= 3;
  }, { timeout: 30_000, intervals: [150] }).toBe(true);
  await expect(page.getByTestId('cbo-stream-status')).toHaveAttribute('data-cbo-id', /.+/, { timeout: 30_000 });
}
