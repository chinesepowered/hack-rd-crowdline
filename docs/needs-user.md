# Needs the owner

Only things that need the owner or a Reddit login. Newest first. Everything else is done and tested in the local harness.

## Submission (by Dec 7)
## 2026-11-30 (owner session)

- Done: `devvit login` as u/chinanyc; app uploaded (v0.0.1); public home subreddit created and the app installed there (day #1 posted on install); playtest subreddit created by Devvit; demo video on YouTube; README and docs/devpost.md updated with the live links.
- Do **not** run `devvit publish` during the hackathon: the rules ask entrants to upload and playtest only, and publish after it ends.


- [ ] **Links.** Replace `DEMO_POST_URL` in `README.md` and in `docs/devpost.md` with the example post on your subreddit (the post judges will play). Upload `demo/video.mp4` (76 s, 1920x1080) to YouTube or Vimeo and replace `VIDEO_URL` in `docs/devpost.md`; the README links the file in the repo.
- [ ] **Devpost.** Paste the name, tagline and description from `docs/devpost.md`, upload the six images in `docs/screenshots/` with the captions listed there, and add the "built with" tags.
- [ ] **Feedback award.** Submit `docs/feedback.md` through Reddit's developer feedback survey.

## Upload and playtest (needs your Reddit login)

- [ ] The app name `crowd-line` in `devvit.json` must be free on Reddit's developer platform. If `devvit upload` says it is taken, pick another name (3 to 20 lowercase letters, digits or hyphens) and change only the `name` field.
- [ ] From your machine: `pnpm install`, then `pnpm upload` (type check, lint, `devvit upload`) and `pnpm dev` (`devvit playtest`). This session never logs in to Reddit.
- [ ] Create the game's own subreddit (for example r/CrowdLine; the launch guide asks for a dedicated, non-test subreddit) and install the app there. Installing opens Crowd Line #1 and pins its discussion comment straight away; after that a new line opens at 00:00 UTC every day.
- [ ] Check the scheduler on Reddit: the next 00:00 UTC run should open #2 and close #1 (`devvit logs` shows "Opened Crowd Line #2").

## Permissions and approvals

- [ ] **App account moderator permissions.** Pinning the daily comment (`distinguish` with sticky) needs the app account to moderate with post permissions, and streak flair needs flair permission. If either is missing, use the Developer Portal's new "Fix mod permissions" button (Devvit 0.15.4). Without them the game still works; the comment just is not pinned and flair is skipped (both are logged).
- [ ] **User flair** must be enabled in the subreddit's settings for streak flair to show.
- [ ] **Devvit Journeys approval.** Journey maps must be approved before Reddit records them. The app already sends `App.Ready`, `Journey.Start`, `Journey.Progress` (cards placed, 0.2 to 1.0), `Journey.Interaction` (`swap`, with `drag`, `tap` or `keyboard`) and `Journey.End` (`complete`, `game { win, score }`, win = sync of 70 or more). Until it is allowlisted, receipts say "not allowlisted"; ask the Devvit team to allowlist the app.
- [ ] **User actions.** `SUBMIT_COMMENT` and `SUBSCRIBE_TO_SUBREDDIT` run as the player only once an app version is approved. While playtesting, comments from other accounts come from the app account (yours come from you).
- [ ] **Publishing.** `pnpm launch` (or `devvit publish`) submits the app for review; the README is written to meet the app README requirements. For featuring, update the in-app catalog assets; the 1024x1024 icon is `assets/icon.png`.

## What to check first on Reddit

- [ ] The feed view at "tall" height on iOS, Android and the web: the question, five chips, players so far and one button fit with no inner scrolling, and the feed scrolls past it with a finger, a mouse wheel and a trackpad.
- [ ] "Rank them" opens the expanded view; dragging cards works on iOS and Android (cards use `touch-action: none` only inside the expanded view).
- [ ] `showForm` from the result card ("Post it as a comment", "Propose a line"): the harness follows the 0.15.4 types (`showForm(form)` returning `{ action, values }`), which differ from the docs.
- [ ] Logged out: open the post in a private window, rank, see "Not counted", tap "Log in to count it", and check the ranking is still there after logging in.
- [ ] Dark mode in the Reddit app (the app follows the system color scheme).
- [ ] The snoovatar on the result card (the harness has none and draws a monogram).
- [ ] Direct Launch: the `_direct_launch` entry point opens the game; it only applies on discovery surfaces once the app is launched.
