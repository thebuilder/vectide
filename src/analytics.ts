import { inject } from '@pageflock/analytics';

/** Whoever holds a room code can join, so an invitation stays out of the reported address. */
export function withoutRoomCode<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  if (!url.searchParams.has('join')) return event;
  url.searchParams.delete('join');
  return { ...event, url: url.href };
}
export const startPageflock = () =>
  inject({ site: 'vectide-thebuilder-dk', beforeSend: withoutRoomCode });
