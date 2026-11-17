You are writing a Devvit web application that will be executed on Reddit.com.
This project started from the official `reddit/devvit-template-react` and keeps its layout.

## Tech Stack

- **Frontend**: React 19 (expanded game view), plain TypeScript (inline feed view), Tailwind CSS 4 preflight plus hand-written CSS, Vite
- **Backend**: Node.js serverless environment (Devvit), Hono
- **Package manager**: pnpm, Node 24

## Layout & Architecture

- `/src/server`: **Backend Code**. Runs in Devvit's serverless environment.
  - `index.ts`: Server entry point (starts the Hono app).
  - `app.ts`: The Hono app with every route. The local harness imports this file directly.
  - Access `redis`, `reddit`, and `context` via `@devvit/web/server`.
- `/src/client`: **Frontend Code**. Runs inside an iframe on reddit.com.
  - `inline.html`: the feed (inline) view. Keep it light: no React.
  - `game.html`: the expanded game view (React).
- `/src/shared`: Code shared by client and server: scoring, prompts, API types.
- `/harness`: the local stand-in for Reddit. Swaps only the `@devvit/*` platform modules.

## Frontend

### Rules

- Instead of `window.location` or `window.assign`, use `navigateTo` from `@devvit/web/client`

### Limitations

- `window.alert`: Use `showToast` or `showForm` from `@devvit/web/client`
- File downloads: Use clipboard API with `showToast` to confirm
- Geolocation, camera, microphone, and notifications web APIs: No alternatives
- Inline script tags inside of `html` files: Use a script tag and separate js/ts file

## Commands

- `pnpm check`: type check, lint, unit tests, build and the text check (run before every push)
- `pnpm harness`: run the app locally against fake Reddit modules
- `pnpm test:e2e`: Playwright tests against the harness
- Never run `devvit login`, `devvit upload` or `devvit playtest` from an agent session.

## Code Style

- Prefer type aliases over interfaces when writing typescript
- Prefer named exports over default exports
- Never cast typescript types (lint enforces this)
- No em dashes anywhere (the text check enforces this)

## Global Rules

- You may find code that references blocks or `@devvit/public-api` while building a feature. Do NOT use this code as this project is configured to use Devvit web only.
- Whenever you add an endpoint for a new menu item action, ensure that you've added the corresponding mapping to `devvit.json` so that it is properly registered

Docs: https://developers.reddit.com/docs/llms.txt.
