(function (root) {
  const TF = (root.TF = root.TF || {});

  // All site-specific knowledge lives here, one section per site. When a
  // site changes its markup, its section is the only thing that should need
  // editing. The active section is chosen from the page's host name and
  // merged over the shared settings into TF.config.

  const shared = {
    markerAttr: 'data-tesseraflip',
    ui: { defaultOpacity: 94, minOpacity: 20, sliderFloor: 0.5 },
    step: { multipliers: [1, 2, 4, 8], defaultFps: 30, sampleSize: 30 },
    // Bounded retry: give up after maxAttempts, never loop forever.
    attach: {
      maxAttempts: 10,
      baseDelayMs: 200,
      maxDelayMs: 2000,
      factor: 1.6,
    },
    // Safety net: too many attach evaluations in a window halts the extension.
    watchdog: { windowMs: 60000, maxEvents: 30 },
  };

  // Keyboard shortcuts: key -> action name. An action that does not apply
  // (for example stepping while playing) lets the key through to the site.
  const keys = {
    '[': 'rotateLeft',
    ']': 'rotateRight',
    '<': 'stepBack',
    '>': 'stepForward',
    s: 'saveFrame',
    a: 'lasso',
  };

  const sites = {
    youtube: {
      site: 'youtube',
      hosts: ['www.youtube.com'],
      keys,
      // 'player': find a player by selector, then the video inside it.
      locate: 'player',
      selectors: {
        // Watch page, Shorts, then any YouTube player. Only a visible one is used.
        player: ['#movie_player', '#shorts-player', '.html5-video-player'],
        // Anchor for our control-bar button: we insert right before it, so we
        // do not depend on how YouTube groups the left/right control containers.
        // Shorts has no control bar; its top-right pill (captions, more,
        // fullscreen) sits outside the player, so we go before "more" there.
        settingsButton: ['.ytp-settings-button', '#right-controls > #menu-button'],
        // Anchors are also searched in the player's closest match of these
        // (Shorts: the reel's container, which holds that pill).
        anchorScope: ['#player-container'],
        controls: ['.ytp-chrome-bottom'],
        // Players that never get an anchor: float the button right away.
        floatOnlyPlayers: [],
        // Searched inside the chosen player only; if nothing matches, the
        // largest <video> in the player is used.
        video: ['video.html5-main-video'],
      },
      // The button borrows YouTube's own control-bar class for size and hover.
      buttonClass: 'ytp-button tf-entry',
      floatOnly: false,
      // YouTube's SPA fires its own events around each page change.
      nav: {
        api: false,
        start: ['yt-navigate-start'],
        finish: ['yt-navigate-finish'],
        rescan: ['yt-navigate-finish', 'yt-page-data-updated'],
      },
      rescanOnPlay: false,
      naming: { stripTitle: / - YouTube$/, fallback: 'youtube', idFromPath: null },
    },

    instagram: {
      site: 'instagram',
      hosts: ['www.instagram.com'],
      keys,
      // Instagram's class names are generated and change often, so no
      // selectors: the video is the largest one on screen that is playing.
      locate: 'playing',
      playing: {
        // Ignore thumbnails and previews smaller than this on screen (px²).
        minVisibleArea: 200 * 200,
        // The player is the highest ancestor of the video with the video's
        // own size; Instagram's click-catching overlay lives inside it.
        maxDepth: 6,
        tolerancePx: 2,
      },
      selectors: { player: [], settingsButton: [], anchorScope: [], controls: [], floatOnlyPlayers: [], video: [] },
      buttonClass: 'tf-entry tf-plain',
      floatOnly: true,
      // Instagram's overlay and its React root listen for clicks on the
      // reel (pause, like on double click); our button must not leak them.
      isolateButton: true,
      // Our button and panel are absolutely positioned inside the player.
      positionPlayer: true,
      // No site events: the Navigation API is bridged to these document
      // events by nav.js, and only path changes count (a new reel).
      nav: {
        api: true,
        start: ['tf-navigate-start'],
        finish: ['tf-navigate-finish'],
        rescan: ['tf-navigate-finish'],
      },
      // Scrolling the feed starts another video, sometimes without a URL
      // change; a different video starting to play triggers a rescan.
      rescanOnPlay: true,
      // Scrolling through reels quickly is legitimate, so allow more rescans.
      watchdog: { windowMs: 60000, maxEvents: 120 },
      naming: {
        // "Someone • Instagram" -> "Someone"; a bare "Instagram" -> fallback.
        stripTitle: /(^|\s*[•·|-]\s*)Instagram\s*$/i,
        fallback: 'instagram',
        // /reel/ID/, /reels/ID/ or /p/ID/ names the file after the post.
        idFromPath: /\/(?:reels?|p)\/([\w-]+)/,
      },
    },
  };

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !(o instanceof RegExp) && !Object.isFrozen(o)) {
      Object.values(o).forEach(deepFreeze);
      Object.freeze(o);
    }
    return o;
  }

  function siteForHost(host) {
    const h = String(host || '').toLowerCase();
    return Object.values(sites).find((s) => s.hosts.includes(h)) || sites.youtube;
  }

  // Shared settings with the site's section on top. Unknown hosts (and
  // Node, where there is no location) get YouTube.
  function configForHost(host) {
    const s = siteForHost(host);
    return deepFreeze({ ...shared, ...s, watchdog: s.watchdog || shared.watchdog });
  }

  TF.configForHost = configForHost;
  TF.config = configForHost(root.location && root.location.hostname);

  if (typeof module !== 'undefined' && module.exports) module.exports = TF.config;
})(globalThis);
