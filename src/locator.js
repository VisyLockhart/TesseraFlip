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

  // Returns { player, video } or null. The video is only ever searched
  // inside the player, so hover-preview videos elsewhere are never matched.
  function find(doc, config) {
    const cfg = config || TF.config;
    const player = findPlayer(doc, cfg);
    if (!player) return null;
    let video = queryAll(cfg.selectors.video, player)[0] || null;
    if (!video) {
      const all = Array.from(player.querySelectorAll('video'));
      video = all.sort((a, b) => area(b) - area(a))[0] || null;
    }
    return video ? { player, video } : null;
  }

  TF.locator = Object.freeze({ find, findPlayer });
  if (typeof module !== 'undefined' && module.exports) module.exports = TF.locator;
})(globalThis);
