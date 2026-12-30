import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3,
  DoubleSide, Group, LinearMipmapLinearFilter, Mesh, PlaneGeometry, RepeatWrapping,
  ShaderMaterial, Vector3,
} from 'three';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = t => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

// Shared first-stroke & steady rowing period (seconds) so hull surge & oar phase stay 100% locked!
export const STROKE_PERIOD = 3.6;

function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

// Fine, calm weathered dark-cedar / walnut wood texture (256x256 for fast startup < 3ms).
let cachedWood;
export function createWoodTexture() {
  if (cachedWood) return cachedWood;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const d = img.data;
  const rng = makeRng(44921);
  const nLen = 256;
  const noise = new Float32Array(nLen);
  for (let i = 0; i < nLen; i++) noise[i] = rng();
  const sample1D = x => {
    const xi = Math.floor(x) & (nLen - 1);
    const xf = x - Math.floor(x);
    const u = xf * xf * (3 - 2 * xf);
    return noise[xi] * (1 - u) + noise[(xi + 1) & (nLen - 1)] * u;
  };

  const planks = 6;
  const plankH = size / planks;
  const plankTint = Array.from({length: planks}, () => 0.92 + rng() * 0.14);
  const plankShift = Array.from({length: planks}, () => rng() * 40);

  for (let y = 0; y < size; y++) {
    const pIdx = Math.min(planks - 1, Math.floor(y / plankH));
    const py = (y % plankH) / plankH;
    const seam = Math.min(py, 1 - py);
    const seamDark = seam < 0.028 ? 0.48 + (seam / 0.028) * 0.52 : 1.0;
    const tint = plankTint[pIdx];
    const shift = plankShift[pIdx];

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = sample1D(u * 1.4 + shift) * 0.35 + sample1D(u * 3.8 + shift * 1.3) * 0.10;
      const ring = 0.5 + 0.5 * Math.sin((py * 2.2 + warp) * Math.PI * 2);
      const fibre = sample1D(v * 180 + u * 3 + pIdx * 13) * 0.65 + sample1D(u * 26 + v * 48) * 0.35;
      const stain = 0.94 + 0.10 * sample1D(u * 4 + v * 3 + shift);

      const grain = (0.91 + 0.09 * ring) * (0.92 + 0.12 * fibre) * stain * tint * seamDark;
      const r = clamp(Math.round(98 * grain), 0, 255);
      const g = clamp(Math.round(76 * grain), 0, 255);
      const b = clamp(Math.round(62 * grain), 0, 255);
      const h = clamp(Math.round((0.5 + (ring - 0.5) * 0.12 + (fibre - 0.5) * 0.12) * seamDark * 255), 0, 255);

      const idx = (y * size + x) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = h;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new CanvasTexture(canvas);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedWood = tex;
  return tex;
}

function meshBuilder() {
  const pos = [];
  const uvs = [];
  const col = [];
  const meta = [];

  function pushVert(p, uv, rgb, m, receive) {
    pos.push(p[0], p[1], p[2]);
    uvs.push(uv[0], uv[1]);
    col.push(rgb[0], rgb[1], rgb[2]);
    // Positive z is reserved for the lantern. Negative z weights the
    // existing moving lamplight on selected, non-emissive surfaces.
    meta.push(m[0], m[1], receive ? -receive(p) : m[2]);
  }
  function hexRgb(hex) {
    return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  }
  function quad(a, b, c, d, hex, uvA, uvB, uvC, uvD, m = [1, 0.55, 0], receive) {
    const rgb = hexRgb(hex);
    pushVert(a, uvA, rgb, m, receive);
    pushVert(b, uvB, rgb, m, receive);
    pushVert(c, uvC, rgb, m, receive);
    pushVert(a, uvA, rgb, m, receive);
    pushVert(c, uvC, rgb, m, receive);
    pushVert(d, uvD, rgb, m, receive);
  }
  function box(cx, cy, cz, w, h, d, hex, m = [1, 0.55, 0], uvScale = 1.0) {
    const x0 = cx - w * 0.5, x1 = cx + w * 0.5;
    const y0 = cy - h * 0.5, y1 = cy + h * 0.5;
    const z0 = cz - d * 0.5, z1 = cz + d * 0.5;
    const s = uvScale;
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], hex, [0, 0], [w * s, 0], [w * s, d * s], [0, d * s], m);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], hex, [0, 0], [w * s, 0], [w * s, d * s], [0, d * s], m);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], hex, [0, 0], [w * s, 0], [w * s, h * s], [0, h * s], m);
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], hex, [0, 0], [w * s, 0], [w * s, h * s], [0, h * s], m);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], hex, [0, 0], [d * s, 0], [d * s, h * s], [0, h * s], m);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], hex, [0, 0], [d * s, 0], [d * s, h * s], [0, h * s], m);
  }
  function tube(a, b, r0, r1, hex, n = 10, m = [1, 0.55, 0]) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len, ty = dy / len, tz = dz / len;
    const ref = Math.abs(ty) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = ref[1] * tz - ref[2] * ty, uy = ref[2] * tx - ref[0] * tz, uz = ref[0] * ty - ref[1] * tx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;

    const ring0 = [], ring1 = [];
    for (let i = 0; i <= n; i++) {
      const ang = (i / n) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
      ring0.push([a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0]);
      ring1.push([b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1]);
    }
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n;
      quad(ring0[i], ring0[i + 1], ring1[i + 1], ring1[i], hex, [0, u0], [0, u1], [len * 1.2, u1], [len * 1.2, u0], m);
    }
  }
  function ropeCurve(points, radius, hex, segs = 36, sides = 6) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    const upRef = new Vector3(0, 1, 0);
    const p = new Vector3(), tan = new Vector3(), u = new Vector3(), v = new Vector3();
    const rings = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPoint(t, p);
      curve.getTangent(t, tan);
      if (Math.abs(tan.dot(upRef)) > 0.92) u.set(1, 0, 0).cross(tan).normalize();
      else u.copy(upRef).cross(tan).normalize();
      v.crossVectors(tan, u).normalize();
      const ring = [];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU + t * 18.0;
        const twist = 1.0 + 0.08 * Math.sin(a * 3);
        const nx = (u.x * Math.cos(a) + v.x * Math.sin(a)) * radius * twist;
        const ny = (u.y * Math.cos(a) + v.y * Math.sin(a)) * radius * twist;
        const nz = (u.z * Math.cos(a) + v.z * Math.sin(a)) * radius * twist;
        ring.push([p.x + nx, p.y + ny, p.z + nz]);
      }
      rings.push(ring);
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < sides; j++) {
        quad(rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j],
          hex, [i * 0.15, j / sides], [i * 0.15, (j + 1) / sides],
          [(i + 1) * 0.15, (j + 1) / sides], [(i + 1) * 0.15, j / sides], [0.22, 0.88, -0.245]);
      }
    }
  }
  function finish() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geo.setAttribute('pigment', new BufferAttribute(new Uint8Array(col), 3, true));
    geo.setAttribute('meta', new BufferAttribute(new Float32Array(meta), 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
  return {quad, box, tube, ropeCurve, finish};
}

export function hullPoint(t, side, h, inset = 0) {
  const halfLen = 2.52;
  const z = t * halfLen;
  const bowProfile = Math.pow(clamp((t + 1) / 2, 0, 1), 0.62);
  const sternProfile = Math.pow(clamp((1 - t) / 2, 0, 1), 0.42);
  const beam = Math.max(0.035, 1.38 * bowProfile * sternProfile + 0.04);
  const flare = 0.56 + 0.44 * Math.pow(h, 0.72);
  const x = side * Math.max(0.012, beam * flare - inset);
  const sheer = 0.52 + 0.34 * Math.pow(Math.max(0, -t), 2.4) + 0.14 * Math.pow(Math.max(0, t), 2.2);
  const keelY = -0.14 + 0.28 * Math.pow(Math.max(0, -t), 2.8) + 0.11 * Math.pow(Math.max(0, t), 2.5);
  const y = keelY + (sheer - keelY) * Math.pow(h, 0.85);
  return [x, y, z];
}

function buildHullGeometry() {
  const m = meshBuilder();
  const segZ = 34;
  const segH = 6;
  const wallThick = 0.052;
  const capOverhang = 0.018;

  // Slender curved lantern arm on starboard bow shoulder
  const poleAnchor = hullPoint(-0.82, 1, 0.94, wallThick * 0.4);
  const poleBase = [poleAnchor[0] - 0.03, poleAnchor[1] - 0.04, poleAnchor[2]];
  const poleMid = [poleAnchor[0] + 0.15, poleAnchor[1] + 0.32, poleAnchor[2] - 0.18];
  const poleArch = [poleAnchor[0] + 0.24, poleAnchor[1] + 0.41, poleAnchor[2] - 0.36];
  const poleTip = [poleAnchor[0] + 0.27, poleAnchor[1] + 0.34, poleAnchor[2] - 0.44];

  // Project the lower arm from the centre of the paper shade. The broad
  // penumbra is fixed to the boat, while direction and falloff follow swing.
  const lamp = new Vector3(...poleTip);
  lamp.y -= 0.006 + 0.18;
  const plane = new Vector3(...poleBase).sub(lamp).cross(new Vector3(...poleMid).sub(lamp)).normalize();
  const receive = ([x, y, z]) => {
    const distance = plane.x * (x - lamp.x) + plane.y * (y - lamp.y) + plane.z * (z - lamp.z);
    const open = 0.40 + 0.60 * smooth(Math.abs(distance) / 0.10);
    return open * smooth((-z - 1.0) / 0.74) * smooth((x + 0.24) / 0.58);
  };

  for (let i = 0; i < segZ; i++) {
    const t0 = (i / segZ) * 2 - 1;
    const t1 = ((i + 1) / segZ) * 2 - 1;
    const u0 = (t0 + 1) * 1.4;
    const u1 = (t1 + 1) * 1.4;

    for (const side of [-1, 1]) {
      for (let j = 0; j < segH; j++) {
        const h0 = j / segH, h1 = (j + 1) / segH;
        const v0 = h0 * 0.9, v1 = h1 * 0.9;
        const oa = hullPoint(t0, side, h0, 0);
        const ob = hullPoint(t1, side, h0, 0);
        const oc = hullPoint(t1, side, h1, 0);
        const od = hullPoint(t0, side, h1, 0);
        const outerHex = j < 2 ? 0x45352c : j === segH - 1 ? 0x6b5342 : 0x5d4739;
        if (side > 0) m.quad(oa, ob, oc, od, outerHex, [u0, v0], [u1, v0], [u1, v1], [u0, v1], [1, 0.52, 0]);
        else m.quad(ob, oa, od, oc, outerHex, [u1, v0], [u0, v0], [u0, v1], [u1, v1], [1, 0.52, 0]);

        if (j >= 1) {
          const ia = hullPoint(t0, side, h0, wallThick);
          const ib = hullPoint(t1, side, h0, wallThick);
          const ic = hullPoint(t1, side, h1, wallThick);
          const id = hullPoint(t0, side, h1, wallThick);
          const innerHex = j === segH - 1 ? 0x765c49 : 0x695140;
          if (side > 0) m.quad(ib, ia, id, ic, innerHex, [u1, v0], [u0, v0], [u0, v1], [u1, v1], [1, 0.58, 0]);
          else m.quad(ia, ib, ic, id, innerHex, [u0, v0], [u1, v0], [u1, v1], [u0, v1], [1, 0.58, 0]);
        }
      }

      const gOut0 = hullPoint(t0, side, 1.0, -capOverhang);
      const gOut1 = hullPoint(t1, side, 1.0, -capOverhang);
      const gIn0 = hullPoint(t0, side, 1.0, wallThick + 0.015);
      const gIn1 = hullPoint(t1, side, 1.0, wallThick + 0.015);
      const gTop0 = [gOut0[0], gOut0[1] + 0.042, gOut0[2]];
      const gTop1 = [gOut1[0], gOut1[1] + 0.042, gOut1[2]];
      const gTopIn0 = [gIn0[0], gIn0[1] + 0.042, gIn0[2]];
      const gTopIn1 = [gIn1[0], gIn1[1] + 0.042, gIn1[2]];
      const capHex = 0x856852;
      const trimHex = 0x523d30;
      if (side > 0) {
        m.quad(gTopIn0, gTopIn1, gTop1, gTop0, capHex, [u0, 0.1], [u1, 0.1], [u1, 0.22], [u0, 0.22], [1, 0.44, 0], receive);
        m.quad(gOut0, gOut1, gTop1, gTop0, trimHex, [u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1], [1, 0.48, 0]);
        m.quad(gTopIn0, gIn0, gIn1, gTopIn1, trimHex, [u0, 0.22], [u0, 0.32], [u1, 0.32], [u1, 0.22], [1, 0.48, 0]);
      } else {
        m.quad(gTopIn1, gTopIn0, gTop0, gTop1, capHex, [u1, 0.1], [u0, 0.1], [u0, 0.22], [u1, 0.22], [1, 0.44, 0]);
        m.quad(gOut1, gOut0, gTop0, gTop1, trimHex, [u1, 0], [u0, 0], [u0, 0.1], [u1, 0.1], [1, 0.48, 0]);
        m.quad(gTopIn1, gIn1, gIn0, gTopIn0, trimHex, [u1, 0.22], [u1, 0.32], [u0, 0.32], [u0, 0.22], [1, 0.48, 0]);
      }
    }

    const bl0 = hullPoint(t0, -1, 0, 0);
    const br0 = hullPoint(t0, 1, 0, 0);
    const bl1 = hullPoint(t1, -1, 0, 0);
    const br1 = hullPoint(t1, 1, 0, 0);
    m.quad(bl0, br0, br1, bl1, 0x2c1f18, [u0, 0], [u0, 1], [u1, 1], [u1, 0], [1, 0.62, 0]);

    // The keel is submerged. Line the bilge above the river plane, 2 cm
    // below the planks, overlapping the inner walls without changing the hull.
    const lining = (t, side) => hullPoint(t, side, 0.24, wallThick * 0.75);
    m.quad(lining(t0, -1), lining(t0, 1), lining(t1, 1), lining(t1, -1), 0x281c16,
      [u0, 0], [u0, 1], [u1, 1], [u1, 0], [1, 0.62, 0]);
  }

  const deckBoards = 7;
  for (let b = 0; b < deckBoards; b++) {
    const f0 = -0.84 + (b / deckBoards) * 1.68;
    const f1 = f0 + (1.68 / deckBoards) - 0.035;
    for (let i = 3; i < segZ - 2; i++) {
      const t0 = (i / segZ) * 2 - 1;
      const t1 = ((i + 1) / segZ) * 2 - 1;
      const pL0 = hullPoint(t0, -1, 0.24, wallThick + 0.02);
      const pR0 = hullPoint(t0, 1, 0.24, wallThick + 0.02);
      const pL1 = hullPoint(t1, -1, 0.24, wallThick + 0.02);
      const pR1 = hullPoint(t1, 1, 0.24, wallThick + 0.02);
      const w0 = pR0[0], w1 = pR1[0];
      const x0a = clamp(f0 * 0.72, -w0, w0), x0b = clamp(f1 * 0.72, -w0, w0);
      const x1a = clamp(f0 * 0.72, -w1, w1), x1b = clamp(f1 * 0.72, -w1, w1);
      if (x0b - x0a < 0.02 || x1b - x1a < 0.02) continue;
      const y0 = pL0[1] + 0.02, y1 = pL1[1] + 0.02;
      const z0 = pL0[2], z1 = pL1[2];
      const u0 = (t0 + 1) * 1.4, u1 = (t1 + 1) * 1.4;
      const hex = b % 2 === 0 ? 0x6e5442 : 0x614a3b;
      m.quad([x0a, y0, z0], [x0b, y0, z0], [x1b, y1, z1], [x1a, y1, z1], hex,
        [u0, b * 0.16], [u0, (b + 0.9) * 0.16], [u1, (b + 0.9) * 0.16], [u1, b * 0.16], [1, 0.60, 0]);
    }
  }

  for (let r = 0; r < 7; r++) {
    const t = -0.68 + r * 0.22;
    for (const side of [-1, 1]) {
      let prev = null;
      for (let k = 1; k <= 6; k++) {
        const h = 0.22 + (k / 6) * 0.74;
        const pt = hullPoint(t, side, h, wallThick + 0.02);
        if (prev) m.tube(prev, pt, 0.023, 0.020, 0x574032, 6, [1, 0.56, 0]);
        prev = pt;
      }
    }
    const fl = hullPoint(t, -1, 0.24, wallThick + 0.02);
    const fr = hullPoint(t, 1, 0.24, wallThick + 0.02);
    m.box(0, fl[1] + 0.015, fl[2], (fr[0] - fl[0]) * 0.96, 0.034, 0.050, 0x523c2f, [1, 0.58, 0]);
  }

  for (const [tSeat, seatD, hSeat] of [[-0.60, 0.28, 0.72], [-0.12, 0.24, 0.62], [0.56, 0.28, 0.62]]) {
    const pL = hullPoint(tSeat, -1, hSeat, wallThick);
    const pR = hullPoint(tSeat, 1, hSeat, wallThick);
    const spanW = pR[0] - pL[0];
    if (spanW > 0.25) {
      m.box(0, pL[1], pL[2], spanW, 0.044, seatD, 0x7b5f4a, [1, 0.50, 0]);
      for (const side of [-1, 1]) {
        m.box(side * (spanW * 0.45), pL[1] - 0.055, pL[2], 0.065, 0.085, 0.048, 0x533e30, [1, 0.56, 0]);
      }
    }
  }

  for (let i = 0; i < 6; i++) {
    const t0 = -0.98 + (i / 6) * 0.32;
    const t1 = -0.98 + ((i + 1) / 6) * 0.32;
    const aL = hullPoint(t0, -1, 0.87, wallThick * 0.55);
    const aR = hullPoint(t0, 1, 0.87, wallThick * 0.55);
    const bL = hullPoint(t1, -1, 0.87, wallThick * 0.55);
    const bR = hullPoint(t1, 1, 0.87, wallThick * 0.55);
    const u0 = (t0 + 1) * 1.3, u1 = (t1 + 1) * 1.3;
    const vL0 = 0.5 + aL[0] * 0.75, vR0 = 0.5 + aR[0] * 0.75;
    const vL1 = 0.5 + bL[0] * 0.75, vR1 = 0.5 + bR[0] * 0.75;
    m.quad(aL, aR, bR, bL, 0x785c47, [u0, vL0], [u0, vR0], [u1, vR1], [u1, vL1], [1, 0.48, 0], receive);
  }

  const bowBot = hullPoint(-1, 1, 0.15, 0);
  const bowTop = hullPoint(-1, 1, 1.0, 0);
  m.tube([0, bowBot[1], bowBot[2]], [0, bowTop[1] + 0.08, bowTop[2] - 0.12], 0.050, 0.038, 0x4b3528, 8, [1, 0.50, 0]);
  m.box(0, bowTop[1] + 0.06, bowTop[2] - 0.10, 0.10, 0.058, 0.105, 0xa8844c, [0.22, 0.38, 0]);

  const bollardZ = -1.96;
  const bollardY = hullPoint(-0.78, 1, 0.87, 0)[1];
  m.tube([0, bollardY - 0.03, bollardZ], [0, bollardY + 0.155, bollardZ], 0.044, 0.039, 0x4a3427, 10, [1, 0.54, -0.39]);
  m.tube([0, bollardY + 0.122, bollardZ], [0, bollardY + 0.148, bollardZ], 0.048, 0.048, 0xa68249, 10, [0.18, 0.35, -0.42]);

  const ropeHex = 0xa99270;
  for (let turn = 0; turn < 3; turn++) {
    const pts = [];
    const ry = bollardY + 0.025 + turn * 0.024;
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * TAU;
      pts.push([Math.cos(a) * 0.056, ry + (k / 12) * 0.008, bollardZ + Math.sin(a) * 0.056]);
    }
    m.ropeCurve(pts, 0.013, ropeHex, 14, 5);
  }
  const thwartY = hullPoint(-0.60, 1, 0.72, 0)[1] + 0.032;
  const deckEdgeY = hullPoint(-0.66, 1, 0.87, 0)[1] + 0.012;
  const floorY = hullPoint(-0.46, 1, 0.24, 0)[1] + 0.045;
  m.ropeCurve([
    [-0.055, bollardY + 0.045, bollardZ + 0.02],
    [-0.14, bollardY + 0.015, -1.84],
    [-0.19, deckEdgeY, -1.67],
    [-0.22, thwartY + 0.014, -1.52],
    [-0.11, thwartY + 0.014, -1.42],
    [-0.02, thwartY - 0.06, -1.33],
    [-0.14, floorY + 0.04, -1.24],
    [-0.26, floorY + 0.012, -1.16],
    [-0.17, floorY + 0.012, -1.07],
  ], 0.0135, ropeHex, 34, 6);

  // Twin sculpted bronze & timber oarlocks firmly mounted on gunwale top at lockT = -0.56 (z = -1.41m)
  const lockT = -0.56;
  for (const side of [-1, 1]) {
    const gp = hullPoint(lockT, side, 1.0, wallThick * 0.42);
    const lx = gp[0], ly = gp[1] + 0.042, lz = gp[2];
    m.box(lx, ly + 0.008, lz, 0.088, 0.032, 0.16, 0x5c4130, [1, 0.50, 0]);
    const bronze = side > 0 ? -0.52 : 0;
    m.box(lx, ly + 0.026, lz, 0.068, 0.022, 0.11, 0xba9250, [0.16, 0.30, bronze]);
    m.tube([lx, ly + 0.030, lz], [lx, ly + 0.095, lz], 0.016, 0.016, 0xc89f56, 8, [0.14, 0.28, bronze]);
    m.tube([lx, ly + 0.090, lz - 0.042], [lx, ly + 0.152, lz - 0.052], 0.013, 0.011, 0xc89f56, 6, [0.14, 0.28, bronze]);
    m.tube([lx, ly + 0.090, lz + 0.042], [lx, ly + 0.152, lz + 0.052], 0.013, 0.011, 0xc89f56, 6, [0.14, 0.28, bronze]);
  }

  m.tube(poleBase, poleMid, 0.015, 0.012, 0x3b2a22, 7, [0.3, 0.45, -0.31]);
  m.tube(poleMid, poleArch, 0.012, 0.010, 0x3b2a22, 7, [0.3, 0.45, -0.31]);
  m.tube(poleArch, poleTip, 0.010, 0.008, 0xb08946, 6, [0.16, 0.32, 0]);

  return {
    geometry: m.finish(),
    lanternPivot: new Vector3(poleTip[0], poleTip[1] - 0.006, poleTip[2]),
    oarPivotL: new Vector3(...hullPoint(lockT, -1, 1.0, wallThick * 0.42)).add(new Vector3(0, 0.152, 0)),
    oarPivotR: new Vector3(...hullPoint(lockT, 1, 1.0, wallThick * 0.42)).add(new Vector3(0, 0.152, 0)),
  };
}

