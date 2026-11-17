// Draws the 1024x1024 app icon (marketingAssets.icon in devvit.json) in code
// and renders it to PNG with Playwright's Chromium.
// Run: node scripts/make-icon.ts

import { chromium } from '@playwright/test';

const cards = [
  { y: 176, width: 560, fill: '#FF6B4F', shift: 0, turn: 0 },
  { y: 326, width: 450, fill: '#FFC53D', shift: 0, turn: 0 },
  { y: 476, width: 600, fill: '#3ED38F', shift: 46, turn: -4 },
  { y: 626, width: 390, fill: '#7D95FF', shift: 0, turn: 0 },
  { y: 776, width: 500, fill: '#FF82B6', shift: 0, turn: 0 },
];

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <rect width="1024" height="1024" fill="#15130F"/>
  <rect x="196" y="150" width="20" height="736" rx="10" fill="#F4F0E6"/>
  ${cards
    .map(
      (c) => `
  <rect x="216" y="${c.y + 48}" width="48" height="16" rx="8" fill="#F4F0E6"/>
  <g transform="rotate(${c.turn} ${290 + c.shift} ${c.y + 56})">
    <rect x="${300 + c.shift}" y="${c.y + 10}" width="${c.width}" height="112" rx="30" fill="#000000" opacity="0.55"/>
    <rect x="${290 + c.shift}" y="${c.y}" width="${c.width}" height="112" rx="30" fill="${c.fill}"/>
    <circle cx="${346 + c.shift}" cy="${c.y + 56}" r="22" fill="#15130F" opacity="0.85"/>
  </g>`
    )
    .join('')}
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
await page.screenshot({ path: 'assets/icon.png', clip: { x: 0, y: 0, width: 1024, height: 1024 } });
await browser.close();
console.log('Wrote assets/icon.png');
