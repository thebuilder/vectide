import '@ui-sdk/web/slider';

/** A 0 to 100 slider with its name and value above the track. */
export const volumeSlider = (id: string, label: string) =>
  `<ui-slider id="${id}" min="0" max="100" step="1"><div class="volume-label"><span>${label}</span><ui-slider-value></ui-slider-value></div><ui-slider-control><ui-slider-track><ui-slider-indicator></ui-slider-indicator><ui-slider-thumb aria-label="${label}"></ui-slider-thumb></ui-slider-track></ui-slider-control></ui-slider>`;

/** Shows a level between 0 and 1 and reports every change to it. */
export function bindVolume(id: string, level: number, change: (level: number) => void) {
  const slider = document.getElementById(id) as HTMLElementTagNameMap['ui-slider'];
  slider.format = (value) => `${value}%`;
  slider.value = Math.round(level * 100);
  slider.addEventListener('valuechange', (event) => change(Number(event.detail.value) / 100));
}
