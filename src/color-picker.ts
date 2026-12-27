import { choice } from './choice';
import { COLORS, COLOR_NAMES } from './game/colors';

export const colorPicker = (id: string, label: string) =>
  choice(
    id,
    label,
    'color-picker',
    COLORS.map((color, i) => ({
      value: String(i),
      html: '',
      attributes: `style="--craft-color:${color}" aria-label="${COLOR_NAMES[i]}"`,
    })),
  );
