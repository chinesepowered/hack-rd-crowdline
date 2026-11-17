# Credits

Everything not listed here (the game, the prompts, the app icon, the sounds made with Web Audio, the harness, the screenshots and the video) was written for Crowd Line.

## Fonts (self-hosted in `src/client/fonts/`)

| Font | Use | Copyright | License |
| --- | --- | --- | --- |
| Bricolage Grotesque (variable, width and weight axes) | Display type: headings, numbers, buttons | Copyright 2022 The Bricolage Grotesque Project Authors (https://github.com/ateliertriay/bricolage) | SIL Open Font License 1.1, full text in `src/client/fonts/OFL-bricolage-grotesque.txt` |
| Atkinson Hyperlegible Next (variable, weight axis) | Text | Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors (https://github.com/googlefonts/atkinson-hyperlegible-next) | SIL Open Font License 1.1, full text in `src/client/fonts/OFL-atkinson-hyperlegible-next.txt` |

The WOFF2 files (Latin and Latin Extended subsets only) come unmodified from the Fontsource packages `@fontsource-variable/bricolage-grotesque` 5.3.0 and `@fontsource-variable/atkinson-hyperlegible-next` 5.3.0.

## Item icons

Item icons are Unicode emoji, drawn by each device's own emoji font; no image files ship with the app. Items without an emoji get a monogram badge drawn in CSS. In the harness screenshots and the video, Chromium drew the emoji with Noto Color Emoji (Google, SIL Open Font License 1.1), which is installed on the recording machine and not part of the app.

## Project skeleton

The build configuration, TypeScript project layout and server entry point started from the official Devvit React template, `reddit/devvit-template-react` (commit `97a03bb`, November 2026), under this license:

```
# License (BSD-3-Clause)

Copyright (c) 2025 Reddit Inc.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR AND CONTRIBUTORS ``AS IS'' AND ANY
EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE AUTHOR OR CONTRIBUTORS BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Reddit's `devvit.json` schema

`tools/devvit-config.schema.json` and `tools/devvit-products.schema.json` are copies of https://developers.reddit.com/schema/config-file.v1.json and https://developers.reddit.com/schema/products.json, kept so a unit test can validate `devvit.json` offline. They belong to Reddit.

## Narration

The video's narration was generated with ElevenLabs text to speech: voice "Jessica" (`cgSgspJ2msm6clMCkdW9`, labelled young, female, American English), model `eleven_multilingual_v2`, on the project owner's ElevenLabs account. The script is in `scripts/demo/script.ts`. The video has no music.

## Libraries and tools

Runtime: Devvit Web packages by Reddit (`devvit`, `@devvit/web`, `@devvit/start`, `@devvit/analytics`), React and React DOM (MIT), Hono and `@hono/node-server` (MIT).

Build and test only: TypeScript (Apache-2.0), Vite and `@vitejs/plugin-react` (MIT), Tailwind CSS 4 (MIT; only its preflight reset is used), Vitest (MIT), Playwright (Apache-2.0), axe-core and `@axe-core/playwright` (MPL-2.0), Ajv (MIT), ESLint and typescript-eslint (MIT), Prettier (MIT), ffmpeg (LGPL/GPL, used locally to encode the video, not distributed).