function buildLanternGeometry() {
  const m = meshBuilder();
  const n = 8;
  m.tube([0, 0, 0], [0, -0.065, 0], 0.005, 0.005, 0xaa7f3b, 6, [0.1, 0.3, 0]);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
    const rTop = 0.030, rMid = 0.084, rBot = 0.065;
    const pT0 = [Math.cos(a0) * rTop, -0.065, Math.sin(a0) * rTop];
    const pT1 = [Math.cos(a1) * rTop, -0.065, Math.sin(a1) * rTop];
    const pM0 = [Math.cos(a0) * rMid, -0.098, Math.sin(a0) * rMid];
    const pM1 = [Math.cos(a1) * rMid, -0.098, Math.sin(a1) * rMid];
    const pB0 = [Math.cos(a0) * rBot, -0.255, Math.sin(a0) * rBot];
    const pB1 = [Math.cos(a1) * rBot, -0.255, Math.sin(a1) * rBot];
    const pBase0 = [Math.cos(a0) * 0.040, -0.285, Math.sin(a0) * 0.040];
    const pBase1 = [Math.cos(a1) * 0.040, -0.285, Math.sin(a1) * 0.040];

    m.quad(pT0, pT1, pM1, pM0, 0x2c201b, [0, 0], [1, 0], [1, 1], [0, 1], [0.2, 0.4, 0]);
    m.quad(pB0, pB1, pBase1, pBase0, 0x2c201b, [0, 0], [1, 0], [1, 1], [0, 1], [0.2, 0.4, 0]);
    const pInM0 = [Math.cos(a0) * (rMid - 0.01), -0.102, Math.sin(a0) * (rMid - 0.01)];
    const pInM1 = [Math.cos(a1) * (rMid - 0.01), -0.102, Math.sin(a1) * (rMid - 0.01)];
    const pInB0 = [Math.cos(a0) * (rBot - 0.006), -0.251, Math.sin(a0) * (rBot - 0.006)];
    const pInB1 = [Math.cos(a1) * (rBot - 0.006), -0.251, Math.sin(a1) * (rBot - 0.006)];
    m.quad(pInM0, pInM1, pInB1, pInB0, 0xffe29a, [0, 0], [1, 0], [1, 1], [0, 1], [0, 0.9, 1.0]);
    m.tube(pM0, pB0, 0.006, 0.0055, 0x3b251b, 4, [0.3, 0.5, 0]);
  }
  m.tube([0, -0.285, 0], [0, -0.365, 0], 0.008, 0.014, 0xc53c22, 6, [0.1, 0.8, 0.15]);
  return m.finish();
}

