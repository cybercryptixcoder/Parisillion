// Entry point: loads the variant picked for this visit, then adds the switcher.
import { activeVariant } from './variants/registry';
import { mountSwitcher } from './switcher';

const variant = activeVariant();
document.documentElement.dataset.variant = variant.id;

variant
  .load()
  .catch((e) => {
    console.error('variant failed to load', e);
    document.body.innerHTML = `<main style="padding:2rem;font:1.1rem system-ui;color:#fff;background:#28366a;min-height:100vh">
      <p>This version of Parisillion didn’t load. <a style="color:#f3b244" href="/?v=classic">Play the classic game</a>.</p></main>`;
  })
  .finally(() => mountSwitcher(variant.id));
