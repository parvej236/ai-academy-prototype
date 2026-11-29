/* Procedural painter for the home page backdrop.
   Runs in a browser canvas (see render.mjs). Every layer is built from
   individual strokes and dabs: thousands of leaves per tree, single grass
   blades, cloud puffs lit from the sun, soil crumbs, sand grains, foam lace.
   Light comes from the upper left, where the sun sits. Tones are kept light
   so text set directly on the page stays readable.

   Output: transparent WebP layers.
     sky        top of the page, fades out at the bottom
     hills      ridges, tea garden, tree line, meadow (sits on the nature band)
     meadow     tileable meadow texture for the nature band
     trees-l/r  detailed tree clusters for the page edges
     soil-edge  grass fringe, topsoil, roots (sits on the soil band)
     soil       tileable soil texture
     sea-edge   beach, foam, shallows, ship (sits on the sea band)
     sea        tileable water texture */

(() => {
  /* ---------- randomness ---------- */
  let seed = 7;
  const rnd = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const R = (a, b) => a + rnd() * (b - a);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const TAU = Math.PI * 2;

  /* ---------- colour ---------- */
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  /* walk a list of colours by t in [0,1] */
  const ramp = (cols, t) => {
    t = Math.max(0, Math.min(0.9999, t)) * (cols.length - 1);
    const i = Math.floor(t);
    return mix(cols[i], cols[i + 1], t - i);
  };
  const vary = (c, amt) => {
    const k = R(-amt, amt);
    return c.map((v) => Math.max(0, Math.min(255, v + k * 255 + R(-amt, amt) * 60)));
  };

  /* smooth 1D noise: a sum of sines with random phases */
  const noise1 = (oct = 4, base = 0.004) => {
    const w = Array.from({ length: oct }, (_, i) => ({ f: base * 2 ** i * R(0.8, 1.25), p: R(0, TAU), a: 1 / 2 ** i }));
    const norm = w.reduce((s, x) => s + x.a, 0);
    return (x) => w.reduce((s, o) => s + Math.sin(x * o.f + o.p) * o.a, 0) / norm;
  };
  /* periodic version for tileable textures */
  const noiseP = (W, oct = 3) => {
    const w = Array.from({ length: oct }, (_, i) => ({ k: i + 1, p: R(0, TAU), a: 1 / 2 ** i }));
    const norm = w.reduce((s, x) => s + x.a, 0);
    return (x) => w.reduce((s, o) => s + Math.sin((x / W) * TAU * o.k + o.p) * o.a, 0) / norm;
  };

  const canvas = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return [c, c.getContext("2d")];
  };

  /* ---------- primitives ---------- */
  function soft(ctx, x, y, r, c, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, a));
    g.addColorStop(0.55, rgba(c, a * 0.6));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function softEllipse(ctx, x, y, rx, ry, c, a) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    soft(ctx, 0, 0, rx, c, a);
    ctx.restore();
  }
  /* irregular closed shape, like a brushed blob */
  function blob(ctx, cx, cy, rx, ry, rough = 0.16, n = 30) {
    const p = [R(0, TAU), R(0, TAU), R(0, TAU)];
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU;
      const k = 1 + rough * (0.6 * Math.sin(3 * a + p[0]) + 0.3 * Math.sin(5 * a + p[1]) + 0.25 * Math.sin(9 * a + p[2]));
      const x = cx + Math.cos(a) * rx * k;
      const y = cy + Math.sin(a) * ry * k;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  }
  /* tapered stroke from (x1,y1) to (x2,y2), slightly bent */
  function taper(ctx, x1, y1, x2, y2, w1, w2, c, a = 1, bend = 0) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const mx = (x1 + x2) / 2 + nx * bend;
    const my = (y1 + y2) / 2 + ny * bend;
    ctx.beginPath();
    ctx.moveTo(x1 + nx * w1, y1 + ny * w1);
    ctx.quadraticCurveTo(mx + nx * (w1 + w2) * 0.5, my + ny * (w1 + w2) * 0.5, x2 + nx * w2, y2 + ny * w2);
    ctx.lineTo(x2 - nx * w2, y2 - ny * w2);
    ctx.quadraticCurveTo(mx - nx * (w1 + w2) * 0.5, my - ny * (w1 + w2) * 0.5, x1 - nx * w1, y1 - ny * w1);
    ctx.closePath();
    ctx.fillStyle = rgba(c, a);
    ctx.fill();
  }
  /* a bristle brush: several thin parallel strokes along a path */
  function bristle(ctx, pts, width, c, a, n = 7) {
    for (let b = 0; b < n; b++) {
      const off = (b / (n - 1) - 0.5) * width;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + off + R(-0.6, 0.6)) : ctx.moveTo(x, y + off)));
      ctx.lineWidth = R(width / n, (width / n) * 2);
      ctx.strokeStyle = rgba(vary(c, 0.03), a * R(0.5, 1));
      ctx.lineCap = "round";
      ctx.stroke();
    }
  }
  function blade(ctx, x, y, h, lean, w, c, a = 0.9) {
    const cx = x + lean * 0.35;
    const cy = y - h * 0.55;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(cx - w * 0.25, cy, x + lean, y - h);
    ctx.quadraticCurveTo(cx + w * 0.25, cy, x + w / 2, y);
    ctx.closePath();
    ctx.fillStyle = rgba(c, a);
    ctx.fill();
  }
  /* draw at x/y and again across the edges so textures tile */
  function wrap(W, H, x, y, m, fn) {
    for (const dx of [0, -W, W]) for (const dy of [0, -H, H]) if (x + dx > -m && x + dx < W + m && y + dy > -m && y + dy < H + m) fn(x + dx, y + dy);
  }
  /* fade the bottom of a layer to transparent */
  function fadeBottom(ctx, W, H, f) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    // one fill over the whole layer: destination-in erases anything outside it
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop((H - f) / H, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  /* cold-press paper: fine grain and soft blotches, multiplied in */
  function paper(ctx, W, H, strength = 1) {
    const img = ctx.getImageData(0, 0, W, H);
    const d = img.data;
    const cell = 90;
    const gw = Math.ceil(W / cell) + 2;
    const gh = Math.ceil(H / cell) + 2;
    const grid = Array.from({ length: gw * gh }, () => R(-1, 1));
    for (let y = 0; y < H; y++) {
      const gy = y / cell;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i + 3] === 0) continue;
        const gx = x / cell;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const a = grid[y0 * gw + x0];
        const b = grid[y0 * gw + x0 + 1];
        const c = grid[(y0 + 1) * gw + x0];
        const e = grid[(y0 + 1) * gw + x0 + 1];
        const blotch = a + (b - a) * fx + (c - a) * fy + (a - b - c + e) * fx * fy;
        const k = 1 - strength * (0.022 * blotch + 0.028 * Math.random());
        d[i] *= k;
        d[i + 1] *= k;
        d[i + 2] *= k * 0.995;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  /* ---------- foliage ---------- */
  const LEAF = ["#4f7449", "#6f9a62", "#93ba7c", "#b9d396", "#d8e7b2"].map(hex);
  const LX = -0.6;
  const LY = -0.8;

  /* canopy: overlapping clumps, each a mass of leaves lit from the upper left */
  function canopy(ctx, cx, cy, w, h, opt = {}) {
    const haze = opt.haze ?? 0;
    const hazeCol = opt.hazeCol ?? hex("#dfe8ee");
    const cols = LEAF.map((c) => mix(c, hazeCol, haze));
    const n = opt.clumps ?? Math.min(14, 5 + Math.floor(w / 45));
    const clumps = [];
    for (let i = 0; i < n; i++) {
      const a = R(0, TAU);
      const d = Math.sqrt(rnd());
      clumps.push({ x: cx + Math.cos(a) * w * 0.32 * d, y: cy + Math.sin(a) * h * 0.3 * d - h * 0.05, r: Math.min(w, h) * R(0.2, 0.32) });
    }
    clumps.sort((p, q) => p.y - q.y);
    // the dark core that the leaves sit on
    for (const c of clumps) {
      ctx.fillStyle = rgba(cols[0], 0.85);
      blob(ctx, c.x + c.r * 0.08, c.y + c.r * 0.12, c.r * 0.72, c.r * 0.66, 0.2);
      ctx.fill();
    }
    const leaf = Math.max(1.3, Math.min(w * (opt.leafScale ?? 0.026), 7.5));
    for (const c of clumps) {
      const count = Math.min(4200, Math.floor(((c.r * c.r) / (leaf * leaf)) * 1.6));
      for (let k = 0; k < count; k++) {
        const a = R(0, TAU);
        const d = Math.sqrt(rnd()) * 1.04;
        const dx = Math.cos(a) * d;
        const dy = Math.sin(a) * d;
        const x = c.x + dx * c.r;
        const y = c.y + dy * c.r;
        // light: the clump's own roundness, plus where it sits in the crown
        const local = -(dx * LX + dy * LY);
        const crown = -(((c.x - cx) / w) * LX * 2 + ((c.y - cy) / h) * LY * 2);
        const t = 0.45 + local * 0.32 + crown * 0.18 + d * 0.06 + R(-0.14, 0.14);
        ctx.fillStyle = rgba(vary(ramp(cols, t), 0.02), R(0.75, 1));
        ctx.beginPath();
        ctx.ellipse(x, y, leaf * R(0.7, 1.25), leaf * R(0.45, 0.75), R(0, TAU), 0, TAU);
        ctx.fill();
      }
    }
    // a few sparkles of sun on the outermost leaves
    for (let k = 0; k < w * 0.4; k++) {
      const a = R(Math.PI * 1.05, Math.PI * 1.75);
      const c = pick(clumps);
      const x = c.x + Math.cos(a) * c.r * R(0.7, 1);
      const y = c.y + Math.sin(a) * c.r * R(0.7, 1);
      ctx.fillStyle = rgba(mix(cols[4], [255, 255, 240], 0.4), R(0.5, 0.9));
      ctx.beginPath();
      ctx.ellipse(x, y, leaf * 0.7, leaf * 0.45, R(0, TAU), 0, TAU);
      ctx.fill();
    }
  }

  function tree(ctx, x, gy, s, opt = {}) {
    const haze = opt.haze ?? 0;
    const bark = mix(hex("#7a6754"), hex("#dfe8ee"), haze);
    const barkLit = mix(hex("#a58f76"), hex("#dfe8ee"), haze);
    const trunkH = s * R(0.42, 0.55);
    const ch = s * R(0.8, 0.95);
    const top = gy - trunkH;
    if (!opt.noShadow) softEllipse(ctx, x + s * 0.18, gy + s * 0.01, s * 0.55, s * 0.07, mix(hex("#5d7550"), hex("#dfe8ee"), haze), 0.22);
    const lean = R(-s * 0.05, s * 0.05);
    taper(ctx, x, gy, x + lean, top - ch * 0.15, s * 0.05, s * 0.022, bark, 1, R(-s * 0.03, s * 0.03));
    taper(ctx, x - s * 0.012, gy, x + lean - s * 0.01, top - ch * 0.1, s * 0.018, s * 0.008, barkLit, 0.8);
    // roots flare and branches
    taper(ctx, x, gy - s * 0.02, x - s * 0.09, gy + s * 0.005, s * 0.02, s * 0.004, bark, 0.9);
    taper(ctx, x, gy - s * 0.02, x + s * 0.1, gy + s * 0.008, s * 0.02, s * 0.004, bark, 0.9);
    for (let b = 0; b < 4; b++) {
      const by = top - ch * R(0, 0.2);
      const side = b % 2 ? 1 : -1;
      taper(ctx, x + lean * 0.8, by, x + lean + side * s * R(0.18, 0.3), by - ch * R(0.15, 0.3), s * 0.016, s * 0.005, bark, 0.95, side * s * 0.03);
    }
    canopy(ctx, x + lean, top - ch * 0.42, s, ch, opt);
  }

  /* coconut palm: curved ringed trunk and a crown of drooping fronds */
  function palm(ctx, x, gy, h, opt = {}) {
    const haze = opt.haze ?? 0;
    const hz = (c) => mix(hex(c), hex("#dfe8ee"), haze);
    const lean = h * R(-0.18, 0.18);
    const tx = x + lean;
    const ty = gy - h;
    const cx = x + lean * 0.2;
    const cy = gy - h * 0.5;
    if (!opt.noShadow) softEllipse(ctx, x + h * 0.08, gy, h * 0.18, h * 0.025, hz("#5d7550"), 0.2);
    const N = 60;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const px = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx + t * t * tx;
      const py = (1 - t) * (1 - t) * gy + 2 * (1 - t) * t * cy + t * t * ty;
      const r = h * (0.032 - t * 0.012);
      ctx.fillStyle = rgba(hz("#8d7a63"), 1);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(hz("#b19d82"), 0.8);
      ctx.beginPath();
      ctx.arc(px - r * 0.35, py, r * 0.45, 0, TAU);
      ctx.fill();
      if (i % 3 === 0) {
        ctx.strokeStyle = rgba(hz("#6b5b49"), 0.6);
        ctx.lineWidth = Math.max(0.6, h * 0.004);
        ctx.beginPath();
        ctx.arc(px, py - r * 0.2, r, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }
    }
    const fronds = 15;
    const order = Array.from({ length: fronds }, (_, f) => f).sort((p, q) => (p % 2) - (q % 2));
    for (const f of order) {
      const ang = -Math.PI * 1.05 + (f / (fronds - 1)) * Math.PI * 1.1 + R(-0.1, 0.1);
      const L = h * R(0.3, 0.42);
      const up = Math.max(0, -Math.sin(ang));
      const droop = R(0.7, 1.15);
      const pts = [];
      for (let i = 0; i <= 22; i++) {
        const t = i / 22;
        pts.push([tx + Math.cos(ang) * L * t, ty + Math.sin(ang) * L * t * (0.55 + up * 0.2) + droop * L * t * t * 0.9]);
      }
      const back = f % 2 === 0;
      const base = back ? hz("#58824f") : hz("#76a265");
      const lit = hz("#c4dba0");
      for (let i = 2; i < pts.length; i++) {
        const t = i / (pts.length - 1);
        const [px, py] = pts[i];
        const [qx, qy] = pts[i - 1];
        const dx = px - qx;
        const dy = py - qy;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const l = L * R(0.2, 0.27) * Math.sin(Math.PI * Math.min(1, t * 1.1)) + L * 0.03;
        for (const side of [1, -1]) {
          // leaflets hang: point along the frond, then fall
          const ex = px + ux * l * 0.55 + -uy * l * 0.35 * side;
          const ey = py + uy * l * 0.55 + ux * l * 0.35 * side + l * 0.6;
          const col = vary(mix(base, lit, side === -1 && !back ? R(0.15, 0.4) : R(0, 0.12)), 0.03);
          taper(ctx, px, py, ex, ey, Math.max(0.6, h * 0.0045), 0.3, col, 0.95, side * l * 0.12);
        }
      }
      ctx.strokeStyle = rgba(hz("#6a8650"), 1);
      ctx.lineWidth = Math.max(0.8, h * 0.0055);
      ctx.lineCap = "round";
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
    }
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = rgba(hz(pick(["#7c8a4a", "#8d7a4c", "#6f7d45"])), 1);
      ctx.beginPath();
      ctx.arc(tx + R(-h * 0.03, h * 0.03), ty + R(h * 0.005, h * 0.035), h * 0.017, 0, TAU);
      ctx.fill();
    }
  }

  function bush(ctx, x, gy, w, opt = {}) {
    softEllipse(ctx, x + w * 0.1, gy, w * 0.6, w * 0.08, hex("#5d7550"), 0.18);
    canopy(ctx, x, gy - w * 0.22, w, w * 0.5, { ...opt, clumps: 5 + Math.floor(w / 40) });
  }

  function grassField(ctx, x0, x1, yAt, depth, density, cols, hMin, hMax, a = 0.9) {
    const n = Math.floor((x1 - x0) * density);
    for (let i = 0; i < n; i++) {
      const x = R(x0, x1);
      const y = yAt(x) + R(0, depth);
      const back = 1 - (y - yAt(x)) / Math.max(1, depth);
      const h = R(hMin, hMax) * (0.65 + 0.5 * (1 - back));
      blade(ctx, x, y, h, R(-h * 0.45, h * 0.45), Math.max(1, h * R(0.06, 0.12)), vary(ramp(cols, rnd() * 0.7 + (1 - back) * 0.3), 0.025), a);
    }
  }
  function flowers(ctx, x0, x1, yAt, depth, n, size) {
    const pal = ["#ffffff", "#f6e7a1", "#f1c6c9", "#e9d2f0", "#fff6d8"].map(hex);
    for (let i = 0; i < n; i++) {
      const x = R(x0, x1);
      const y = yAt(x) + R(0, depth) - R(size * 2, size * 7);
      const c = pick(pal);
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU;
        ctx.fillStyle = rgba(c, 0.95);
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * size * 0.7, y + Math.sin(a) * size * 0.7, size * 0.6, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = rgba(hex("#e2b54c"), 1);
      ctx.beginPath();
      ctx.arc(x, y, size * 0.45, 0, TAU);
      ctx.fill();
    }
  }

  /* ---------- sky ---------- */
  function paintSky() {
    seed = 101;
    const W = 1800;
    const H = 1650;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = "#e9f2f9";
    ctx.fillRect(0, 0, W, H);
    // broad brushed washes, deeper near the top
    const washes = ["#cfe1f0", "#d7e7f4", "#dfecf6", "#e4eff8", "#d3e3f1", "#f2f7fb"].map(hex);
    ctx.lineCap = "round";
    for (let i = 0; i < 260; i++) {
      const y = H * Math.pow(rnd(), 1.7) * 0.95;
      const x = R(-300, W);
      const len = R(300, 1100);
      const w = R(18, 70) * (1 - (y / H) * 0.4);
      ctx.filter = `blur(${R(5, 12).toFixed(1)}px)`;
      ctx.strokeStyle = rgba(pick(washes), R(0.12, 0.32) * (1 - (y / H) * 0.6));
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.3, y + R(-25, 25), x + len * 0.7, y + R(-25, 25), x + len, y + R(-20, 20));
      ctx.stroke();
    }
    ctx.filter = "none";
    // high cirrus, dry brush
    for (let i = 0; i < 14; i++) {
      const x = R(0, W);
      const y = R(20, 520);
      const len = R(160, 420);
      const pts = Array.from({ length: 14 }, (_, k) => [x + (k / 13) * len, y + Math.sin(k * 0.5 + i) * 8 - (k / 13) * R(10, 40)]);
      ctx.filter = "blur(1.2px)";
      bristle(ctx, pts, R(6, 14), hex("#ffffff"), R(0.25, 0.5), 9);
    }
    ctx.filter = "none";
    // the sun, between the headline and the hero image
    const sx = W * 0.47;
    const sy = 120;
    for (let i = 0; i < 6; i++) soft(ctx, sx, sy, 230 - i * 30, hex("#fff6dc"), 0.16);
    soft(ctx, sx, sy, 95, hex("#fbe7b4"), 0.75);
    ctx.fillStyle = rgba(hex("#f8dc9c"), 0.95);
    blob(ctx, sx, sy, 44, 44, 0.03, 60);
    ctx.fill();
    soft(ctx, sx - 10, sy - 10, 30, hex("#fff8e4"), 0.85);

    // cumulus, built puff by puff and lit from the sun
    function cumulus(cx, cy, w, h, density = 1) {
      const puffs = [];
      const n = Math.floor((40 + w / 6) * density);
      for (let i = 0; i < n; i++) {
        const u = R(-1, 1);
        const px = cx + (u * w) / 2;
        const top = cy - h * Math.sqrt(Math.max(0, 1 - u * u)) * R(0.65, 1);
        const py = R(top, cy - h * 0.05);
        const r = h * R(0.14, 0.32) * (1 - Math.abs(u) * 0.45);
        puffs.push({ x: px, y: py, r });
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - w, cy - h * 2, w * 2, h * 2 + h * 0.12);
      ctx.clip();
      for (const p of puffs) soft(ctx, p.x + p.r * 0.18, p.y + p.r * 0.32, p.r * 1.15, hex("#bccde0"), 0.45);
      for (const p of puffs) soft(ctx, p.x, p.y, p.r, hex("#e8eef6"), 0.6);
      for (const p of puffs) {
        const lit = Math.max(0, (cy - p.y) / h) * 0.6 + Math.max(0, (sx - p.x) / W) * 0.6;
        soft(ctx, p.x - p.r * 0.28, p.y - p.r * 0.32, p.r * 0.72, hex("#ffffff"), 0.55 + lit * 0.35);
      }
      // cauliflower edge
      for (let i = 0; i < n * 1.5; i++) {
        const u = R(-1, 1);
        const px = cx + (u * w) / 2;
        const top = cy - h * Math.sqrt(Math.max(0, 1 - u * u)) * R(0.75, 1);
        soft(ctx, px, top + R(0, h * 0.18), h * R(0.05, 0.1), hex("#ffffff"), R(0.5, 0.8));
      }
      // cool flat base
      for (let i = 0; i < w / 14; i++) softEllipse(ctx, cx + R(-w * 0.42, w * 0.42), cy + R(-h * 0.06, h * 0.04), R(30, 70), R(8, 14), hex("#c6d4e4"), 0.35);
      ctx.restore();
    }
    cumulus(250, 330, 420, 150);
    cumulus(560, 210, 260, 80, 0.8);
    cumulus(1080, 70, 300, 70, 0.8);
    cumulus(1700, 520, 360, 120);
    cumulus(1450, 1260, 500, 150);
    cumulus(220, 1340, 380, 120);
    cumulus(820, 1500, 300, 80, 0.8);

    // gulls, single brush marks
    const gull = (x, y, s) => {
      ctx.strokeStyle = rgba(hex("#6b7d93"), 0.7);
      ctx.lineWidth = s * 0.16;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - s, y);
      ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.55, x, y);
      ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.55, x + s, y - s * 0.05);
      ctx.stroke();
    };
    [[880, 230, 9], [915, 214, 7], [946, 236, 6], [1330, 1110, 7], [1360, 1098, 5]].forEach(([x, y, s]) => gull(x, y, s));

    paper(ctx, W, H, 0.8);
    fadeBottom(ctx, W, H, 360);
    return c;
  }

  /* ---------- hills, tea garden, tree line, meadow ---------- */
  function paintHills() {
    seed = 202;
    const W = 2560;
    const H = 820;
    const [c, ctx] = canvas(W, H);
    const ridge = (base, amp, jag, f) => {
      const n = noise1(5, f);
      const j = noise1(3, f * 6);
      return (x) => base + n(x) * amp + j(x) * jag;
    };
    const fillUnder = (yAt, col, a = 1) => {
      ctx.beginPath();
      ctx.moveTo(-10, H + 10);
      for (let x = -10; x <= W + 10; x += 4) ctx.lineTo(x, yAt(x));
      ctx.lineTo(W + 10, H + 10);
      ctx.closePath();
      ctx.fillStyle = rgba(col, a);
      ctx.fill();
    };
    const mist = (yAt, off, a) => {
      for (let x = -100; x < W + 100; x += 60) softEllipse(ctx, x + R(-30, 30), yAt(x) + off + R(-10, 10), R(120, 220), R(20, 40), hex("#f3f7fa"), a);
    };
    const shadeFacets = (yAt, col, depth, a) => {
      for (let x = 0; x < W; x += 3) {
        const slope = yAt(x + 6) - yAt(x - 6);
        if (slope > 0.8) {
          const y = yAt(x);
          softEllipse(ctx, x + R(-3, 3), y + R(depth * 0.15, depth * 0.45), R(5, 9), R(depth * 0.12, depth * 0.3), col, a * 0.5 * Math.min(1, slope / 6));
        }
      }
    };

    // far ranges: the Chattogram hills in haze
    const r1 = ridge(250, 80, 14, 0.0035);
    fillUnder(r1, hex("#d6e0ec"));
    shadeFacets(r1, hex("#c3cfdf"), 90, 0.35);
    mist(r1, 70, 0.35);
    const r2 = ridge(330, 60, 10, 0.005);
    fillUnder(r2, hex("#c2d3db"));
    shadeFacets(r2, hex("#aebfcb"), 80, 0.35);
    // distant forest texture on the second range
    for (let x = 0; x < W; x += 3) {
      const y = r2(x);
      for (let k = 0; k < 2; k++) {
        ctx.fillStyle = rgba(vary(ramp([hex("#adc2c4"), hex("#c9d8dc")], rnd()), 0.02), 0.6);
        ctx.beginPath();
        ctx.arc(x + R(-2, 2), y + R(1, 26), R(1.5, 3.5), 0, TAU);
        ctx.fill();
      }
    }
    mist(r2, 60, 0.3);

    // mid hills, forested, with a tea garden on one slope
    const r3 = ridge(450, 48, 6, 0.0045);
    fillUnder(r3, hex("#aac7a6"));
    for (let x = 0; x < W; x += 2.5) {
      const y = r3(x);
      for (let k = 0; k < 3; k++) {
        const dy = R(0, 60);
        const t = 0.25 + (1 - dy / 60) * 0.4 + R(-0.15, 0.15);
        ctx.fillStyle = rgba(vary(ramp(LEAF.map((q) => mix(q, hex("#dfe8ee"), 0.45)), t), 0.02), 0.75);
        ctx.beginPath();
        ctx.arc(x + R(-2, 2), y + dy * Math.pow(rnd(), 1.5), R(1.8, 4.2), 0, TAU);
        ctx.fill();
      }
    }
    // tea rows following the contour
    const tea0 = 1450;
    const tea1 = 2250;
    for (let row = 0; row < 16; row++) {
      for (let x = tea0; x < tea1; x += 5) {
        const edge = Math.min(x - tea0, tea1 - x) / 120;
        if (rnd() > Math.min(1, edge)) continue;
        const y = r3(x) + 46 + row * 11 + Math.sin(x * 0.006 + row * 0.4) * 6;
        ctx.fillStyle = rgba(vary(mix(hex("#6f9a62"), hex("#dfe8ee"), 0.3), 0.025), 0.85);
        ctx.beginPath();
        ctx.ellipse(x, y, 4.2, 3.2, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = rgba(mix(hex("#b9d396"), hex("#dfe8ee"), 0.2), 0.7);
        ctx.beginPath();
        ctx.ellipse(x - 1.2, y - 1.4, 2.2, 1.5, 0, 0, TAU);
        ctx.fill();
      }
    }
    mist(r3, 75, 0.18);

    // near rise with the tree line
    const r4 = ridge(560, 22, 3, 0.003);
    fillUnder(r4, hex("#c3dbb3"));
    grassField(ctx, 0, W, r4, 30, 1.4, [hex("#9fc08c"), hex("#b9d39f"), hex("#d0e3bc")], 6, 14, 0.8);
    const line = [];
    for (let x = 30; x < W; x += R(55, 140)) line.push(x);
    line.forEach((x, i) => {
      const gy = r4(x) + R(4, 14);
      const kind = rnd();
      if (kind < 0.22) palm(ctx, x, gy, R(110, 170), { haze: 0.2 });
      else if (kind < 0.4) bush(ctx, x, gy, R(50, 90), { haze: 0.2 });
      else tree(ctx, x, gy, R(60, 120), { haze: 0.2 });
      if (i % 3 === 0) bush(ctx, x + R(20, 40), gy + 4, R(30, 50), { haze: 0.15 });
    });

    // the meadow in front, the band colour
    const r5 = ridge(650, 12, 3, 0.004);
    fillUnder(r5, hex("#d7e8c8"));
    grassField(ctx, 0, W, r5, 40, 3.2, [hex("#8db27a"), hex("#a8c78f"), hex("#c2dba9"), hex("#d9e9c6")], 10, 26);
    flowers(ctx, 0, W, r5, 40, 160, 2.6);
    const r6 = ridge(720, 8, 2, 0.006);
    fillUnder(r6, hex("#e3eed8"));
    grassField(ctx, 0, W, r6, 20, 0.9, [hex("#b6d09f"), hex("#cde0b8")], 6, 14, 0.7);

    paper(ctx, W, H, 0.7);
    fadeBottom(ctx, W, H, 70);
    return c;
  }

  /* ---------- tileable meadow ---------- */
  function paintMeadow() {
    seed = 303;
    const W = 1200;
    const H = 1200;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = "#e3eed8";
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const x = R(0, W);
      const y = R(0, H);
      const col = pick(["#dbe9ce", "#e9f2e0", "#d6e6c8"].map(hex));
      wrap(W, H, x, y, 200, (px, py) => softEllipse(ctx, px, py, R(90, 200), R(30, 60), col, 0.35));
    }
    for (let i = 0; i < 260; i++) {
      const x = R(0, W);
      const y = R(0, H);
      const n = Math.floor(R(4, 11));
      wrap(W, H, x, y, 40, (px, py) => {
        for (let k = 0; k < n; k++) {
          const h = R(7, 18);
          blade(ctx, px + R(-6, 6), py, h, R(-h * 0.5, h * 0.5), Math.max(1, h * 0.09), vary(ramp([hex("#a9c793"), hex("#c6dcb0"), hex("#d3e5c1")], rnd()), 0.02), 0.55);
        }
      });
    }
    const pal = ["#ffffff", "#f3e3a0", "#efcdd0"].map(hex);
    for (let i = 0; i < 70; i++) {
      const x = R(0, W);
      const y = R(0, H);
      const col = pick(pal);
      wrap(W, H, x, y, 10, (px, py) => {
        ctx.fillStyle = rgba(col, 0.7);
        ctx.beginPath();
        ctx.arc(px, py, R(1.5, 2.6), 0, TAU);
        ctx.fill();
      });
    }
    paper(ctx, W, H, 0.6);
    return c;
  }

  /* ---------- tree clusters for the page edges ---------- */
  function paintTrees(side) {
    seed = side === "l" ? 404 : 505;
    const W = 1000;
    const H = 940;
    const [c, ctx] = canvas(W, H);
    const gy = 880;
    // ground: grass mound
    ctx.fillStyle = rgba(hex("#d2e5c0"), 0.9);
    blob(ctx, W / 2, gy + 20, W * 0.48, 60, 0.12, 50);
    ctx.fill();
    if (side === "l") {
      palm(ctx, 300, gy, 600);
      tree(ctx, 610, gy + 6, 420);
      bush(ctx, 820, gy + 14, 220);
      bush(ctx, 160, gy + 18, 180);
    } else {
      tree(ctx, 380, gy, 520);
      palm(ctx, 720, gy + 4, 560);
      bush(ctx, 180, gy + 16, 200);
      bush(ctx, 560, gy + 22, 160);
    }
    grassField(ctx, 40, W - 40, () => gy - 4, 40, 2.4, [hex("#86ad73"), hex("#a3c48c"), hex("#c3dbab")], 14, 40);
    flowers(ctx, 60, W - 60, () => gy, 30, 26, 4);
    paper(ctx, W, H, 0.6);
    return c;
  }

  /* ---------- grass fringe, topsoil and roots ---------- */
  function paintSoilEdge() {
    seed = 606;
    const W = 2560;
    const H = 560;
    const [c, ctx] = canvas(W, H);
    const n1 = noise1(4, 0.004);
    const top = (x) => 120 + n1(x) * 16;
    const soilTop = (x) => 230 + noise1(4, 0.006)(x) * 6;
    const n2 = noise1(4, 0.005);
    const sub = (x) => 300 + n2(x) * 14;
    // meadow strip
    ctx.beginPath();
    ctx.moveTo(-10, H);
    for (let x = -10; x <= W + 10; x += 4) ctx.lineTo(x, top(x));
    ctx.lineTo(W + 10, H);
    ctx.fillStyle = rgba(hex("#d4e6c1"));
    ctx.fill();
    // topsoil and its crumbly lower edge
    ctx.beginPath();
    ctx.moveTo(-10, H);
    for (let x = -10; x <= W + 10; x += 4) ctx.lineTo(x, 236 + n2(x * 1.3) * 5);
    ctx.lineTo(W + 10, H);
    ctx.fillStyle = rgba(hex("#cdb18f"));
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-10, H);
    for (let x = -10; x <= W + 10; x += 4) ctx.lineTo(x, sub(x));
    ctx.lineTo(W + 10, H);
    ctx.fillStyle = rgba(hex("#efe3d1"));
    ctx.fill();
    for (let x = 0; x < W; x += 5) {
      const y = sub(x);
      ctx.fillStyle = rgba(vary(hex("#dcc6a6"), 0.03), 0.8);
      blob(ctx, x, y + R(-6, 10), R(4, 10), R(3, 7), 0.3, 12);
      ctx.fill();
    }
    // humus speckle in the topsoil
    for (let i = 0; i < 9000; i++) {
      const x = R(0, W);
      const y = R(soilTop(x), sub(x));
      ctx.fillStyle = rgba(vary(pick(["#a98c69", "#b89c78", "#d8c19f", "#8f7556"].map(hex)), 0.03), R(0.4, 0.9));
      ctx.beginPath();
      ctx.arc(x, y, R(0.6, 2.2), 0, TAU);
      ctx.fill();
    }
    // stones in the topsoil
    for (let i = 0; i < 70; i++) {
      const x = R(0, W);
      const y = R(soilTop(x) + 10, sub(x) + 30);
      const r = R(4, 13);
      const col = vary(pick(["#cbb597", "#d9c6aa", "#bfa888"].map(hex)), 0.03);
      ctx.fillStyle = rgba(mix(col, [90, 70, 50], 0.25), 0.6);
      blob(ctx, x + r * 0.15, y + r * 0.2, r, r * 0.65, 0.15, 18);
      ctx.fill();
      ctx.fillStyle = rgba(col);
      blob(ctx, x, y, r, r * 0.65, 0.15, 18);
      ctx.fill();
      soft(ctx, x - r * 0.3, y - r * 0.25, r * 0.5, hex("#f6ecdc"), 0.7);
    }
    // roots: branching, tapering
    const root = (x, y, ang, len, w, depth) => {
      if (depth > 5 || len < 8) return;
      const x2 = x + Math.cos(ang) * len;
      const y2 = y + Math.sin(ang) * len;
      taper(ctx, x, y, x2, y2, w, w * 0.6, hex("#b39672"), 0.75, R(-len * 0.15, len * 0.15));
      const kids = depth < 2 ? 2 : rnd() < 0.7 ? 2 : 1;
      for (let k = 0; k < kids; k++) root(x2, y2, ang + R(-0.6, 0.6), len * R(0.55, 0.8), w * 0.62, depth + 1);
    };
    for (let i = 0; i < 18; i++) {
      const x = R(40, W - 40);
      root(x, soilTop(x) - 4, Math.PI / 2 + R(-0.35, 0.35), R(50, 90), R(2.2, 3.6), 0);
    }
    // grass: thousands of single blades, taller at the back
    grassField(ctx, -10, W + 10, top, 110, 4.2, [hex("#7fa86d"), hex("#96bb80"), hex("#b2cf98"), hex("#cde2b5")], 14, 44);
    // clover and flowers in the turf
    for (let i = 0; i < 160; i++) {
      const x = R(0, W);
      const y = R(top(x) + 40, soilTop(x) - 4);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * TAU + R(-0.2, 0.2);
        ctx.fillStyle = rgba(vary(hex("#86ae74"), 0.03), 0.9);
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 3, y + Math.sin(a) * 2.2, 3.2, 2.4, a, 0, TAU);
        ctx.fill();
      }
    }
    flowers(ctx, 0, W, top, 100, 120, 2.4);
    paper(ctx, W, H, 0.7);
    fadeBottom(ctx, W, H, 120);
    return c;
  }

  /* ---------- tileable soil ---------- */
  function paintSoil() {
    seed = 707;
    const W = 1200;
    const H = 1200;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = "#efe3d1";
    ctx.fillRect(0, 0, W, H);
    const tones = ["#e8d7bf", "#e3cfb3", "#ecdcc6", "#e6d2b6", "#f3e9da"].map(hex);
    ctx.lineCap = "round";
    for (let b = 0; b < 6; b++) {
      const y0 = (b / 6) * H + R(-20, 20);
      const nz = noiseP(W, 2);
      const amp = R(5, 12);
      const col = pick(tones);
      const lw = R(50, 110);
      for (let pass = 0; pass < 3; pass++) {
        ctx.filter = `blur(${R(7, 12).toFixed(1)}px)`;
        ctx.strokeStyle = rgba(vary(col, 0.015), R(0.18, 0.32));
        ctx.lineWidth = lw * R(0.6, 1);
        for (const dy of [0, -H, H]) {
          ctx.beginPath();
          for (let x = -20; x <= W + 20; x += 8) {
            const y = y0 + dy + nz(x) * amp + pass * R(-6, 6);
            x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      // a fine darker seam between layers
      ctx.filter = "blur(0.8px)";
      ctx.strokeStyle = rgba(hex("#dbc6a6"), 0.22);
      ctx.lineWidth = R(1, 2);
      for (const dy of [0, -H, H]) {
        ctx.beginPath();
        for (let x = -20; x <= W + 20; x += 8) {
          const y = y0 + dy + lw * 0.55 + nz(x) * amp;
          x === -20 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    ctx.filter = "none";
    for (let i = 0; i < 12000; i++) {
      const x = R(0, W);
      const y = R(0, H);
      ctx.fillStyle = rgba(vary(pick(["#d9c4a4", "#cdb594", "#f6eee2", "#c2a986"].map(hex)), 0.02), R(0.3, 0.7));
      ctx.beginPath();
      ctx.arc(x, y, R(0.5, 1.8), 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 26; i++) {
      const x = R(0, W);
      const y = R(0, H);
      const r = R(4, 15) * (rnd() < 0.2 ? 1.6 : 1);
      const rot = R(0, TAU);
      const col = vary(pick(["#d8c3a5", "#cbb497", "#e0cfb6", "#c9b9a6"].map(hex)), 0.025);
      wrap(W, H, x, y, 30, (px, py) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        ctx.fillStyle = rgba(mix(col, [110, 85, 60], 0.3), 0.45);
        blob(ctx, r * 0.15, r * 0.22, r, r * 0.62, 0.12, 20);
        ctx.fill();
        ctx.fillStyle = rgba(col);
        blob(ctx, 0, 0, r, r * 0.62, 0.12, 20);
        ctx.fill();
        ctx.restore();
        soft(ctx, px - r * 0.3, py - r * 0.25, r * 0.55, hex("#f8f0e4"), 0.65);
      });
    }
    paper(ctx, W, H, 0.6);
    return c;
  }

  /* ---------- beach, foam, shallows, ship ---------- */
  function paintSeaEdge() {
    seed = 808;
    const W = 2560;
    const H = 700;
    const [c, ctx] = canvas(W, H);
    const fill = (yAt, col, a = 1) => {
      ctx.beginPath();
      ctx.moveTo(-10, H + 10);
      for (let x = -10; x <= W + 10; x += 4) ctx.lineTo(x, yAt(x));
      ctx.lineTo(W + 10, H + 10);
      ctx.closePath();
      ctx.fillStyle = rgba(col, a);
      ctx.fill();
    };
    const sandTop = ((n) => (x) => 70 + n(x) * 18)(noise1(4, 0.003));
    const wetTop = ((n) => (x) => 230 + n(x) * 14)(noise1(4, 0.004));
    const edge = ((n, m) => (x) => 290 + n(x) * 16 + m(x) * 5)(noise1(4, 0.0035), noise1(3, 0.02));
    fill(sandTop, hex("#efdfc3"));
    // sand grains
    for (let i = 0; i < 70000; i++) {
      const x = R(0, W);
      const y = R(sandTop(x), 330);
      ctx.fillStyle = rgba(pick(["#e1cba5", "#f7eedc", "#d6be97", "#e9d6b5", "#b9a07c"].map(hex)), R(0.35, 0.8));
      ctx.fillRect(x, y, R(1, 2.2), R(1, 2.2));
    }
    // wind ripples
    for (let i = 0; i < 90; i++) {
      const x = R(0, W);
      const y = R(sandTop(x) + 20, 220);
      const len = R(60, 180);
      ctx.strokeStyle = rgba(hex("#dcc5a0"), 0.45);
      ctx.lineWidth = R(1, 2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + len * 0.3, y - 4, x + len * 0.7, y + 4, x + len, y);
      ctx.stroke();
    }
    // shells, pebbles and a starfish
    const shell = (x, y, s, col) => {
      for (let k = 0; k < 9; k++) {
        const a = Math.PI + (k / 8) * Math.PI;
        taper(ctx, x, y, x + Math.cos(a) * s, y + Math.sin(a) * s, s * 0.14, s * 0.2, vary(col, 0.03), 0.95);
      }
      soft(ctx, x - s * 0.2, y - s * 0.5, s * 0.4, hex("#ffffff"), 0.6);
    };
    for (let i = 0; i < 26; i++) shell(R(0, W), R(150, 280), R(5, 9), pick(["#f4e2d6", "#ead2c4", "#f6efe6", "#e7cdb6"].map(hex)));
    const star = (x, y, s) => {
      ctx.fillStyle = rgba(hex("#e2a07c"));
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * TAU - Math.PI / 2;
        const r = k % 2 ? s * 0.4 : s;
        k ? ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      for (let k = 0; k < 30; k++) {
        ctx.fillStyle = rgba(hex("#f4c9ac"), 0.9);
        ctx.beginPath();
        ctx.arc(x + R(-s * 0.5, s * 0.5), y + R(-s * 0.5, s * 0.5), 1, 0, TAU);
        ctx.fill();
      }
    };
    star(420, 200, 16);
    star(1980, 180, 13);
    // wet sand with sky reflections
    fill(wetTop, hex("#e2ceab"), 0.85);
    for (let i = 0; i < 160; i++) {
      const x = R(0, W);
      const y = R(wetTop(x) + 6, edge(x) - 2);
      ctx.filter = "blur(1.5px)";
      ctx.strokeStyle = rgba(hex("#f6efe2"), R(0.3, 0.6));
      ctx.lineWidth = R(1.5, 4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + R(30, 120), y + R(-1, 1));
      ctx.stroke();
    }
    ctx.filter = "none";
    // shallows, translucent over the sand
    fill(edge, hex("#cfe8e2"), 0.82);
    for (let i = 0; i < 70; i++) {
      const x = R(0, W);
      const y = R(edge(x) + 8, 370);
      ctx.strokeStyle = rgba(hex("#e6f3ef"), 0.6);
      ctx.lineWidth = R(1, 2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + 20, y - 3, x + 40, y + 3, x + R(50, 110), y);
      ctx.stroke();
    }
    const mid = ((n) => (x) => 370 + n(x) * 10)(noise1(4, 0.004));
    fill(mid, hex("#c5dfe7"), 0.9);
    const outer = ((n) => (x) => 455 + n(x) * 8)(noise1(4, 0.004));
    fill(outer, hex("#d3e7ef"));
    // foam lace at the water's edge
    const lace = (yAt, width, density) => {
      for (let x = -10; x < W + 10; x += 1.4) {
        const y = yAt(x);
        for (let k = 0; k < density; k++) {
          const dy = R(-width * 0.3, width) * Math.pow(rnd(), 1.4);
          ctx.fillStyle = rgba(hex("#ffffff"), R(0.55, 0.95));
          ctx.beginPath();
          ctx.arc(x + R(-1, 1), y + dy, R(0.8, 2.4), 0, TAU);
          ctx.fill();
        }
      }
      for (let i = 0; i < W / 8; i++) {
        const x = R(0, W);
        const y = yAt(x) + R(4, width);
        ctx.strokeStyle = rgba(hex("#ffffff"), 0.7);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(x, y, R(3, 9), R(1.5, 3.5), 0, 0, TAU);
        ctx.stroke();
      }
    };
    lace(edge, 18, 3);
    lace(mid, 10, 2);
    // wave crests in the open water
    for (let i = 0; i < 260; i++) {
      const x = R(-50, W);
      const y = R(outer(x) + 10, H - 40);
      const len = R(30, 120);
      ctx.strokeStyle = rgba(hex("#bcd8e4"), 0.55);
      ctx.lineWidth = R(2, 4);
      ctx.beginPath();
      ctx.moveTo(x, y + 3);
      ctx.quadraticCurveTo(x + len / 2, y - 3, x + len, y + 3);
      ctx.stroke();
      ctx.strokeStyle = rgba(hex("#f4fafc"), 0.75);
      ctx.lineWidth = R(1.2, 2.5);
      ctx.beginPath();
      ctx.moveTo(x + 4, y);
      ctx.quadraticCurveTo(x + len / 2, y - 6, x + len - 4, y);
      ctx.stroke();
    }
    // a container ship heading out
    const ship = (x, y, s) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      // reflection
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = "#7a93a8";
      ctx.fillRect(-10, 30, 300, 14);
      ctx.globalAlpha = 1;
      const cols = ["#d48f7d", "#8fbdc6", "#e2c084", "#a59fd2", "#c9d3dc", "#8fb79a"].map(hex);
      for (let row = 0; row < 3; row++)
        for (let k = 0; k < 9; k++) {
          if (row === 2 && (k < 2 || k > 6)) continue;
          const col = vary(pick(cols), 0.02);
          const cx = 34 + k * 22;
          const cy = -16 - row * 13;
          ctx.fillStyle = rgba(col);
          ctx.fillRect(cx, cy, 21, 12);
          ctx.fillStyle = rgba(mix(col, [40, 40, 60], 0.25), 0.8);
          for (let r = 3; r < 20; r += 3.5) ctx.fillRect(cx + r, cy + 2, 1, 8);
          ctx.fillStyle = rgba([255, 255, 255], 0.35);
          ctx.fillRect(cx, cy, 21, 2);
        }
      // bridge
      ctx.fillStyle = "#f1f4f7";
      ctx.fillRect(238, -46, 26, 46);
      ctx.fillStyle = "#9fb1c2";
      for (let r = 0; r < 4; r++) ctx.fillRect(241, -42 + r * 9, 20, 3);
      ctx.fillStyle = "#c45a5a";
      ctx.fillRect(248, -56, 8, 10);
      // hull
      ctx.fillStyle = "#6f879c";
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(290, -2);
      ctx.lineTo(276, 28);
      ctx.lineTo(18, 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#a5534f";
      ctx.fillRect(14, 20, 266, 8);
      ctx.fillStyle = "rgba(255,255,255,.35)";
      ctx.fillRect(4, 0, 284, 2);
      ctx.restore();
      // wake
      for (let k = 0; k < 6; k++) bristle(ctx, [[x + 290 * s, y + 26 * s], [x + (340 + k * 30) * s, y + (24 + k * 3) * s], [x + (420 + k * 40) * s, y + (26 + k * 5) * s]], 4, hex("#ffffff"), 0.5, 4);
    };
    ship(1950, 560, 0.95);
    // gulls over the water
    [[1700, 470, 8], [1730, 455, 6], [600, 500, 7]].forEach(([x, y, s]) => {
      ctx.strokeStyle = rgba(hex("#6b7d93"), 0.65);
      ctx.lineWidth = s * 0.16;
      ctx.beginPath();
      ctx.moveTo(x - s, y);
      ctx.quadraticCurveTo(x - s * 0.5, y - s * 0.55, x, y);
      ctx.quadraticCurveTo(x + s * 0.5, y - s * 0.55, x + s, y);
      ctx.stroke();
    });
    paper(ctx, W, H, 0.6);
    fadeBottom(ctx, W, H, 90);
    return c;
  }

  /* ---------- tileable sea ---------- */
  function paintSea() {
    seed = 909;
    const W = 1200;
    const H = 1200;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = "#d3e7ef";
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 70; i++) {
      const x = R(0, W);
      const y = R(0, H);
      const col = pick(["#cbe1ea", "#dcedf3", "#c6dde8"].map(hex));
      wrap(W, H, x, y, 220, (px, py) => softEllipse(ctx, px, py, R(120, 240), R(25, 50), col, 0.4));
    }
    ctx.filter = "blur(0.7px)";
    for (let i = 0; i < 240; i++) {
      const x = R(0, W);
      const y = R(0, H);
      const len = R(40, 170);
      const shade = rgba(hex("#bed8e4"), R(0.2, 0.38));
      const light = rgba(hex("#f1f8fb"), R(0.4, 0.7));
      wrap(W, H, x, y, 130, (px, py) => {
        ctx.strokeStyle = shade;
        ctx.lineWidth = R(1.2, 2.6);
        ctx.beginPath();
        ctx.moveTo(px, py + 3);
        ctx.quadraticCurveTo(px + len / 2, py - 2, px + len, py + 3);
        ctx.stroke();
        ctx.strokeStyle = light;
        ctx.lineWidth = R(1, 2.2);
        ctx.beginPath();
        ctx.moveTo(px + 3, py);
        ctx.quadraticCurveTo(px + len / 2, py - 5, px + len - 3, py);
        ctx.stroke();
      });
    }
    ctx.filter = "none";
    // a school of small fish, faint
    for (let s = 0; s < 3; s++) {
      const x0 = R(0, W);
      const y0 = R(0, H);
      for (let k = 0; k < 9; k++) {
        const x = x0 + R(-60, 60);
        const y = y0 + R(-30, 30);
        wrap(W, H, x, y, 20, (px, py) => {
          ctx.fillStyle = rgba(hex("#8fb3c4"), 0.28);
          ctx.beginPath();
          ctx.ellipse(px, py, 7, 2.6, 0, 0, TAU);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(px + 6, py);
          ctx.lineTo(px + 11, py - 3);
          ctx.lineTo(px + 11, py + 3);
          ctx.fill();
        });
      }
    }
    paper(ctx, W, H, 0.5);
    return c;
  }

  window.paintAll = () => ({
    sky: paintSky(),
    hills: paintHills(),
    meadow: paintMeadow(),
    "trees-l": paintTrees("l"),
    "trees-r": paintTrees("r"),
    "soil-edge": paintSoilEdge(),
    soil: paintSoil(),
    "sea-edge": paintSeaEdge(),
    sea: paintSea(),
  });
})();
