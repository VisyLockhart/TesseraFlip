const test = require('node:test');
const assert = require('node:assert');
require('../src/config.js');
const locator = require('../src/locator.js');
const ig = globalThis.TF.configForHost('www.instagram.com');

// A tiny tree: elements know their parent and sizes.
function elem(props = {}) {
  const e = {
    parentElement: null,
    clientWidth: 0,
    clientHeight: 0,
    closest: () => null,
    ...props,
    contains(o) {
      for (let x = o; x; x = x.parentElement) if (x === e) return true;
      return false;
    },
  };
  return e;
}
function add(parent, child) {
  child.parentElement = parent;
  return child;
}
function video(rect, { paused = false } = {}) {
  return elem({
    tagName: 'VIDEO',
    paused,
    ended: false,
    offsetWidth: rect.width,
    offsetHeight: rect.height,
    getBoundingClientRect: () => ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height }),
  });
}
function page(videos, extra = {}) {
  const html = elem({ clientWidth: 1280, clientHeight: 800 });
  const body = add(html, elem());
  return { body, documentElement: html, querySelectorAll: () => videos, ...extra };
}

test('largest playing video on screen wins over a larger paused one', () => {
  const big = video({ left: 0, top: 0, width: 800, height: 700 }, { paused: true });
  const reel = video({ left: 300, top: 0, width: 400, height: 710 });
  const small = video({ left: 0, top: 0, width: 150, height: 150 });
  const doc = page([big, small, reel]);
  [big, reel, small].forEach((v) => add(add(doc.body, elem()), v));
  assert.strictEqual(locator.find(doc, ig).video, reel);
});

test('nothing playing: the largest visible video is used', () => {
  const a = video({ left: 0, top: 0, width: 400, height: 400 }, { paused: true });
  const b = video({ left: 0, top: 500, width: 400, height: 700 }, { paused: true }); // mostly off screen
  const doc = page([a, b]);
  [a, b].forEach((v) => add(add(doc.body, elem()), v));
  // a: 160000 px² visible, b: 400x300 = 120000 px².
  assert.strictEqual(locator.find(doc, ig).video, a);
});

test('off-screen and tiny videos are ignored', () => {
  const off = video({ left: 0, top: 2000, width: 400, height: 700 });
  const tiny = video({ left: 0, top: 0, width: 100, height: 100 });
  const doc = page([off, tiny]);
  [off, tiny].forEach((v) => add(add(doc.body, elem()), v));
  assert.strictEqual(locator.find(doc, ig), null);
});

test('player: highest same-size ancestor, stopping at a larger one', () => {
  const v = video({ left: 0, top: 0, width: 400, height: 710 });
  const doc = page([v]);
  const outer = add(doc.body, elem({ clientWidth: 900, clientHeight: 800 }));
  const box = add(outer, elem({ clientWidth: 400, clientHeight: 710 }));
  const inner = add(box, elem({ clientWidth: 401, clientHeight: 710 }));
  add(inner, v);
  assert.strictEqual(locator.find(doc, ig).player, box);
});

test('player widens to hold an overlay laid over the video from outside', () => {
  const v = video({ left: 0, top: 0, width: 400, height: 710 });
  const overlay = elem();
  const doc = page([v], { elementFromPoint: () => overlay });
  const outer = add(doc.body, elem({ clientWidth: 600, clientHeight: 800 }));
  const box = add(outer, elem({ clientWidth: 400, clientHeight: 710 }));
  add(box, v);
  add(outer, overlay);
  assert.strictEqual(locator.find(doc, ig).player, outer);
});

test('our own button on top does not widen the player', () => {
  const v = video({ left: 0, top: 0, width: 400, height: 710 });
  const ours = elem({ closest: () => ({}) });
  const doc = page([v], { elementFromPoint: () => ours });
  const outer = add(doc.body, elem({ clientWidth: 600, clientHeight: 800 }));
  const box = add(outer, elem({ clientWidth: 400, clientHeight: 710 }));
  add(box, v);
  add(outer, ours);
  assert.strictEqual(locator.find(doc, ig).player, box);
});
