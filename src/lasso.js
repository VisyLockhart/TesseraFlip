(function (root) {
  const TF = (root.TF = root.TF || {});
  const STOP = ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointermove', 'pointerup', 'contextmenu', 'wheel', 'touchstart', 'keydown'];

  const CSS = [
    ':host{all:initial}',
    '.wrap{position:absolute;inset:0;cursor:crosshair;touch-action:none}',
    'canvas{position:absolute;left:0;top:0;width:100%;height:100%}',
    '.hint{position:absolute;left:50%;top:12px;transform:translateX(-50%);padding:4px 10px;border-radius:8px;background:rgba(28,28,28,.85);color:#fff;font:12px/1.4 Roboto,Arial,"Noto Sans TC",sans-serif;pointer-events:none;white-space:nowrap}',
    '.bar{position:absolute;display:none;gap:4px;padding:4px;border-radius:10px;background:rgba(28,28,28,.92);box-shadow:0 2px 12px rgba(0,0,0,.4);cursor:default}',
    'button{all:unset;box-sizing:border-box;height:28px;padding:0 10px;border:1px solid rgba(255,255,255,.22);border-radius:7px;background:rgba(255,255,255,.08);color:#fff;font:12px/1 Roboto,Arial,"Noto Sans TC",sans-serif;cursor:pointer;display:inline-flex;align-items:center}',
    'button:hover{background:rgba(255,255,255,.18)}',
    'button:focus-visible{outline:2px solid #3ea6ff;outline-offset:1px}',
  ].join('\n');

  // Where the rotated frame actually sits inside the video's on-screen box,
  // so letterboxing (object-fit: contain) or cropping (object-fit: cover,
  // as Instagram uses) never shifts the selection.
  function fitContent(rect, outW, outH, cover) {
    const pick = cover ? Math.max : Math.min;
    const scale = pick(rect.width / outW, rect.height / outH);
    return {
      x: rect.left + (rect.width - outW * scale) / 2,
      y: rect.top + (rect.height - outH * scale) / 2,
      scale,
    };
  }

  function clientToOutput(pt, fit, outW, outH) {
    const x = (pt.x - fit.x) / fit.scale;
    const y = (pt.y - fit.y) / fit.scale;
    return { x: Math.min(outW, Math.max(0, x)), y: Math.min(outH, Math.max(0, y)) };
  }

  // Integer crop box of a polygon, clamped to the frame; null when it is too
  // small to be a deliberate selection.
  function lassoBounds(points, maxW, maxH) {
    if (!points || points.length < 3) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of points) {
      if (p.x < x0) x0 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x;
      if (p.y > y1) y1 = p.y;
    }
    const x = Math.max(0, Math.floor(x0));
    const y = Math.max(0, Math.floor(y0));
    const w = Math.min(maxW, Math.ceil(x1)) - x;
    const h = Math.min(maxH, Math.ceil(y1)) - y;
    return w >= 2 && h >= 2 ? { x, y, w, h } : null;
  }

  // Drops pointer samples closer than minDist to the last kept point.
  function addPoint(points, p, minDist) {
    const last = points[points.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < minDist) return false;
    points.push(p);
    return true;
  }

  function createLasso(opts) {
    const doc = opts.document;
    const t = opts.t;
    const onSave = opts.onSave;
    const onCopy = opts.onCopy;
    const onEnd = opts.onEnd || function () {};

    let host = null;
    let canvas = null;
    let ctx = null;
    let bar = null;
    let hint = null;
    let target = null; // { player, video, angle }
    let pts = []; // client coords relative to the player
    let drawing = false;
    let closed = false;
    let dash = 0;
    let raf = 0;
    let origin = { left: 0, top: 0 };

    function el(tag, attrs, text) {
      const e = doc.createElement(tag);
      for (const k of Object.keys(attrs || {})) e.setAttribute(k, attrs[k]);
      if (text) e.textContent = text;
      return e;
    }

    function button(label, fn) {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        fn();
      });
      return b;
    }

    function build() {
      if (host) return;
      host = el('div', { 'data-tf-lasso': '' });
      host.style.cssText = 'position:absolute;inset:0;z-index:2100;';
      const shadow = host.attachShadow({ mode: 'open' });
      const style = el('style');
      style.textContent = CSS;
      const wrap = el('div', { class: 'wrap' });
      canvas = el('canvas');
      ctx = canvas.getContext('2d');
      hint = el('div', { class: 'hint' }, t('lassoHint'));
      bar = el('div', { class: 'bar' });
      bar.appendChild(button(t('saveFrame'), () => finish(onSave)));
      bar.appendChild(button(t('copyFrame'), () => finish(onCopy)));
      bar.appendChild(button(t('cancel'), cancel));
      bar.addEventListener('pointerdown', (e) => e.stopPropagation());
      wrap.append(canvas, hint, bar);
      shadow.append(style, wrap);

      // Keep the site from toggling play / fullscreen on our clicks.
      STOP.forEach((ev) => host.addEventListener(ev, (e) => e.stopPropagation()));
      wrap.addEventListener('pointerdown', onDown);
      wrap.addEventListener('pointermove', onMove);
      wrap.addEventListener('pointerup', onUp);
      wrap.addEventListener('pointercancel', onUp);
    }

    function size() {
      const r = target.player.getBoundingClientRect();
      origin = { left: r.left, top: r.top };
      const dpr = root.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function local(e) {
      return { x: e.clientX - origin.left, y: e.clientY - origin.top };
    }

    function render() {
      raf = 0;
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (pts.length < 2) return;
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (closed) {
        ctx.closePath();
        ctx.fillStyle = 'rgba(62,166,255,.18)';
        ctx.fill();
      }
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#000';
      ctx.lineDashOffset = -dash;
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineDashOffset = -dash + 4.5;
      ctx.stroke();
      if (closed) {
        // Marching ants while the selection waits for an action.
        dash = (dash + 0.4) % 9;
        raf = root.requestAnimationFrame(render);
      }
    }

    function schedule() {
      if (!raf) raf = root.requestAnimationFrame(render);
    }

    function onDown(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      if (e.target && e.target.setPointerCapture) e.target.setPointerCapture(e.pointerId);
      drawing = true;
      closed = false;
      bar.style.display = 'none';
      hint.style.display = 'none';
      pts = [local(e)];
      schedule();
    }

    function onMove(e) {
      if (!drawing) return;
      if (addPoint(pts, local(e), 2)) schedule();
    }

    function onUp(e) {
      if (!drawing) return;
      drawing = false;
      if (e.type === 'pointerup') addPoint(pts, local(e), 2);
      const sel = selection();
      if (!sel) {
        // A click without a drag clears the selection, like a paint program.
        pts = [];
        hint.style.display = '';
        schedule();
        return;
      }
      closed = true;
      showBar();
      schedule();
    }

    function showBar() {
      let maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) {
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      bar.style.display = 'flex';
      const w = bar.offsetWidth || 200;
      const h = bar.offsetHeight || 36;
      const pw = target.player.clientWidth;
      const ph = target.player.clientHeight;
      bar.style.left = Math.max(4, Math.min(pw - w - 4, maxX - w)) + 'px';
      bar.style.top = Math.max(4, Math.min(ph - h - 4, maxY + 8)) + 'px';
      const first = bar.querySelector('button');
      if (first) first.focus({ preventScroll: true });
    }

    // The polygon in output pixels of the rotated native-resolution frame.
    function selection() {
      const v = target.video;
      const vw = v.videoWidth;
      const vh = v.videoHeight;
      if (!vw || !vh) return null;
      const out = TF.canvasSizeFor(vw, vh, target.angle);
      const style = root.getComputedStyle ? root.getComputedStyle(v) : null;
      const cover = !!style && style.objectFit === 'cover';
      const fit = fitContent(v.getBoundingClientRect(), out.w, out.h, cover);
      const poly = pts.map((p) =>
        clientToOutput({ x: p.x + origin.left, y: p.y + origin.top }, fit, out.w, out.h)
      );
      return lassoBounds(poly, out.w, out.h) ? poly : null;
    }

    function finish(fn) {
      const sel = selection();
      cancel();
      if (sel) fn(sel);
    }

    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    }

    function cancel() {
      if (!target) return;
      root.cancelAnimationFrame(raf);
      raf = 0;
      root.removeEventListener('keydown', onKey, true);
      root.removeEventListener('resize', cancel);
      host.remove();
      target = null;
      pts = [];
      drawing = false;
      closed = false;
      onEnd();
    }

    return {
      start(found) {
        if (!found || !found.player || !found.video) return false;
        build();
        cancel();
        target = found;
        pts = [];
        closed = false;
        bar.style.display = 'none';
        hint.style.display = '';
        found.player.appendChild(host);
        size();
        render();
        root.addEventListener('keydown', onKey, true);
        root.addEventListener('resize', cancel);
        return true;
      },
      cancel,
      isActive: () => !!target,
    };
  }

  TF.createLasso = createLasso;
  TF.lassoBounds = lassoBounds;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createLasso, fitContent, clientToOutput, lassoBounds, addPoint };
  }
})(globalThis);
