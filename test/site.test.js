const test = require('node:test');
const assert = require('node:assert');
const yt = require('../src/config.js');
const { createController } = require('../src/controller.js');
const { createNav } = require('../src/nav.js');
const { filename } = require('../src/frame.js');
const { fitContent } = require('../src/lasso.js');
const TF = globalThis.TF;
const ig = TF.configForHost('www.instagram.com');

test('config: host picks the site; unknown hosts and Node get YouTube', () => {
  assert.strictEqual(yt.site, 'youtube');
  assert.strictEqual(TF.configForHost('www.youtube.com').site, 'youtube');
  assert.strictEqual(TF.configForHost('example.com').site, 'youtube');
  assert.strictEqual(ig.site, 'instagram');
  assert.strictEqual(ig.locate, 'playing');
  assert.strictEqual(ig.floatOnly, true);
  // Shared settings are present on every site.
  assert.deepStrictEqual(ig.attach, yt.attach);
  assert.ok(Object.isFrozen(ig) && Object.isFrozen(ig.nav));
});

test('config: YouTube keeps its selectors, keys and navigation events', () => {
  assert.deepStrictEqual(yt.selectors.player, ['#movie_player', '#shorts-player', '.html5-video-player']);
  assert.deepStrictEqual(yt.nav.rescan, ['yt-navigate-finish', 'yt-page-data-updated']);
  assert.deepStrictEqual(yt.nav.start, ['yt-navigate-start']);
  assert.strictEqual(yt.keys[']'], 'rotateRight');
  assert.strictEqual(yt.watchdog.maxEvents, 30);
  assert.strictEqual(yt.rescanOnPlay, false);
  assert.strictEqual(yt.buttonClass, 'ytp-button tf-entry');
});

test("controller: rescans on the site's own events and on rescan()", () => {
  const doc = new EventTarget();
  const reasons = [];
  let why = 'start';
  const q = [];
  const ctl = createController({
    document: doc,
    config: ig,
    timers: { setTimeout: (f) => q.push(f), clearTimeout: () => {} },
    now: () => 0,
    locate: () => {
      reasons.push(why);
      return null;
    },
    onAttach() {},
  });
  const drain = () => {
    while (q.length) q.shift()();
  };
  ctl.start();
  drain();
  why = 'yt';
  doc.dispatchEvent(new Event('yt-navigate-finish')); // not Instagram's
  drain();
  why = 'tf';
  doc.dispatchEvent(new Event('tf-navigate-finish'));
  drain();
  why = 'rescan';
  ctl.rescan();
  drain();
  assert.ok(!reasons.includes('yt'));
  assert.ok(reasons.includes('tf'));
  assert.ok(reasons.includes('rescan'));
  assert.strictEqual(ctl.getState(), 'gaveup');
});

test('nav: Navigation API path changes become document events', () => {
  const doc = new EventTarget();
  const loc = { pathname: '/reels/A/', href: 'https://www.instagram.com/reels/A/' };
  const navigation = new EventTarget();
  const seen = [];
  ['tf-navigate-start', 'tf-navigate-finish'].forEach((n) => doc.addEventListener(n, () => seen.push(n)));
  const nav = createNav({ config: ig, document: doc, location: loc, navigation });
  assert.strictEqual(nav.start(), true);

  const go = (url) => {
    const e = new Event('navigate');
    e.destination = { url };
    navigation.dispatchEvent(e);
    const u = new URL(url, loc.href);
    loc.pathname = u.pathname;
    loc.href = u.href;
    navigation.dispatchEvent(new Event('currententrychange'));
  };
  go('/reels/B/');
  go('/reels/B/?igsh=x'); // same path: not a new video
  go('https://www.instagram.com/reels/C/');
  assert.deepStrictEqual(seen, ['tf-navigate-start', 'tf-navigate-finish', 'tf-navigate-start', 'tf-navigate-finish']);
  nav.stop();
  go('/reels/D/');
  assert.strictEqual(seen.length, 4);
});

test('nav: YouTube and browsers without the API do nothing', () => {
  const doc = new EventTarget();
  const loc = { pathname: '/', href: 'https://x/' };
  assert.strictEqual(createNav({ config: yt, document: doc, location: loc, navigation: new EventTarget() }).start(), false);
  assert.strictEqual(createNav({ config: ig, document: doc, location: loc, navigation: null }).start(), false);
});

test('filename: Instagram uses the post id, else the title', () => {
  assert.strictEqual(filename('x', 1, 0, '', ig.naming, '/reels/DAbc_12-x/'), 'instagram_DAbc_12-x_00m01s000.png');
  assert.strictEqual(filename('x', 1, 90, '_lasso', ig.naming, '/p/XYZ/'), 'instagram_XYZ_00m01s000_r90_lasso.png');
  assert.strictEqual(filename('Someone • Instagram', 1, 0, '', ig.naming, '/'), 'Someone_00m01s000.png');
  assert.strictEqual(filename('Instagram', 1, 0, '', ig.naming, '/'), 'instagram_00m01s000.png');
  // YouTube naming is unchanged with or without the site's naming.
  assert.strictEqual(filename('Clip - YouTube', 1, 0, '', yt.naming, '/watch'), 'Clip_00m01s000.png');
  assert.strictEqual(filename('', 1, 0), 'youtube_00m01s000.png');
});

test('fitContent: object-fit cover fills the box and crops', () => {
  // 1000x500 box showing a 1080x1920 frame, cropped to the box width.
  const f = fitContent({ left: 0, top: 0, width: 1000, height: 500 }, 1080, 1920, true);
  assert.ok(Math.abs(f.scale - 1000 / 1080) < 1e-9);
  assert.ok(Math.abs(f.x) < 1e-9);
  assert.ok(f.y < 0);
});
