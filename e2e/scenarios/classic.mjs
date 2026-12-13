// Classic: A links the couple, B joins from the link, both answer seven questions,
// both guess all seven, and both see the final results.

const ANSWERS = ['Pad thai', 'Grandma’s kitchen', 'State College', 'Coffee first', 'My sister', 'Learn the cello', 'Our first trip'];
const GUESSES = ['pad thai', 'a kitchen', 'Bangalore', 'coffee', 'her sister', 'piano', 'the first trip'];

async function answerAll(t, p, who) {
  await p.getByRole('button', { name: /Answer my questions/ }).click();
  for (let i = 0; i < 7; i++) {
    await p.locator('#ans').fill(ANSWERS[i] + (who ? '' : ''));
    if (i === 0) await t.screenshot(p, `${who}-answer-q1`);
    await p.locator('form[data-form="answer"] button[type="submit"]').click();
    if (i < 6) await p.locator('#ans').waitFor();
  }
}

async function guessAll(t, p, who) {
  await p.getByRole('button', { name: /Start guessing|Keep guessing/ }).click();
  for (let i = 0; i < 7; i++) {
    await p.locator('#g').fill(GUESSES[i]);
    if (i === 0) await t.screenshot(p, `${who}-guess-q1`);
    await p.locator('form[data-form="guess"] button[type="submit"]').click();
    await p.locator('#next-q').waitFor({ timeout: 45_000 });
    if (i === 2) await t.screenshot(p, `${who}-reveal-q3`);
    await p.locator('#next-q').click();
  }
}

export async function run(t) {
  const { A, B, BASE } = t;
  await A.goto(BASE + '/?v=classic');
  await A.getByRole('button', { name: 'Start as a couple' }).waitFor();
  await t.screenshot(A, 'A-home');

  await A.getByRole('button', { name: 'Start as a couple' }).click();
  await A.locator('#nameA').fill('Asha');
  await A.locator('#nameB').fill('Ravi');
  await A.locator('form[data-form="create"] button[type="submit"]').click();
  const plaque = A.locator('.key-plaque');
  await plaque.waitFor();
  const key = (await plaque.textContent()).replace(/[^a-z0-9]/g, '');
  t.check(key.length === 8, 'couple key shown after linking');
  await t.screenshot(A, 'A-invite');

  await B.goto(`${BASE}/?v=classic#c=${key}`);
  await B.getByRole('button', { name: 'Ravi', exact: true }).click();
  await t.screenshot(B, 'B-lobby');

  await A.getByRole('button', { name: 'Continue' }).click();
  await A.getByRole('button', { name: /Start round 1/ }).click();
  await answerAll(t, A, 'A');
  await t.screenshot(A, 'A-waiting');

  await B.reload();
  await answerAll(t, B, 'B');

  await A.reload();
  await guessAll(t, A, 'A');
  await B.reload();
  await guessAll(t, B, 'B');

  await A.reload();
  await A.getByRole('button', { name: /See round 1 again/ }).click().catch(() => {});
  await t.screenshot(A, 'A-results');
  await t.screenshot(B, 'B-results');
  t.check(await B.locator('.screen.results').count(), 'B reaches the results screen');
}
