# Devvit friction log

Real problems met while building Crowd Line on Devvit Web 0.15.4 (November 2026), starting from `reddit/devvit-template-react`. For Reddit's developer feedback survey. Most important first.

## 1. `showForm` in the docs does not match the 0.15.4 API

- **What happened:** The Forms page and the Client Overview page show `const result = await showForm({ form: { fields }, data })` resolving to the values or `null`. In `@devvit/client` 0.15.4 the function is `showForm(formDefinition)`: it takes the form itself (`title`, `fields`, ...) and resolves to `{ action: 'SUBMITTED', values }` or `{ action: 'CANCELED' }`. Called the documented way it reads `formDefinition.fields`, finds `undefined`, and fails validation. There is also no `data` argument any more, so initial values must go in each field's `defaultValue`, while the server-side `UiResponse.showForm` still takes `data`.
- **What I expected:** The documented call to work, or the docs to show the current signature and return type.
- **Suggested fix:** Update both pages (and the "multi-step" and "dynamic form" examples) to `showForm(form)` and the `{ action, values }` result, or accept both shapes for a release with a deprecation warning. Mention that client forms use `defaultValue` where server forms use `data`.

## 2. Journeys client events need an Express router, but the official template is Hono

- **What happened:** The Devvit Journeys page says client events need the route adapters from `@devvit/analytics/server/reddit` and shows `app.use(createTelemetryRouter())`. `createTelemetryRouter()` returns an `express.Router` (express is a peer dependency), and the React template's server is Hono, so it cannot be mounted. The package README also says "Intended for internal use only", which contradicts the docs.
- **What I expected:** The documented setup to work in the official template.
- **Suggested fix:** Export a framework-neutral handler (`(request: Request) => Promise<Response>`) that Hono, Express and plain Node can all use, or a Hono adapter, and show the Hono version in the docs since the templates use Hono. Crowd Line works around it with five small Hono routes that call the public server `telemetry` client.

## 3. There is no way to validate an app without logging in

- **What happened:** `devvit.json` is validated only by `devvit playtest`, `upload` and `publish`, which all need a Reddit login. For CI, agents and contributors without the owner's account there is no offline check. Validating against the published schema by hand also needs a second download, because `config-file.v1.json` references `products.json`, which strict validators such as Ajv resolve up front.
- **What I expected:** An offline `devvit validate` (or `devvit build --check`).
- **Suggested fix:** Ship an offline command that checks the schema, that every menu, form, trigger and scheduler endpoint starts with `/internal/` and is served by the built server, and that every entry point file exists. Bundle `products.json` into the schema package so offline validators work. Crowd Line does these checks in a unit test with a vendored copy of both schema files.

## 4. No local runner for the web view side of Devvit Web

- **What happened:** `@devvit/test` mocks the server capabilities, but nothing stands in for `@devvit/web/client`: `context`, `showForm`, `showToast`, `requestExpandedMode`, `showLoginPrompt` and `showShareSheet` only work inside Reddit. Testing the game end to end without uploading meant writing a harness that fakes those effects and draws forms and toasts.
- **What I expected:** A supported way to run the client entry points locally, like the server-side test package.
- **Suggested fix:** Publish a client test shim (or a `devvit dev --offline` mode) that provides a configurable context and renders effects, so Playwright tests can run in CI.

## 5. `asUser` is described two opposite ways

- **What happened:** The User Actions page says to add `"asUser": ["SUBMIT_POST", "SUBMIT_COMMENT", "SUBSCRIBE_TO_SUBREDDIT"]` under `permissions.reddit` to enable user actions. The published `devvit.json` schema describes `asUser` as "not currently in use, please set scope to user instead".
- **What I expected:** One answer.
- **Suggested fix:** Correct whichever is out of date. Crowd Line sets both `scope: "user"` and `asUser` to be safe.

## 6. The React template disagrees with itself and with the docs

- **What happened:**
  - `AGENTS.md` describes tRPC and a `trpc.ts` router; the template has plain Hono routes and no tRPC.
  - `AGENTS.md` says the server is "Node.js v22" and the README says "Make sure you have Node 22", but `package.json` requires Node 24 or later and `.nvmrc` pins 24.18.0.
  - `devvit.json` sets `"inline": true`, which the schema marks deprecated with no effect.
  - The sample code uses Redis, but `devvit.json` has no `permissions` block, while the configuration page says `redis` defaults to `false`. It is unclear whether permissions are inferred.
- **What I expected:** A template that matches its own instructions, because coding agents follow `AGENTS.md` literally.
- **Suggested fix:** Refresh `AGENTS.md` and the README, drop `"inline"`, and declare the permissions the sample uses (or document that they are inferred).

## 7. The "Building for Logged Out Players" examples do not compile in Devvit Web

- **What happened:** The guide is for Devvit Web but imports `Context` from `@devvit/public-api` (the deprecated Blocks API) and `showLoginPrompt` from `@devvit/client` instead of `@devvit/web/client`. The local storage example uses an undefined `PendingScore` type, calls `writeLoggedOutScoreToLocalStorage(postId, score)` although the function takes one object, and calls `saveScore` with arguments that do not match its signature.
- **What I expected:** Copyable Devvit Web code.
- **Suggested fix:** Rewrite the samples against `@devvit/web/client` and `@devvit/web/server` and type-check them in the docs build.

## 8. Entry point paths differ between two pages

- **What happened:** "View Modes & Entry Points" shows `"entry": "src/client/preview.html"`. The Vite plugin page says entries must be relative to the client root without `src/`, or the output ends up nested at `dist/client/src/client/`.
- **What I expected:** The same rule on both pages.
- **Suggested fix:** Use the template's form (`"entry": "game.html"`) everywhere and explain the rule once.

## 9. Redis docs give two different transaction limits and two import paths

- **What happened:** The "Shared state" section says transactions are limited to 30 concurrent blocks per installation; the "Platform limits" table and the command table say 20. The Redis examples import `redis` from `@devvit/redis`, while the rest of the Devvit Web docs import it from `@devvit/web/server`.
- **What I expected:** One number and one import path.
- **Suggested fix:** Pick the correct limit and use `@devvit/web/server` in Devvit Web examples.

## 10. pnpm needs extra setup that is not documented

- **What happened:** With pnpm 10, `pnpm install` skips dependency build scripts by default, including `esbuild` (used by the devvit CLI) and `protobufjs`; they had to be allowlisted in `package.json`. Separately, the template's `deploy` script can never run under pnpm, because `pnpm deploy` is a built-in pnpm command.
- **What I expected:** The template to work with the package managers people use.
- **Suggested fix:** Add a pnpm note to the quickstart (`pnpm.onlyBuiltDependencies`), and rename the template script to something like `upload`.

## 11. No way to know whether the player is already subscribed

- **What happened:** The User Actions page says there is no API to check whether the current user is subscribed, and suggests storing state in Redis. That only knows about subscriptions made through the app, so a "Join" prompt is shown to people who joined some other way.
- **What I expected:** A privacy-preserving boolean for the current user only.
- **Suggested fix:** Add `isSubscribedToCurrentSubreddit()` for the requesting user (no lists, no other users), so subscribe prompts can be shown only to people who have not joined.
