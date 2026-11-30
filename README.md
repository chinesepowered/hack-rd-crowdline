# Crowd Line

**One question a day, five things to rank. You score by thinking like the crowd, not by being right.**

Crowd Line is a daily ranking game that runs inside a Reddit post. Every day at 00:00 UTC a new post asks one question with five things to rank, like breakfasts or pizza toppings, and each player puts them in order and locks it in. Then comes the reveal: the crowd's order slides in beside yours, and your Crowd Sync shows how many of the ten pairs you ordered like everyone else. The next day's post opens with yesterday's final verdict, so the argument in the comments has somewhere to land.

**Play it:** [r/CrowdLine](https://www.reddit.com/r/CrowdLine/) ([line #1](https://www.reddit.com/r/CrowdLine/comments/1y9apo9/crowd_line_1_rank_these_breakfasts_best_to_worst/)) · **Watch it:** [76-second video](https://youtu.be/9uLr_PeSCSc)

![The reveal: your order on the left, the crowd's on the right, with your hottest take marked](docs/screenshots/04-reveal.png)

## The problem and our solution

Most daily games are puzzles with one right answer. You solve them alone, post a score, and the comments have little to argue about. Reddit's best threads are the opposite: they are about opinions, and the fun is seeing where everyone else landed.

Crowd Line makes the crowd the answer. There is no correct order for breakfasts, so the only way to score is to predict the people around you. Each day ends in a reveal that shows exactly where you and the crowd split, a share line built to start an argument in the comments, and a verdict the next morning that settles it. Players write tomorrow's questions, moderators approve them, and the subreddit becomes the game's author as well as its audience.

Small crowds are handled honestly. No vote is ever invented: the first player of the day "sets the line" and sees their score once others play, early crowds are labelled with how many have played, and yesterday's verdict gives a newcomer something complete to look at straight away.

## How to play

1. Open today's post and press **Rank them**.
2. Put the five things in order: drag a card, tap two cards to swap them, or use the keyboard (Space picks a card up, the arrow keys move it, Space drops it).
3. Press **Lock it in**. One vote per player per day; a second tab cannot vote twice.
4. Watch the reveal: Crowd Sync from 0 to 100, a bar under each item showing where everyone placed it, and your hottest take.
5. Your card shows your sync, your place among today's players, your streak and a share line such as `📏 Crowd Line #8 · 80% in sync · hot take: cereal first`. Post it as a comment, share it, or join the subreddit for tomorrow's line.
6. Come back tomorrow: the new post opens with yesterday's verdict.

Logged-out visitors can rank and see the crowd too. Their vote is not counted, the card offers to log in, and the ranking they made is kept so they can count it after logging in.

## Reddit Developer Platform features

| Feature | What it does in Crowd Line |
| --- | --- |
| Devvit Web with the React template (Vite, Hono, React 19) | The whole app: a Hono server and two web views built from the official template |
| Inline and expanded entry points (`requestExpandedMode`) | A light feed view in the post, and the full game in expanded mode |
| Direct Launch (`_direct_launch` entry point) | Opens straight into the game from discovery surfaces |
| Custom posts (`submitCustomPost`, post data, text fallback, entry styles) | One post per day; the feed view paints from post data before any request; old Reddit gets readable text |
| Scheduler (cron task at 00:00 UTC) | Opens the day's line and closes yesterday's with its final verdict |
| Redis | The one-vote gate, an anonymous tally per day, streaks, the prompt queue and community proposals |
| App comments (Reddit API `submitComment` and `distinguish`) | The app's pinned comment each day: "Where did the crowd get it wrong?" |
| User actions (`SUBMIT_COMMENT`, `SUBSCRIBE_TO_SUBREDDIT`) | "Post it as a comment" and "Join" buttons, only when pressed |
| User flair (`setUserFlair`) | Streak flair such as "📏 9-day streak" or "📏 Crowd whisperer" |
| Menu items and forms (`UiResponse`) | Moderator tools (post now, reorder the queue, review prompts) and "propose a prompt" |
| Client effects (`showForm`, `showToast`, `navigateTo`, `showShareSheet`, `showLoginPrompt`) | Proposals, comments with your own take, toasts, links to today's line, sharing, login |
| Triggers (`onAppInstall`, `onAppUpgrade`, `onPostDelete`, `onCommentDelete`) | The first line on install, and clean-up when a post or the pinned comment is deleted |
| Subreddit settings | Moderators can turn streak flair off |
| Devvit Journeys (`@devvit/analytics`) | `App.Ready`, `Journey.Start`, `Journey.Progress`, `Journey.Interaction`, `Journey.End` with the score |
| Logged-out support (`showLoginPrompt`) | Play and see the crowd without an account; log in to count the vote |
| Snoovatars (client context) | The player's avatar on the result card |

### Devvit Web with the React template

Crowd Line started from the official `reddit/devvit-template-react`, copied file by file: a Hono server and two Vite-built web views on Devvit Web 0.15.4. Everything both sides need (scoring, the prompts, API types with runtime checks) lives in `src/shared`.

### Inline and expanded entry points

The feed view (`inline.html`) is plain TypeScript, about 20 KB of script, and paints from post data before any request: the question, the five items, players so far and one button; after you play, your Crowd Sync and the crowd's current number one. It never scrolls or captures gestures, so the feed scrolls past it. "Rank them" calls `requestExpandedMode` to open the React game (`game.html`), where everything fits a phone screen without scrolling.

### Direct Launch

The `_direct_launch` entry point is the game itself, so players arriving from Reddit's discovery surfaces land straight on today's board.

### Custom posts

Each day's post comes from `submitCustomPost`: the title "Crowd Line #8: Rank these breakfasts, best to worst", the question and items as post data (well under 2 KB), and a Markdown text fallback for old Reddit and search. The entry point's styles set the paper background for light and dark mode, so the post does not flash while it loads.

### Scheduler

A cron task at 00:00 UTC opens the day's line from the prompt queue and closes yesterday's, storing its final verdict. Opening is idempotent per UTC day, so the cron task, the install trigger and a moderator's "post now" can never open two lines on one day.

### Redis

`hSetNX` on the day's vote hash is the one-vote gate: atomic, so two tabs or a double tap count once, and a failed tally write rolls it back. The crowd is an anonymous tally of how many players chose each order. Five items have only 120 possible orders, so the crowd's order, the placement bars, percentiles and the most divisive item cost the same for ten players or a million. Redis also holds streaks, the prompt queue (a sorted set) and community proposals, with expiry on personal data.

### App comments

Each new post gets the app's own comment, "Where did the crowd get it wrong?", distinguished and stickied so the day's argument has a home.

### User actions

"Post it as a comment" runs as the player (`runAs: 'USER'`) and only when pressed. A bare score replies to the pinned comment, as Reddit's guidelines ask; with the player's own take it goes top level to start the argument. The score text is always built on the server from the stored vote. "Join r/..." calls `subscribeToCurrentSubreddit`.

### User flair

After a vote the app sets "📏 9-day streak", or "📏 Crowd whisperer" for an average sync above 80 over the last 7 days. It never replaces flair a player chose, and only calls Reddit when the text changes.

### Menu items and forms

Moderators get three subreddit menu items: post today's line now, reorder upcoming prompts (up, down, run next, remove), and review community prompts. Each answers with a form through `UiResponse`, and each submission answers with the next form, so a moderator can work through a whole queue in one go. Everyone gets "propose a prompt".

### Client effects

`showForm` collects proposals and the optional take for a comment, `showToast` confirms each action, `navigateTo` links an old post to today's line, `showShareSheet` shares the score line, and `showLoginPrompt` lets logged-out players count their vote.

### Triggers

`onAppInstall` fills the prompt queue and opens Crowd Line #1 at once, `onAppUpgrade` re-checks the queue, `onPostDelete` deletes a removed daily post's content and votes, and `onCommentDelete` stops replying to a deleted pinned comment.

### Subreddit settings

"Show streaks as user flair" lets moderators turn the flair off for their community.

### Devvit Journeys

`App.Ready` when the game is interactive, `Journey.Start` on the first committed move, `Journey.Progress` as cards are placed, `Journey.Interaction` for each swap (drag, tap or keyboard), and `Journey.End` with `complete` and `game { win, score }`, where a win is a sync of 70 or more. The analytics package ships its routes as an Express router and the template server is Hono, so the app serves the same paths with small Hono routes. Journey maps need Reddit's approval before events are recorded.

### Logged-out support

Without an account you can rank and see the reveal, scored against everyone else; nothing is stored. The card says the vote did not count and offers Reddit's login, and the ranking is kept so it is waiting after logging in.

### Snoovatars

The result card shows the player's snoovatar from the client context next to their username, with a drawn monogram when there is none.

## How scoring works

- **Crowd Sync** is based on the Kendall tau distance: of the 10 pairs of items, how many you ordered the same way as the crowd. Each matching pair is worth 10 points, so 100 means you matched the crowd exactly and 0 means you reversed it.
- **The crowd's order** is a Borda count over every vote so far (4 points for a first place down to 0 for a last), ties broken by the number of first places, then by the order the prompt lists its items.
- **You are never scored against yourself.** Your crowd is everyone except you. While fewer than 10 others have played, the label reads "Early crowd: N players so far".
- **The first player** of the day has nobody to compare with, so they "set the line": the card and the feed view say their score appears once others play, and the reveal plays when they come back.
- **Your place today** is a percentile among the day's players (each scored against everyone but themselves), shown as "Top 10%" or, in the lower half, "Boldest 20%".
- **Your hottest take** is the item where your position and the crowd's differ most, ties going to the one furthest from the crowd's average position.
- **The most divisive item** is the one the crowd both loves and hates: the share of players putting it in their top two times the share putting it in their bottom two.

The scoring code is in `src/shared/scoring.ts` and is covered by unit tests, including hand-checked Borda ties.

## The daily rollover

At 00:00 UTC the scheduler opens the next line from the queue. Votes for a day close the moment the next day's post opens; older posts stay viewable with their final results, and only the day's own post takes votes and counts toward streaks. A streak counts consecutive daily lines played, so it survives until the end of the next day and breaks after a missed day.

## Community prompts

Players propose a question and five things to rank through a form, with length limits (10 to 80 characters for the question, 24 per item), no links or mentions, and a basic word filter. An item can start with an emoji to give it an icon; otherwise it gets a drawn monogram. Each player can have three proposals waiting, and can withdraw (and so delete) their own. Moderators review them one at a time from the subreddit menu, can edit the text, and choose "run it next", "add to the end of the queue" or "reject and delete". An approved prompt runs as a daily line credited "Prompt by u/name", and on that day its author sees "Prompt maker" on their result card.

The 104 built-in prompts (`src/shared/prompts.json`) cover December 2026 to February 2027 with spares. They are opinions only: no politics, religion, real people, brands, anything graphic, and nothing with a factual answer.

## Architecture

```
  Reddit app or reddit.com
  +--------------------------------+          +-----------------------------------------+
  | Post in the feed               |  fetch   | Devvit server (Hono, src/server/app.ts) |
  |   inline.html  plain TS, 20 KB |--------->|  /api/inline  /api/state                |
  | Expanded view / Direct Launch  |          |  /api/vote  /api/preview  /api/comment  |
  |   game.html    React           |--------->|  /api/subscribe  /api/propose  ...      |
  |   showForm, toasts, login,     |          |  /api/telemetry/journey/*  (Journeys)   |
  |   share sheet, navigateTo      |          |                                         |
  +--------------------------------+          |  /internal/scheduler/daily-line  <------+-- cron 00:00 UTC
                                              |  /internal/menu/*, /internal/form/* <---+-- moderator menu
                                              |  /internal/triggers/*  <----------------+-- install, deletes
                                              +-----------+-------------------+---------+
                                                          |                   |
                                                  Redis   v                   v  Reddit API
                                   votes (hSetNX gate), tally          posts, pinned comment,
                                   per day, players, queue,            user comments, subscribe,
                                   proposals                           flair

  src/shared: scoring, prompts, palette, API types with runtime checks (used by both sides)

  Local harness (pnpm harness): the same app code, with @devvit/web/client,
  @devvit/web/server and @devvit/analytics/server/reddit swapped for fakes.
```

## Run it locally

Requirements: Node 24 and pnpm 10.

```bash
pnpm install
```

```bash
pnpm harness
```

Then open http://127.0.0.1:7474/harness/web/ . The harness plays the part of Reddit: a feed post with the feed view, the expanded game, the comment thread, toasts, forms, the login prompt and the subreddit menu. Its bar switches the fake user (names starting with `mod_` are moderators), installs the app, jumps to the next day's 00:00 UTC cron, and resets everything. Add `?chrome=clean` and narrow the window to see it as a phone.

How it works: Vite serves the real entry points and runs the real Hono routes in the same process. Only three modules are swapped by alias: `@devvit/web/client` (context from the iframe URL, effects sent to the shell), `@devvit/web/server` (request-scoped context, an in-memory Redis that implements only the commands the app uses, and a fake Reddit API), and the Journeys server client (events are recorded and listed in the shell).

```bash
pnpm test
```

Unit tests (Vitest): scoring and Borda ties, the one-vote rule including two simultaneous tabs, streaks, the daily rollover, small crowds, comments, flair, community prompts, prompt content, palette contrast, and `devvit.json` checked against Reddit's published schema with every endpoint mapped to a real route.

```bash
pnpm test:e2e
```

Playwright through the harness at 390x844 and 1280x800: the feed view (also in a 288px-wide post), a first visit with hints, drag and tap-to-swap, the first player and the tenth player, the result card, commenting, subscribing, Journeys events, the next day's verdict and streak, the archive, proposing and approving a community prompt, a logged-out visit through login, keyboard-only play, reduced motion, and axe accessibility scans in light and dark mode. Every screen is checked to fit without scrolling.

```bash
pnpm check
```

Runs the type check, lint, unit tests, build, the text check (no em dashes, no keys) and the end-to-end tests.

The screenshots and the video are made from the harness by `scripts/demo/`: Playwright first plays the game as test accounts to build each day's crowd, then films the flow. See `scripts/demo/script.ts` for the narration.

## For moderators

- Install the app on your subreddit. It opens Crowd Line #1 right away and pins the day's discussion comment; after that a new line opens every day at 00:00 UTC.
- The subreddit menu has "Crowd Line: post today's line now", "reorder upcoming prompts", "review community prompts", and, for everyone, "propose a prompt".
- The app account needs moderator permissions for posts (to pin its comment) and flair (for streak flair). User flair must be enabled in the subreddit.
- Settings: "Show streaks as user flair" is on by default and never replaces flair a player chose.
- Data: individual votes are deleted 30 days after a line closes; the anonymous per-order tally is kept for the archive; a player's streak record expires 45 days after their last game; deleting a daily post deletes its votes and tally; rejected or withdrawn proposals are deleted, and a proposal is deleted once its line has run (the line keeps its own copy).

## Built with

Devvit Web 0.15.4 (`devvit`, `@devvit/web`, `@devvit/start`, `@devvit/analytics`), TypeScript (strict, no casts), React 19, Hono, Vite 8, Tailwind CSS 4 (preflight only) with hand-written CSS, Redis (Devvit), Web Audio, Vitest, Playwright, axe-core, Ajv, pnpm, Node 24, ffmpeg, ElevenLabs (narration only).

## Credits and license

Fonts, the template and other outside material are listed in [docs/CREDITS.md](docs/CREDITS.md). Code is BSD 3-Clause; see [LICENSE](LICENSE).
