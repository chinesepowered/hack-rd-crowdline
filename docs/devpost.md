# Devpost submission: Crowd Line

Paste each part into the matching Devpost field. Replace `DEMO_POST_URL` and `VIDEO_URL` first (see docs/needs-user.md).

## Name

Crowd Line

## Tagline (200 characters at most)

One question a day, five things to rank. You score by thinking like the crowd, not by being right, then argue about the verdict in the comments.

## Description

Crowd Line is a daily ranking game that runs inside a Reddit post. Every day at 00:00 UTC a new post asks one question with five things to rank, like breakfasts or pizza toppings, and you put them in order and lock it in. The reveal slides the crowd's order in beside yours, and Crowd Sync shows how many of the ten pairs you ordered like everyone else. Tomorrow's post opens with yesterday's final verdict, so the argument in the comments has somewhere to land.

**Play it:** DEMO_POST_URL · **Watch it:** VIDEO_URL

### The problem and our solution

Most daily games are puzzles with one right answer: you solve them alone, post a score, and the thread has little to argue about. Reddit's best threads are the opposite. They are about opinions, and the fun is seeing where everyone else landed.

Crowd Line makes the crowd the answer. There is no correct order for breakfasts, so the only way to score is to predict the people around you. Every day ends in a reveal that shows exactly where you and the crowd split, a share line built to start an argument, and a verdict the next morning that settles it. Players write tomorrow's questions and moderators approve them, so the community becomes the game's author as well as its audience.

It is honest with small crowds, which matters for a new subreddit. No vote is ever invented: the first player of the day "sets the line" and sees their score once others play, early crowds say how many have played, and yesterday's verdict gives a newcomer something complete to look at straight away.

### Reddit Developer Platform features

| Feature | What it does in Crowd Line |
| --- | --- |
| Devvit Web with the React template | A Hono server and two web views built from the official template |
| Inline and expanded entry points | A light feed view in the post; the full game in expanded mode |
| Direct Launch | The game opens straight from discovery surfaces |
| Custom posts with post data and text fallback | One post per day; the feed view paints before any request; old Reddit gets text |
| Scheduler | Opens each day's line at 00:00 UTC and closes yesterday's with its verdict |
| Redis | One-vote gate, anonymous daily tally, streaks, prompt queue, proposals |
| Reddit API: comments and distinguish | The app pins "Where did the crowd get it wrong?" every day |
| User actions | "Post it as a comment" and "Join" run as the player, only when pressed |
| User flair | "📏 9-day streak" or "📏 Crowd whisperer" |
| Menu items and forms | Moderator tools and "propose a prompt" |
| Client effects | Forms, toasts, navigation, share sheet, login prompt |
| Triggers | First line on install; clean-up when a post or the pinned comment is deleted |
| Subreddit settings | Moderators can switch streak flair off |
| Devvit Journeys | Ready, start, progress, swaps, and the end with the score |
| Logged-out support | Play and see the crowd without an account, then log in to count it |
| Snoovatars | Your avatar on the result card |

### Devvit Web, two entry points and Direct Launch

The feed view is plain TypeScript (about 20 KB of script): the question, the five items, players so far and one button, and after you play, your Crowd Sync and the crowd's current number one. It never scrolls or captures gestures. The React game opens in expanded mode and is also the Direct Launch entry point. Ranking works by drag, tap-to-swap or keyboard, everything fits a phone without scrolling, and first-timers get one contextual hint at a time instead of a rules screen.

### Daily posts and the scheduler

A cron task at 00:00 UTC creates "Crowd Line #8: Rank these breakfasts, best to worst" with `submitCustomPost`, carrying the question as post data and a Markdown text fallback. Opening a line closes the previous one and stores its final verdict. Creation is idempotent per UTC day, so the cron, the install trigger and the moderator's "post now" can never open two lines on one day. 104 hand-written prompts cover December to February with spares, all opinions, none with a factual answer.

