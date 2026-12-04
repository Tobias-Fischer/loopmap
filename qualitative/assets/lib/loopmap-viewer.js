/* LoopMap: offline 3D viewer for point clouds, camera frusta and polylines.
   Self-contained WebGL 1 code with no dependencies and no network access. Data files register scenes in
   window.LoopMapViewerData[id]; a page places <div class="mv" data-mv="id"></div> and loads this file and the data
   files with plain script tags. Viewers start when they scroll into view; at most MAX_ACTIVE keep a live context. */
(function () {
  'use strict';

  var DATA = (window.LoopMapViewerData = window.LoopMapViewerData || {});
  var MAX_ACTIVE = 4;
  var active = [];
  var DEFAULT_COLORS = ['#c8642a', '#2f6db3', '#2a8658', '#a73577', '#7b727f', '#d4a017'];

  // ----------------------------------------------------------------- styles
  var CSS = [
    '.mv{position:relative;margin:12px 0 6px;border:1px solid #dbe3e9;border-radius:6px;background:#fff;overflow:hidden}',
    '.mv-stage{position:relative;width:100%;height:420px;touch-action:none;cursor:grab;background:#fff}',
    '.mv-stage.dark{background:#15191d}',
    '.mv-stage canvas{display:block;width:100%;height:100%}',
    '.mv-label{position:absolute;top:6px;font:600 12px system-ui,-apple-system,sans-serif;color:#1c2935;',
    'background:rgba(255,255,255,.82);padding:2px 7px;border-radius:4px;pointer-events:none}',
    '.mv-stage.dark .mv-label{color:#e8eef3;background:rgba(21,25,29,.75)}',
    '.mv-sep{position:absolute;top:0;bottom:0;width:1px;background:#dbe3e9;pointer-events:none}',
    '.mv-hsep{position:absolute;left:0;right:0;height:1px;background:#dbe3e9;pointer-events:none}',
    '.mv-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:7px 10px;border-top:1px solid #dbe3e9;',
    'font:12px system-ui,-apple-system,sans-serif;color:#33495a;background:#f6f8fa}',
    '.mv-bar button{font:12px system-ui,-apple-system,sans-serif;padding:2px 8px;border:1px solid #b9c7d2;border-radius:4px;',
    'background:#fff;color:#1c2935;cursor:pointer}',
    '.mv-bar label{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}',
    '.mv-bar input[type=range]{width:90px}',
    '.mv-bar input[type=checkbox],.mv-bar input[type=range]{accent-color:#6b7280}',
    'html.dark .mv-bar input[type=checkbox],html.dark .mv-bar input[type=range]{accent-color:#8b95a5}',
    '.mv-bar .mv-time{background:rgba(214,40,57,.09);border:1px solid rgba(214,40,57,.32);border-radius:999px;padding:3px 12px 3px 10px;color:#111318;font-weight:600}',
    'html.dark .mv-bar .mv-time{background:rgba(255,85,102,.14);border-color:rgba(255,85,102,.38);color:#eef1f6}',
    '.mv-bar .mv-time span{color:#d62839;font-weight:600;min-width:52px;font-variant-numeric:tabular-nums}',
    'html.dark .mv-bar .mv-time span{color:#ff5566}',
    '.mv-bar .mv-time input[type=range]{width:210px;accent-color:#d62839}',
    'html.dark .mv-bar .mv-time input[type=range]{accent-color:#ff5566}',
    '.mv-bar button.mv-play{background:#d62839;border-color:#d62839;color:#fff;font-weight:600;border-radius:999px;padding:4px 12px}',
    '.mv-bar button.mv-play:hover{filter:brightness(1.08)}',
    '.mv-prog{width:260px;max-width:75%;height:7px;border-radius:999px;background:rgba(15,23,42,.12);overflow:hidden;margin-top:4px}',
    'html.dark .mv-prog{background:rgba(255,255,255,.14)}',
    '.mv-prog-fill{height:100%;width:0%;border-radius:999px;background:#d62839;transition:width .12s linear}',
    'html.dark .mv-prog-fill{background:#ff5566}',
    '@keyframes mv-indet{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}',
    '.mv-prog-fill.indet{width:38%;animation:mv-indet 1.2s ease-in-out infinite}',
    '.mv-prog-txt{font:500 12px "JetBrains Mono",ui-monospace,monospace;font-variant-numeric:tabular-nums;color:#5b6575}',
    'html.dark .mv-prog-txt{color:#9aa3b2}',
    '.mv-load-btn{margin-top:6px;padding:9px 18px;border:0;border-radius:999px;background:#d62839;color:#fff;font:600 13.5px "Instrument Sans",system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(214,40,57,.28)}',
    '.mv-load-btn:hover{filter:brightness(1.08)}',
    '.mv-load-sub{font-size:12px;color:#5b6575}',
    'html.dark .mv-load-sub{color:#9aa3b2}',
    '@media (max-width:760px){.mv-bar{gap:6px 8px;padding:8px}.mv-bar .mv-time input[type=range]{width:140px;max-width:42vw}.mv-bar input[type=range]{width:72px}.mv-hint{display:none}}',
    '.mv-swatch{display:inline-block;width:10px;height:10px;border-radius:2px;border:1px solid rgba(0,0,0,.25)}',
    '.mv-cover{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:6px;',
    'font:13px system-ui,-apple-system,sans-serif;color:#33495a;background:#f1f5f8;cursor:pointer}',
    '.mv-cover b{font-size:14px;color:#1c2935}',
    '.mv-hint{margin-left:auto;color:#6b7f8e}',
    '.mv-break{flex-basis:100%;height:0}',
    '.mv-seg{display:inline-flex;align-items:center;gap:6px}.mv-seg span.mv-seg-btns{display:inline-flex}',
    '.mv-bar .mv-seg button{border-radius:0;margin-left:-1px}.mv-bar .mv-seg button:first-child{border-radius:4px 0 0 4px;margin-left:0}',
    '.mv-bar .mv-seg button:last-child{border-radius:0 4px 4px 0}',
    '.mv-bar .mv-seg button.on{background:#d62839;border-color:#d62839;color:#fff}',
    'html.dark .mv-bar .mv-seg button.on{background:#d62839;border-color:#d62839;color:#fff}',
    '.mv-missing{padding:14px;color:#8a2b2b;font:13px system-ui,-apple-system,sans-serif}',
    '.mv:fullscreen{margin:0;border:0;background:#fff}.mv:-webkit-full-screen{margin:0;border:0;background:#fff;width:100%;height:100%}',
    /* page dark mode (html.dark): viewer frame, controls and cover follow the page */
    'html.dark .mv{border-color:#2c333a;background:#15191d}html.dark .mv:fullscreen,html.dark .mv:-webkit-full-screen{background:#15191d}',
    'html.dark .mv-bar{background:#1b2025;border-top-color:#2c333a;color:#c3ccd4}',
    'html.dark .mv-bar button{background:#242a30;border-color:#3a434c;color:#e8eef3}',
    'html.dark .mv-cover{background:#1b2025;color:#a9b4bd}html.dark .mv-cover b{color:#e8eef3}',
    'html.dark .mv-hint{color:#7f8b95}html.dark .mv-sep,html.dark .mv-hsep{background:#2c333a}',
    'html.dark .mv-missing{color:#ff9b8a}'
  ].join('');

  function injectCss() {
    if (document.getElementById('mv-style')) return;
    var s = document.createElement('style');
    s.id = 'mv-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // ----------------------------------------------------------------- math (column-major 4x4)
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function addv(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function mulv(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function nrm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

  function lookAt(eye, target, up) {
    var f = nrm(sub(target, eye));
    var s = nrm(cross(f, up));
    if (!isFinite(s[0]) || len(cross(f, up)) < 1e-9) s = nrm(cross(f, Math.abs(f[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    var u = cross(s, f);
    return new Float32Array([
      s[0], u[0], -f[0], 0,
      s[1], u[1], -f[1], 0,
      s[2], u[2], -f[2], 0,
      -dot(s, eye), -dot(u, eye), dot(f, eye), 1
    ]);
  }

  function perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }

  function ortho(halfH, aspect, near, far) {
    var halfW = halfH * aspect, nf = 1 / (near - far);
    return new Float32Array([1 / halfW, 0, 0, 0, 0, 1 / halfH, 0, 0, 0, 0, 2 * nf, 0, 0, 0, (far + near) * nf, 1]);
  }

  // Row-major 4x4 (16 numbers) to column-major Float32Array.
  function rowToCol(m) {
    return new Float32Array([m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14], m[3], m[7], m[11], m[15]]);
  }

  function mat4mul(a, b) {
    var o = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  function hexToRgb(h) {
    h = (h || '#888888').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var v = parseInt(h, 16);
    return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
  }

  // ----------------------------------------------------------------- decoding
  function b64bytes(s) {
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u;
  }

  function dequant(layer) {
    var q = new Uint16Array(b64bytes(layer.q).buffer);
    var lo = layer.lo, hi = layer.hi, n = q.length / 3, out = new Float32Array(q.length);
    var s0 = (hi[0] - lo[0]) / 65535, s1 = (hi[1] - lo[1]) / 65535, s2 = (hi[2] - lo[2]) / 65535;
    for (var i = 0; i < n; i++) {
      out[3 * i] = lo[0] + q[3 * i] * s0;
      out[3 * i + 1] = lo[1] + q[3 * i + 1] * s1;
      out[3 * i + 2] = lo[2] + q[3 * i + 2] * s2;
    }
    return out;
  }

  function decodeColors(layer, n, fallback) {
    if (layer.rgb) return b64bytes(layer.rgb);
    var c = hexToRgb(layer.color || fallback), u = new Uint8Array(3 * n);
    for (var i = 0; i < n; i++) { u[3 * i] = c[0] * 255; u[3 * i + 1] = c[1] * 255; u[3 * i + 2] = c[2] * 255; }
    return u;
  }

  function decodeFloat(s) { return s ? new Float32Array(b64bytes(s).buffer) : null; }

  // Decode a registered scene once into plain typed arrays (kept while the page lives).
  function decodeScene(scene) {
    if (scene._decoded) return scene._decoded;
    var layers = [];
    for (var li = 0; li < scene.layers.length; li++) {
      var L = scene.layers[li], d = { src: L, kind: L.kind, label: L.label || L.kind, step: (L.step === undefined ? null : L.step),
        sub: (L.sub === undefined ? null : L.sub), subHold: !!L.sub_hold, cumulative: !!L.cumulative };
      var fallback = DEFAULT_COLORS[li % DEFAULT_COLORS.length];
      d.tsnap = (L.kind === 'points' && typeof L.t === 'number') ? L.t : null;
      if (L.kind === 'points') {
        d.pos = dequant(L);
        d.n = d.pos.length / 3;
        // rgb_from: reuse the colours of an earlier layer with the same points (the K iterations of one state)
        d.col = (L.rgb_from !== undefined && layers[L.rgb_from] && layers[L.rgb_from].n === d.n) ? layers[L.rgb_from].col : decodeColors(L, d.n, fallback);
        d.size = L.size || 1;
        d.world = +(L.world_size || scene.world_size || 0);
        d.square = !!(L.square || scene.square);
      } else if (L.kind === 'lines') {
        d.pos = dequant(L);
        d.n = d.pos.length / 3;
        d.col = decodeColors(L, d.n, fallback);
        d.offsets = L.offsets || [0, d.n];
        d.t = decodeFloat(L.t);
        d.width = L.width || 2.5;
        d.ontop = !!L.ontop;
      } else if (L.kind === 'cameras') {
        d.c2w = L.c2w;
        d.fovy = L.fovy;
        d.aspect = L.aspect;
        d.colors = L.colors || null;
        d.color = L.color || fallback;
        d.highlight = L.highlight || [];
        d.highlightColor = L.highlight_color || '#b76896';
        d.t = L.t || null;
        d.width = L.width || 1.4;
        d.ontop = L.ontop !== false;
        d.scale = L.scale || 1;
      }
      layers.push(d);
    }
    scene._decoded = { layers: layers };
    return scene._decoded;
  }

  // Robust scene bounds from point layers (2nd to 98th percentiles per axis), falling back to cameras and lines.
  function sceneBounds(dec) {
    var xs = [[], [], []];
    function sample(pos, maxN) {
      var n = pos.length / 3, step = Math.max(1, Math.floor(n / maxN));
      for (var i = 0; i < n; i += step) { xs[0].push(pos[3 * i]); xs[1].push(pos[3 * i + 1]); xs[2].push(pos[3 * i + 2]); }
    }
    dec.layers.forEach(function (d) { if (d.kind === 'points') sample(d.pos, 20000); });
    if (!xs[0].length) {
      dec.layers.forEach(function (d) {
        if (d.kind === 'lines') sample(d.pos, 20000);
        if (d.kind === 'cameras') d.c2w.forEach(function (m) { xs[0].push(m[3]); xs[1].push(m[7]); xs[2].push(m[11]); });
      });
    }
    if (!xs[0].length) return { center: [0, 0, 0], extent: 1 };
    var lo = [], hi = [], ce = [];
    for (var a = 0; a < 3; a++) {
      xs[a].sort(function (p, q) { return p - q; });
      var n = xs[a].length;
      lo[a] = xs[a][Math.floor(0.02 * (n - 1))];
      hi[a] = xs[a][Math.ceil(0.98 * (n - 1))];
      ce[a] = xs[a][Math.floor(0.5 * (n - 1))];
    }
    var ext = len(sub(hi, lo));
    return { center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], median: ce, extent: ext > 0 ? ext : 1 };
  }

  // Estimated up direction: scene.up if given, else the mean camera up (-y in OpenCV), else +z.
  function estimateUp(scene, dec) {
    if (scene.up) return nrm(scene.up);
    var acc = [0, 0, 0], n = 0;
    dec.layers.forEach(function (d) {
      if (d.kind !== 'cameras') return;
      d.c2w.forEach(function (m) { acc = addv(acc, [-m[1], -m[5], -m[9]]); n++; });
    });
    if (n && len(acc) > 1e-6) return nrm(acc);
    return [0, 0, 1];
  }

  function meanForward(dec, up) {
    var acc = [0, 0, 0];
    dec.layers.forEach(function (d) {
      if (d.kind !== 'cameras') return;
      d.c2w.forEach(function (m) { acc = addv(acc, [m[2], m[6], m[10]]); });
    });
    acc = sub(acc, mulv(up, dot(acc, up)));
    if (len(acc) < 1e-6) {
      acc = cross(up, Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    }
    return nrm(acc);
  }

  // ----------------------------------------------------------------- GL helpers
  // Points: fixed pixel size (u_world == 0) or world-size splats (u_world > 0: diameter in scene units, projected with
  // u_ppu = viewport pixels per scene unit at depth 1 for perspective, or per unit for orthographic, where w == 1).
  var VS_POINTS = [
    'attribute vec3 a_pos; attribute vec3 a_col;',
    'uniform mat4 u_mvp; uniform float u_size; uniform float u_world; uniform float u_ppu; uniform float u_maxs;',
    'varying vec3 v_col;',
    'void main(){ gl_Position = u_mvp*vec4(a_pos,1.0); float s = max(u_size, 1.0);',
    '  if (u_world > 0.0) { s = clamp(u_world*u_ppu/max(gl_Position.w, 1e-6), 1.0, u_maxs); }',
    '  gl_PointSize = s; v_col = a_col; }'
  ].join('\n');
  var FS_POINTS = [
    'precision mediump float; varying vec3 v_col; uniform float u_round;',
    'void main(){ vec2 c = gl_PointCoord*2.0-1.0; if (u_round > 0.5 && dot(c,c) > 1.0) discard; gl_FragColor = vec4(v_col,1.0); }'
  ].join('\n');
  var VS_LINES = [
    'attribute vec3 a_pos; attribute vec3 a_other; attribute float a_side; attribute vec3 a_col; attribute float a_t;',
    'uniform mat4 u_mvp; uniform vec2 u_res; uniform float u_width; uniform float u_time;',
    'varying vec3 v_col; varying float v_hide;',
    'void main(){',
    '  vec4 c0 = u_mvp*vec4(a_pos,1.0); vec4 c1 = u_mvp*vec4(a_other,1.0);',
    '  float w0 = max(c0.w, 1e-6); float w1 = max(c1.w, 1e-6);',
    '  vec2 s0 = c0.xy/w0*u_res*0.5; vec2 s1 = c1.xy/w1*u_res*0.5;',
    '  vec2 d = s1 - s0; float l = length(d); d = l > 1e-6 ? d/l : vec2(1.0,0.0);',
    '  vec2 n = vec2(-d.y, d.x);',
    '  c0.xy += n*a_side*u_width*0.5/(u_res*0.5)*c0.w;',
    '  gl_Position = c0; v_col = a_col; v_hide = (a_t > u_time) ? 1.0 : 0.0;',
    '}'
  ].join('\n');
  var FS_LINES = [
    'precision mediump float; varying vec3 v_col; varying float v_hide;',
    'void main(){ if (v_hide > 0.5) discard; gl_FragColor = vec4(v_col,1.0); }'
  ].join('\n');

  function compile(gl, vs, fs) {
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var info = { prog: p, attr: {}, uni: {} };
    var na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES), nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), i, a;
    for (i = 0; i < na; i++) { a = gl.getActiveAttrib(p, i); info.attr[a.name] = gl.getAttribLocation(p, a.name); }
    for (i = 0; i < nu; i++) { a = gl.getActiveUniform(p, i); info.uni[a.name] = gl.getUniformLocation(p, a.name); }
    return info;
  }

  function buffer(gl, data) {
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  // Expand segments (pairs of vertices) into screen-space quads: 6 vertices per segment.
  function segmentQuads(segs) {
    // segs: {p: Float32Array(6*S) endpoints, c: Uint8Array(6*S) colours, t: Float32Array(S) segment times}
    var S = segs.t.length;
    var pos = new Float32Array(S * 18), oth = new Float32Array(S * 18), side = new Float32Array(S * 6);
    var col = new Uint8Array(S * 18), tt = new Float32Array(S * 6);
    // vertex order: A(p0,+1) B(p0,-1) C(p1,-1) | C B D(p1,+1)
    var ends = [0, 0, 1, 1, 0, 1], sides = [1, -1, -1, -1, -1, 1];
    for (var s = 0; s < S; s++) {
      for (var k = 0; k < 6; k++) {
        var e = ends[k], o = 1 - e, vi = s * 6 + k;
        for (var a = 0; a < 3; a++) {
          pos[3 * vi + a] = segs.p[6 * s + 3 * e + a];
          oth[3 * vi + a] = segs.p[6 * s + 3 * o + a];
          col[3 * vi + a] = segs.c[6 * s + 3 * e + a];
        }
        side[vi] = sides[k];
        tt[vi] = segs.t[s];
      }
    }
    return { pos: pos, oth: oth, side: side, col: col, t: tt, count: S * 6 };
  }

  function polylineSegments(d) {
    var S = 0, i, k;
    for (i = 0; i + 1 < d.offsets.length; i++) S += Math.max(0, d.offsets[i + 1] - d.offsets[i] - 1);
    var p = new Float32Array(6 * S), c = new Uint8Array(6 * S), t = new Float32Array(S), s = 0;
    for (i = 0; i + 1 < d.offsets.length; i++) {
      for (k = d.offsets[i]; k + 1 < d.offsets[i + 1]; k++) {
        for (var a = 0; a < 3; a++) {
          p[6 * s + a] = d.pos[3 * k + a]; p[6 * s + 3 + a] = d.pos[3 * (k + 1) + a];
          c[6 * s + a] = d.col[3 * k + a]; c[6 * s + 3 + a] = d.col[3 * (k + 1) + a];
        }
        t[s] = d.t ? Math.max(d.t[k], d.t[k + 1]) : -1e30;
        s++;
      }
    }
    return { p: p, c: c, t: t };
  }

  function frustumSegments(d, size) {
    var M = d.c2w.length, S = M * 8;
    var p = new Float32Array(6 * S), c = new Uint8Array(6 * S), t = new Float32Array(S), s = 0;
    var hl = {};
    d.highlight.forEach(function (i) { hl[i] = true; });
    for (var m = 0; m < M; m++) {
      var R = d.c2w[m], fy = (d.fovy && d.fovy[m] !== undefined ? d.fovy[m] : 50) * Math.PI / 180;
      var asp = d.aspect && d.aspect[m] !== undefined ? d.aspect[m] : 1.5;
      var dep = size * (hl[m] ? 1.6 : 1), hy = Math.tan(fy / 2) * dep, hx = hy * asp;
      var C = [R[3], R[7], R[11]];
      var corners = [[-hx, -hy, dep], [hx, -hy, dep], [hx, hy, dep], [-hx, hy, dep]].map(function (q) {
        return [R[0] * q[0] + R[1] * q[1] + R[2] * q[2] + C[0], R[4] * q[0] + R[5] * q[1] + R[6] * q[2] + C[1],
                R[8] * q[0] + R[9] * q[1] + R[10] * q[2] + C[2]];
      });
      var rgb = hexToRgb(d.colors && d.colors[m] ? d.colors[m] : d.color);
      if (hl[m]) rgb = hexToRgb(d.highlightColor);
      var pairs = [[C, corners[0]], [C, corners[1]], [C, corners[2]], [C, corners[3]],
                   [corners[0], corners[1]], [corners[1], corners[2]], [corners[2], corners[3]], [corners[3], corners[0]]];
      for (var q = 0; q < 8; q++) {
        for (var a = 0; a < 3; a++) {
          p[6 * s + a] = pairs[q][0][a]; p[6 * s + 3 + a] = pairs[q][1][a];
          c[6 * s + a] = c[6 * s + 3 + a] = Math.round(rgb[a] * 255);
        }
        t[s] = d.t ? d.t[m] : -1e30;
        s++;
      }
    }
    return { p: p, c: c, t: t };
  }

  // Grid of viewports: "columns" (default: all views in one row) and the per-row height in px.
  function gridOf(sc, stageW) {
    var nv = sc.views && sc.views.length ? sc.views.length : 1;
    var w = stageW || (window.innerWidth || 1024);
    if (w < 640) {
      return { nv: nv, cols: 1, rows: nv, rowH: nv > 1 ? 260 : 340 };
    }
    var cols = Math.max(1, Math.min(nv, sc.columns || nv)), rows = Math.ceil(nv / cols);
    var rowH = sc.height || (cols <= 2 ? 420 : (cols === 3 ? 360 : 300));
    if (!sc.columns && !sc.height) rowH = nv > 2 ? 360 : 420;
    return { nv: nv, cols: cols, rows: rows, rowH: rowH };
  }

  // ----------------------------------------------------------------- viewer
  function Viewer(el) {
    this.el = el;
    this.id = el.getAttribute('data-mv');
    this.scene = DATA[this.id];
    this.live = false;
    this.lastSeen = 0;
    // Lazy data: a viewer with data-src loads its data file only when it is first activated.
    this.src = el.getAttribute('data-src');
    if (!this.scene && this.src) {
      this.scene = { title: el.getAttribute('data-title') || '', layers: [], _lazy: true,
                     height: +(el.getAttribute('data-height') || 0) || undefined, columns: 2,
                     views: [{}, {}] };
      this.buildShell();
      return;
    }
    if (!this.scene) {
      el.innerHTML = '<div class="mv-missing">3D data "' + this.id + '" is missing.</div>';
      return;
    }
    this.buildShell();
  }

  Viewer.prototype.buildShell = function () {
    var sc = this.scene, el = this.el, self = this;
    el.innerHTML = '';
    var stage = document.createElement('div');
    stage.className = 'mv-stage';
    var grid = gridOf(sc, el.clientWidth || window.innerWidth);
    stage.style.height = (grid.rowH * grid.rows) + 'px';
    el.appendChild(stage);
    this.stage = stage;
    var npts = 0;
    sc.layers.forEach(function (L) { if (L.kind === 'points') npts += L.n || 0; });
    var cover = document.createElement('div');
    cover.className = 'mv-cover';
    var mbTxt = (sc._lazy && el.getAttribute('data-mb')) ? (' (' + el.getAttribute('data-mb') + ' MB)') : '';
    var ptsTxt = npts ? (npts.toLocaleString('en-US') + ' points') : 'Interactive 3D point cloud & cameras';
    cover.innerHTML = '<b>' + escapeHtml(sc.title || 'Interactive 3D view') + '</b>' +
      '<button type="button" class="mv-load-btn">Load 3D viewer' + mbTxt + '</button>' +
      '<span class="mv-load-sub">' + ptsTxt + '</span>';
    cover.addEventListener('click', function () { self.visible = true; self.userClosed = false; self.activate(); });
    stage.appendChild(cover);
    this.cover = cover;
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  Viewer.prototype.activate = function () {
    if (this.live || !this.scene) return;
    if (this.scene._lazy) {
      var self = this;
      if (this.loading) return;
      this.loading = true;
      var expected = parseInt(this.el.getAttribute('data-bytes') || '0', 10) || 0;
      var fill = null, txt = null;
      if (this.cover) {
        this.cover.innerHTML = '<b>' + escapeHtml(this.scene.title) + '</b>' +
          '<div class="mv-prog"><div class="mv-prog-fill"></div></div>' +
          '<span class="mv-prog-txt">Downloading 3D scene\u2026</span>';
        fill = this.cover.querySelector('.mv-prog-fill');
        txt = this.cover.querySelector('.mv-prog-txt');
      }
      var finishLoad = function () {
        self.loading = false;
        if (!DATA[self.id]) { self.stage.innerHTML = '<div class="mv-missing">3D data "' + escapeHtml(self.id) + '" is missing.</div>'; return; }
        self.scene = DATA[self.id];
        self.buildShell();
        if (!(self.el.parentNode && self.el.parentNode.hidden)) {
          self.visible = true;
          self.activate();
        }
      };
      var failLoad = function () {
        self.loading = false;
        if (self.cover) self.cover.innerHTML = '<b>' + escapeHtml(self.scene.title) + '</b><span>Could not load the 3D data. Click to retry.</span>';
      };
      var loadViaScript = function () {
        if (fill) fill.classList.add('indet');
        if (txt) txt.textContent = expected ? ('Loading 3D scene (' + (expected / 1e6).toFixed(0) + ' MB)\u2026') : 'Loading 3D scene\u2026';
        var tag = document.createElement('script');
        tag.src = self.src;
        tag.onload = finishLoad;
        tag.onerror = failLoad;
        document.head.appendChild(tag);
      };
      if (window.location && window.location.protocol === 'file:') { loadViaScript(); return; }
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', this.src, true);
        xhr.responseType = 'text';
        xhr.onprogress = function (e) {
          var loaded = e.loaded || 0;
          var total = (e.lengthComputable && e.total > 0) ? e.total : expected;
          if (total > 0) {
            var pct = Math.min(e.lengthComputable ? 100 : 99, Math.round(loaded / total * 100));
            if (fill) { fill.classList.remove('indet'); fill.style.width = pct + '%'; }
            if (txt) txt.textContent = (loaded / 1e6).toFixed(1) + ' / ' + (total / 1e6).toFixed(1) + ' MB (' + pct + '%)';
          } else {
            if (fill) fill.classList.add('indet');
            if (txt) txt.textContent = 'Downloading\u2026 ' + (loaded / 1e6).toFixed(1) + ' MB';
          }
        };
        xhr.onload = function () {
          if (xhr.status >= 200 && xhr.status < 300 && xhr.responseText) {
            if (fill) { fill.classList.remove('indet'); fill.style.width = '100%'; }
            if (txt) txt.textContent = 'Preparing 3D viewer\u2026';
            setTimeout(function () {
              try {
                var s = document.createElement('script');
                s.textContent = xhr.responseText;
                document.head.appendChild(s);
                document.head.removeChild(s);
                finishLoad();
              } catch (err) {
                failLoad();
              }
            }, 16);
          } else {
            loadViaScript();
          }
        };
        xhr.onerror = loadViaScript;
        xhr.send();
      } catch (err) {
        loadViaScript();
      }
      return;
    }
    while (active.length >= MAX_ACTIVE) {
      var victim = null;
      for (var i = 0; i < active.length; i++) {
        if (!active[i].visible) { victim = active[i]; break; }
      }
      if (!victim) victim = active[0];
      victim.deactivate();
    }
    try {
      this.start();
      active.push(this);
    } catch (e) {
      this.stage.innerHTML = '<div class="mv-missing">This browser could not start WebGL: ' + escapeHtml(e.message) + '</div>';
    }
  };

  Viewer.prototype.deactivate = function () {
    if (!this.live) return;
    if (this.stopPlay) this.stopPlay();
    var ext = this.gl && this.gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    this.live = false;
    this.gl = null;
    var idx = active.indexOf(this);
    if (idx >= 0) active.splice(idx, 1);
    if (this.bar && this.bar.parentNode) this.bar.parentNode.removeChild(this.bar);
    this.buildShell();
  };

  Viewer.prototype.start = function () {
    var self = this, sc = this.scene, dec = decodeScene(sc);
    this.dec = dec;
    this.stage.innerHTML = '';
    var canvas = document.createElement('canvas');
    this.stage.appendChild(canvas);
    this.canvas = canvas;
    var gl = canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true }) ||
             canvas.getContext('experimental-webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('no WebGL context');
    this.gl = gl;
    this.live = true;
    this.dark = !!sc.dark || document.documentElement.classList.contains('dark');
    this.stage.classList.toggle('dark', this.dark);
    this.progP = compile(gl, VS_POINTS, FS_POINTS);
    this.progL = compile(gl, VS_LINES, FS_LINES);
    this.bounds = sceneBounds(dec);
    this.up = estimateUp(sc, dec);
    this.pointSize = sc.pointSize || 2.5;
    this.basePointSize = this.pointSize;
    var psr = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    this.maxPointSize = (psr && psr[1]) ? Math.min(psr[1], 96) : 64;
    this.camScale = 1;
    this.hidden = {};
    this.time = sc.time ? (sc.time.init !== undefined ? sc.time.init : sc.time.max) : 1e30;
    this.step = sc.steps ? (sc.steps.init !== undefined ? sc.steps.init : sc.steps.names.length - 1) : null;
    this.sub = (sc.substeps && this.step !== null) ? Math.max(0, (sc.substeps.counts[this.step] || 1) - 1) : null;
    this.views = sc.views && sc.views.length ? sc.views : [{ label: '', layers: dec.layers.map(function (_, i) { return i; }) }];
    this.ortho = sc.ortho !== undefined ? !!sc.ortho : true;

    // GPU buffers
    this.gpu = dec.layers.map(function (d) {
      if (d.kind === 'points') return { pos: buffer(gl, d.pos), col: buffer(gl, d.col), count: d.n };
      if (d.kind === 'lines') return self.uploadSegments(segmentQuads(polylineSegments(d)));
      return null;
    });
    this.rebuildCameras();

    // panels shown (indices into this.views; the bar's "Show" control picks one or all), their labels and separators
    this.shown = this.views.map(function (_, i) { return i; });
    this.overlay = [];
    this.layoutViews();

    this.resetView();
    this.buildBar();
    this.syncThemeColors();
    this.bindInput();
    var ro = window.ResizeObserver ? new ResizeObserver(function () { self.layoutViews(); self.draw(); }) : null;
    if (ro) ro.observe(this.stage);
    this.draw();
  };

  Viewer.prototype.uploadSegments = function (q) {
    var gl = this.gl;
    return { quad: true, pos: buffer(gl, q.pos), oth: buffer(gl, q.oth), side: buffer(gl, q.side), col: buffer(gl, q.col),
             t: buffer(gl, q.t), count: q.count };
  };

  Viewer.prototype.syncThemeColors = function () {
    if (!this.live || !this.dec) return;
    var self = this, gl = this.gl, dark = !!this.dark;
    var gtHex = dark ? '#dee2e6' : '#212529';
    var gtRgb = dark ? [222, 226, 230] : [33, 37, 41];
    var needCam = false;
    this.dec.layers.forEach(function (d, i) {
      if (!d.label || d.label.indexOf('Ground-truth') < 0) return;
      if (d.kind === 'cameras') {
        if (d.color !== gtHex) { d.color = gtHex; if (d.src) d.src.color = gtHex; needCam = true; }
      } else if (d.kind === 'points' && self.gpu && self.gpu[i]) {
        var u = new Uint8Array(3 * d.n);
        for (var k = 0; k < d.n; k++) { u[3 * k] = gtRgb[0]; u[3 * k + 1] = gtRgb[1]; u[3 * k + 2] = gtRgb[2]; }
        if (self.gpu[i].col) gl.deleteBuffer(self.gpu[i].col);
        self.gpu[i].col = buffer(gl, u);
      }
    });
    if (needCam) this.rebuildCameras();
    if (this.bar) {
      var sws = this.bar.querySelectorAll('[data-gt-sw]');
      for (var s = 0; s < sws.length; s++) sws[s].style.background = gtHex;
    }
  };

  Viewer.prototype.rebuildCameras = function () {
    var self = this, size = this.bounds.extent * 0.02 * this.camScale;
    this.dec.layers.forEach(function (d, i) {
      if (d.kind !== 'cameras') return;
      var g = self.gpu[i];
      if (g) ['pos', 'oth', 'side', 'col', 't'].forEach(function (k) { self.gl.deleteBuffer(g[k]); });
      self.gpu[i] = self.uploadSegments(segmentQuads(frustumSegments(d, size * (d.scale || 1))));
    });
  };

  Viewer.prototype.resetView = function () {
    var sc = this.scene, b = this.bounds, up = this.up;
    var target = sc.view && sc.view.target ? sc.view.target : b.center;
    var eye;
    if (sc.view && sc.view.eye) {
      eye = sc.view.eye;
    } else {
      var fwd = meanForward(this.dec, up);
      var dist = b.extent * 0.95, el = 30 * Math.PI / 180;
      eye = addv(target, addv(mulv(fwd, -dist * Math.cos(el)), mulv(up, dist * Math.sin(el))));
    }
    var off = sub(eye, target);
    this.target = target.slice();
    this.dist = len(off) || b.extent;
    var e1 = this.refAxis(), e2 = cross(up, e1);
    var u = dot(off, up), x = dot(off, e1), y = dot(off, e2);
    this.elev = 1.55;
    this.azim = Math.atan2(y, x);
    this.fovy = (sc.view && sc.view.fovy ? sc.view.fovy : 45) * Math.PI / 180;
  };

  Viewer.prototype.refAxis = function () {
    var up = this.up, a = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    return nrm(sub(a, mulv(up, dot(a, up))));
  };

  Viewer.prototype.eye = function () {
    var e1 = this.refAxis(), e2 = cross(this.up, e1), ce = Math.cos(this.elev);
    var dir = addv(addv(mulv(e1, ce * Math.cos(this.azim)), mulv(e2, ce * Math.sin(this.azim))), mulv(this.up, Math.sin(this.elev)));
    return addv(this.target, mulv(dir, this.dist));
  };

  Viewer.prototype.buildBar = function () {
    var self = this, sc = this.scene, dec = this.dec;
    var bar = document.createElement('div');
    bar.className = 'mv-bar';
    this.bar = bar;
    function button(text, fn) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', fn);
      bar.appendChild(b);
      return b;
    }
    function slider(text, min, max, step, value, fn, cls) {
      var l = document.createElement('label');
      if (cls) l.className = cls;
      var span = document.createElement('span');
      span.textContent = text;
      var r = document.createElement('input');
      r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = value;
      r.addEventListener('input', function () { fn(parseFloat(r.value), span); });
      l.appendChild(span); l.appendChild(r);
      bar.appendChild(l);
      return r;
    }
    button('Reset view', function () { self.resetView(); self.draw(); });
    // Fullscreen: the viewer (3D view and this bar) fills the screen; Esc or the button leaves it.
    var el = this.el;
    var fsElement = function () { return document.fullscreenElement || document.webkitFullscreenElement || null; };
    if (el.requestFullscreen || el.webkitRequestFullscreen) {
      var fsBtn = button('\u26f6 Fullscreen', function () {
        if (fsElement() === el) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      });
      var onFs = function () {
        var on = fsElement() === el;
        fsBtn.textContent = on ? '\u2715 Exit fullscreen' : '\u26f6 Fullscreen';
        var grid = gridOf(sc);
        self.stage.style.height = on ? Math.max(200, window.innerHeight - (self.bar ? self.bar.offsetHeight : 40)) + 'px'
                                     : (grid.rowH * grid.rows) + 'px';
        el.style.borderRadius = on ? '0' : '';
        self.draw();
      };
      document.addEventListener('fullscreenchange', onFs);
      document.addEventListener('webkitfullscreenchange', onFs);
      window.addEventListener('resize', function () { if (fsElement() === el) onFs(); });
    }
    button('Light / dark', function () { self.dark = !self.dark; self.stage.classList.toggle('dark', self.dark); self.syncThemeColors(); self.draw(); });
    var orthoBtn = button(this.ortho ? 'Perspective' : 'Orthographic', function () {
      self.ortho = !self.ortho;
      orthoBtn.textContent = self.ortho ? 'Perspective' : 'Orthographic';
      self.draw();
    });
    var hasPts = dec.layers.some(function (d) { return d.kind === 'points'; });
    var hasCams = dec.layers.some(function (d) { return d.kind === 'cameras'; });
    // down to 0.1x the default splat, which the shader clamps to 1 px
    if (hasPts) slider('Point size', 0.1, 8, 0.1, this.pointSize, function (v) { self.pointSize = v; self.draw(); });
    if (hasCams) slider('Camera size', 0.2, 4, 0.1, 1, function (v) { self.camScale = v; self.rebuildCameras(); self.draw(); });
    // Row 2: which panel(s) to show, then the layer checkboxes.
    function rowBreak() { var b = document.createElement('span'); b.className = 'mv-break'; bar.appendChild(b); }
    rowBreak();
    if (this.views.length > 1) {
      var panelNames = this.views.map(function (v, i) { return v.label || 'Panel ' + (i + 1); });
      // a prefix all labels share ("LoopMap, merged sessions" / "LoopMap, joint solve") is left out of the buttons
      var cut = panelNames[0].indexOf(', ') + 2;
      if (cut > 1 && panelNames.every(function (n) { return n.slice(0, cut) === panelNames[0].slice(0, cut); })) {
        panelNames = panelNames.map(function (n) { return n.slice(cut); });
      }
      var seg = document.createElement('span');
      seg.className = 'mv-seg';
      var segLabel = document.createElement('span');
      segLabel.textContent = 'Show';
      var btns = document.createElement('span');
      btns.className = 'mv-seg-btns';
      seg.appendChild(segLabel); seg.appendChild(btns);
      var options = [{ text: this.views.length === 2 ? 'Both' : 'All', shown: this.views.map(function (_, i) { return i; }) }]
        .concat(panelNames.map(function (n, i) { return { text: n, shown: [i] }; }));
      var segButtons = options.map(function (o, k) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = o.text;
        if (k === 0) b.className = 'on';
        b.addEventListener('click', function () {
          self.shown = o.shown;
          segButtons.forEach(function (x) { x.className = x === b ? 'on' : ''; });
          self.layoutViews();
          self.draw();
        });
        btns.appendChild(b);
        return b;
      });
      bar.appendChild(seg);
    }
    // layer toggles by label
    var seen = {};
    dec.layers.forEach(function (d, i) {
      if (seen[d.label]) return;
      seen[d.label] = true;
      var l = document.createElement('label');
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !(d.src.hidden);
      if (d.src.hidden) self.hidden[d.label] = true;
      cb.addEventListener('change', function () { self.hidden[d.label] = !cb.checked; self.draw(); });
      var sw = document.createElement('span');
      sw.className = 'mv-swatch';
      if (d.label && d.label.indexOf('Ground-truth') >= 0) sw.setAttribute('data-gt-sw', '1');
      var col = d.src.color || (d.kind === 'cameras' ? d.color : null);
      // per-camera colours (e.g. hierarchical clusters): show them all in the swatch
      var many = [];
      dec.layers.forEach(function (e) {
        if (e.label === d.label && e.src.colors) e.src.colors.forEach(function (c) { if (many.indexOf(c) < 0) many.push(c); });
      });
      if (many.length > 1) col = 'linear-gradient(90deg,' + many.slice(0, 8).join(',') + ')';
      sw.style.background = col || (d.src.rgb ? 'linear-gradient(90deg,#c46,#6a4,#46c)' : DEFAULT_COLORS[i % DEFAULT_COLORS.length]);
      var t = document.createElement('span');
      t.textContent = d.label;
      l.appendChild(cb); l.appendChild(sw); l.appendChild(t);
      bar.appendChild(l);
    });
    if (sc.time || sc.steps) rowBreak();  // row 3: the step (K) and time sliders
    if (sc.time) {
      var tl = sc.time.label || 'Time';
      var fmt = function (v) { return tl + ' ' + (sc.time.names ? sc.time.names[Math.round(v - sc.time.min)] || v : v); };
      var tr = slider(fmt(this.time), sc.time.min, sc.time.max, sc.time.step || 1, this.time, function (v, span) {
        self.time = v; span.textContent = fmt(v); self.draw();
      }, 'mv-time');
      tr.setAttribute('aria-label', tl);
    }
    if (sc.steps) {
      var names = sc.steps.names, sl = sc.steps.label || 'Step';
      var sfmt = function (v) { return sl + ': ' + names[v]; };
      var sub = sc.substeps || null, counts = sub ? sub.counts : null, subLabel = sub ? (sub.label || 'K') : '';
      var subR = null, subSpan = null;
      var subText = function () {
        var n = counts[self.step] || 0;
        return n ? subLabel + ' ' + (self.sub + 1) + ' / ' + n : subLabel + ': –';
      };
      var syncSub = function () {
        if (!subR) return;
        var n = counts[self.step] || 0;
        subR.max = Math.max(0, n - 1); subR.value = self.sub; subR.disabled = n <= 1;
        subSpan.textContent = subText();
      };
      var setStep = function (v, span, keepSub) {
        self.step = v; span.textContent = sfmt(v);
        if (sub && !keepSub) self.sub = Math.max(0, (counts[v] || 1) - 1);
        syncSub();
        self.draw();
        self.el.dispatchEvent(new CustomEvent('mv-step', { bubbles: true, detail: { id: self.id, step: v, name: names[v] } }));
      };
      var sr = slider(sfmt(this.step), 0, names.length - 1, 1, this.step, function (v, span) {
        stopPlay();
        setStep(v, span);
      }, 'mv-time');
      sr.setAttribute('aria-label', sl);
      if (sub) {
        // inner slider: the loop iterations (K) that lead from the previous coarse state to this one
        subR = slider('', 0, 0, 1, 0, function (v, span) {
          stopPlay();
          self.sub = v; span.textContent = subText(); self.draw();
        }, 'mv-time');
        subSpan = subR.parentNode.children[0];
        subR.setAttribute('aria-label', subLabel);
        syncSub();
      }
      // Auto-play: loop continuously through every step/substep with a brief hold on the final converged state.
      var playTimer = null, holdTicks = 0, playMs = sc.steps.play_ms || 450;
      if (sub && sub.play_ms) playMs = sub.play_ms;
      var holdLimit = Math.max(2, Math.round(1500 / playMs));
      var atEnd = function () {
        return self.step >= names.length - 1 && (!sub || self.sub >= (counts[self.step] || 1) - 1);
      };
      var startPlay = function (fromStart) {
        if (playTimer) return;
        var span = sr.parentNode.querySelector('span');
        holdTicks = 0;
        if (fromStart || atEnd()) {
          sr.value = 0;
          if (sub) { self.sub = 0; setStep(0, span, true); } else setStep(0, span);
        }
        playBtn.textContent = '\u275a\u275a Pause';
        playTimer = setInterval(function () {
          if (!self.live) { stopPlay(); return; }
          if (atEnd()) {
            holdTicks += 1;
            if (holdTicks < holdLimit) return;
            holdTicks = 0;
            sr.value = 0;
            if (sub) { self.sub = 0; setStep(0, span, true); } else setStep(0, span);
            return;
          }
          if (sub && self.sub < (counts[self.step] || 1) - 1) {
            self.sub += 1; syncSub(); self.draw();
          } else {
            var nv = self.step + 1;
            sr.value = nv;
            if (sub) { self.sub = 0; setStep(nv, span, true); } else setStep(nv, span);
          }
        }, playMs);
      };
      var playBtn = button('\u25b6 Play ' + sl + ' ' + names[0] + '\u2013' + names[names.length - 1], function () {
        if (playTimer) { stopPlay(); return; }
        startPlay(false);
      });
      playBtn.className = 'mv-play';
      bar.insertBefore(playBtn, (subR ? subR.parentNode : sr.parentNode).nextSibling);
      function stopPlay() {
        if (playTimer) clearInterval(playTimer);
        playTimer = null;
        holdTicks = 0;
        playBtn.textContent = '\u25b6 Play ' + sl + ' ' + names[0] + '\u2013' + names[names.length - 1];
      }
      self.stopPlay = stopPlay;
      setTimeout(function () { if (self.live) startPlay(true); }, 350);
    }
    var hint = document.createElement('span');
    hint.className = 'mv-hint';
    hint.textContent = 'Drag: rotate · Shift/right-drag: pan · Wheel: zoom';
    bar.appendChild(hint);
    this.el.appendChild(bar);
  };

  Viewer.prototype.bindInput = function () {
    var self = this, c = this.canvas, mode = null, lx = 0, ly = 0, pinch = null;
    function pan(dx, dy) {
      var eye = self.eye(), f = nrm(sub(self.target, eye)), r = nrm(cross(f, self.up)), u = cross(r, f);
      var h = (self.canvas.clientHeight || 1) / (self.nrows || 1), k = 2 * self.dist * Math.tan(self.fovy / 2) / h;
      self.target = addv(self.target, addv(mulv(r, -dx * k), mulv(u, dy * k)));
    }
    c.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    c.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'touch') return;
      mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'rot';
      lx = e.clientX; ly = e.clientY;
      c.setPointerCapture(e.pointerId);
      self.stage.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', function (e) {
      if (!mode) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      if (mode === 'rot') {
        self.azim -= dx * 0.008;
        self.elev = Math.max(-1.55, Math.min(1.55, self.elev + dy * 0.008));
      } else {
        pan(dx, dy);
      }
      self.draw();
    });
    function end() { mode = null; self.stage.style.cursor = ''; }
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.dist *= Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY * 0.0015)));
      self.draw();
    }, { passive: false });
    c.addEventListener('dblclick', function () { self.resetView(); self.draw(); });
    // touch: one finger rotates, two fingers pinch-zoom and pan
    c.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) { mode = 'rot'; lx = e.touches[0].clientX; ly = e.touches[0].clientY; }
      if (e.touches.length === 2) { mode = 'pinch'; pinch = touchInfo(e); }
      e.preventDefault();
    }, { passive: false });
    c.addEventListener('touchmove', function (e) {
      if (mode === 'rot' && e.touches.length === 1) {
        var t = e.touches[0], dx = t.clientX - lx, dy = t.clientY - ly;
        lx = t.clientX; ly = t.clientY;
        self.azim -= dx * 0.008;
        self.elev = Math.max(-1.55, Math.min(1.55, self.elev + dy * 0.008));
      } else if (mode === 'pinch' && e.touches.length === 2) {
        var p = touchInfo(e);
        if (pinch && p.d > 0) self.dist *= pinch.d / p.d;
        if (pinch) pan(p.x - pinch.x, p.y - pinch.y);
        pinch = p;
      }
      self.draw();
      e.preventDefault();
    }, { passive: false });
    c.addEventListener('touchend', function () { mode = null; pinch = null; });
    function touchInfo(e) {
      var a = e.touches[0], b = e.touches[1];
      return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2, d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) };
    }
  };

  // Labels and separators of the panels in this.shown: all panels use the scene's grid, a single panel fills the stage.
  Viewer.prototype.layoutViews = function () {
    var self = this, all = this.shown.length === this.views.length;
    var sw = (this.stage && this.stage.clientWidth) || (this.el && this.el.clientWidth) || window.innerWidth;
    var grid = all ? gridOf(this.scene, sw) : { cols: 1, rows: 1, rowH: sw < 640 ? 340 : (this.scene.height || 540) };
    if (this.stage && !(document.fullscreenElement === this.el || document.webkitFullscreenElement === this.el)) {
      this.stage.style.height = (grid.rowH * grid.rows) + 'px';
    }
    this.ncols = grid.cols;
    this.nrows = grid.rows;
    this.overlay.forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
    this.overlay = [];
    var add = function (cls, styles, text) {
      var e = document.createElement('div');
      e.className = cls;
      for (var k in styles) e.style[k] = styles[k];
      if (text) e.textContent = text;
      self.stage.appendChild(e);
      self.overlay.push(e);
    };
    this.shown.forEach(function (vi, pos) {
      var v = self.views[vi];
      if (!v.label) return;
      add('mv-label', { left: 'calc(' + (100 * (pos % grid.cols) / grid.cols) + '% + 6px)',
                        top: 'calc(' + (100 * Math.floor(pos / grid.cols) / grid.rows) + '% + 6px)' }, v.label);
    });
    for (var j = 1; j < grid.cols; j++) add('mv-sep', { left: (100 * j / grid.cols) + '%' });
    for (j = 1; j < grid.rows; j++) add('mv-hsep', { top: (100 * j / grid.rows) + '%' });
  };

  Viewer.prototype.visibleLayer = function (d, snap) {
    if (this.hidden[d.label]) return false;
    if (d.tsnap !== null && d.tsnap !== undefined) {
      if (d.tsnap > this.time || !snap || snap[d.label] !== d.tsnap) return false;
    }
    if (d.step !== null && this.step !== null) {
      if (d.cumulative || (this.scene.steps && this.scene.steps.cumulative)) { if (d.step > this.step) return false; }
      else if (d.step !== this.step) return false;
    }
    // inner level (substeps): the K-th iteration within the shown coarse step
    // sub_hold: a state that converged at this iteration stays shown for the later ones
    if (d.sub !== null && this.sub !== null && d.step === this.step) return d.subHold ? this.sub >= d.sub : d.sub === this.sub;
    return true;
  };

  Viewer.prototype.draw = function () {
    if (!this.live || this._pending) return;
    var self = this;
    this._pending = true;
    window.requestAnimationFrame(function () { self._pending = false; self.render(); });
  };

  Viewer.prototype.render = function () {
    if (!this.live) return;
    var gl = this.gl, c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = Math.max(1, Math.round(c.clientWidth * dpr)), H = Math.max(1, Math.round(c.clientHeight * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    var bg = this.dark ? [0.082, 0.098, 0.114] : [1, 1, 1];
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, W, H);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    var shown = this.shown || this.views.map(function (_, i) { return i; });
    var nv = shown.length, eye = this.eye(), view = lookAt(eye, this.target, this.up);
    var near = Math.max(this.dist * 0.005, this.bounds.extent * 1e-4), far = this.dist + this.bounds.extent * 20;
    var ncol = this.ncols || nv, nrow = this.nrows || 1;
    for (var pos = 0; pos < nv; pos++) {
      var vi = shown[pos], col = pos % ncol, row = Math.floor(pos / ncol);
      var x0 = Math.round(col * W / ncol), x1 = Math.round((col + 1) * W / ncol), vw = x1 - x0;
      var y1 = H - Math.round(row * H / nrow), y0 = H - Math.round((row + 1) * H / nrow), vh = y1 - y0;
      gl.viewport(x0, y0, vw, vh);
      gl.scissor(x0, y0, vw, vh);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      var asp = vw / Math.max(1, vh);
      var refAsp = (this.scene.columns === 1 || this.views.length === 1) ? 1.85 : 1.05;
      var fitScale = Math.max(1.0, refAsp / Math.max(0.35, asp));
      var halfH = this.dist * Math.tan(this.fovy / 2) * fitScale;
      var proj = this.ortho ? ortho(halfH, asp, -far, far) : perspective(this.fovy, asp, near, far);
      var st = this.views[vi].step_transforms;
      var mvp = (st && this.step !== null && st[this.step]) ? mat4mul(proj, mat4mul(view, rowToCol(st[this.step]))) : mat4mul(proj, view);
      // splat projection: pixels per scene unit (at depth 1 for perspective), times the step transform's scale
      var tanh = Math.tan(this.fovy / 2), ppu = this.ortho ? vh / (2 * halfH) : vh / (2 * tanh);
      if (st && this.step !== null && st[this.step]) {
        var m = st[this.step];
        var det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
        ppu *= Math.pow(Math.abs(det), 1 / 3) || 1;
      }
      var idx = this.views[vi].layers, k, d, snap = {};
      for (k = 0; k < idx.length; k++) {
        d = this.dec.layers[idx[k]];
        if (d.tsnap !== null && d.tsnap !== undefined && d.tsnap <= this.time &&
            (snap[d.label] === undefined || d.tsnap > snap[d.label])) snap[d.label] = d.tsnap;
      }
      gl.enable(gl.DEPTH_TEST);
      for (k = 0; k < idx.length; k++) {
        d = this.dec.layers[idx[k]];
        if (d.kind === 'points' && this.visibleLayer(d, snap)) this.drawPoints(idx[k], mvp, dpr, ppu, vh);
      }
      for (k = 0; k < idx.length; k++) {
        d = this.dec.layers[idx[k]];
        if (d.kind !== 'points' && !d.ontop && this.visibleLayer(d, snap)) this.drawSegs(idx[k], mvp, vw, vh, dpr);
      }
      gl.disable(gl.DEPTH_TEST);
      for (k = 0; k < idx.length; k++) {
        d = this.dec.layers[idx[k]];
        if (d.kind !== 'points' && d.ontop && this.visibleLayer(d, snap)) this.drawSegs(idx[k], mvp, vw, vh, dpr);
      }
    }
  };

  Viewer.prototype.drawPoints = function (i, mvp, dpr, ppu, vh) {
    var gl = this.gl, P = this.progP, g = this.gpu[i], d = this.dec.layers[i];
    gl.useProgram(P.prog);
    gl.uniformMatrix4fv(P.uni.u_mvp, false, mvp);
    gl.uniform1f(P.uni.u_size, this.pointSize * (d.size || 1) * dpr);
    // world-size splats: the point-size slider scales the diameter relative to its initial value
    var wsz = d.world ? d.world * 1.5 * (d.size || 1) * this.pointSize / (this.basePointSize || 2.5) : 0;
    gl.uniform1f(P.uni.u_world, wsz);
    gl.uniform1f(P.uni.u_ppu, ppu || 1);
    // splats never exceed 3% of the panel height, so points close to the camera do not turn into large discs
    gl.uniform1f(P.uni.u_maxs, Math.min(this.maxPointSize || 64, Math.max(4 * dpr, 0.03 * (vh || 600))));
    gl.uniform1f(P.uni.u_round, d.square ? 0 : 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.pos);
    gl.enableVertexAttribArray(P.attr.a_pos);
    gl.vertexAttribPointer(P.attr.a_pos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.col);
    gl.enableVertexAttribArray(P.attr.a_col);
    gl.vertexAttribPointer(P.attr.a_col, 3, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.drawArrays(gl.POINTS, 0, g.count);
    gl.disableVertexAttribArray(P.attr.a_pos);
    gl.disableVertexAttribArray(P.attr.a_col);
  };

  Viewer.prototype.drawSegs = function (i, mvp, vw, vh, dpr) {
    var gl = this.gl, P = this.progL, g = this.gpu[i], d = this.dec.layers[i];
    if (!g || !g.count) return;
    gl.useProgram(P.prog);
    gl.uniformMatrix4fv(P.uni.u_mvp, false, mvp);
    gl.uniform2f(P.uni.u_res, vw, vh);
    gl.uniform1f(P.uni.u_width, d.width * dpr);
    gl.uniform1f(P.uni.u_time, this.time);
    var spec = [['a_pos', g.pos, 3, gl.FLOAT, false], ['a_other', g.oth, 3, gl.FLOAT, false], ['a_side', g.side, 1, gl.FLOAT, false],
                ['a_col', g.col, 3, gl.UNSIGNED_BYTE, true], ['a_t', g.t, 1, gl.FLOAT, false]];
    for (var s = 0; s < spec.length; s++) {
      var loc = P.attr[spec[s][0]];
      if (loc === undefined || loc < 0) continue;
      gl.bindBuffer(gl.ARRAY_BUFFER, spec[s][1]);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, spec[s][2], spec[s][3], spec[s][4], 0, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, g.count);
    for (var d_ = 0; d_ < spec.length; d_++) {
      var dloc = P.attr[spec[d_][0]];
      if (dloc !== undefined && dloc >= 0) gl.disableVertexAttribArray(dloc);
    }
  };

  // ----------------------------------------------------------------- page wiring
  function init() {
    injectCss();
    var els = document.querySelectorAll('.mv[data-mv]');
    var viewers = [];
    for (var i = 0; i < els.length; i++) {
      if (els[i]._mv) continue;
      var v = new Viewer(els[i]);
      els[i]._mv = v;
      viewers.push(v);
    }
    if (!window.IntersectionObserver) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var v = en.target._mv;
        if (!v) return;
        v.visible = en.isIntersecting;
        if (en.isIntersecting && !v.live && !v.userClosed) v.activate();
      });
    }, { rootMargin: '150px 0px' });
    // data-autoload="false": the page loads the viewer explicitly (scene cards); never on scroll.
    viewers.forEach(function (v) { if (v.scene && v.el.getAttribute('data-autoload') !== 'false') io.observe(v.el); });
  }

  window.addEventListener('mv-theme', function (e) {
    var dark = !!(e.detail && e.detail.dark);
    active.forEach(function (v) {
      if (!v.live) return;
      v.dark = dark;
      v.stage.classList.toggle('dark', dark);
      v.syncThemeColors();
      v.draw();
    });
  });

  window.LoopMapViewer = { init: init, data: DATA, version: '1.6-lazy' };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
