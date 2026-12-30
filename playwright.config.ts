import { defineConfig, devices } from '@playwright/test';

// Target: a remote preview URL when E2E_BASE_URL is set (e.g. the Replit
// preview), otherwise a locally-managed dev server. We never host the browser
// on Replit — Playwright runs on your machine / CI and points at a URL.
// Local hermetic server port. Defaults to 5050 to dodge macOS's AirPlay
// Receiver, which squats on :5000 and answers 403 (override via E2E_PORT).
const PORT = process.env.E2E_PORT || '5050';
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`;
const isRemote = !!process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  // One-shot purge of namespaced e2e data after the whole run (not per-describe,
  // which would race parallel tests). Runs while the webServer is still up.
  globalTeardown: './e2e/global-teardown.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The slow tests wait more than they compute, so a few share one server well.
  // More workers cost more and finish no sooner: the same 23 tests took 30 s and
  // 76 s of processor time with six, 32 s and 60 s with three (28 Dec 2026).
  workers: process.env.CI ? 2 : 3,
  // HTML report (open with `npm run test:e2e:report`) + concise console list.
  reporter: [['html', { open: 'never' }], ['list']],
  // 60 s, not 30: every chip click now waits for the chip guard to arm (up to
  // ~1 s after the previous answer — client/src/core/lib/chip-tap-guard.ts),
  // which put the chip-heavy E2 specs at 20–25 s alone and over 30 s in a
  // parallel run.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL,
    // No outside sites: fonts, map backgrounds and Replit's banner cost a fifth
    // of the browser tests' time, and a slow day there failed tests here.
    launchOptions: isRemote ? {} : { args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE localhost , EXCLUDE 127.0.0.1'] },
    // The chips' double-tap guard is a second per answer. Shortened here; its own
    // spec (cbo-chip-tap-guard) runs with the real one.
    storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [{ name: 'e2e-chip-guard', value: '0.1' }] }] },
    // trace = a scrubbable DOM/network timeline of the run; viewable in the
    // HTML report. Cheap default (first retry only); E2E_TRACE=on records every
    // test. Video only with E2E_VIDEO=on (the `test:e2e:video` script /
    // scripts/e2e-local.sh): "failures only" still films every test and throws
    // the film away. A failure keeps its screenshot; to see it move, run that
    // one test again with E2E_VIDEO=on. There is no Playwright CLI flag for
    // these, so we toggle via env.
    trace: process.env.E2E_TRACE === 'on' ? 'on' : 'on-first-retry',
    screenshot: 'only-on-failure',
    video: process.env.E2E_VIDEO === 'on' ? 'on' : 'off',
    // If the target enforces TEST_API_SECRET, send it on every request
    // (harmless on app routes; required by /__test/*). The `request` fixture
    // inherits these headers too, so the test-API helper needs no extra wiring.
    extraHTTPHeaders: process.env.TEST_API_SECRET ? { 'x-test-secret': process.env.TEST_API_SECRET } : {},
  },
  projects: [
    // ── @smoke: the inner-loop tier ────────────────────────────────────────
    // The full suite is over 4 minutes. Running it after every small change cost
    // ~30 minutes in a single session, most of it re-proving things that could
    // not have broken. This tier is what runs WHILE iterating; the full suite
    // runs once before a PR.
    //
    // The list is explicit and lives in one place rather than as @smoke tags
    // scattered across 90 files — so it can be read, argued with, and pruned.
    // What earns a place:
    //   · the turn spine (golden path, batching, transcript parity)
    //   · guards that fail SILENTLY (prompt persistence, re-ask, duplicate text,
    //     stream retry) — the ones whose breakage looks like nothing happening
    //   · the tenancy / auth boundary
    //   · pure-function guardrails, which cost ~1ms and pin real logic
    //   · a regression test for every bug that actually reached JVP
    // What does not: multi-org scenario walkthroughs, catalog/tile fetches,
    // layout polish, anything @live.
    //
    // RULE: when a bug reaches JVP and smoke was green, its regression test
    // joins this list. That is the only thing keeping the tier honest.
    {
      name: 'smoke',
      use: { ...devices['Desktop Chrome'] },
      testMatch: [
        // the spine
        /cbo-golden-path/, /cbo-batched-questions/, /cbo-phase1-walkthrough/,
        /cbo-transcript-parity/, /cbo-language/,
        // silent-failure guards
        /cbo-prompt-persist/, /cbo-reask-guard/, /cbo-duplicate-text-guard/,
        /cbo-stream-retry/, /cbo-sse-heartbeat/, /cbo-upload/,
        /cougar-inline-options/, /cougar-doc-stage-confirm/,
        /cougar-map-overlay-stacking/,
        // boundaries
        /cohort-isolation/, /coordinator-auth/,
        // regressions for bugs that reached the field
        /cougar-e2-bairro-selectable/,      // clicks swallowed by pointer drift
        /cougar-chip-opens-file-picker/,    // chip that needed a file didn't open it
        /cbo-chip-tap-guard/,               // new chips under the finger took the tap meant for the last ones
        /cougar-workshop-open-atomic/,      // opening a workshop was two writes
        /cougar-cohort-selection-persist/,  // reload dropped the chosen cohort
        /cougar-e2-site-card-clarity/,      // the card asked two questions at once
        /cnefe-address/,                    // Ksa Rosa's two wordings landed 1.7 km apart
        /cougar-e3-close-chip-first-era/,   // "Fechar o Encontro 3" re-opened the shelf on a closed first-era record
        // ranking guardrails (pure functions — milliseconds, real coverage)
        /cougar-e2-familia-ranking-context/,
        /cougar-e2-risk-summary/, /cougar-e2-one-encoding-per-step/,
      ],
    },
    // Default deterministic suite — desktop Chromium. Skips the mobile-layout
    // spec (which needs the WebKit/iPhone project below).
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: /cbo-mobile-layout/ },
    // Mobile layout harness — WebKit (Safari's engine) at an iPhone viewport, the
    // closest headless approximation of the real iOS Safari the CBOs use. Only
    // runs the mobile-layout spec. Catches structural breakage (doubled bars,
    // horizontal overflow, unpinned bottom bar, page-level scroll); the purely
    // dynamic iOS chrome (address-bar collapse) still needs a real device.
    { name: 'webkit-mobile', use: { ...devices['iPhone 14 Pro'], launchOptions: { args: [] } }, testMatch: /cbo-mobile-layout/ },
  ],
  // Manage a local server ONLY when not pointed at a remote preview. The flags
  // turn on the test API + deterministic fake model for this process; a
  // DATABASE_URL must be present in the environment for DB-backed endpoints.
  webServer: isRemote
    ? undefined
    : {
        // The app as built, not as source files: see the script.
        command: 'node scripts/e2e-server.mjs',
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        // Dummy OAUTH_* just satisfy import-time checks in authService; the e2e
        // suite never exercises the OAuth flow.
        env: {
          ENABLE_TEST_ROUTES: '1',
          // Scale the SSE heartbeat down for tests. The behaviour under test —
          // "pings arrive during a silent gap, and the drop card never fires" —
          // is scale-free, but at the production 15s cadence the spec had to
          // script 17-second waits and sit through them: 35s, 7% of the whole
          // suite, spent sleeping on purpose.
          CBO_SSE_PING_MS: '400',
          // Blobs on disk, so a spec can store and read one back (server/services/blobStorage.ts).
          BLOB_LOCAL_DIR: process.env.BLOB_LOCAL_DIR || `${process.cwd()}/test-results/.blob`,
          // Same reasoning for the turn queue (CBO-TURN-QUEUE): the behaviour
          // under test is "a queued answer runs, and giving up never freezes the
          // UI", which is scale-free. At the production 20s the give-up spec
          // would have to hold a session — and a worker — for 20+ seconds, and
          // this suite runs 4 workers on one box: sleeping specs are paid for by
          // every other spec's timeout budget.
          CBO_TURN_QUEUE_WAIT_MS: '3000',
          CBO_FAKE_MODEL: '1',
          // A closed proposal's summary is written again 30 s after its answers
          // change (cboAgent.ts schedulePrenoteRefresh); the spec watches it land.
          PRENOTE_REFRESH_DEBOUNCE_MS: '1500',
          CBO_FAKE_GEOCODE: '1',
          // The data term gate (shared/data-term.ts) would stop every spec that
          // opens the org page; e2e/data-term.spec.ts re-enables it per member.
          CBO_DATA_TERM_GATE: 'off',
          NODE_ENV: 'development',
          PORT,
          OAUTH_CLIENT_ID: 'e2e-dummy',
          OAUTH_REDIRECT_URI: `${baseURL}/api/auth/oauth/callback`,
          // Module-level OpenAI clients require a non-empty key at import. Dummy
          // values — the deterministic suite never calls a model provider.
          OPENAI_API_KEY: 'sk-e2e-dummy',
          AI_INTEGRATIONS_OPENAI_API_KEY: 'e2e-dummy',
        },
      },
});
