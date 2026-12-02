(function (root) {
  const TF = (root.TF = root.TF || {});

  function queryAll(selectors, scope) {
    const out = [];
    for (const sel of selectors) {
      let list = [];
      try {
        list = scope.querySelectorAll(sel);
      } catch (_) {
        list = []; // invalid selector must never throw
      }
      for (const el of list) if (!out.includes(el)) out.push(el);
    }
    return out;
  }

  function isShown(el) {
    return (el.clientWidth || 0) > 0 && (el.clientHeight || 0) > 0;
  }

  // YouTube keeps players it is not using in the DOM: on a Shorts page the
  // watch player (#movie_player) is still there with zero size, and the other
  // way round. Only a player that is actually laid out counts; if none is yet,
  // the caller retries (bounded).
  function findPlayer(doc, config) {
    const all = queryAll((config || TF.config).selectors.player, doc);
    return all.find(isShown) || null;
  }

  function area(v) {
    return (v.videoWidth || 0) * (v.videoHeight || 0) ||
      (v.clientWidth || 0) * (v.clientHeight || 0);
  }

  // Part of the element's box that is inside the viewport, in px².
  function visibleArea(el, view) {
    const r = el.getBoundingClientRect();
    const w = Math.min(r.right, view.w) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, view.h) - Math.max(r.top, 0);
    return w > 0 && h > 0 ? w * h : 0;
  }

  // The highest ancestor that is the same size as the video (layout sizes,
  // so a rotated video still matches). Overlays the site lays over the video
  // live inside it, so our button and lasso go above them.
  function containerOf(video, opts, doc) {
    let player = video.parentElement;
    if (!player) return null;
    const w = video.offsetWidth || 0;
    const h = video.offsetHeight || 0;
    for (let i = 0; i < opts.maxDepth; i++) {
      const p = player.parentElement;
      if (!p || p === doc.body || p === doc.documentElement) break;
      if (Math.abs((p.clientWidth || 0) - w) > opts.tolerancePx) break;
      if (Math.abs((p.clientHeight || 0) - h) > opts.tolerancePx) break;
      player = p;
    }
    return player;
  }

  const OURS = '[data-tf-panel], [data-tf-lasso], .tf-entry';

  // Whatever is on top at the video's centre receives clicks there. If that
  // is something outside the player (a click-catching overlay laid over the
  // video from higher up), widen the player to the nearest ancestor that
  // also holds it, so our button and lasso are stacked above the overlay.
  function coverOverlay(player, video, opts, doc) {
    if (typeof doc.elementFromPoint !== 'function') return player;
    const r = video.getBoundingClientRect();
    const top = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || player.contains(top)) return player;
    if (top.closest && top.closest(OURS)) return player;
    let p = player;
    for (let i = 0; i < opts.maxDepth; i++) {
      const up = p.parentElement;
      if (!up || up === doc.body || up === doc.documentElement) break;
      p = up;
      if (p.contains(top)) return p;
    }
    return player;
  }

  // Sites without stable class names (Instagram): the largest video on
  // screen that is playing, or the largest one on screen if none is.
  function findPlaying(doc, cfg) {
    const opts = cfg.playing;
    const de = doc.documentElement || {};
    const view = { w: de.clientWidth || 0, h: de.clientHeight || 0 };
    const seen = Array.from(doc.querySelectorAll('video'))
      .map((v) => ({ v, a: visibleArea(v, view) }))
      .filter((x) => x.a >= opts.minVisibleArea);
    if (!seen.length) return null;
    const playing = seen.filter((x) => !x.v.paused && !x.v.ended);
    const pool = playing.length ? playing : seen;
    const video = pool.sort((a, b) => b.a - a.a)[0].v;
    const box = containerOf(video, opts, doc);
    const player = box && coverOverlay(box, video, opts, doc);
    return player ? { player, video } : null;
  }

  // Returns { player, video } or null. With 'player' locating, the video is
  // only ever searched inside the player, so hover-preview videos elsewhere
  // are never matched.
  function find(doc, config) {
    const cfg = config || TF.config;
    if (cfg.locate === 'playing') return findPlaying(doc, cfg);
    const player = findPlayer(doc, cfg);
    if (!player) return null;
    let video = queryAll(cfg.selectors.video, player)[0] || null;
    if (!video) {
      const all = Array.from(player.querySelectorAll('video'));
      video = all.sort((a, b) => area(b) - area(a))[0] || null;
    }
    return video ? { player, video } : null;
  }

  TF.locator = Object.freeze({ find, findPlayer, findPlaying, containerOf, coverOverlay });
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.locator;
})(globalThis);
