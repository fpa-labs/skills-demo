# skills-demo

Demo repository distributed by 1-deploy. Tag `vX.Y.Z` (equal to `version` in manifest.yaml) to publish.

## Tests

```sh
npm ci
npm run test:unit   # node --test: the page's rules
npm run test:e2e    # Playwright: what a person does in the browser
```

Needs Node 22+ and Chromium (`/usr/bin/chromium`, `CHROMIUM=/path/to/binary`, `PLAYWRIGHT_CHANNEL=chrome`, or `npx playwright install chromium`).

Every pull request runs both (`.github/workflows/tests.yml`). To send the Playwright results to Piwi too, set `PIWI_DASHBOARD_URL` and `PIWI_API_KEY`, in the environment or in a `.env` that git ignores.
