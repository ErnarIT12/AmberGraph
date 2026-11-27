import { expect, test, type Page } from '@playwright/test';
import { installFakeTauri } from './fakeTauri';
import { nav } from './nav';

const panel = (page: Page) => page.getByRole('complementary', { name: 'Concept details' });
const node = (page: Page, title: string) =>
  page.getByRole('main').getByRole('button', { name: new RegExp(`^${title}: `) });

/** The layout is computed in animation frames; wait until the nodes have their places. */
const settled = (page: Page) =>
  expect(page.getByRole('group', { name: /Memory graph with/ })).not.toHaveAttribute('aria-busy');

/** Opens Graph on the scripted calculus concepts. */
async function openGraph(page: Page) {
  await installFakeTauri(page, { seeded: true, graph: true });
  await page.goto('/');
  await nav(page, 'Graph').click();
  await expect(node(page, 'Derivative')).toBeVisible();
  await settled(page);
}

test('without concepts the Graph points to the Library', async ({ page }) => {
  await installFakeTauri(page, { seeded: true });
  await page.goto('/');
  await nav(page, 'Graph').click();
  await expect(
    page.getByRole('heading', { name: 'Your graph grows from your sources' }),
  ).toBeVisible();
  await expect(page.getByText('Demo data')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open Library' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Library');
});

test('real concepts are nodes with titles and memory, spread over the canvas', async ({ page }) => {
  await openGraph(page);
  await expect(page.getByText('Demo data')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Memory graph with 12 concepts' })).toBeVisible();
  await expect(node(page, 'Derivative')).toHaveAttribute('aria-label', 'Derivative: 72% retained');
  await expect(node(page, 'Taylor series')).toHaveAttribute(
    'aria-label',
    'Taylor series: not studied yet',
  );
  const svg = page.getByRole('group', { name: /Memory graph with/ });
  await expect(svg.getByText('Tangent line', { exact: true })).toBeVisible();
  await expect(svg.getByText(/^Fundamental.*…$/)).toBeVisible();

  // The force layout spreads the nodes: none on top of another, all inside the canvas.
  const canvas = (await svg.boundingBox())!;
  const centres = await Promise.all(
    (await page.locator('svg [data-concept-id] circle:last-of-type').all()).map(async (c) => {
      const box = (await c.boundingBox())!;
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }),
  );
  expect(centres).toHaveLength(12);
  for (const [i, a] of centres.entries()) {
    expect(a.x).toBeGreaterThan(canvas.x);
    expect(a.x).toBeLessThan(canvas.x + canvas.width);
    expect(a.y).toBeGreaterThan(canvas.y);
    expect(a.y).toBeLessThan(canvas.y + canvas.height);
    for (const b of centres.slice(i + 1))
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
  }
  // Nodes are one neutral colour until "Colour by memory" is on.
  await expect(page.getByRole('region', { name: 'Memory strength' })).toHaveCount(0);
});

test('selecting a node opens the panel; Builds on selects the neighbour; Esc returns focus', async ({
  page,
}) => {
  await openGraph(page);
  await node(page, 'Derivative').click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: 'Derivative' })).toBeVisible();
  await expect(panel(page)).toContainText(/Retention 72% · next review/);
  await expect(panel(page)).toContainText('Derivative is explained in the calculus notes.');
  await expect(panel(page).getByText('Leads to')).toBeVisible();
  await expect(panel(page).getByText('Calculus notes', { exact: true })).toBeVisible();

  await panel(page).getByRole('button', { name: 'Limit' }).click();
  await expect(panel(page).getByRole('heading', { name: 'Limit' })).toBeVisible();
  await expect(node(page, 'Limit')).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page)).not.toContainText('Builds on');
  await expect(panel(page)).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(node(page, 'Limit')).toBeFocused();
});

