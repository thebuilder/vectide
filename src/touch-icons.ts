/** Filled drawings for the thumb buttons. They have to read at a glance at about 50 pixels. */
const icon = (width: number, height: number, shapes: string) =>
  `<svg viewBox="0 0 ${width} ${height}" fill="currentColor" aria-hidden="true">${shapes}</svg>`;
const sweep = (path: string, width: number) =>
  `<path d="${path}" fill="none" stroke="currentColor" stroke-width="${width}"/>`;

/** A craft and rider going over backwards. */
export const STUNT_ICON = icon(
  64,
  58,
  `<g transform="translate(35 36) rotate(-38) scale(1.12)">
    <path d="M-21 2-19-4-8-4-5-8 3-8 7-12 10-10 9-6 22-2C19 4 14 8 8 8H-14C-18 8-21 6-21 2Z"/>
    <path d="M-9-7-3-13-7-22-1-26 9-15 7-12.5-1-17 2-11-3-7Z"/><circle cx="4" cy="-28" r="4.6"/>
  </g>${sweep('M7 34C4 22 6 12 11 5', 5)}<path d="M0 32 15 29 9 43Z"/>`,
);
/** Back to the flag of the last gate. */
export const RESET_ICON = icon(
  60,
  48,
  `<path d="M7 2h5v36H7z"/><path d="M11 3 29 11 11 19Z"/><path d="M0 37h19l-4 10H4Z"/>
  ${sweep('M34 13h9a11 11 0 0 1 0 22h-7', 6)}<path d="M38 24v22L23 35Z"/>`,
);
/** Water thrown forward by the reversed jet. */
export const BRAKE_ICON = icon(
  48,
  34,
  `<path d="M4 0 24 11 44 0v8L24 19 4 8Zm0 15 20 11 20-11v8L24 34 4 23Z"/>`,
);
