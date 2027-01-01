/**
 * Temporary credentials for the Cloudflare relay, so players on mobile data, or on Wi-Fi that blocks
 * direct traffic between devices, can still meet in a room. The key stays on the server. The browser
 * only sees credentials that expire.
 *
 * Needs CLOUDFLARE_TURN_KEY_ID and CLOUDFLARE_TURN_API_TOKEN. Without them it answers with STUN only,
 * which is enough when players can reach each other directly.
 */
const STUN: RTCIceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] },
];
const HOUR = 3600;

const answer = (iceServers: RTCIceServer[], relay: boolean) =>
  new Response(JSON.stringify({ iceServers, relay }), {
    headers: {
      'Content-Type': 'application/json',
      // Credentials last six hours, so an hour in the browser's cache leaves plenty for a race.
      'Cache-Control': relay ? `private, max-age=${HOUR}` : 'no-store',
    },
  });

export async function GET() {
  const key = process.env.CLOUDFLARE_TURN_KEY_ID,
    token = process.env.CLOUDFLARE_TURN_API_TOKEN;
  if (!key || !token) return answer(STUN, false);
  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${key}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 6 * HOUR }),
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!response.ok) throw new Error(`Cloudflare answered ${response.status}`);
    const { iceServers } = (await response.json()) as { iceServers: RTCIceServer[] };
    // Browsers block port 53, which Cloudflare also offers. Trying it only makes connecting slower.
    const servers = iceServers
      .map((server) => ({
        ...server,
        urls: [server.urls].flat().filter((url) => !/:53(\?|$)/.test(url)),
      }))
      .filter((server) => server.urls.length);
    return answer(servers, true);
  } catch (error) {
    console.error('No relay:', error);
    return answer(STUN, false);
  }
}