test('a node opens from the keyboard and a never-studied concept says so', async ({ page }) => {
  await openGraph(page);
  await node(page, 'Matrices').focus();
  await page.keyboard.press('Enter');
  await expect(panel(page)).toContainText('Not studied yet');
  await expect(panel(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(node(page, 'Matrices')).toBeFocused();
});

test('Open passage shows the reader with the quote highlighted', async ({ page }) => {
  await openGraph(page);
  await node(page, 'Derivative').click();
  await panel(page)
    .getByRole('button', { name: /Open passage/ })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Calculus notes');
  await expect(page.getByRole('article').locator('mark')).toHaveText(
    'The derivative measures how fast a function changes.',
  );
});

test('the list view shows the same concepts in groups and opens the panel by keyboard', async ({
  page,
}) => {
  await openGraph(page);
  await page.getByRole('radio', { name: 'List' }).click();
  for (const name of ['Foundations', 'Step 2', 'Step 3', 'Step 4', 'Not linked yet']) {
    await expect(page.getByRole('heading', { name })).toBeVisible();
  }
  const rows = page.getByRole('main').getByRole('button', { pressed: false });
  await expect(rows).toHaveCount(12);
  const derivative = page.getByRole('button', { name: /^Derivative/ });
  await expect(derivative).toContainText('Builds on: Limit, Continuity');
  await expect(derivative).toContainText('72% retained');
  await expect(page.getByRole('button', { name: /^Matrices/ })).toContainText('Not studied');

  await derivative.focus();
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { name: 'Derivative' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(derivative).toBeFocused();
});

test('dragging the background pans the canvas and Fit brings it back', async ({ page }) => {
  await openGraph(page);
  const canvas = page.getByRole('group', { name: /Memory graph with/ });
  const before = (await canvas.boundingBox())!;
  await page.mouse.move(before.x + 40, before.y + 40);
  await page.mouse.down();
  await page.mouse.move(before.x + 140, before.y + 90, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await canvas.boundingBox())!.x).toBeCloseTo(before.x + 100, 0);
  const fit = page.getByRole('button', { name: 'Fit to view' });
  await expect(fit).toBeEnabled();
  await fit.click();
  await expect.poll(async () => (await canvas.boundingBox())!.x).toBeCloseTo(before.x, 0);
});

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The legend only shows while nodes are coloured by memory. */
const withMemoryColour = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem('amber.graph.settings', JSON.stringify({ memoryColour: true })),
  );

/** Nothing the canvas draws sits under the legend, the zoom capsule or the open panel. */
async function expectNoOverlap(page: Page, withPanel: boolean) {
  const overlays = [
    page.getByRole('region', { name: 'Memory strength' }),
    page.getByRole('group', { name: 'Zoom' }),
    ...(withPanel ? [panel(page)] : []),
  ];
  const boxes = await Promise.all(overlays.map(async (o) => (await o.boundingBox())!));
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) expect(overlaps(a, b)).toBe(false);
    for (const n of await page.locator('svg [data-concept-id]').all()) {
      expect(overlaps(a, (await n.boundingBox())!)).toBe(false);
    }
  }
}

test('at the smallest window the legend is a chip and nothing overlaps', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no sliding while we measure
  await withMemoryColour(page);
  await page.setViewportSize({ width: 960, height: 640 });
  await openGraph(page);
  const chip = page.getByRole('button', { name: 'Memory strength' });
  await expect(chip).toHaveAttribute('aria-expanded', 'false');
  await expectNoOverlap(page, false);
  await node(page, 'Derivative').click();
  await expect(panel(page)).toBeVisible();
  await expectNoOverlap(page, true);
  await chip.click();
  await expect(page.getByText('Not studied', { exact: true })).toBeVisible();
});

