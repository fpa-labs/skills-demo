import { execFileSync } from 'node:child_process';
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
// A test machine checks out a commit, not a branch: the results still belong to the task's branch.
const piwi = process.env.PIWI_DASHBOARD_URL || existsSync('.env');
if (piwi && !process.env.CI) process.env.PIWI_BRANCH ??= taskBranch();
export default piwi ? wrapConfig(config, { projectName: 'skills-demo' }) : config;

function taskBranch() {
  const refs = execFileSync('git', ['for-each-ref', '--points-at', 'HEAD', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin'], { encoding: 'utf8' });
  return refs.split('\n').map((r) => r.replace(/^refs\/(heads|remotes\/origin)\//, '').trim()).find((r) => r.startsWith('factory/')) ?? '';
}
