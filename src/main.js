(function (root) {
  const TF = root.TF;
  const cfg = TF.config;
  const attr = cfg.markerAttr;
  // Set on a static player so our absolutely placed button and panel sit
  // inside it (tesseraflip.css); removed again on detach.
  const POS_ATTR = 'data-tf-pos';
  const log = (...a) => console.debug('[TesseraFlip]', ...a);

  let ui = null;
  let lasso = null;
  let video = null;

  // One small key/value store for all remembered settings.
  const settings =
    typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local
      ? {
          get: (key, cb) => chrome.storage.local.get(key, (r) => cb(r && r[key])),
          set: (key, v) => chrome.storage.local.set({ [key]: v }),
        }
      : null;

  const rotator = TF.createRotator({
    documentElement: document.documentElement,
    onChange: (angle) => {
      if (lasso) lasso.cancel();
      if (ui) ui.setAngle(angle);
    },
  });

  const stepper = TF.createStepper({
    storage: settings && {
      load: (cb) => settings.get('multiplier', cb),
      save: (v) => settings.set('multiplier', v),
    },
    onChange: (st) => {
      if (!ui) return;
      ui.setStep(st);
      ui.setPaused(st.paused);
    },
  });

  const frames = TF.createFrames({ document, log });
  const saveFrame = () => frames.save(video, rotator.getAngle());
  const copyFrame = () => frames.copy(video, rotator.getAngle());

  // Lasso: pause, let the user draw a polygon over the player, then save or
  // copy just that region. The angle is read at start; rotating cancels it.
  let found = null;
  lasso = TF.createLasso({
    document,
    t: TF.i18n.t,
    onSave: (pts) =>
      frames.save(video, rotator.getAngle(), pts).then((r) => ui.flash(r.ok ? TF.i18n.t('saved') : TF.i18n.t('captureFailed'))),
    onCopy: (pts) =>
      frames.copy(video, rotator.getAngle(), pts).then((r) => ui.flash(r.ok ? TF.i18n.t('copied') : TF.i18n.t('captureFailed'))),
  });
  const startLasso = () => {
    if (!video || !found || !video.videoWidth) return false;
    if (!video.paused) video.pause();
    ui.close();
    return lasso.start({ player: found.player, video, angle: rotator.getAngle() });
  };

  ui = TF.createUI({
    document,
    t: TF.i18n.t,
    log,
    getState: () => ({
      angle: rotator.getAngle(),
      step: stepper.getState(),
      paused: stepper.getState().paused,
    }),
    actions: {
      rotateLeft: () => rotator.rotate(-1),
      rotateRight: () => rotator.rotate(1),
      resetRotation: () => rotator.reset(),
      togglePlay: () => stepper.toggle(),
      stepBack: () => stepper.step(-1),
      stepForward: () => stepper.step(1),
      setMultiplier: (m) => stepper.setMultiplier(m),
      saveFrame,
      copyFrame,
      lasso: startLasso,
      setOpacity: (v) => {
        try {
          if (settings) settings.set('opacity', v);
        } catch (_) {}
      },
    },
  });

  try {
    if (settings) settings.get('opacity', (v) => ui.setOpacity(Number(v)));
  } catch (_) {}

  const controller = TF.createController({
    document,
    locate: TF.locator.find,
    log,
    onAttach: (f) => {
      found = f;
      video = f.video;
      f.player.setAttribute(attr, 'attached');
      if (cfg.positionPlayer && root.getComputedStyle(f.player).position === 'static') {
        f.player.setAttribute(POS_ATTR, '');
      }
      // In a feed the next video can arrive without a page change; it
      // starts upright too.
      if (cfg.rescanOnPlay) rotator.reset();
      rotator.attach(f);
      stepper.attach(f.video);
      ui.mount(f);
      log('attached');
    },
    onDetach: ({ player }) => {
      lasso.cancel();
      found = null;
      ui.unmount();
      stepper.detach();
      rotator.detach();
      video = null;
      player.removeAttribute(attr);
      player.removeAttribute(POS_ATTR);
      log('detached');
    },
  });

  // Key actions return false when they do not apply, so the site keeps its
  // own behaviour (for example on YouTube < and > change speed while playing).
  const keys = TF.createKeyHandler({
    target: window,
    map: cfg.keys,
    actions: {
      rotateLeft: () => rotator.rotate(-1),
      rotateRight: () => rotator.rotate(1),
      stepBack: () => stepper.step(-1),
      stepForward: () => stepper.step(1),
      saveFrame: () => {
        if (!video) return false;
        saveFrame().then((r) => ui.flash(r.ok ? TF.i18n.t('saved') : TF.i18n.t('captureFailed')));
        return true;
      },
      lasso: startLasso,
    },
  });

  // A new video always starts upright. The page-change events are per site
  // (config.nav); sites without their own get them from nav.js.
  cfg.nav.start.forEach((n) =>
    document.addEventListener(n, () => {
      lasso.cancel();
      rotator.reset();
    })
  );
  cfg.nav.finish.forEach((n) => document.addEventListener(n, () => ui.ensure()));

  // Feeds start the next video as you scroll. 'play' does not bubble, so
  // listen in the capture phase; our own video (looping, or resumed after
  // stepping) is not a reason to search again.
  if (cfg.rescanOnPlay) {
    document.addEventListener(
      'play',
      (e) => {
        if (e.target && e.target.tagName === 'VIDEO' && e.target !== video) controller.rescan();
      },
      true
    );
  }

  TF.createNav({ document }).start();
  keys.start();
  controller.start();
})(globalThis);
