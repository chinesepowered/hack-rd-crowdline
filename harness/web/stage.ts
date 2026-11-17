// The presentation frame used for screenshots and the demo video: the
// harness at phone size inside a simple device frame, with a caption.
// Playwright sets the caption between scenes with window.stageCaption().

import '../../src/client/styles/base.css';
import './stage.css';

const params = new URLSearchParams(window.location.search);
const screen = document.getElementById('screen');
if (screen instanceof HTMLIFrameElement) {
  const user = params.get('user') ?? 'alice';
  screen.src = `/harness/web/index.html?user=${encodeURIComponent(user)}&chrome=clean`;
}

const setText = (id: string, text: string) => {
  const node = document.getElementById(id);
  if (node) node.textContent = text;
};

const caption = (kicker: string, headline: string, body: string): void => {
  const copy = document.querySelector('.copy');
  copy?.classList.remove('is-in');
  window.setTimeout(() => {
    setText('kicker', kicker);
    setText('headline', headline);
    setText('body', body);
    copy?.classList.add('is-in');
  }, 180);
};

Reflect.set(window, 'stageCaption', caption);
Reflect.set(window, 'stageFootnote', (text: string) => setText('footnote', text));
document.querySelector('.copy')?.classList.add('is-in');

const accent = params.get('accent');
if (accent) document.documentElement.style.setProperty('--accent-fill', accent);

// Headless browsers draw no pointer, so the video shows a fingertip dot
// where the script taps and drags (page coordinates).
const dot = document.createElement('div');
dot.className = 'touch';
document.body.append(dot);
Reflect.set(window, 'stageTouch', (x: number, y: number, state: 'move' | 'down' | 'up') => {
  dot.style.left = `${x}px`;
  dot.style.top = `${y}px`;
  dot.dataset.state = state;
});