### Redis

`hSetNX` on the day's vote hash makes one vote per player per day atomic, so two tabs or a double tap count once. The crowd is an anonymous tally of how many players chose each order: five items have only 120 possible orders, so the crowd's order, the per-item bars, percentiles and the most divisive item are all computed from at most 120 counts, however many play.

### Comments, user actions and flair

"Post it as a comment" runs as the player and only when pressed. A bare score replies to the app's pinned comment, as Reddit's guidelines ask; a score with the player's own take goes top level to start the argument. The score text is always built on the server. "Join" subscribes the player. Streak flair never replaces flair a player chose and can be switched off.

### Moderator tools and community prompts

From the subreddit menu, moderators can open today's line now, reorder upcoming prompts, and review community prompts one at a time (edit, run next, add to the end, or reject and delete). Players propose prompts through a form with length limits, a word filter and no links. An approved prompt runs credited "Prompt by u/name", and its author sees "Prompt maker" on their card that day.

### Devvit Journeys

`App.Ready` when the game is interactive, `Journey.Start` on the first committed move, `Journey.Progress` as cards are placed, `Journey.Interaction` for each swap, and `Journey.End` with `complete` and `game { win, score }` (a win is a sync of 70 or more). The analytics package ships an Express router and the template is Hono, so the app serves the same routes in Hono.

### Logged-out players

Without an account you can rank and see the reveal; nothing is stored. The card says the vote did not count and offers Reddit's login, and the ranking is waiting for you afterwards.

### Scoring in one paragraph

Crowd Sync is 10 points for each of the 10 item pairs you order like the crowd (Kendall tau distance). The crowd's order is a Borda count over every vote, ties broken by first places. You are never scored against yourself, and with fewer than 10 others the crowd is labelled "Early crowd: N players so far". Your hottest take is the item where you and the crowd differ most; the most divisive item is the one the crowd both loves and hates.

### Architecture

```
  Reddit app or reddit.com
  +--------------------------------+          +-----------------------------------------+
  | Post in the feed               |  fetch   | Devvit server (Hono)                    |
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
```

The same app code runs in a local harness that swaps only the platform modules (`@devvit/web/client`, `@devvit/web/server`, the Journeys server client) for fakes: an in-memory Redis, a fake Reddit API and a shell that draws the post, the expanded view, forms, toasts and the login prompt. 84 unit tests and 22 Playwright runs (phone and desktop) go through it, including axe accessibility scans in light and dark mode.

## Built with

devvit, @devvit/web, @devvit/start, @devvit/analytics, typescript, react, hono, vite, tailwindcss, redis, web-audio, vitest, playwright, axe-core, pnpm, node.js, ffmpeg, elevenlabs

## Gallery (upload these, with these captions)

Every crowd in these images and in the video was built in the local test harness by Playwright playing the game as test accounts: 24 on the first day, 17 on the second before "alice" played.

1. `docs/screenshots/01-feed-view.png`: The post in the feed: today's question, the five items, players so far and one button. Crowd of test accounts in the local harness.
2. `docs/screenshots/02-yesterdays-verdict.png`: Each new post opens with yesterday's verdict: the final order, the most divisive pick and how many played. 24 test accounts played that day in the harness.
3. `docs/screenshots/03-ranking.png`: Ranking: drag, tap two cards to swap, or use the keyboard. First-timers get one hint at a time.
4. `docs/screenshots/04-reveal.png`: The reveal: the crowd's order beside yours, Crowd Sync, where everyone put each item, and your hottest take. The crowd is 17 test accounts that played in the harness.
5. `docs/screenshots/05-result-card.png`: The result card: sync, place today, streak, hottest take and a share line to post as a comment. Harness test accounts.
6. `docs/screenshots/06-propose-a-prompt.png`: Players propose prompts; moderators approve them from the subreddit menu. On Reddit this form is drawn natively; here the harness draws a stand-in.
