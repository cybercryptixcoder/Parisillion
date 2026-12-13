import { compareWords, normalise } from '../../src/shared/meme';
import { tooClose, styleLike } from '../../src/shared/vrai';
import { fqClueProblem, fqTier } from '../../src/shared/frequence';
const fns: Record<string, (...a: any[]) => any> = { compareWords, normalise, tooClose, styleLike, fqClueProblem, fqTier };
let buf = '';
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', () => {
  const calls = JSON.parse(buf) as [string, any[]][];
  process.stdout.write(JSON.stringify(calls.map(([f, args]) => fns[f](...args))));
});
