# Build log

Decisions and problems met while building Crowd Line, newest first.

## 2026-11-17: final pass against the brief

- The moderator re-check on form submissions now trusts the platform's own gate (moderator-only menu items, and only the moderator who opened a form can submit it) when Reddit cannot answer the permission lookup, instead of locking moderators out. A clear "not a moderator" answer is still refused. Both cases are unit tested.
- Removed every remaining `as const`. The lint rule already banned `as` casts; now the code has no type assertions of any kind.
- One prompt reworded to the brief's "what you'd save first" type: "Your phone is about to be wiped. What do you save first?"
- README and Devpost text now have one short section per row of the feature table, in the same order.

## 2026-11-17: docs, screenshots and the video

- The video is filmed with Chrome's screencast (CDP `Page.startScreencast`) instead of Playwright's video recorder: the frames are sharp JPEGs with real timestamps, and ffmpeg rebuilds constant 30 fps from the frame durations. Headless Chromium draws no pointer, so the stage page shows a fingertip dot where the script taps and drags.
- Narration is rendered per scene, so each line can start when its scene starts; the recorder holds every scene at least as long as its narration. Total ElevenLabs use: 1,104 characters of the 6,000 budget. The script checks the voice's labels first (Jessica, young, female) and refuses to render otherwise, caches audio by text, and keeps a running character count in `demo/work/usage.json` (git-ignored, with the audio and frames).
- Crowds for the screenshots and the video are built by Playwright playing the real game UI as test accounts. Each account has a taste (a preference per item plus noise, seeded) so the crowd looks like opinions. The on-image footnote says the crowd is test accounts; it no longer quotes counts, because the counts change between scenes.
- The harness shell gained a "⋯" community menu in clean mode (where moderators find app menu items on Reddit), used in the video for the moderator's review.

## 2026-11-17: polish found by looking and testing

