(function (root) {
  const TF = (root.TF = root.TF || {});

  // Rotating by 90/270 swaps the output's width and height.
  function canvasSize(vw, vh, angle) {
    return angle % 180 === 0 ? { w: vw, h: vh } : { w: vh, h: vw };
  }

  function pad(n, w) {
    return String(n).padStart(w, '0');
  }

  function formatStamp(sec) {
    const ms = Math.max(0, Math.round(sec * 1000));
    const h = Math.floor(ms / 3600000);
    const m = Math.floor(ms / 60000) % 60;
    const s = Math.floor(ms / 1000) % 60;
    return (h ? pad(h, 2) + 'h' : '') + pad(m, 2) + 'm' + pad(s, 2) + 's' + pad(ms % 1000, 3);
  }

  const DEFAULT_NAMING = { stripTitle: / - YouTube$/, fallback: 'youtube', idFromPath: null };

  function sanitizeName(s, fallback) {
    const out = String(s || '')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    return out || fallback || 'youtube';
  }

  // naming (per site, see config): the post id in the path wins when the
  // site has one (Instagram titles are often just "Instagram"), otherwise
  // the page title without the site's suffix.
  function baseName(title, naming, path) {
    const n = naming || DEFAULT_NAMING;
    const m = n.idFromPath ? String(path || '').match(n.idFromPath) : null;
    if (m) return sanitizeName(n.fallback + '_' + m[1], n.fallback);
    return sanitizeName(String(title || '').replace(n.stripTitle, ''), n.fallback);
  }

  function filename(title, sec, angle, suffix, naming, path) {
    const base = baseName(title, naming, path);
    return base + '_' + formatStamp(sec) + (angle ? '_r' + angle : '') + (suffix || '') + '.png';
  }

  function toBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });
  }

  // Draws the current frame at the video's native resolution, rotated the
  // same way the player shows it. Canvas rotate() is clockwise, like CSS.
  function drawFrame(video, angle, doc) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || video.readyState < 2) throw new Error('no frame');
    const { w, h } = canvasSize(vw, vh, angle);
    const canvas = doc.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.translate(w / 2, h / 2);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.drawImage(video, -vw / 2, -vh / 2, vw, vh);
    return canvas;
  }

  function capture(video, angle, doc) {
    try {
      return toBlob(drawFrame(video, angle, doc));
    } catch (e) {
      return Promise.reject(e);
    }
  }

  // points: polygon in output (rotated, native-resolution) pixels. The result
  // is cropped to the polygon's bounds; everything outside it is transparent.
  function captureRegion(video, angle, points, doc) {
    try {
      const full = drawFrame(video, angle, doc);
      const b = TF.lassoBounds(points, full.width, full.height);
      if (!b) return Promise.reject(new Error('empty selection'));
      const out = doc.createElement('canvas');
      out.width = b.w;
      out.height = b.h;
      const ctx = out.getContext('2d');
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p.x - b.x, p.y - b.y) : ctx.moveTo(p.x - b.x, p.y - b.y)));
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(full, -b.x, -b.y);
      return toBlob(out);
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function download(blob, name, doc) {
    const url = URL.createObjectURL(blob);
    const a = doc.createElement('a');
    a.href = url;
    a.download = name;
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    a.remove();
    root.setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function createFrames(opts) {
    const doc = opts.document;
    const nav = opts.navigator || root.navigator;
    const log = opts.log || function () {};
    const naming = opts.naming || (TF.config && TF.config.naming);
    const loc = opts.location || root.location;

    async function run(video, angle, deliver, points) {
      try {
        if (!video) return { ok: false, error: 'no video' };
        const sec = video.currentTime;
        const blob = points
          ? await captureRegion(video, angle, points, doc)
          : await capture(video, angle, doc);
        await deliver(blob, filename(doc.title, sec, angle, points ? '_lasso' : '', naming, loc && loc.pathname));
        return { ok: true };
      } catch (e) {
        log('frame failed', e);
        return { ok: false, error: String((e && e.message) || e) };
      }
    }

    const toFile = (blob, name) => download(blob, name, doc);
    const toClipboard = (blob) => nav.clipboard.write([new root.ClipboardItem({ 'image/png': blob })]);
    return {
      save: (video, angle, points) => run(video, angle, toFile, points),
      copy: (video, angle, points) => run(video, angle, toClipboard, points),
    };
  }

  TF.createFrames = createFrames;
  TF.canvasSizeFor = canvasSize;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createFrames, canvasSize, formatStamp, sanitizeName, filename, capture, captureRegion };
  }
})(globalThis);