test('in a wide window the legend is open and the graph is fitted beside it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withMemoryColour(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await openGraph(page);
  await expect(page.getByRole('button', { name: 'Memory strength' })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expectNoOverlap(page, false);
  await node(page, 'Derivative').click();
  await expect(page.getByRole('button', { name: 'Memory strength' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expectNoOverlap(page, true);
});

test('labels stay the same size on screen whatever the window size', async ({ page }) => {
  const labelHeight = async () =>
    (await page
      .getByRole('group', { name: /Memory graph with/ })
      .getByText('Limit', { exact: true })
      .boundingBox())!.height;
  await page.setViewportSize({ width: 1280, height: 800 });
  await openGraph(page);
  const wide = await labelHeight();
  await page.setViewportSize({ width: 960, height: 640 });
  await expect.poll(labelHeight).toBeCloseTo(wide, 0);
});

test('the graph is one Tab stop and arrows move to the nearest node in that direction', async ({
  page,
}) => {
  await openGraph(page);
  const focused = page.locator('svg [data-concept-id]:focus');
  const centreX = async () => {
    const box = (await focused.locator('circle:last-of-type').boundingBox())!;
    return box.x + box.width / 2;
  };
  await node(page, 'Derivative').focus();
  const start = await centreX();
  for (const [key, side] of [
    ['ArrowRight', 1],
    ['ArrowLeft', -1],
  ] as const) {
    await node(page, 'Derivative').focus();
    await page.keyboard.press(key);
    if ((await focused.getAttribute('aria-label'))?.startsWith('Derivative: ')) continue; // nothing there
    expect(Math.sign((await centreX()) - start)).toBe(side);
  }
  await page.keyboard.press('End');
  await expect(focused).toHaveAttribute('aria-label', /^Matrices: /);
  await page.keyboard.press('Home');
  await expect(focused).toHaveAttribute('aria-label', /^Limit: /);

  // Only one node is in the Tab order: Tab from it leaves the graph.
  await expect(page.locator('svg [data-concept-id][tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-concept-id]:focus')).toHaveCount(0);
});

test('hovering or focusing a node dims the unrelated ones and Esc clears it', async ({ page }) => {
  await openGraph(page);
  const dimmed = page.locator('svg [data-concept-id][data-dimmed]');
  await expect(dimmed).toHaveCount(0);
  await node(page, 'Derivative').locator('circle:last-of-type').hover();
  // Derivative builds on Limit and Continuity; Matrices has no link to it.
  await expect(node(page, 'Matrices')).toHaveAttribute('data-dimmed', 'true');
  await expect(node(page, 'Limit')).not.toHaveAttribute('data-dimmed');
  await expect(node(page, 'Derivative')).not.toHaveAttribute('data-dimmed');
  await expect(dimmed).toHaveCount(12 - 1 - 2 - 6); // itself, two prerequisites, six leading to
  await page.mouse.move(0, 0);
  await expect(dimmed).toHaveCount(0);

  await node(page, 'Matrices').focus();
  await expect(node(page, 'Derivative')).toHaveAttribute('data-dimmed', 'true');
  await page.keyboard.press('Escape');
  await expect(dimmed).toHaveCount(0);
});

test('a node can be dragged and stays where it is dropped; a drag is not a click', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openGraph(page);
  const circle = node(page, 'Matrices').locator('circle:last-of-type');
  const centre = async () => {
    const box = (await circle.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await centre();
  const to = { x: from.x - 120, y: from.y - 90 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  const after = await centre();
  expect(Math.hypot(after.x - to.x, after.y - to.y)).toBeLessThan(6);
  await expect(panel(page)).toBeHidden();
  await expect(node(page, 'Matrices')).toHaveAttribute('aria-pressed', 'false');
});

test('dropping a node makes its neighbours spring', async ({ page }) => {
  await openGraph(page);
  const centre = async (title: string) => {
    const box = (await node(page, title).locator('circle:last-of-type').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const neighbour = await centre('Continuity');
  const from = await centre('Derivative');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 220, from.y + 160, { steps: 8 });
  await page.waitForTimeout(400);
  const during = await centre('Continuity');
  await page.mouse.up();
  expect(Math.hypot(during.x - neighbour.x, during.y - neighbour.y)).toBeGreaterThan(8);
});

test('settings: filter by notebook, labels, memory colour and forces', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await installFakeTauri(page, {
    seeded: true,
    graph: true,
    notebooks: {
      seed: [
        { title: 'Calculus', sources: ['calc'] },
        { title: 'Lectures', sources: ['lec'], excluded: [] },
      ],
    },
  });
  await page.goto('/');
  await nav(page, 'Graph').click();
  await expect(node(page, 'Derivative')).toBeVisible();
  await settled(page);
  const svg = page.getByRole('group', { name: /Memory graph with/ });

  await page.getByRole('button', { name: 'Graph settings' }).click();
  const settings = page.getByRole('complementary', { name: 'Graph settings' });
  await expect(settings).toBeVisible();

  await settings.getByLabel('Notebook').selectOption({ label: 'Lectures' });
  await expect(page.getByRole('group', { name: 'Memory graph with 2 concepts' })).toBeVisible();
  await expect(node(page, 'Derivative')).toHaveCount(0);
  await expect(node(page, 'Matrices')).toBeVisible();
  await settings.getByLabel('Notebook').selectOption({ label: 'All notebooks' });
  await expect(page.getByRole('group', { name: 'Memory graph with 12 concepts' })).toBeVisible();

  // Memory colour is off by default; turning it on shows the legend.
  const colour = settings.getByRole('checkbox', { name: 'Colour by memory' });
  await expect(colour).not.toBeChecked();
  await colour.check();
  await expect(page.getByRole('region', { name: 'Memory strength' })).toBeVisible();

  const labels = settings.getByRole('checkbox', { name: 'Show labels' });
  await expect(svg.locator('text').first()).toBeVisible();
  await labels.uncheck();
  await expect(svg.locator('text')).toHaveCount(0);

  // More repulsion spreads the nodes further apart.
  const distance = async () => {
    const [a, b] = await Promise.all(
      ['Limit', 'Matrices'].map(async (title) => (await node(page, title).boundingBox())!),
    );
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const before = await distance();
  await settings.getByLabel('Repulsion').fill('800');
  await expect.poll(distance).not.toBeCloseTo(before, -1);

  // The choices are kept for the next visit on this device.
  await page.reload();
  await nav(page, 'Graph').click();
  await expect(node(page, 'Derivative')).toBeVisible();
  await settled(page);
  await expect(svg.locator('text')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Memory strength' })).toBeVisible();

  await page.getByRole('button', { name: 'Graph settings' }).click();
  await page.keyboard.press('Escape');
  await expect(settings).toBeHidden();
});

test('clicking the empty background closes the panel; a drag does not', async ({ page }) => {
  await openGraph(page);
  await node(page, 'Derivative').click();
  await expect(panel(page)).toBeVisible();
  const canvas = (await page.getByRole('group', { name: /Memory graph with/ }).boundingBox())!;
  await page.mouse.move(canvas.x + 20, canvas.y + 20);
  await page.mouse.down();
  await page.mouse.move(canvas.x + 60, canvas.y + 50, { steps: 3 });
  await page.mouse.up();
  await expect(panel(page)).toBeVisible();
  await page.mouse.click(canvas.x + 20, canvas.y + 20);
  await expect(panel(page)).toBeHidden();
});

test('pinch or Ctrl+scroll zooms around the cursor, scroll pans, Ctrl+0 fits', async ({ page }) => {
  await openGraph(page);
  const zoom = page.getByRole('group', { name: 'Zoom' });
  const canvas = page.getByRole('group', { name: /Memory graph with/ });
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + 100, box.y + 100); // focus the canvas
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect(zoom).not.toContainText('100%');
  await page.keyboard.press('Control+0');
  await expect(zoom).toContainText('100%');
  await page.keyboard.press('Control+=');
  await expect(zoom).toContainText('120%');
  await page.keyboard.press('Control+-');
  await expect(zoom).toContainText('100%');

  const before = (await canvas.boundingBox())!;
  await page.mouse.wheel(0, 60);
  await expect.poll(async () => (await canvas.boundingBox())!.y).toBeCloseTo(before.y - 60, 0);
});

test('demo data still shows the sample graph with its badge', async ({ page }) => {
  await page.goto('/?demo=1');
  await nav(page, 'Graph').click();
  await expect(page.getByText('Demo data')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Neuron: 96% retained' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'List' })).toHaveCount(0);
});