- The feed view is tested in a 288px-wide post (Reddit's narrowest). The clean shell had squeezed the post to 260px on desktop; fixed in the shell, and the feed view got narrow-width rules anyway.
- "Most divisive" changed from the widest spread of positions (variance) to "loved and hated": top-two share times bottom-two share, variance as the tiebreak. Variance picked an item almost everyone put last because of one outlier.
- Low percentiles read "Boldest N%" instead of "Beat 0%". It is just as true (few players strayed further from the crowd) and fits a game about hot takes.
- A first player who returns after others have played gets the reveal once; the "already revealed" mark is set when the reveal is chosen, not when its animation ends (tapping through early used to replay it).
- The first player's card listed the order as five text rows and overflowed a phone by 96px; it is now one row of numbered icons with labels for screen readers.
- Community prompts are credited under the question in both views, not only on the result card.

## 2026-11-17: client

- The feed view is plain TypeScript with DOM building (about 20 KB of script) so it paints fast and stays light; only the expanded game uses React. It paints from post data at once and then fills in the numbers.
- `showForm` in `@devvit/client` 0.15.4 takes the form itself and resolves to `{ action, values }`, unlike the docs (`showForm({ form, data })` resolving to values or `null`). The app and the harness follow the real API. Logged in docs/feedback.md.
- Each player starts from their own shuffled order (seeded by post and user) so nobody is anchored by the order the prompt lists its items in.
- Cards keep a stable DOM order and move with transforms, so CSS transitions are smooth; keyboard users get a roving tab stop that follows the visual order. The reveal renders the crowd column in crowd order in the DOM so screen readers read it in that order.
- Accessibility is checked with axe in the end-to-end tests (WCAG 2 A and AA, light and dark). The palette's contrast is checked in unit tests. Selection, the hottest take and your own position in the bars are all shown with shape or text as well as colour.
- Fonts: Bricolage Grotesque (display, condensed heavy for numbers) and Atkinson Hyperlegible Next (text, chosen for legibility). Only Latin and Latin Extended subsets are shipped.
- Tailwind 4 stays in the build, but only its preflight reset is used; the look is hand-written CSS so it does not read as a generic utility theme.

## 2026-11-17: harness

- The harness is a Vite dev server with an alias for each platform module: `@devvit/web/client`, `@devvit/web/server` and `@devvit/analytics/server/reddit`. The real Hono app is loaded with `ssrLoadModule`, and the harness endpoints load the fakes the same way so they share one instance of the in-memory Redis and fake Reddit.
- Request context uses `AsyncLocalStorage`, filled from `x-harness-user` and `x-harness-post` headers that the fake client adds to `/api` calls.
- The harness clock replaces `Date` in the dev server process (and in the web views, via the fake client) with an offset, so "Next day" runs the real cron handler at a real 00:00 UTC.
- The in-memory Redis implements only the commands the app calls, with Devvit's return shapes (`hGet` returns `undefined`, `hSetNX` returns 1 or 0, `zRange` only by rank).
- Unit tests alias `@devvit/web/server` to the same fake, so the server logic is tested exactly as the harness runs it.

## 2026-11-17: server

- One vote per player per day: `hSetNX(votes:{day}, userId)` is the gate; the anonymous tally (`hIncrBy` on the order's key) follows, and if it fails the gate is removed so the player can retry. This avoids transaction blocks, which are limited per installation.
- Every crowd number comes from the tally of orders (at most 120 keys), so the cost does not grow with the number of players.
- Players are never scored against themselves: the crowd for a player is everyone else. That makes the first player "set the line" with no score, and stops tiny crowds from flattering you.
- Opening a line is idempotent per UTC day using `hSetNX` on a day index as a lock (released if creating the post fails). The line number is computed and saved only after the post exists, so failed attempts leave no gaps. The cron handler looks ten minutes ahead so an early tick still opens the right day.
- Score comments reply to the app's pinned comment, as the Devvit rules ask; a comment with the player's own take goes top level. The share line is always built on the server from the stored vote.
- Flair is only set when the text changes and never replaces flair the player chose (anything not starting with 📏). A subreddit setting turns it off.
- Data retention: votes expire 30 days after a line closes, player records 45 days after their last game, and deleting a daily post deletes its content and votes.
- Moderator form submissions re-check moderator permissions on the server, even though the menu items are moderator-only.

## 2026-11-17: scaffold

- Started from `reddit/devvit-template-react` at commit `97a03bb` (Nov 12 2026), copied file by file. Removed the counter sample and the Snoo image (Devvit rules: no Reddit brand assets).
- Bumped `devvit`, `@devvit/web` and `@devvit/start` from the template's 0.15.3 to 0.15.4 (released Nov 16 2026, adds Direct Launch). Added `@devvit/analytics` 0.15.4 for Devvit Journeys.
- pnpm instead of npm. pnpm 10 does not run dependency build scripts by default, so `esbuild` (used by the devvit CLI) and `protobufjs` are allowlisted in `package.json` to match what npm would do. No Devvit tool has needed npm.
- Renamed the template's `deploy` script to `upload`, because `pnpm deploy` is a built-in pnpm command and would never reach the script.
- Node 24 (the template's `engines` field) from `/opt/node24` in this container; the default `node` here is 22.
- Dropped the template's `"inline": true` on the default entry point: the published devvit.json schema marks it deprecated with no effect.
- `devvit.json` is validated against the published JSON Schema in a unit test, because this session cannot run `devvit upload`, which normally does that check.
- The text check (`pnpm check:text`) skips `pnpm-lock.yaml`: it is generated, and a deprecation notice inside a devvit CLI dependency (`http-call`) contains an em dash. Every file we write is checked.
- Journeys: `createTelemetryRouter()` from `@devvit/analytics/server/reddit` returns an Express router, but the React template's server is Hono. The app serves the same paths with small Hono routes that call the public server `telemetry` client.
- Writing a Unicode escape for the em dash through the editing tool once produced the real character in a file. The text check caught it; it now builds the character from its code point, and emoji code points are handled numerically in code.
