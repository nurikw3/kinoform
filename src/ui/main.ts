import '@fontsource-variable/golos-text';
import '@fontsource-variable/jetbrains-mono';
import './tokens.css';
import './page.css';
import './timeline.css';
import './issues.css';
import { byId, element, showFailure } from './format.ts';
import { PAIRS, pairFromSearch } from './pairs.ts';
import type { Pair } from './pairs.ts';

let current = pairFromSearch(location.search);
let show: ((pair: Pair) => void) | undefined;

const switcher = byId('switcher');
const links = new Map<Pair, HTMLAnchorElement>();

/** Everything known without loading a scene changes at once. */
function mark(pair: Pair): void {
  for (const [other, link] of links) {
    if (other === pair) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  byId('before').querySelector('h2')!.textContent = pair.beforeLabel;
  byId('after').querySelector('h2')!.textContent = pair.afterLabel;
}

function open(pair: Pair): void {
  if (pair === current) return;
  current = pair;
  mark(pair);
  show?.(pair);
}

for (const pair of PAIRS) {
  const link = element('a', 'switch', pair.id[0]!.toUpperCase() + pair.id.slice(1));
  link.href = `?scene=${encodeURIComponent(pair.id)}`;
  link.addEventListener('click', (event) => {
    // Modified clicks keep their browser meaning: new tab, new window.
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (pair === current) return;
    history.pushState(null, '', link.href);
    open(pair);
  });
  links.set(pair, link);
  switcher.append(link);
}
switcher.hidden = PAIRS.length < 2;
window.addEventListener('popstate', () => open(pairFromSearch(location.search)));
mark(current);

// Three.js, Rapier and the scenes are heavy: the page is readable before they arrive.
import('./player.ts').then(({ createPlayer }) => {
  show = createPlayer();
  show(current);
}).catch(showFailure);
