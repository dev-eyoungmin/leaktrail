// e2e.com + leaktrail on the repository's test app. Expected under `leaktrail e2e`:
// "clean screen" passes, "timer screen" fails with the TickerBadge timer leak (App.tsx:10).
// Without leaktrail e2e both helpers do nothing and both tests pass.
import { expect, test } from 'e2e';
// From this checkout of leaktrail. In your own project: 'leaktrail/e2e-client'
import { leaktrailCheck, leaktrailReset } from '../../../../packages/cli/src/e2e-client.ts';

type Screen = Parameters<Parameters<typeof test>[1]>[0]['screen'];

async function visit(screen: Screen, name: string, heading: string, times: number) {
  for (let i = 0; i < times; i++) {
    await screen.getByText(name, { exact: true }).first().tap();
    await expect(screen.getByText(heading, { exact: true })).toBeVisible();
    await screen.getByText('home', { exact: true }).first().tap();
    await expect(screen.getByText(name, { exact: true }).first()).toBeVisible();
  }
}

test('clean screen', async ({ app, screen }) => {
  await app.open();
  await expect(screen.getByText('timer', { exact: true }).first()).toBeVisible();
  await leaktrailReset();
  await visit(screen, 'clean', 'Clean', 3);
  await leaktrailCheck({ name: 'e2e.com: clean screen', visits: 3 });
});

test('timer screen', async ({ screen }) => {
  await leaktrailReset();
  await visit(screen, 'timer', 'Timer leak', 3);
  await leaktrailCheck({ name: 'e2e.com: timer screen', visits: 3 });
});
