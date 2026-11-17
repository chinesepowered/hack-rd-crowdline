# Build log

Decisions and problems met while building Crowd Line, newest first.

## 2026-11-17: scaffold

- Started from `reddit/devvit-template-react` at commit `97a03bb` (Nov 12 2026), copied file by file. Removed the counter sample and the Snoo image (Devvit rules: no Reddit brand assets).
- Bumped `devvit`, `@devvit/web` and `@devvit/start` from the template's 0.15.3 to 0.15.4 (released Nov 16 2026, adds Direct Launch). Added `@devvit/analytics` 0.15.4 for Devvit Journeys.
- pnpm instead of npm. pnpm 10 does not run dependency build scripts by default, so `esbuild` (used by the devvit CLI) and `protobufjs` are allowlisted in `package.json` to match what npm would do. No Devvit tool has needed npm so far.
- Renamed the template's `deploy` script to `upload`, because `pnpm deploy` is a built-in pnpm command and would never reach the script.
- Node 24 (the template's `engines` field) from `/opt/node24` in this container; the default `node` here is 22.
- Dropped the template's `"inline": true` on the default entrypoint: the published devvit.json schema marks it deprecated with no effect.
- `devvit.json` is validated against the published JSON Schema in a unit test, because this session cannot run `devvit upload`, which normally does that check.
- The text check (`pnpm check:text`) skips `pnpm-lock.yaml`: it is generated, and a deprecation notice inside a devvit CLI dependency (`http-call`) contains an em dash. Every file we write is checked.
- Journeys: `createTelemetryRouter()` from `@devvit/analytics/server/reddit` returns an Express router, but the React template's server is Hono. The app mounts small Hono routes on the same paths that call the public server `telemetry` client instead.
