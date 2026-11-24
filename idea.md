# Crowd Line: project brief

Build **Crowd Line**, a daily ranking game that runs inside a Reddit post, for Reddit's Game of the Day Hackathon.
Read this whole brief before starting. It is the only context you get.

## 1. The hackathon

- Reddit's Game of the Day Hackathon (Devpost `redditgameofday2026`). Submissions close **Tue Dec 8 2026, 6:00 PM
  PT**. Winners are announced Dec 17.
- Prizes this entry targets: **Best Daily Game, $15,000 (1 winner)** and **Honorable Mentions, $1,000 (10
  winners)**. A project can win only one prize.
- The challenge, in the host's words: "create a new daily game for the users of Reddit using our Developer Platform",
  built with Devvit Web, "around a bite-sized daily experience that offers enough variety and replayability to keep
  players coming back". "Bonus points for layering in Reddit features like Devvit journeys, flair, comments,
  snoovatars, streaks, etc to make the experience feel both native and sticky." Examples they name: r/hotandcold,
  r/colorpuzzlegame, r/syllo, r/pocketgrids.
- **Judging criteria (equal weight):**
  - **Delightful UX**: exciting layouts and themes; easy and fun to uncover what the app offers.
  - **Polish**: as close to publishable as possible, compliant with the Devvit Rules; judges must understand
    everything by interacting with the example post.
  - **Reddit-y**: its own identity, community-minded, brings something fresh; the best apps bring a community
    together.
  - **Daily Content**: recurring content, challenges and intrigue; smart use of fresh content.
- **What the host says makes a daily game stand out:** intuitive onboarding (contextual hints, no wall of text);
  visual craft (clear identity, accessible contrast, legible text, uncluttered controls, responsive feedback, no
  generic unstyled components); calibrated daily content; focused gameplay (start screen shows only name,
  description, date, attribution, stats); clear end states (one result card with a meaningful next step: stats,
  streaks, a place to comment, a subscribe prompt); Devvit Journeys instrumentation.
- **What the host does not want:** "AI slop" (it must not look AI-made the moment the app opens; fit the UI in the
  viewport, give it a unique identity, make it accessible); on-the-nose Reddit theming (no Snoo, karma or
  subreddit jokes; "Reddit-y" means community, creativity, comments, flair); common ideas (space shooters, clones,
  simple platformers, collaborative stories, **trivia**); and games not running on Reddit. Crowd Line is not trivia:
  there are no right answers, only the crowd. Never add prompts with a factual answer (no "order these by year").
- Judges score the demo post. They may also judge only from the Devpost text, images and video, so those matter.

## 2. The game

**Pitch.** One question a day and five things to rank. You don't score by being right; you score by thinking like the
crowd. See where everyone landed, argue about it in the comments, and come back tomorrow for the final verdict.

### 2.1 Playing

- Today's prompt, for example "Rank these breakfasts, best to worst", with five items, each a short label and a
  small icon drawn in code (or a single emoji where it renders well on all platforms).
- The player orders the five cards along a vertical line by dragging, by tap-to-swap, or with the keyboard, then
  presses "Lock it in". One vote per player per day.
