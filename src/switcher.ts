// The variant switcher: a small pill in the top corner that opens a list of every
// way to play. Picking one reloads the page into it; the couple link carries over.
import './switcher.css';
import { switchTo, VARIANTS } from './variants/registry';

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const ICON = `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><rect x="2.5" y="5.5" width="10" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7 3.5h8.5a2 2 0 0 1 2 2V14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`;

export function mountSwitcher(currentId: string) {
  if (VARIANTS.length < 2 || document.querySelector('.vsw')) return;
  const current = VARIANTS.find((v) => v.id === currentId) ?? VARIANTS[0];

  const SEEN = 'parisillion:switcher-seen';
  let seen = true;
  try {
    seen = localStorage.getItem(SEEN) === '1';
  } catch {
    /* private mode: show the plain pill */
  }
  const root = document.createElement('div');
  root.className = seen ? 'vsw' : 'vsw vsw-new';
  root.innerHTML = `
    <button type="button" class="vsw-pill" aria-haspopup="dialog" aria-label="Switch version. Now playing ${esc(current.name)}">
      ${ICON}<span class="vsw-pill-name">${esc(current.name)}</span>${seen ? '' : `<span class="vsw-pill-hint" aria-hidden="true">${VARIANTS.length} ways to play</span>`}
    </button>
    <dialog class="vsw-sheet" aria-labelledby="vsw-title">
      <form method="dialog" class="vsw-inner">
        <header class="vsw-head">
          <h2 id="vsw-title">Ways to play</h2>
          <button class="vsw-close" value="close" aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
          </button>
        </header>
        <p class="vsw-note">Your couple key works in every version.</p>
        <ul class="vsw-list">
          ${VARIANTS.map(
            (v) => `<li>
              <button type="button" class="vsw-item" data-variant="${esc(v.id)}" ${v.id === current.id ? 'aria-current="true"' : ''}>
                <span class="vsw-item-top"><span class="vsw-item-name">${esc(v.name)}</span>${
                  v.id === current.id ? '<span class="vsw-tag vsw-tag-on">Playing</span>' : v.tag ? `<span class="vsw-tag">${esc(v.tag)}</span>` : ''
                }</span>
                <span class="vsw-item-blurb">${esc(v.blurb)}</span>
              </button>
            </li>`,
          ).join('')}
        </ul>
      </form>
    </dialog>`;
  document.body.append(root);

  const pill = root.querySelector<HTMLButtonElement>('.vsw-pill')!;
  const sheet = root.querySelector<HTMLDialogElement>('.vsw-sheet')!;
  pill.addEventListener('click', () => {
    if (!seen) {
      seen = true;
      root.classList.remove('vsw-new');
      root.querySelector('.vsw-pill-hint')?.remove();
      try {
        localStorage.setItem(SEEN, '1');
      } catch {
        /* fine */
      }
    }
    if (typeof sheet.showModal === 'function') sheet.showModal();
    else sheet.setAttribute('open', '');
    root.querySelector<HTMLButtonElement>('.vsw-item[aria-current]')?.focus();
  });
  // A click on the backdrop closes the sheet.
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.close();
  });
  root.querySelectorAll<HTMLButtonElement>('.vsw-item').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.variant!;
      if (id === current.id) return sheet.close();
      b.classList.add('vsw-going');
      switchTo(id);
    }),
  );
}
