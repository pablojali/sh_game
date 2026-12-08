// Low-poly people: faceless, faceted, saturated winter clothes.
// Every part is a polygon split into a fan of triangles; each triangle is
// shaded by which way it faces (light from the top left), so flat SVG reads
// as a chunky 3D model. Exposes window.LP.person(opts) → SVG string with the
// feet at (0,0), about 205 units tall.
(function () {
  const LIGHT = [-0.55, -0.83];
  const shade = (hex, k) => {
    const n = parseInt(hex.slice(1), 16);
    return '#' + [n >> 16, (n >> 8) & 255, n & 255]
      .map((v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0')).join('');
  };
  const rnd = (i) => { const x = Math.sin(i * 12.9898 + 7.1) * 43758.5453; return x - Math.floor(x); };
  const tri = (a, b, c, col) =>
    `<polygon points="${a[0].toFixed(1)},${a[1].toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)} ${c[0].toFixed(1)},${c[1].toFixed(1)}" fill="${col}" stroke="${col}" stroke-width=".7" stroke-linejoin="round"/>`;

  // Fan of triangles from a point pulled slightly toward the light: a gem.
  let seed = 1;
  function facet(pts, col, pull = 0.18) {
    let cx = 0, cy = 0;
    pts.forEach(([x, y]) => { cx += x; cy += y; });
    cx /= pts.length; cy /= pts.length;
    const span = Math.max(...pts.map(([x]) => x)) - Math.min(...pts.map(([x]) => x));
    const c = [cx + LIGHT[0] * span * pull, cy + LIGHT[1] * span * pull * 0.6];
    let s = '';
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const mx = (a[0] + b[0]) / 2 - c[0], my = (a[1] + b[1]) / 2 - c[1];
      const len = Math.hypot(mx, my) || 1;
      const d = (mx * LIGHT[0] + my * LIGHT[1]) / len;
      s += tri(c, a, b, shade(col, 1 + 0.2 * d + (rnd(seed++) - 0.5) * 0.08));
    }
    return s;
  }

  // A limb between two joints, tapering from w1 to w2, with a mid bulge.
  function limb(p, q, w1, w2, col) {
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len, wm = (w1 + w2) / 2 * 1.08;
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    return facet([
      [p[0] + nx * w1, p[1] + ny * w1], [m[0] + nx * wm, m[1] + ny * wm], [q[0] + nx * w2, q[1] + ny * w2],
      [q[0] - nx * w2, q[1] - ny * w2], [m[0] - nx * wm, m[1] - ny * wm], [p[0] - nx * w1, p[1] - ny * w1],
    ], col, 0.05);
  }

  const POSES = {
    stand: { hip: [[-11, -96], [11, -96]], knee: [[-13, -54], [13, -54]], ankle: [[-13, -15], [13, -15]],
      sh: [[-26, -147], [26, -147]], el: [[-36, -114], [36, -114]], wr: [[-41, -84], [41, -84]] },
    apose: { hip: [[-11, -96], [11, -96]], knee: [[-14, -54], [14, -54]], ankle: [[-15, -15], [15, -15]],
      sh: [[-26, -147], [26, -147]], el: [[-52, -126], [52, -126]], wr: [[-74, -106], [74, -106]] },
    walk: { hip: [[-10, -96], [10, -96]], knee: [[-24, -56], [12, -52]], ankle: [[-34, -18], [6, -15]],
      sh: [[-26, -147], [26, -147]], el: [[-22, -114], [38, -116]], wr: [[-10, -86], [50, -90]] },
    reach: { hip: [[-11, -96], [11, -96]], knee: [[-13, -54], [13, -54]], ankle: [[-13, -15], [13, -15]],
      sh: [[-26, -147], [26, -147]], el: [[-36, -114], [52, -136]], wr: [[-41, -84], [80, -128]] },
    carry: { hip: [[-11, -96], [11, -96]], knee: [[-13, -54], [13, -54]], ankle: [[-13, -15], [13, -15]],
      sh: [[-26, -147], [26, -147]], el: [[-32, -114], [32, -114]], wr: [[-20, -98], [20, -98]] },
    sit: { hip: [[-11, -70], [11, -70]], knee: [[-15, -70], [15, -70]], ankle: [[-15, -26], [15, -26]],
      sh: [[-26, -122], [26, -122]], el: [[-36, -90], [36, -90]], wr: [[-26, -72], [26, -72]] },
  };

  function hat(type, col, col2) {
    switch (type) {
      case 'beanie':
        return facet([[-16, -178], [-16, -191], [-9, -201], [0, -204], [9, -201], [16, -191], [16, -178]], col) +
          facet([[-17, -177], [17, -177], [17, -185], [-17, -185]], shade(col, 0.88), 0.05) +
          (col2 ? facet([[-5, -204], [0, -210], [5, -204], [0, -199]], col2) : '');
      case 'earflap':
        return facet([[-16, -176], [-17, -191], [-9, -202], [0, -205], [9, -202], [17, -191], [16, -176]], col) +
          facet([[-17, -184], [-12, -184], [-12, -166], [-16, -164]], col2 ?? col, 0.05) +
          facet([[17, -184], [12, -184], [12, -166], [16, -164]], col2 ?? col, 0.05) +
          facet([[-17, -177], [17, -177], [17, -184], [-17, -184]], col2 ?? shade(col, 0.85), 0.05);
      case 'cap':
        return facet([[-16, -182], [-14, -196], [0, -202], [14, -196], [16, -182]], col) +
          facet([[-16, -182], [16, -182], [26, -178], [-4, -178]], shade(col, 0.8), 0.05);
      case 'bun':
        return facet([[-15, -176], [-16, -190], [-8, -199], [0, -201], [9, -198], [16, -189], [15, -176], [10, -186], [-10, -186]], col) +
          facet([[6, -199], [10, -210], [18, -211], [21, -202], [15, -196]], col);
      case 'hair':
        return facet([[-15, -178], [-16, -192], [-7, -201], [5, -201], [15, -193], [15, -180], [8, -188], [-8, -188]], col);
      default: return '';
    }
  }

  function person(o = {}) {
    const p = POSES[o.pose ?? 'stand'];
    const j = o.jacket ?? '#f07f1d', sl = o.sleeve ?? j, pants = o.pants ?? '#2e4fd6';
    const skin = o.skin ?? '#d9a27c', glove = o.glove ?? '#9aa0a8', boot = o.boot ?? '#3b3f47', sole = o.sole ?? '#f2c21b';
    const coat = o.coat; // long coat to the knees
    const sit = o.pose === 'sit';
    seed = (o.seed ?? 3) * 31;
    let s = '';
    const back = o.hood ? facet([[-20, -158], [-22, -186], [-13, -205], [0, -209], [13, -205], [22, -186], [20, -158]], o.hood) : '';
    s += back;
    // Legs and boots.
    for (const i of [0, 1]) {
      s += limb(p.hip[i], p.knee[i], 10, 8.5, pants) + limb(p.knee[i], p.ankle[i], 8.5, 7.5, pants);
      const [ax, ay] = p.ankle[i], dir = i ? 1 : -1;
      s += facet([[ax - 9, ay - 6], [ax + 9, ay - 6], [ax + 10 + dir * 3, ay + 9], [ax - 10 + dir * 3, ay + 9]], boot, 0.1);
      s += facet([[ax - 11 + dir * 3, ay + 9], [ax + 11 + dir * 3, ay + 9], [ax + 11 + dir * 3, ay + 15], [ax - 11 + dir * 3, ay + 15]], sole, 0.05);
    }
    const t = sit ? 26 : 0; // the torso drops when sitting
    // Torso (jacket), optional long coat.
    const hem = coat ? -56 : -86;
    s += facet([[-27, -153 + t], [-14, -156 + t], [14, -156 + t], [27, -153 + t], [25, -122 + t], [24, hem + (sit ? 16 : 0)],
      [0, hem + 3 + (sit ? 16 : 0)], [-24, hem + (sit ? 16 : 0)], [-25, -122 + t]], j, 0.12);
    if (o.zip) s += `<path d="M1 ${-152 + t} L1 ${hem + 2 + (sit ? 16 : 0)}" stroke="${o.zip}" stroke-width="2.2"/>`;
    if (o.panel) s += facet([[-25, -126 + t], [25, -126 + t], [24, -112 + t], [-24, -112 + t]], o.panel, 0.04);
    // Collar.
    s += facet([[-14, -152 + t], [-10, -163 + t], [10, -163 + t], [14, -152 + t], [0, -146 + t]], o.collar ?? shade(j, 0.8), 0.1);
    // Arms and mittens.
    const sh = p.sh.map(([x, y]) => [x, y]);
    for (const i of [0, 1]) {
      s += limb(sh[i], p.el[i], 9, 8, sl) + limb(p.el[i], p.wr[i], 8, 7, sl);
      const [wx, wy] = p.wr[i];
      s += facet([[wx - 7, wy - 2], [wx + 7, wy - 2], [wx + 8, wy + 8], [wx + 3, wy + 13], [wx - 4, wy + 13], [wx - 8, wy + 7]], glove, 0.15);
    }
    if (o.box) s += facet([[-24, -112 + t], [24, -112 + t], [26, -82 + t], [-26, -82 + t]], o.box, 0.2);
    // Neck and head (faceless, a nose ridge only).
    const hy = t;
    s += `<g transform="translate(0 ${hy})">`;
    s += facet([[-6, -164], [6, -164], [6, -156], [-6, -156]], shade(skin, 0.8), 0.05);
    s += facet([[-12, -192], [12, -192], [15, -178], [11, -165], [0, -159], [-11, -165], [-15, -178]], skin, 0.22);
    s += tri([2, -181], [5, -172], [1, -171], shade(skin, 0.82));
    if (o.hood) s += facet([[-16, -186], [-11, -198], [0, -201], [11, -198], [16, -186], [8, -190], [-8, -190]], shade(o.hood, 1.05), 0.05) +
      facet([[16, -186], [20, -186], [18, -160], [13, -164]], shade(o.hood, 0.75), 0.05) + facet([[-16, -186], [-20, -186], [-18, -160], [-13, -164]], shade(o.hood, 0.95), 0.05);
    s += hat(o.hat, o.hatColor ?? '#3b3f47', o.hat2);
    if (o.headset) s += `<path d="M-18 -180 Q0 -214 18 -180" stroke="#22252a" stroke-width="4" fill="none"/>` +
      facet([[-21, -186], [-14, -186], [-14, -168], [-21, -168]], '#2b2e33', 0.05) + facet([[14, -186], [21, -186], [21, -168], [14, -168]], '#2b2e33', 0.05) +
      `<path d="M-17 -170 Q-14 -158 -4 -160" stroke="#22252a" stroke-width="2" fill="none"/>`;
    s += `</g>`;
    return s;
  }

  window.LP = { person, facet, shade };
})();