- **The reveal** (the moment the game is built around, so make it feel great): the crowd's order animates into place
  beside yours; the **Crowd Sync** score counts up (0 to 100, from the Kendall tau distance between your order and the
  crowd's); for each item a small bar shows where everyone placed it (positions 1 to 5); and "Your hottest take"
  marks the item where you and the crowd disagree most.
- The crowd's order is a Borda count over every vote so far, ties broken by the number of first places.

### 2.2 The result card (one end screen only)

- Crowd Sync, today's percentile among players, your streak, your hottest take.
- A share line, for example `📏 Crowd Line #8 · 82% in sync · hot take: cereal first`, with a "Post it as a comment"
  button (comment on behalf of the user via the user actions API, only when they press it), a subscribe prompt for
  players not subscribed, and a countdown to tomorrow's line.

### 2.3 The daily loop

- A scheduler task in `devvit.json` (cron, 00:00 UTC) creates the day's post with `reddit.submitCustomPost`:
  "Crowd Line #8: Rank these breakfasts". Votes for a day close when the next day's post opens.
- **Yesterday's verdict:** each new post opens with a small card showing yesterday's final crowd order, its most
  divisive item, and how many people voted. This is the reason to come back, so it should be satisfying on its own.
- Older posts stay viewable with their final results; only the day's own post takes votes and counts toward
  streaks.
- **Streaks:** consecutive days played. Show them in the app, and set a user flair such as "📏 9-day streak", or
  "Crowd whisperer" for an average sync above 80 over the last 7 days, if the platform allows the app to set user
  flair (check the Reddit API docs; if it needs a permission or a mod setting, write that into
  `docs/needs-user.md` and keep the in-app version).
- Moderator menu items: post today's line now; move a queued prompt up or down; approve community prompts.

### 2.4 Honest small crowds

The game will be judged in a subreddit with very few players, so small crowds must still feel good, and **no vote
is ever invented**.

- Under 10 votes, label the crowd "Early crowd: N players so far" and score against the players before you.
- The first player of the day sees "You set the line": their vote is stored and their score appears when they come
  back after others have played (the inline view tells them so).
- Yesterday's verdict and the archive give a new player something complete to look at right away.

### 2.5 Content

- At least 75 hand-written prompts in `src/shared/prompts.json`, enough for Dec 2026 to Feb 2027 with spares. Each
  has a question, five items and a small icon per item. Mix the types: best to worst, most to least annoying, what
  you'd save first, what matters most in a friend, which is the best smell, and so on.
- Keep them friendly and safe for a general audience: no politics, religion, real people, brands or anything
  graphic. No factual-answer prompts.
- Calibrate: each prompt should have a likely favourite and at least one real argument in it.

### 2.6 Community prompts (the Reddit-y heart)

- Players propose a prompt with a form (`showForm`): the question and five items, with length limits and a basic
  word filter. Proposals wait in a queue that moderators approve from a menu item.
- Approved prompts run as a daily line credited "Prompt by u/name", and the author gets a "Prompt maker" mention on
  the result card that day.
- Each day the app's own pinned comment invites the discussion: "Where did the crowd get it wrong?"

### 2.7 First visit and the feed view

- First-time players get one contextual hint at a time ("Drag to order", "Lock it in"), with no instructions screen.
- The inline (feed) view is light and fast: the question, the five items as small chips, players so far, and one
  button, "Rank them", which opens the expanded view. After playing, the inline view shows your Crowd Sync and the
  crowd's current number one.
- Logged-out visitors: read Reddit's "Building for Logged Out Players" guide. Let them rank and see the crowd, with
  their vote not counted and a clear "log in to count your vote and keep a streak".

### 2.8 Look and sound

- A bold editorial look built in code: big type, a stack of cards on a ranking line, high contrast, one accent colour
  per day from a fixed palette. No stock art, no AI images, no generic Tailwind look.
- One strong display typeface and one text typeface, self-hosted, with open font licenses recorded in
  `docs/CREDITS.md`.
- Sounds made in code with Web Audio (card snaps, the count-up tick), off by default with one toggle.
- Everything fits the viewport with no scrolling during play, on a phone (390x844) and on desktop. Tap targets at
  least 44 px. Respect reduced motion. Contrast at WCAG AA. Never use colour as the only cue.

## 3. The platform (checked Nov 16 2026)

- Devvit Web, packages `devvit` and `@devvit/web` 0.15.x. Start from the official React template
  (`reddit/devvit-template-react`: Hono server, React 19, Tailwind 4, Vite) by copying its files into this repo.
  Read its `AGENTS.md`, and read the docs index at https://developers.reddit.com/docs/llms.txt. The pages are
  plain Markdown: fetch them with curl (some fetch tools are blocked there). Read at least: the Devvit Web
  configuration, view modes and entry points, launch screen customization, Redis, scheduler, Reddit API, user
  actions, Devvit Journeys, logged-out players, and the community engagement playbook.
- Entry points: an inline view in the feed (keep it light) and an expanded game view opened with
  `requestExpandedMode`. Use `navigateTo`, `showToast` and `showForm` from `@devvit/web/client`; no
  `window.alert`, no inline scripts, no camera, microphone or geolocation.
- Server: Hono with `redis`, `reddit` and `context` from `@devvit/web/server`; scheduler tasks and menu items in
  `devvit.json` with endpoints under `/internal/`. Store votes so that one user votes once per day even with two tabs
  open.
- Devvit Journeys (`@devvit/analytics/client/reddit`): fire `App.Ready`, `Journey.Start` when ranking begins,
  `Journey.Progress` as cards are placed, `Journey.Interaction` for swaps, and `Journey.End` with `complete` and
  `game { win, score }` (win means a sync of 70 or more). Journey maps need Reddit's approval: instrument anyway and
  list the approval in `docs/needs-user.md`.
- No outside network calls and no AI at runtime.

## 4. What you can and cannot do in this session

- **You cannot log in to Reddit.** Never run `devvit login`, `devvit upload` or `devvit playtest`, and never ask for
  Reddit credentials. The owner's local session uploads and playtests on Reddit and will send you what it finds.
- So build a **local harness**: `pnpm harness` serves the client entry points in a normal browser with a stand-in for
  the `@devvit/web/client` context (a fake post, user and subreddit, and a switch to change the fake user), and runs
  the real Hono server routes against an in-memory Redis stand-in that implements only the commands the app uses.
  Same app code; only the platform modules are swapped.
- Test through the harness with Playwright: a first visit, ranking and the reveal for the first player and for the
  tenth, the result card, the next day's verdict and streak, proposing and approving a community prompt, a logged-out
  visit, and the inline view. Run at 390x844 and 1280x800.
- Unit-test scoring (Kendall tau, Borda with ties), the one-vote rule, streaks and the daily rollover.

## 5. Engineering rules

- Use pnpm. If a Devvit tool truly requires npm, use npm for that step and record why in `docs/build-log.md`.
- Node 24, as the template requires. TypeScript strict; no type casts.
- `pnpm build`, the type check, lint and all tests must pass before every push.
- Git identity: `chinesepowered <22500229+chinesepowered@users.noreply.github.com>`. No Co-Authored-By lines.
  Commit and push to `main` often, at least after every working milestone.
- No em dashes anywhere: app text, prompts, docs, README, Devpost copy.
- Keys live only in `.env`, which is git-ignored. Never commit a key; check the full history before the final push.
- Keep `docs/build-log.md` (decisions and problems) and `docs/needs-user.md` (only things that need the owner or a
  Reddit login), newest first.

## 6. Deliverables

1. The working app: `devvit.json`, `src/client`, `src/server`, `src/shared` (with `prompts.json`), the harness and
   the tests.
2. `README.md`: what it is, how to play, how to run the harness and tests, the architecture, and how scoring, the
   daily rollover and community prompts work.
3. `docs/devpost.md`, ready to paste and written for the judges: name, tagline (200 characters at most), and a
   description in this order: a 3-4 sentence summary of the game with the demo post and video links on their own
   line; the problem and our solution; a summary table of the Reddit Developer Platform features used (feature, what
   it does in the game); a short section for each of those features; and an architecture diagram as a text diagram
   in a code block. Do not use Devpost's default "Inspiration / What it does / Challenges" headings and do not open
   with the backstory. Add a "built with" list. Write `README.md` in the same order. The owner's rule for every README: "make the readme.md for the judges. 3-4 sentence description of our project. the problem we're solving and our solution. summary table of sponsors used. detailed section for each sponsor. maybe an architecture diagram somewhere too. it should pitch our project well to judges reading." No caveats, limitations or "challenges" in the README or Devpost text; keep every claim true and put caveats in `docs/build-log.md`.
4. `docs/screenshots/`: 5 or 6 PNG stills from the harness (ranking, the reveal, the result card, yesterday's
   verdict, proposing a prompt, the feed view). Use a crowd built by Playwright playing as many fake harness users,
   and say so in the captions.
5. `demo/video.mp4`: at most 1:45, 1920x1080, H.264, recorded from the harness inside a phone-sized frame that
   looks like a post. Narration by ElevenLabs voice **Jessica** (`cgSgspJ2msm6clMCkdW9`, model
   `eleven_multilingual_v2`, a young female voice). No music unless it is made in code. Check the voice's labels
   with `GET /v1/voices/cgSgspJ2msm6clMCkdW9` before rendering, and keep total ElevenLabs use under 6,000
   characters. Any crowd shown must come from harness users playing, and the narration must not claim real players.
6. `docs/feedback.md`: a friction log of real problems with Devvit and its docs met during the build (each with what
   happened, what you expected, and a suggested fix). The owner submits it to Reddit's feedback survey for the
   Feedback award.
7. `docs/CREDITS.md`: fonts and anything else not written here, with licenses.

## 7. Timeline

- Playable end to end in the harness and pushed: **Mon Nov 30**.
- Polish, community prompts and accessibility: until **Fri Dec 4**.
- Video, screenshots and docs done: **Sat Dec 5**. The owner uploads, playtests and submits by Dec 7.
