import { defineConfig } from '@playwright/test';

// Online play looks for its server here, so the tests never reach the public one.
const env = { VITE_PEER_HOST: '127.0.0.1', VITE_PEER_PORT: '9001', VITE_PEER_SECURE: 'false' };

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  timeout: 60_000,
  use: {
    baseURL: 'http://127.0.0.1:5184',
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
    launchOptions: {
      args: [
        ...(process.env.PLAYWRIGHT_GPU ? [`--use-angle=${process.env.PLAYWRIGHT_GPU}`] : []),
        // Two pages race each other online, and only one of them can be in front.
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        // Local network names do not resolve in every container.
        '--disable-features=WebRtcHideLocalIpsWithMdns',
      ],
    },
  },
  webServer: [
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5184 --strictPort',
      url: 'http://127.0.0.1:5184',
      env,
    },
    {
      command: 'node node_modules/peer/dist/bin/peerjs.js --host 127.0.0.1 --port 9001',
      url: 'http://127.0.0.1:9001',
    },
  ],
});
