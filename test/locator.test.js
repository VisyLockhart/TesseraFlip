const test = require('node:test');
const assert = require('node:assert');
const cfg = require('../src/config.js');
const locator = require('../src/locator.js');

// Minimal fake DOM: each node answers querySelectorAll from a selector map.
function node(props = {}, map = {}) {
  return {
    clientWidth: 0,
    clientHeight: 0,
    ...props,
    querySelectorAll(sel) {
      if (map[sel] instanceof Error) throw map[sel];
      return map[sel] || [];
    },
  };
}
const shown = { clientWidth: 640, clientHeight: 360 };

test('no player returns null', () => {
  assert.strictEqual(locator.find(node(), cfg), null);
});

test('watch page: the visible #movie_player is used', () => {
  const video = node();
  const player = node(shown, { 'video.html5-main-video': [video] });
  const doc = node({}, { '#movie_player': [player], '.html5-video-player': [player] });
  const found = locator.find(doc, cfg);
  assert.strictEqual(found.player, player);
  assert.strictEqual(found.video, video);
});

test('Shorts page: hidden #movie_player is skipped for #shorts-player', () => {
  const hiddenVideo = node();
  const hidden = node({ clientWidth: 0, clientHeight: 0 }, { 'video.html5-main-video': [hiddenVideo] });
  const shortsVideo = node();
  const shorts = node({ clientWidth: 378, clientHeight: 672 }, { 'video.html5-main-video': [shortsVideo] });
  const doc = node({}, {
    '#movie_player': [hidden],
    '#shorts-player': [shorts],
    '.html5-video-player': [shorts, hidden],
  });
  const found = locator.find(doc, cfg);
  assert.strictEqual(found.player, shorts);
  assert.strictEqual(found.video, shortsVideo);
});

test('only hidden players: returns null so the controller retries', () => {
  const hidden = node({}, { video: [node()] });
  const doc = node({}, { '#movie_player': [hidden], '.html5-video-player': [hidden] });
  assert.strictEqual(locator.find(doc, cfg), null);
});

test('invalid selector does not throw; falls back to the next one', () => {
  const video = node({ videoWidth: 640, videoHeight: 360 });
  const player = node(shown, { 'video.html5-main-video': new Error('bad selector'), video: [video] });
  const doc = node({}, { '#movie_player': new Error('bad selector'), '#shorts-player': [player] });
  assert.strictEqual(locator.find(doc, cfg).video, video);
});

test('no main-video match inside player: largest video wins', () => {
  const small = node({ videoWidth: 100, videoHeight: 100 });
  const big = node({ videoWidth: 1920, videoHeight: 1080 });
  const player = node(shown, { video: [small, big] });
  const doc = node({}, { '#movie_player': [player] });
  assert.strictEqual(locator.find(doc, cfg).video, big);
});
