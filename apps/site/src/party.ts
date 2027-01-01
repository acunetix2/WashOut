import type { Holiday } from './holidays.ts';
import { Html } from './html.ts';

const COLOURS = {
  fireworks: ['#ff8500', '#ffd27a', '#8fc1ff', '#ffffff', '#ff6f91'], flag: ['#111111', '#d0021b', '#1e8a3c', '#ffffff'], leaves: ['#2f9e57', '#7cc36a', '#1c6b3c', '#c5dd7a'],
  stars: ['#ffd27a', '#ffb347', '#fff3d1'], moon: ['#fff3d1', '#ffd27a'], petals: ['#ffd9e5', '#ffffff', '#ffe08a', '#d7c4ff'], paper: ['#ff8500', '#ffffff', '#ffc37a', '#8fb8f2'],
};
/** The celebration over the top picture. The page has no scripts, so every piece is written here and moved by styles. */
export function party({ party: kind }: Holiday): Html {
  if (!kind) return new Html('');
  let seed = 7;
  const r = (from: number, to: number) => { seed = (seed * 16807) % 2147483647; return +(from + (seed / 2147483647) * (to - from)).toFixed(2); };
  const c = COLOURS[kind], colour = (i: number) => c[i % c.length]!, many = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const inner = kind === 'fireworks'
    ? [[22, 30], [72, 22], [48, 42], [85, 46], [12, 52], [60, 16]].map(([x, y], b) => `<b style="left:${x}%;top:${y}%;--d:${(0.5 + b * 0.75).toFixed(2)}s;--c:${colour(b)}">${many(22, (i) => `<i style="--a:${(i * 360) / 22}deg;--far:${i % 2 ? 9 : 14}"></i>`)}</b>`).join('')
    : kind === 'moon'
      ? `<em></em>${many(34, () => `<i style="left:${r(2, 98)}%;top:${r(4, 62)}%;--s:${r(5, 13)}px;--d:${r(0, 2.4)}s;--c:${colour(Math.floor(r(0, 2)))}"></i>`)}`
      : many(96, (i) => `<i style="left:${r(-2, 100)}%;--s:${r(10, 20)}px;--d:${r(0, 2.6)}s;--t:${r(3.4, 5.6)}s;--sway:${r(-90, 90)}px;--turn:${r(300, 1100)}deg;--c:${colour(i)}"></i>`);
  return new Html(`<div class="party ${kind}" aria-hidden="true">${inner}</div>`);
}
