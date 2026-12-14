// Generated from shared/scripts/clip-demo/bug-demo.mjs by tools/sync.mjs. Edit the source, not this copy.
// Self-test of the clip runner in bug mode, on the bundled demo page (no app, no config needed):
//   node clip-runner.mjs --selftest bug        expected: RESULT: REPRODUCED, exit 0
// Also a worked example of a bug clip: the state before, a control, the action, the consequence held,
// a second angle, and one check at the end that asserts the expected behaviour.
export default {
  kind: 'bug',
  ticket: 'DEMO-1',
  title: 'Defect 1: a task with a comma in its title is dropped',
  steps: [
    'The list of saved tasks starts empty',
    'Save a task without a comma: it is listed',
    'Type a title that contains a comma',
    'Click Save task',
    'Look for the new task and a message',
    'Look at the list again',
  ],
  expected: 'The task appears under Saved tasks',
  actual: 'Nothing happens: no task in the list, no error',
  start: '/app.html',
  run: async ({ page, step, check, pause, expect }) => {
    const list = page.getByRole('listitem');
    await step('The list of saved tasks starts empty', async () => {
      await expect(list).toHaveCount(0);
    });
    await step('Save a task without a comma: it is listed', async () => {
      await page.getByLabel('Title').fill('Buy milk');
      await page.getByRole('button', { name: 'Save task' }).click();
      await expect(list.filter({ hasText: 'Buy milk' })).toBeVisible();
    });
    await step('Type a title that contains a comma', async () => {
      await page.getByLabel('Title').fill('Buy milk, eggs');
    });
    await step('Click Save task', async () => {
      await page.getByRole('button', { name: 'Save task' }).click();
    });
    await step('Look for the new task and a message', async () => {
      await pause(2000);
    });
    await step('Look at the list again', async () => {
      await list.first().scrollIntoViewIfNeeded();
    });
    // at: the place on the page where the proof should be, so the clip can box it under the verdict.
    await check('The task is listed under Saved tasks', async () => {
      await expect(list.filter({ hasText: 'Buy milk, eggs' })).toBeVisible({ timeout: 2000 });
    }, { at: page.getByRole('list') });
  },
};
