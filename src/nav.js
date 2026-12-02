(function (root) {
  const TF = (root.TF = root.TF || {});

  function pathOf(url, base) {
    try {
      return new URL(url, base).pathname;
    } catch (_) {
      return null;
    }
  }

  // Sites with their own page-change events (YouTube) need nothing here.
  // Sites without them (Instagram) get the Navigation API bridged to the
  // document events named in config.nav, so the rest of the extension only
  // ever listens to document events. Only a change of path counts: Instagram
  // also rewrites the URL for things like query parameters, which are not a
  // new video.
  function createNav(opts) {
    const cfg = opts.config || TF.config;
    const doc = opts.document;
    const loc = opts.location || root.location;
    const navigation = opts.navigation !== undefined ? opts.navigation : root.navigation;
    const make = opts.makeEvent || ((name) => new Event(name));
    const nav = cfg.nav || {};
    let last = loc ? loc.pathname : null;
    let started = false;

    function fire(names) {
      (names || []).forEach((n) => doc.dispatchEvent(make(n)));
    }

    function onNavigate(e) {
      const to = e && e.destination ? pathOf(e.destination.url, loc.href) : null;
      if (to && to !== last) fire(nav.start);
    }

    // Fires after the URL has changed, for pushState and replaceState too.
    function onEntryChange() {
      const now = loc.pathname;
      if (now === last) return;
      last = now;
      fire(nav.finish);
    }

    return {
      start() {
        if (started || !nav.api || !navigation) return false;
        started = true;
        navigation.addEventListener('navigate', onNavigate);
        navigation.addEventListener('currententrychange', onEntryChange);
        return true;
      },
      stop() {
        if (!started) return;
        started = false;
        navigation.removeEventListener('navigate', onNavigate);
        navigation.removeEventListener('currententrychange', onEntryChange);
      },
    };
  }

  TF.createNav = createNav;
  if (typeof module !== 'undefined' && module.exports) module.exports = { createNav };
})(globalThis);
