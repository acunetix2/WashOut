import { Html, html } from './html.ts';

/**
 * The only script on the site. The film plays by itself, except for people whose phone asks for less motion or less data: they see the picture.
 * The worker allows exactly this text and nothing else, so a change here needs no other step.
 */
export const SCRIPT = `(()=>{const v=document.querySelector('.film video');if(v&&(matchMedia('(prefers-reduced-motion:reduce)').matches||navigator.connection?.saveData))v.remove()})()`;
/** Real washing, silent and in a loop. The picture is its first frame, so nothing jumps when it starts. */
export const film = html`<div class="film"><picture><source media="(max-width: 760px)" srcset="/img/wash-phone.webp"><img src="/img/wash-1600.webp" width="1600" height="900" alt="Foam being brushed along the side of a black car, then the bonnet being dried by hand" fetchpriority="high"></picture>
<video autoplay muted loop playsinline preload="auto" tabindex="-1" aria-hidden="true"><source media="(max-width: 760px)" src="/video/wash-phone.mp4" type="video/mp4"><source src="/video/wash.mp4" type="video/mp4"></video></div>`;
export const filmScript = new Html(`<script>${SCRIPT}</script>`);
