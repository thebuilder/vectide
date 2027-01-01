import type { PeerOptions } from 'peerjs';

const STUN: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] },
];

/** All VITE_* values are public. Relay credentials come from `api/ice.ts` and expire. */
export async function peerOptions(): Promise<PeerOptions> {
  const env = import.meta.env;
  // PeerJS has relays of its own in its defaults, but their addresses are gone.
  const options: PeerOptions = { debug: 0, config: { iceServers: STUN } };
  if (env.VITE_PEER_HOST) {
    options.host = env.VITE_PEER_HOST;
    options.port = Number(env.VITE_PEER_PORT || 443);
    options.path = env.VITE_PEER_PATH || '/';
    options.secure = env.VITE_PEER_SECURE !== 'false';
  }
  // The development server has no functions, and local players reach each other directly.
  const address = env.VITE_ICE_SERVERS_URL || (env.PROD && '/api/ice');
  if (!address) return options;
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error(`The relay endpoint answered ${response.status}`);
    const { iceServers } = await response.json();
    if (
      !Array.isArray(iceServers) ||
      !iceServers.length ||
      iceServers.length > 10 ||
      !iceServers.every(
        (server: RTCIceServer) =>
          server &&
          (typeof server.urls === 'string' ||
            (Array.isArray(server.urls) &&
              server.urls.length > 0 &&
              server.urls.every((url) => typeof url === 'string'))),
      )
    )
      throw new Error('The relay configuration is invalid');
    options.config = { iceServers };
  } catch (error) {
    // Most players reach each other without a relay, so a room is still worth a try.
    console.warn('Connecting without a relay.', error);
  }
  return options;
}