// Natural Eastern wooden skiff oar (blade center at L = 1.36m, tip at 1.62m)
// positioned cleanly outside the gunwale occlusion shadow, inside screen edges, and above the bottom dock!
function buildOarGeometry(side) {
  const m = meshBuilder();
  const s = side;
  // Inboard wooden grip & loom clearly visible inside cockpit
  m.tube([-0.40 * s, 0, 0], [-0.24 * s, 0, 0], 0.019, 0.023, 0xa88460, 8, [1, 0.42, 0]);
  m.tube([-0.24 * s, 0, 0], [0.08 * s, 0, 0], 0.023, 0.028, 0xc8a378, 10, [1, 0.40, 0]);
  // Leather sleeve + bronze collar right inside oarlock cradle
  m.tube([-0.08 * s, 0, 0], [0.08 * s, 0, 0], 0.032, 0.032, 0x624530, 10, [0.25, 0.65, 0]);
  m.tube([-0.105 * s, 0, 0], [-0.075 * s, 0, 0], 0.042, 0.042, 0xc89f56, 10, [0.15, 0.30, 0]);
  // Outboard warm honey-ash shaft (0.08 -> 1.02m)
  m.tube([0.08 * s, 0, 0], [1.02 * s, 0, 0], 0.026, 0.020, 0xc6a074, 10, [1, 0.38, 0]);

  // Sculpted cambered wooden oar blade (1.00 -> 1.62m, crisp 21cm vertical width: lower half slices water, upper half stays readable!)
  const bladeProfile = [
    [1.00, 0.026, 0.017],
    [1.12, 0.070, 0.014],
    [1.28, 0.104, 0.011],
    [1.44, 0.108, 0.009],
    [1.56, 0.088, 0.008],
    [1.62, 0.042, 0.006],
  ];
  for (let i = 0; i < bladeProfile.length - 1; i++) {
    const [x0, w0, t0] = bladeProfile[i];
    const [x1, w1, t1] = bladeProfile[i + 1];
    const u0 = (x0 - 1.00) * 1.5, u1 = (x1 - 1.00) * 1.5;
    // Warm sunlit-ash wood so bow-lantern & twilight rim light reveal wood bevels clearly (never pitch-black!)
    const hex = i >= 2 ? 0xd2ab7f : 0xe2be93;
    const aT0 = [x0 * s, w0, t0], aT1 = [x1 * s, w1, t1];
    const aB0 = [x0 * s, -w0, t0], aB1 = [x1 * s, -w1, t1];
    const bT0 = [x0 * s, w0, -t0], bT1 = [x1 * s, w1, -t1];
    const bB0 = [x0 * s, -w0, -t0], bB1 = [x1 * s, -w1, -t1];
    m.quad(aB0, aB1, aT1, aT0, hex, [u0, 0], [u1, 0], [u1, 0.6], [u0, 0.6], [1, 0.24, 0]);
    m.quad(bT0, bT1, bB1, bB0, hex, [u0, 0.6], [u1, 0.6], [u1, 0], [u0, 0], [1, 0.24, 0]);
    m.quad(aT0, aT1, bT1, bT0, 0xb88e64, [u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1], [1, 0.26, 0]);
    m.quad(bB0, bB1, aB1, aB0, 0xb88e64, [u0, 0], [u1, 0], [u1, 0.1], [u0, 0.1], [1, 0.26, 0]);
  }
  return m.finish();
}

