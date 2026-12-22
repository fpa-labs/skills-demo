import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { wrapConfig } from '@piwitests/reporter';

// A browser already on the machine; without one, the one `npx playwright install chromium` leaves.
const installed = process.env.CHROMIUM ?? ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
const channel = process.env.PLAYWRIGHT_CHANNEL;

const config = defineConfig({
  testDir: './e2e',
  timeout: 15_000,
  captureGitInfo: { commit: true, diff: false },
  reporter: [
    ['list'],
    ['json', { outputFile: 'reports/playwright.json' }],
    ...(process.env.CI ? [['blob'], ['github']] : []),
  ],
  use: channel ? { channel } : installed ? { launchOptions: { executablePath: installed } } : {},
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

// Results go to Piwi only where its address is set: PIWI_DASHBOARD_URL and PIWI_API_KEY,
// in the environment or in `.env` (which git ignores).
const piwi = process.env.PIWI_DASHBOARD_URL || existsSync('.env');
export default piwi ? wrapConfig(config, { projectName: 'skills-demo' }) : config;
