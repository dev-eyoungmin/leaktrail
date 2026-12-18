// Detox + leaktrail on the repository's test app. Each test reuses the running
// app, so it calls leaktrailReset() first and leaktrailCheck() before it ends.
// Expected under `leaktrail e2e`: "clean screen" passes, "timer screen" fails
// with the TickerBadge timer leak (app/App.tsx:10). Without leaktrail e2e both
// helpers do nothing and both tests pass.
const { leaktrailCheck, leaktrailReset } = require('../../../packages/cli/e2e-client.cjs');

async function visit(screen, heading, times) {
  for (let i = 0; i < times; i++) {
    await element(by.text(screen)).tap();
    await waitFor(element(by.text(heading))).toBeVisible().withTimeout(10000);
    await element(by.text('home')).atIndex(0).tap();
    await waitFor(element(by.text(screen))).toBeVisible().withTimeout(10000);
  }
}

beforeAll(async () => {
  await device.launchApp({ newInstance: true });
  // The leaked timer keeps the JS timers busy, so Detox would never see the app idle.
  await device.disableSynchronization();
  await waitFor(element(by.text('timer'))).toBeVisible().withTimeout(90000);
});

test('clean screen', async () => {
  await leaktrailReset();
  await visit('clean', 'Clean', 3);
  await leaktrailCheck({ name: 'detox: clean screen', visits: 3 });
});

test('timer screen', async () => {
  await leaktrailReset();
  await visit('timer', 'Timer leak', 3);
  await leaktrailCheck({ name: 'detox: timer screen', visits: 3 });
});