// Physically faithful 4-phase rowing stroke kinematics at normalized cycle u in [0, 1) (STROKE_PERIOD = 3.6s):
//   1. 0.00..0.24 PRE-ENTRY & CATCH: Blade hovers clearly ABOVE open water (t=0..0.55s: ZERO splash!),
//      stays VERTICAL (feather=0), slices cleanly DOWN crossing y=0 at u~0.19 (t~0.68s) into 55% submersion!
//   2. 0.24..0.54 SUBMERGED DRIVE:   50-60% of blade genuinely below y=0 (dip=-0.63, tipY~-0.20m), sweeping aft (+0.52 -> +0.22);
//      ONLY phase with pullPower > 0!
//   3. 0.54..0.64 EXTRACT:           Blade lifts straight UP cleanly out of water FIRST (dip: -0.63 -> -0.18, feather = 0 until clear!).
//   4. 0.64..0.72 FEATHER:           ONLY AFTER confirmed clear of water (+0.42m), blade rotates flat in mid-air (feather: 0 -> +0.95 rad).
//   5. 0.72..1.00 AERIAL RECOVERY:   Blade glides forward 100% ABOVE water, ZERO splash, squaring vertically only before catch!
export function strokePose(u, amp = 1.0) {
  let sweep, dip, feather, pullPower;
  const fwd = 0.56;
  const aft = fwd - 0.34 * amp; // +0.22 at full cruise: clears gunwale & stays inside frame!
  const airDip = -0.18;
  const subDip = airDip - 0.45 * amp; // -0.63 at full cruise: ~54% of blade genuinely submerged below y=0!
  if (u < 0.24) {
    const down = smooth(clamp((u - 0.08) / 0.16, 0, 1));
    sweep = fwd - down * 0.04;
    dip = airDip + down * (subDip - airDip);
    feather = 0;
    pullPower = 0;
  } else if (u < 0.54) {
    const k = smooth((u - 0.24) / 0.30);
    sweep = (fwd - 0.04) - k * ((fwd - 0.04) - aft);
    dip = subDip;
    feather = 0;
    pullPower = Math.sin(k * Math.PI); // Propulsion ONLY during submerged drive!
  } else if (u < 0.64) {
    // Phase 3a: Clean vertical extract BEFORE feathering!
    const k = smooth((u - 0.54) / 0.10);
    sweep = aft + k * 0.02 * amp;
    dip = subDip + k * (airDip - subDip);
    feather = 0;
    pullPower = 0;
  } else if (u < 0.72) {
    // Phase 3b: Blade is now ~40cm clear above water -> rotate flat (feather) in mid-air!
    const k = smooth((u - 0.64) / 0.08);
    sweep = aft + (0.02 + k * 0.04) * amp;
    dip = airDip;
    feather = k * 0.95 * amp;
    pullPower = 0;
  } else {
    // Phase 4: Pure aerial feathered recovery — 100% above water, squaring vertically only in final 25% before catch!
    const k = smooth((u - 0.72) / 0.28);
    sweep = (aft + 0.06 * amp) + k * (fwd - (aft + 0.06 * amp));
    dip = airDip;
    const sq = smooth(clamp((k - 0.72) / 0.28, 0, 1));
    feather = (1 - sq) * 0.95 * amp;
    pullPower = 0;
  }
  return {sweep, dip, feather, pullPower};
}

