const test = require('node:test');
const assert = require('node:assert');
const { fitContent, clientToOutput, lassoBounds, addPoint } = require('../src/lasso.js');
const { captureRegion } = require('../src/frame.js');

test('fitContent centres a letterboxed frame', () => {
  // 1000x500 box showing a 1080x1920 (portrait) frame: height-limited.
  const f = fitContent({ left: 10, top: 20, width: 1000, height: 500 }, 1080, 1920);
  assert.ok(Math.abs(f.scale - 500 / 1920) < 1e-9);
  assert.ok(Math.abs(f.x - (10 + (1000 - 1080 * f.scale) / 2)) < 1e-9);
  assert.ok(Math.abs(f.y - 20) < 1e-9);
});

test('clientToOutput maps to native pixels and clamps', () => {
  const fit = { x: 100, y: 50, scale: 0.5 };
  assert.deepStrictEqual(clientToOutput({ x: 150, y: 100 }, fit, 1920, 1080), { x: 100, y: 100 });
  assert.deepStrictEqual(clientToOutput({ x: 0, y: 9999 }, fit, 1920, 1080), { x: 0, y: 1080 });
});

test('lassoBounds: integer box, clamped, rejects tiny selections', () => {
  const b = lassoBounds([{ x: 10.4, y: 5.6 }, { x: 50.2, y: 8 }, { x: 30, y: 40.1 }], 100, 100);
  assert.deepStrictEqual(b, { x: 10, y: 5, w: 41, h: 36 });
  assert.deepStrictEqual(lassoBounds([{ x: -5, y: -5 }, { x: 200, y: 0 }, { x: 0, y: 200 }], 100, 80), { x: 0, y: 0, w: 100, h: 80 });
  assert.strictEqual(lassoBounds([{ x: 1, y: 1 }, { x: 2, y: 2 }], 100, 100), null);
  assert.strictEqual(lassoBounds([{ x: 1, y: 1 }, { x: 1.5, y: 9 }, { x: 1.2, y: 4 }], 100, 100), null);
});

test('addPoint skips samples closer than minDist', () => {
  const pts = [];
  assert.ok(addPoint(pts, { x: 0, y: 0 }, 2));
  assert.ok(!addPoint(pts, { x: 1, y: 1 }, 2));
  assert.ok(addPoint(pts, { x: 3, y: 0 }, 2));
  assert.strictEqual(pts.length, 2);
});

test('captureRegion crops to the polygon bounds and clips to it', async () => {
  const calls = [];
  const made = [];
  const doc = {
    createElement: () => {
      const c = {
        getContext: () => ({
          translate() {}, rotate() {},
          drawImage: (src, ...a) => calls.push(['drawImage', src === made[0] ? 'full' : 'video', ...a]),
          beginPath: () => calls.push(['beginPath']),
          moveTo: (...a) => calls.push(['moveTo', ...a]),
          lineTo: (...a) => calls.push(['lineTo', ...a]),
          closePath: () => calls.push(['closePath']),
          clip: () => calls.push(['clip']),
        }),
        toBlob: (cb) => cb('BLOB'),
      };
      made.push(c);
      return c;
    },
  };
  const video = { videoWidth: 200, videoHeight: 100, readyState: 4 };
  const blob = await captureRegion(video, 0, [{ x: 20, y: 10 }, { x: 80, y: 10 }, { x: 50, y: 60 }], doc);
  assert.strictEqual(blob, 'BLOB');
  assert.strictEqual(made[1].width, 60);
  assert.strictEqual(made[1].height, 50);
  assert.deepStrictEqual(calls.slice(1), [
    ['beginPath'], ['moveTo', 0, 0], ['lineTo', 60, 0], ['lineTo', 30, 50], ['closePath'], ['clip'],
    ['drawImage', 'full', -20, -10],
  ]);
  await assert.rejects(captureRegion(video, 0, [{ x: 1, y: 1 }], doc));
});
