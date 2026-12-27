import '@ui-sdk/web/select';
import './color-picker.css';
import { COLORS, COLOR_NAMES } from './game/colors';

const swatch = (i: number) =>
  `<span class="swatch" style="--craft-color:${COLORS[i]}" aria-hidden="true"></span>`;

/** A select that opens as a small grid, so every craft color is in view at once. */
export const colorPicker = (id: string, label: string) =>
  `<ui-select id="${id}" class="color-picker" default-value="0" loop="false"><ui-select-trigger><button type="button" aria-label="${label}"><ui-select-value-icon></ui-select-value-icon><ui-select-value></ui-select-value><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="m3 10 5-5 5 5"/></svg></button></ui-select-trigger><ui-select-content class="color-grid" side="top" align="end" side-offset="6" collision-padding="12" aria-label="${label}">${COLOR_NAMES.map(
    (name, i) =>
      `<ui-select-item value="${i}"><ui-select-item-icon>${swatch(i)}</ui-select-item-icon>${name}</ui-select-item>`,
  ).join('')}</ui-select-content></ui-select>`;

const picker = (id: string) => document.getElementById(id) as HTMLElementTagNameMap['ui-select'];

/** Shows a color without reporting it back as a choice. */
export function showColor(id: string, color: number) {
  const value = String(color);
  if (picker(id).value !== value) picker(id).value = value;
}

export function onColor(id: string, pick: (color: number) => void) {
  picker(id).addEventListener('valuechange', ({ detail }) => {
    if (detail.reason === 'item-press' || detail.reason === 'list-navigation')
      pick(Number(detail.value));
  });
}

/** The open color grid, if any. It sits above everything else, so directions stay inside it. */
export const openPicker = () =>
  [...document.querySelectorAll<HTMLElementTagNameMap['ui-select']>('ui-select')].find(
    (select) => select.open,
  );
