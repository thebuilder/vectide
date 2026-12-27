const TORPEDO =
  '<path d="M12 2.5c2.4 1.8 3.4 4.4 3.4 7.4V17H8.6V9.9c0-3 1-5.6 3.4-7.4Z"/><path d="m8.6 13.5-3.1 3.7V20l3.1-1.5m6.8-5 3.1 3.7V20l-3.1-1.5M10 20.2v1.3m4-1.3v1.3"/>';
const WAVES = (y: number) =>
  `<path d="M2 ${y}c1.7 0 1.7-2.2 3.3-2.2S7 ${y} 8.7 ${y}s1.7-2.2 3.3-2.2S13.7 ${y} 15.3 ${y}s1.7-2.2 3.4-2.2S20.3 ${y} 22 ${y}"/>`;

/** Drawn by hand, because phones swap symbol characters for emoji. Indexed like `ITEMS`. */
const SHAPES = [
  '',
  TORPEDO,
  `<g transform="translate(5.4 5.4) scale(.55)">${TORPEDO}</g><path d="M2.5 7.5v-5h5m9 0h5v5m0 9v5h-5m-9 0h-5v-5"/>`,
  '<circle cx="12" cy="12" r="5.4" fill="currentColor"/><path d="M12 6.5V2m0 20v-4.5M6.5 12H2m20 0h-4.5M8.1 8.1 4.9 4.9m14.2 14.2-3.2-3.2m0-7.8 3.2-3.2M4.9 19.1l3.2-3.2"/>',
  '<path d="m3 5 7 7-7 7m9-14 7 7-7 7"/>',
  `<path d="m4 2.5 5.5 5.5L4 13.5m8-11L17.5 8 12 13.5"/>${WAVES(20)}`,
  `${WAVES(7)}${WAVES(13.5)}${WAVES(20)}`,
  '<path d="M12 2.5 20 5.5V12c0 4.5-3.2 7.6-8 9.5-4.8-1.9-8-5-8-9.5V5.5Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
];

export const itemIcon = (item: number) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">${SHAPES[item]}</svg>`;
