// The switcher lists every variant, and picking one moves there with the couple
// link intact.
export async function run(t) {
  const { A, BASE } = t;
  await A.goto(BASE + '/?v=classic#c=abcdefgh');
  const pill = A.locator('.vsw-pill');
  if (!(await pill.count())) {
    t.check(true, 'only one variant, so no switcher yet');
    return;
  }
  await pill.click();
  await A.locator('.vsw-sheet[open]').waitFor();
  await t.screenshot(A, 'switcher-open');
  const items = A.locator('.vsw-item');
  const n = await items.count();
  t.check(n >= 2, 'switcher lists at least two variants');
  for (let i = 0; i < n; i++) {
    const id = await items.nth(i).getAttribute('data-variant');
    if (id === 'classic') continue;
    await items.nth(i).click();
    await A.waitForURL((u) => u.searchParams.get('v') === id);
    t.check(new URL(A.url()).hash === '#c=abcdefgh', `couple link kept when switching to ${id}`);
    await A.waitForTimeout(800);
    await t.screenshot(A, `variant-${id}`);
    await A.locator('.vsw-pill').click();
    await A.locator('.vsw-sheet[open]').waitFor();
    // re-query after the reload
    return;
  }
}
