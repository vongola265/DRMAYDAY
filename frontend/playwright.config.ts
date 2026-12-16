import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:5180',
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    launchOptions: { executablePath: process.env.CHROME_PATH },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'VITE_MAYDAY_BACKEND=java npm run dev -- --port 5180',
    url: 'http://127.0.0.1:5180',
    reuseExistingServer: false,
  },
});
