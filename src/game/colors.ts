/** Craft colors. The first six are the solo field in rider order. */
export const COLORS = [
  '#86fadd',
  '#ff5b82',
  '#ffbc57',
  '#b890ff',
  '#8dbdf5',
  '#ffffff',
  '#d5ef64',
  '#fa92da',
  '#50c7ed',
  '#ffa078',
  '#49c99a',
  '#e3bcf5',
] as const;
export const COLOR_NAMES = [
  'Mint',
  'Pink',
  'Gold',
  'Violet',
  'Blue',
  'White',
  'Lime',
  'Rose',
  'Aqua',
  'Orange',
  'Jade',
  'Lilac',
] as const;

/** The solo color for a rider. A rival whose usual color the player picked takes the player's. */
export function fieldColor(id: number, playerColor: number): string {
  if (id === 0) return COLORS[playerColor];
  return COLORS[id === playerColor ? 0 : id];
}
