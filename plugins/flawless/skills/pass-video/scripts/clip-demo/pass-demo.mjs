// Generated from shared/scripts/clip-demo/pass-demo.mjs by tools/sync.mjs. Edit the source, not this copy.
// Self-test of the clip runner in pass mode, on the bundled demo page (no app, no config needed):
//   node clip-runner.mjs --selftest pass       expected: RESULT: VERIFIED, two CHECK lines, exit 0
// Also a worked example of a pass clip of two bullets: one chapter per bullet, the result held on screen
// before its check, a green tick after each check, a closing VERIFIED verdict.
const BULLETS = [
  'A new task is saved and listed under Saved tasks',
  'The title field clears after saving, ready for the next task',
];

export default {
  kind: 'pass',
  ticket: 'DEMO-1',
  title: 'Demo Tasks: saving a task',
  chapters: BULLETS,
  start: '/app.html',
  run: async ({ page, step, check, chapter, pause, expect }) => {
    const list = page.getByRole('listitem');

    await chapter(BULLETS[0]);
    await step('The list of saved tasks starts empty', async () => {
      await expect(list).toHaveCount(0);
    });
    await step('Type a task title', async () => {
      await page.getByLabel('Title').fill('Buy milk');
    });
    await step('Click Save task', async () => {
      await page.getByRole('button', { name: 'Save task' }).click();
    });
    await pause(1500);
    await check('The task is listed under Saved tasks', async () => {
      await expect(list.filter({ hasText: 'Buy milk' })).toBeVisible({ timeout: 2000 });
    });

    await chapter(BULLETS[1]);
    await step('Look at the title field');
    await step('Save a second task', async () => {
      await page.getByLabel('Title').fill('Call the bank');
      await page.getByRole('button', { name: 'Save task' }).click();
    });
    await pause(1500);
    await check('Both tasks are listed and the field is clear', async () => {
      await expect(list).toHaveCount(2, { timeout: 2000 });
      await expect(page.getByLabel('Title')).toHaveValue('');
    });
  },
};
