import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GET } from '../api/ice';
import { peerOptions } from '../src/multiplayer/config';

const fetched = vi.fn();
beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
const keys = () => {
  vi.stubEnv('CLOUDFLARE_TURN_KEY_ID', 'key');
  vi.stubEnv('CLOUDFLARE_TURN_API_TOKEN', 'secret');
};

it('hands out temporary relay credentials and keeps the key to itself', async () => {
  keys();
  const urls = ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53'];
  fetched.mockResolvedValue(
    Response.json({ iceServers: [{ urls, username: 'guest', credential: 'pass' }] }),
  );
  const text = await (await GET()).text();
  expect(JSON.parse(text)).toEqual({
    iceServers: [{ urls: [urls[0]], username: 'guest', credential: 'pass' }],
    relay: true,
  });
  expect(text).not.toContain('secret');
});
it('answers with direct connections only when there is no key or Cloudflare refuses it', async () => {
  vi.stubEnv('CLOUDFLARE_TURN_KEY_ID', '');
  expect((await (await GET()).json()).relay).toBe(false);
  expect(fetched).not.toHaveBeenCalled();
  keys();
  fetched.mockResolvedValue(new Response('', { status: 401 }));
  const response = await GET();
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect((await response.json()).relay).toBe(false);
});
it('opens a room with the relay, and without one when the endpoint is down', async () => {
  vi.stubEnv('PROD', true);
  const iceServers = [{ urls: ['turn:example.com'], username: 'guest', credential: 'pass' }];
  fetched.mockResolvedValueOnce(Response.json({ iceServers }));
  expect((await peerOptions()).config).toEqual({ iceServers });
  expect(fetched.mock.calls[0][0]).toBe('/api/ice');
  for (const broken of [new Response('', { status: 500 }), Response.json({ iceServers: [] })]) {
    fetched.mockResolvedValueOnce(broken);
    expect((await peerOptions()).config.iceServers[0].urls[0]).toMatch(/^stun:/);
  }
});
