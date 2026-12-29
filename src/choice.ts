import '@ui-sdk/web/segmented-control';
import '@ui-sdk/web/switch';

/** One pick from a short list: a radio group with a single Tab stop. Values are strings. */
export function choice(
  id: string,
  label: string,
  className: string,
  items: { value: string; html: string; attributes?: string }[],
) {
  return `<ui-segmented-control id="${id}" class="${className}" aria-label="${label}" loop="false">${items
    .map(
      ({ value, html, attributes = '' }) =>
        `<ui-segmented-control-item value="${value}" ${attributes}>${html}</ui-segmented-control-item>`,
    )
    .join('')}</ui-segmented-control>`;
}

const group = (id: string) =>
  document.getElementById(id) as HTMLElementTagNameMap['ui-segmented-control'];

/** Shows a value without reporting it back as a choice. */
export function showChoice(id: string, value: string | number) {
  const control = group(id),
    next = String(value);
  if (control.value === next) return;
  // A disabled group ignores new values, but guests must still see what the host picks.
  const { disabled } = control;
  control.disabled = false;
  control.value = next;
  control.disabled = disabled;
}

export function onChoice(id: string, pick: (value: string) => void) {
  group(id).addEventListener('valuechange', (event) => {
    if (event.detail.value !== null) pick(event.detail.value);
  });
}

export const toggle = (id: string, labelledBy: string, on = true) =>
  `<ui-switch id="${id}" class="switch" aria-labelledby="${labelledBy}" ${on ? 'default-checked' : ''}><ui-switch-thumb></ui-switch-thumb></ui-switch>`;

export const toggleElement = (id: string) =>
  document.getElementById(id) as HTMLElementTagNameMap['ui-switch'];
