'use strict';
/* Top-Down GP — the game's files (version 21): served small and cached properly.

   At start-up every file under public/ and shared/ is read once: a content hash for each (8 hex digits), and for the
   text files (scripts, styles, pages, SVG pictures) a gzip and a brotli copy, all kept in memory (about 2 MB) - the
   copies made in the background once the server is answering (version 28).

   The pages (index.html, privacy.html, faq.html) and the style sheet are rewritten so that the game's own files are asked for
   as name?v=<hash>. Such a request is kept by the browser for a year ("immutable"): an update changes the hash, so the
   name, so the browser fetches the new file at once and never uses the old copy again.
   Anything else (the pages themselves, a file asked for without its hash or with another one): "no-cache" with an
   ETag, so the browser checks each time (304 when nothing changed).

   /sw.js is the service worker (the game can be installed as an app, and single-player modes start without a
   connection): written here with this build's id and its list of files. When a new version is put up, the new worker
   fetches the new files and then deletes every file kept for the old version (see public/js/app.js). */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8'
};
const TEXT = { '.html': 1, '.js': 1, '.css': 1, '.svg': 1, '.json': 1, '.webmanifest': 1, '.txt': 1, '.md': 1, '': 1 };
const YEAR = 'public, max-age=31536000, immutable';

module.exports = function (app, opts) {
  const root = opts.root;
  const files = new Map();               // url path -> { body, gz, br, hash, type, etag, text }
  const hash = function (buf) { return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8); };

  function walk(dir, base) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (d) {
      if (d.name.startsWith('.')) return;
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full, base + d.name + '/');
      else if (d.isFile()) files.set(base + d.name, { raw: fs.readFileSync(full), ext: path.extname(d.name).toLowerCase() });
    });
  }
  walk(path.join(root, 'public'), '/');
  walk(path.join(root, 'shared'), '/shared/');
  // this build: the version and a hash of every file (a new build whenever anything changes)
  const all = crypto.createHash('sha256');
  Array.from(files.keys()).sort().forEach(function (p) { all.update(p); all.update(files.get(p).raw); });
  const build = opts.version + '-' + all.digest('hex').slice(0, 10);

  // the hashes of the files nothing is rewritten in, first; then the style sheets and pages that point at them
  const rewritten = function (p) { return p.endsWith('.html') || p.endsWith('.css'); };
  files.forEach(function (f, p) { if (!rewritten(p)) f.hash = hash(f.raw); });
  const resolve = function (from, ref) {
    if (/^(?:[a-z]+:|\/\/|#|data:)/i.test(ref)) return null;
    const u = new URL(ref, 'http://x' + from);
    return u.pathname;
  };
  const stamp = function (from, text, re) {
    return text.replace(re, function (all, pre, ref, post) {
      if (ref.indexOf('?') >= 0 || /\.webmanifest$/.test(ref)) return all;     // (the app's manifest keeps its name)
      const p = resolve(from, ref), f = p && files.get(p);
      return f && f.hash ? pre + ref + '?v=' + f.hash + post : all;
    });
  };
  files.forEach(function (f, p) {
    if (!p.endsWith('.css')) return;
    f.raw = Buffer.from(stamp(p, f.raw.toString('utf8'), /(url\(\s*['"]?)([^'")\s]+)(['"]?\s*\))/g));
    f.hash = hash(f.raw);
  });
  files.forEach(function (f, p) {
    if (!p.endsWith('.html')) return;
    let t = stamp(p, f.raw.toString('utf8'), /((?:src|href)=")([^"]+)(")/g);
    // the build's id for the page's own scripts (js/app.js reads it) - as a data attribute, so no script has to be
    // written into the page
    t = t.replace('<html lang="en">', '<html lang="en" data-build="' + build + '">');
    f.raw = Buffer.from(t);
    f.hash = hash(f.raw);
  });

  // the service worker: this build's id and every file of the game with its hash
  const list = {};
  files.forEach(function (f, p) {
    if (p === '/index.html') list['/'] = f.hash;
    else if (!p.endsWith('.html') && !p.endsWith('.md') && p.indexOf('/LICENSE') < 0 && p !== '/sw-template.js' &&
      p.indexOf('/js/vendor/') !== 0) list[p] = f.hash;       // (version 32: the new engine's library only loads with ?engine=pixi)
  });
  const tpl = files.get('/sw-template.js');
  if (tpl) {
    files.delete('/sw-template.js');
    const body = tpl.raw.toString('utf8').replace('/*BUILD*/', JSON.stringify(build)).replace('/*FILES*/', JSON.stringify(list));
    files.set('/sw.js', { raw: Buffer.from(body), ext: '.js', hash: hash(Buffer.from(body)), sw: true });
  }

  let rawBytes = 0;
  files.forEach(function (f) {
    f.type = TYPES[f.ext] || 'application/octet-stream';
    f.text = !!TEXT[f.ext];
    f.zip = f.text && f.raw.length > 600;             // (worth a compressed copy)
    f.etag = 'W/"' + f.hash + '"';
    rawBytes += f.raw.length;
  });
  /* Compressed copies of the text files (brotli at 10: nearly the smallest, still quick to make). Version 28: made in
     the background once the server is answering, one file at a time (compress(), from server.js) - it took most of a
     second before the server answered anything, many seconds on a small server that has just woken up. A file asked
     for before its turn gets a quick gzip copy there and then. */
  function compress(done) {
    const list = Array.from(files.values()).filter(function (f) { return f.zip; });
    let i = 0, bytes = 0;
    files.forEach(function (f) { if (!f.zip) bytes += f.raw.length; });
    const one = function () {
      if (i >= list.length) { if (done) done(Math.round(bytes / 1024)); return; }
      const f = list[i++];
      f.gz = zlib.gzipSync(f.raw, { level: 9 });
      f.br = zlib.brotliCompressSync(f.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 10, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: f.raw.length } });
      bytes += f.br.length;
      setTimeout(one, 2);
    };
    one();
  }

  function send(req, res, f) {
    const v = req.query && req.query.v;
    res.set('Cache-Control', f.sw ? 'no-cache' : v && v === f.hash ? YEAR : 'no-cache');
    res.set('ETag', f.etag);
    res.set('Content-Type', f.type);
    if (f.sw) res.set('Service-Worker-Allowed', '/');
    if (f.zip) res.set('Vary', 'Accept-Encoding');
    const inm = req.headers['if-none-match'];
    if (inm && inm.split(/\s*,\s*/).indexOf(f.etag) >= 0) { res.status(304).end(); return; }
    const ae = String(req.headers['accept-encoding'] || '');
    // (version 28: asked for before the background copies were made - a quick gzip copy now)
    if (f.zip && !f.gz && /\bgzip\b/.test(ae)) f.gz = zlib.gzipSync(f.raw, { level: 6 });
    let body = f.raw;
    if (f.br && /\bbr\b/.test(ae)) { body = f.br; res.set('Content-Encoding', 'br'); }
    else if (f.gz && /\bgzip\b/.test(ae)) { body = f.gz; res.set('Content-Encoding', 'gzip'); }
    res.set('Content-Length', String(body.length));
    if (req.method === 'HEAD') res.end(); else res.end(body);
  }

  app.use(function (req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let p = req.path;
    if (p === '/' || p === '/index.html') p = '/index.html';
    else if (p === '/privacy') p = '/privacy.html';
    else if (p === '/faq') p = '/faq.html';                 // (version 25: questions and answers)
    let f;
    try { f = files.get(decodeURIComponent(p)); } catch (e) { f = null; }
    if (!f) return next();
    send(req, res, f);
  });

  return {
    build: build,
    files: files.size,
    rawKB: Math.round(rawBytes / 1024),
    compress: compress
  };
};