export function createBoatHero(hullMaterial, haloUniforms, models={}) {
  const group = new Group();
  const carved=models.boat && models.oar_left && models.oar_right;
  const {geometry, lanternPivot, oarPivotL, oarPivotR} = carved ? {
    geometry:models.boat, lanternPivot:new Vector3(.642,1.337,-1.976),
    oarPivotL:new Vector3(-.859,.542,.054),oarPivotR:new Vector3(.859,.542,.054),
  } : buildHullGeometry();
  const hullMesh = new Mesh(geometry, hullMaterial);
  hullMesh.frustumCulled = false;
  group.add(hullMesh);

  const lanternGroup = new Group();
  lanternGroup.position.copy(lanternPivot);
  const lanternMesh = new Mesh(carved?new BufferGeometry():buildLanternGeometry(), hullMaterial);
  lanternMesh.frustumCulled = false;
  if(!carved)lanternGroup.add(lanternMesh);

  const haloMat = new ShaderMaterial({
    uniforms: haloUniforms,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: /* glsl */`
      uniform float uReflection;
      varying vec2 vUv;
      void main() {
        vec4 center = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        center.y *= uReflection;
        vec4 viewPos = viewMatrix * center;
        float size = length(modelMatrix[0].xyz);
        viewPos.z += 0.12;
        viewPos.xy += position.xy * size;
        gl_Position = projectionMatrix * viewPos;
        vUv = position.xy;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float r = length(vUv) * 2.0;
        if (r > 1.0) discard;
        float core = exp(-r * r * 6.0);
        float soft = (1.0 - r) * (1.0 - r);
        float flicker = 0.94 + 0.06 * sin(uTime * 4.8) * cos(uTime * 3.1);
        float alpha = (core * 0.44 + soft * 0.20) * flicker;
        gl_FragColor = vec4(1.0, 0.68, 0.28, alpha);
      }
    `,
  });
  const halo = new Mesh(new PlaneGeometry(1, 1), haloMat);
  halo.position.set(0, -0.18, 0);
  halo.scale.setScalar(carved?1.2:.7);
  halo.frustumCulled = false;
  lanternGroup.add(halo);
  group.add(lanternGroup);

  const oarL = new Mesh(carved?models.oar_left:buildOarGeometry(-1), hullMaterial);
  oarL.position.copy(oarPivotL);
  oarL.frustumCulled = false;
  const oarR = new Mesh(carved?models.oar_right:buildOarGeometry(1), hullMaterial);
  oarR.position.copy(oarPivotR);
  oarR.frustumCulled = false;
  group.add(oarL, oarR);

  const pivotWorldL = new Vector3();
  const pivotWorldR = new Vector3();
  const bladeTipLocalL = new Vector3(-1.62, -0.02, 0);
  const bladeTipLocalR = new Vector3(1.62, -0.02, 0);
  if(carved){
    bladeTipLocalL.set(-1.29,-.48,1.90);
    bladeTipLocalR.set(1.29,-.48,1.90);
  }
  const tipWorldL = new Vector3();
  const tipWorldR = new Vector3();
  const cutWorldL = new Vector3();
  const cutWorldR = new Vector3();
  const axisR = [1, 0];
  const axisL = [-1, 0];
  const lanternWorld = new Vector3();
  let subL = false, subR = false;
  let lastTrailL = -99, lastTrailR = -99;

  // Deterministic splash & wake trail synthesis strictly gated on true physical water contact (tipWorld.y <= 0.0)!
  // Computes exact y=0 waterline intersection cutWorldR/L + horizontal blade axis for meniscus & directional spray!
  function update(time, onWaterEvent) {
    // Finish the sixth pull, then fold the blades alongside the gunwales.
    const period = STROKE_PERIOD;
    const stow = smooth(clamp((time-21.6)/1.3,0,1));
    const amp = 1.0-stow;
    const uR = ((time / period) % 1 + 1) % 1;
    // Slight organic left/right phase offset only after first poised hold so pre-entry stays clean
    const uL = time > 0.15 ? (((time - 0.04) / period) % 1 + 1) % 1 : uR;

    const pR = strokePose(uR, amp);
    const pL = strokePose(uL, amp);

    for (const pose of [pR,pL]) {
      pose.sweep += (1.46-pose.sweep)*stow;
      pose.dip += (-.08-pose.dip)*stow;
      pose.feather += (1.3-pose.feather)*stow;
      pose.pullPower *= 1-stow;
    }
    if(carved){
      // The exported handles point aft in their rest pose. Rotate through
      // the local X pin for immersion and swing inwards to stow.
      for(const [oar,pose,side] of [[oarR,pR,1],[oarL,pL,-1]]){
        const yaw=(.75*(pose.sweep-.39)*(1-stow)-.54*stow)*side;
        oar.rotation.set(-.29-.62*pose.dip,yaw,0,'YXZ');
      }
    }else{
      oarR.rotation.set(pR.feather, pR.sweep, pR.dip, 'YZX');
      oarL.rotation.set(-pL.feather, -pL.sweep, -pL.dip, 'YZX');
    }

    lanternGroup.rotation.z = carved?0: Math.sin(time * 1.45) * 0.042 + (pR.pullPower - 0.25) * 0.032;
    lanternGroup.rotation.x = carved?0: Math.cos(time * 1.12) * 0.030 + pR.pullPower * 0.040;

    group.updateMatrixWorld(true);
    lanternWorld.set(0, -0.18, 0).applyMatrix4(lanternGroup.matrixWorld);
    pivotWorldL.set(0, 0, 0).applyMatrix4(oarL.matrixWorld);
    pivotWorldR.set(0, 0, 0).applyMatrix4(oarR.matrixWorld);
    tipWorldL.copy(bladeTipLocalL).applyMatrix4(oarL.matrixWorld);
    tipWorldR.copy(bladeTipLocalR).applyMatrix4(oarR.matrixWorld);

    // Compute exact y=0 waterline intersection & unit XZ blade axis!
    const evalCut = (piv, tip, outCut, outAxis) => {
      const dx = tip.x - piv.x, dz = tip.z - piv.z;
      const len = Math.hypot(dx, dz) || 1;
      outAxis[0] = dx / len;
      outAxis[1] = dz / len;
      if (tip.y <= 0.0 && piv.y > tip.y) {
        const frac = clamp((0.0 - piv.y) / (tip.y - piv.y), 0.5, 1.0);
        outCut.set(piv.x + dx * frac, 0.0, piv.z + dz * frac);
        return clamp((-tip.y) / 0.20, 0.12, 1.0); // submerged immersion depth 0.12..1.0
      }
      outCut.copy(tip);
      return 0.0;
    };
    const subDepthR = evalCut(pivotWorldR, tipWorldR, cutWorldR, axisR);
    const subDepthL = evalCut(pivotWorldL, tipWorldL, cutWorldL, axisL);
    const isSubR = subDepthR > 0.0;
    const isSubL = subDepthL > 0.0;

    if (onWaterEvent) {
      // Anchored at fixed world (x, z) of exact y=0 blade cut — NEVER follows the lifted oar!
      // Kind 0 = first contact, Kind 1 = submerged drive trail, Kind 2 = lift exit wake
      const checkSide = (cw, inWater, pulling, wasSub, lastTrail, setSub, setTrail) => {
        if (!wasSub && inWater) {
          onWaterEvent(cw.x, cw.z, time, 0);
          setSub(true);
          setTrail(time);
        } else if (wasSub && inWater) {
          if (pulling && time - lastTrail >= 0.13) {
            onWaterEvent(cw.x, cw.z, time, 1);
            setTrail(time);
          }
        } else if (wasSub && !inWater) {
          onWaterEvent(cw.x, cw.z, time, 2);
          setSub(false);
        }
      };
      checkSide(cutWorldR, isSubR, pR.pullPower > 0.05, subR, lastTrailR, v => { subR = v; }, v => { lastTrailR = v; });
      checkSide(cutWorldL, isSubL, pL.pullPower > 0.05, subL, lastTrailL, v => { subL = v; }, v => { lastTrailL = v; });
    }

    return {
      lanternWorld,
      cutWorldR,
      cutWorldL,
      axisR,
      axisL,
      subDepthR,
      subDepthL,
      pullPower: (pR.pullPower + pL.pullPower) * 0.5,
      strokePitch: pR.pullPower * 0.013 * amp,
      strokeRoll: (pR.pullPower - pL.pullPower) * 0.018 + Math.sin(uR * TAU) * 0.006 * amp,
    };
  }

  function resetWaterTracking() {
    subL = false;
    subR = false;
    lastTrailL = -99;
    lastTrailR = -99;
  }

  function dispose() {
    hullMesh.geometry.dispose();
    lanternMesh.geometry.dispose();
    oarL.geometry.dispose();
    oarR.geometry.dispose();
    halo.geometry.dispose();
    haloMat.dispose();
  }

  return {group, update, resetWaterTracking, dispose, lanternWorld};
}
