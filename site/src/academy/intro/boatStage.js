import {
  Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, Frustum, Group, InstancedMesh,
  Matrix4, Mesh, Object3D, PlaneGeometry, Points, Vector3,
} from 'three';
import {dressCrown} from '../riverFoliage.js';
import {weatherStone} from '../riverSurface.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

export function riverCenterX(z) {
  const u = z + 6.0;
  return Math.sin(u * 0.052) * 1.35 + Math.sin(u * 0.023) * 0.45;
}

export function riverHeading(z) {
  const dz = 0.25;
  const dx = riverCenterX(z - dz) - riverCenterX(z + dz);
  return Math.atan2(-dx, 2 * dz);
}

// Indexed geometry builder supporting smooth-shaded organic rocks, painterly
// alpha-cutout foliage sprigs (using foliageAtlas!), architectural timber & glowing windows.
function stageBuilder() {
  const pos = [];
  const col = [];
  const stone = [];
  const sprig = [];
  // Existing scalar channel: lantern (-1), unlit (0), laid stone (0.25)
  // or a positive integer identifying a bank of paper windows.
  const win = [];
  const indices = [];
  const blocks = [];
  // Break only between whole objects. Keep one indexed mesh and the original
  // order so neighbouring visible sections can still be submitted together.
  function endBlock() {
    const prev = blocks[blocks.length - 1];
    const start = prev?.end ?? 0;
    if (indices.length > start) blocks.push({start, end: indices.length, vertexEnd: pos.length});
  }

  function addVert(p, rgb, isStone, uvSprig, glow) {
    const id = pos.length / 3;
    pos.push(p[0], p[1], p[2]);
    col.push(rgb[0], rgb[1], rgb[2]);
    if (isStone) stone.push(rgb[0], rgb[1], rgb[2]);
    else stone.push(0, 0, 0);
    sprig.push(uvSprig[0], uvSprig[1], uvSprig[2]);
    win.push(glow);
    return id;
  }
  function hexRgb(hex) {
    return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
  }
  function tri(a, b, c, hex, isStone = false, glow = 0) {
    const rgb = hexRgb(hex);
    const i0 = addVert(a, rgb, isStone, [0, 0, 0], glow);
    const i1 = addVert(b, rgb, isStone, [0, 0, 0], glow);
    const i2 = addVert(c, rgb, isStone, [0, 0, 0], glow);
    indices.push(i0, i1, i2);
  }
  function quad(a, b, c, d, hex, isStone = false, glow = 0, uv = null) {
    const rgb = hexRgb(hex);
    // Reuse the sprig channel on solid faces for local roof and window UVs.
    const i0 = addVert(a, rgb, isStone, uv?.[0] ?? [0, 0, 0], glow);
    const i1 = addVert(b, rgb, isStone, uv?.[1] ?? [0, 0, 0], glow);
    const i2 = addVert(c, rgb, isStone, uv?.[2] ?? [0, 0, 0], glow);
    const i3 = addVert(d, rgb, isStone, uv?.[3] ?? [0, 0, 0], glow);
    indices.push(i0, i1, i2, i0, i2, i3);
  }
  // Bake the fixed tread wash into the four existing vertices. The riser
  // shades the back edge, and only the right lamp warms the exposed lip.
  function tread(a, b, c, d, hex, lampX, lampZ) {
    const base = hexRgb(hex);
    const corner = (p, rear) => {
      const r2 = (p[0] - lampX) ** 2 + (p[2] - lampZ) ** 2;
      const warmth = 1 / (1 + 1.6 * r2);
      const light = rear ? 0.68 : 0.90;
      const color = base.map((v, i) => Math.min(255, v * light + [58, 32, 10][i] * light * warmth));
      return addVert(p, color, true, [0, 0, 0], 0);
    };
    const i0 = corner(a, true), i1 = corner(b, true);
    const i2 = corner(c, false), i3 = corner(d, false);
    indices.push(i0, i1, i2, i0, i2, i3);
  }
  function box(cx, cy, cz, w, h, d, hex, rotY = 0, isStone = false, glow = 0) {
    const hw = w * 0.5, hh = h * 0.5, hd = d * 0.5;
    const ca = Math.cos(rotY), sa = Math.sin(rotY);
    const pt = (lx, ly, lz) => [cx + lx * ca - lz * sa, cy + ly, cz + lx * sa + lz * ca];
    const b0 = pt(-hw, -hh, -hd), b1 = pt(hw, -hh, -hd), b2 = pt(hw, -hh, hd), b3 = pt(-hw, -hh, hd);
    const t0 = pt(-hw, hh, -hd), t1 = pt(hw, hh, -hd), t2 = pt(hw, hh, hd), t3 = pt(-hw, hh, hd);
    quad(t0, t3, t2, t1, hex, isStone, glow);
    quad(b0, b1, b2, b3, hex, isStone, glow);
    quad(b3, t3, t2, b2, hex, isStone, glow);
    quad(b1, t1, t0, b0, hex, isStone, glow);
    quad(b0, t0, t3, b3, hex, isStone, glow);
    quad(b2, t2, t1, b1, hex, isStone, glow);
  }
  function tube(a, b, r0, r1, hex, n = 8, isStone = false, glow = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len, ty = dy / len, tz = dz / len;
    const ref = Math.abs(ty) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let ux = ref[1] * tz - ref[2] * ty, uy = ref[2] * tx - ref[0] * tz, uz = ref[0] * ty - ref[1] * tx;
    const ul = Math.hypot(ux, uy, uz) || 1;
    ux /= ul; uy /= ul; uz /= ul;
    const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
    const rgb = hexRgb(hex);
    const ring0 = [], ring1 = [];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
      ring0.push(addVert([a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0], rgb, isStone, [i / n, 0, 0], glow));
      ring1.push(addVert([b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1], rgb, isStone, [i / n, 1, 0], glow));
    }
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      indices.push(ring0[i], ring0[k], ring1[k], ring0[i], ring1[k], ring1[i]);
    }
  }
  // Smooth indexed twisted ancient trunk / overarching branch
  function limb(points, radii, hex, segs = 14, sides = 8) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)));
    const rgb = hexRgb(hex);
    const rings = [];
    const upRef = new Vector3(0, 1, 0);
    const p = new Vector3(), tan = new Vector3(), u = new Vector3(), v = new Vector3();
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      curve.getPoint(t, p);
      curve.getTangent(t, tan);
      const rPos = t * (radii.length - 1);
      const idx = Math.min(radii.length - 2, Math.floor(rPos));
      const r = radii[idx] + (radii[idx + 1] - radii[idx]) * (rPos - idx);
      // Transport the last section to avoid twists at a vertical fork.
      if (i === 0) {
        if (Math.abs(tan.dot(upRef)) > 0.92) u.set(1, 0, 0);
        else u.copy(upRef);
        u.cross(tan).normalize();
      } else {
        u.addScaledVector(tan, -tan.dot(u)).normalize();
      }
      v.crossVectors(tan, u).normalize();
      const ring = [];
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const gnarl = 1 + 0.08 * Math.sin(a * 3 + t * 9);
        ring.push(addVert([
          p.x + (u.x * ca + v.x * sa) * r * gnarl,
          p.y + (u.y * ca + v.y * sa) * r * gnarl,
          p.z + (u.z * ca + v.z * sa) * r * gnarl,
        ], rgb, false, [0, 0, 0], 0));
      }
      rings.push(ring);
    }
    for (let i = 0; i < segs; i++) {
      for (let j = 0; j < sides; j++) {
        const k = (j + 1) % sides;
        indices.push(rings[i][j], rings[i][k], rings[i + 1][k], rings[i][j], rings[i + 1][k], rings[i + 1][j]);
      }
    }
  }
  // Each outcrop has a dipping bed, a broken shoulder and a setback
  // along one fissure. Keep the random stream independent of mesh density.
  function boulder(rng, cx, cy, cz, rx, ry, rz, hex, rings = 7, sides = 14) {
    const rgb = hexRgb(hex);
    const rib = Array.from({length: sides}, () => 0.84 + rng() * 0.28);
    const tilt = (rng() - 0.5) * 0.42;
    const phase = rng() * TAU;
    if (ry < 0.55) {
      rings = ry < 0.19 ? 1 : 2;
      sides = 6;
    } else if (Math.abs(cx) > 7) {
      rings = Math.min(rings, 4);
    }
    const rows = [];
    for (let j = 0; j <= rings; j++) {
      const v = j / rings;
      const row = [];
      for (let i = 0; i < sides; i++) {
        const a = phase + i / sides * TAU;
        const x = Math.cos(a), z = Math.sin(a);
        const joint = Math.sin(3 * a + phase + v);
        const shoulder = 0.64 + 0.14 * joint;
        const run = Math.max(0, v - shoulder) / (1 - shoulder);
        const lip = 0.062 * Math.sin(j * 2.8 + a * 2);
        const r = (1 - v * 0.16 - run * 0.5 + lip) * rib[i] * (0.93 + 0.1 * joint);
        const h = (v - 0.33) * 1.18 + r * (x * tilt + z * 0.11) + joint * 0.06;
        const shade = (0.72 + v * 0.32 + 0.5 * lip) * (0.97 + 0.06 * joint);
        row.push(addVert([
          cx + rx * (x * r + v * tilt), j === 0 ? Math.min(cy + ry * h, -0.09) : cy + ry * h, cz + rz * (z * r - 0.12 * v),
        ], rgb.map(k => k * shade), true, [0, 0, 0], 0));
      }
      rows.push(row);
    }
    const cap = addVert([cx + tilt * rx, cy + ry * 0.87, cz - rz * 0.12], rgb, true, [0, 0, 0], 0);
    for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides;
      for (let j = 0; j < rings; j++) {
        indices.push(rows[j][i], rows[j + 1][k], rows[j][k], rows[j][i], rows[j + 1][i], rows[j + 1][k]);
      }
      indices.push(rows[rings][i], cap, rows[rings][k]);
    }
  }

  // Smaller stones share the main shore mesh.
  function rubbleCluster(rng, cx, cy, cz, spread, count, scale = 1.0) {
    const tones = [0x8c938f, 0x7b8483, 0x999e98, 0x6f7a7c];
    for (let i = 0; i < count; i++) {
      const a = rng() * TAU;
      const dist = (0.2 + rng() * 0.8) * spread;
      const sx = (0.20 + rng() * 0.36) * scale;
      const sy = (0.14 + rng() * 0.24) * scale;
      const sz = (0.22 + rng() * 0.34) * scale;
      boulder(rng, cx + Math.cos(a) * dist, cy + (rng() - 0.35) * 0.12, cz + Math.sin(a) * dist,
        sx, sy, sz, tones[i % tones.length], 4, 10);
    }
  }
  // Pine sprays share the atlas already used by the bank trees.
  function leafCrown(rng, cx, cy, cz, rx, ry, rz, count = 18, tintHex = 0xdbe6c8) {
    const rgb = hexRgb(tintHex);
    for (let i = 0; i < count; i++) {
      const a = i * 2.399 + rng() * 0.45;
      const low = cy < 2.3;
      const rad = Math.sqrt((i + 0.5) / count) * (low ? 0.70 : 0.82);
      const px = cx + Math.cos(a) * rx * rad;
      const py = cy + (rng() - 0.38) * ry * (1.1 - 0.35 * rad);
      const pz = cz + Math.sin(a) * rz * rad;
      const size = (0.48 + rng() * 0.34) * Math.max(rx, rz) * (low ? 0.99 : 0.68);
      const tile = Math.floor(rng() * 4); // 4 pine/foliage brush variants in top row of foliageAtlas
      const yaw = rng() * TAU;
      const tilt = (rng() - 0.35) * 0.75;
      const right = new Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      const up = new Vector3(-Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), Math.cos(yaw) * Math.sin(tilt));
      const front = new Vector3().crossVectors(right, up).normalize();
      const shade = 0.81 + rng() * 0.36;
      const cRgb = rgb.map(v => clamp(Math.round(v * shade), 0, 255));
      const uMin = tile / 4 + 0.015, uMax = (tile + 1) / 4 - 0.015;
      const vMin = 0.515, vMax = 0.985;
      // Gently cupped quad (2 triangles with bowed center) so leaves feel lush from any angle
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
        const bow = -0.04 * size;
        return [
          px + right.x * sx * size + up.x * sy * size * 0.75 + front.x * bow,
          py + right.y * sx * size + up.y * sy * size * 0.75 + front.y * bow,
          pz + right.z * sx * size + up.z * sy * size * 0.75 + front.z * bow,
        ];
      });
      // Root the brush cards in a fork so the outer fans never float
      // above an empty patch of sky when viewed from the side.
      const rootY = cy - ry * (low ? 0.96 : 0.21);
      const r = low ? 0.014 : 0.011;
      tri([cx - r, rootY, cz], [cx + r, rootY, cz], [px, py + r, pz], low ? 0x53633c : 0x614936);
      const i0 = addVert(corners[0], cRgb, false, [uMin, vMin, 1], 0);
      const i1 = addVert(corners[1], cRgb, false, [uMax, vMin, 1], 0);
      const i2 = addVert(corners[2], cRgb, false, [uMax, vMax, 1], 0);
      const i3 = addVert(corners[3], cRgb, false, [uMin, vMax, 1], 0);
      indices.push(i0, i1, i2, i0, i2, i3);
    }
  }
  // Sedges arch out of the joints between rocks.
  function grassTuft(rng, cx, cy, cz, scale = 1.0, count = 11) {
    const greens = [0x2b5a49, 0x386c52, 0x4b7c54, 0x628550, 0x224a40];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + rng() * 0.6;
      const spread = (0.025 + rng() * 0.15) * scale;
      const bx = cx + Math.cos(a) * spread;
      const bz = cz + Math.sin(a) * spread;
      const h = (0.12 + rng() * 0.26) * scale;
      const lean = (0.11 + rng() * 0.26) * scale;
      const w = 0.016 * scale;
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      const mx = bx + Math.cos(a) * lean * 0.45, mz = bz + Math.sin(a) * lean * 0.45;
      const tx = bx + Math.cos(a) * lean, tz = bz + Math.sin(a) * lean;
      const hex = greens[Math.floor(rng() * greens.length)];
      quad([bx - px, cy - 0.04, bz - pz], [bx + px, cy - 0.04, bz + pz],
        [mx + px * 0.55, cy + h * 0.91, mz + pz * 0.55], [mx - px * 0.55, cy + h * 0.91, mz - pz * 0.55], hex);
      tri([mx - px * 0.55, cy + h * 0.91, mz - pz * 0.55],
        [mx + px * 0.55, cy + h * 0.91, mz + pz * 0.55],
        [tx, cy + h * (0.78 + 0.42 * Math.sin(a)), tz], hex);
    }
  }
  // Delicate 8-sided tapered glowing warm lantern
  function addLantern(halos, x, y, z, scale = 1.0) {
    tube([x, y, z], [x, y - 0.14 * scale, z], 0.010 * scale, 0.010 * scale, 0x3b251c, 4);
    tube([x, y - 0.13 * scale, z], [x, y - 0.17 * scale, z], 0.055 * scale, 0.125 * scale, 0x493125, 8);
    tube([x, y - 0.17 * scale, z], [x, y - 0.37 * scale, z], 0.105 * scale, 0.088 * scale, 0xffd880, 8, false, -1.0);
    tube([x, y - 0.37 * scale, z], [x, y - 0.41 * scale, z], 0.098 * scale, 0.052 * scale, 0x493125, 8);
    halos.push([x, y - 0.27 * scale, z, 1.04 * scale]);
  }
  function finish() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('pigment', new BufferAttribute(new Uint8Array(col), 3, true));
    geo.setAttribute('stoneTint', new BufferAttribute(new Uint8Array(stone), 3, true));
    geo.setAttribute('sprig', new BufferAttribute(new Float32Array(sprig), 3));
    geo.setAttribute('windowGlow', new BufferAttribute(new Float32Array(win), 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    if (blocks.length) {
      endBlock();
      const vertices = geo.attributes.position.array;
      let start = 0;
      for (const block of blocks) {
        // Static needle sway is bounded by 0.026 m in x and 0.014 m in y.
        block.box = new Box3().setFromArray(vertices.subarray(start, block.vertexEnd)).expandByScalar(0.06);
        start = block.vertexEnd;
      }
    }
    geo.computeBoundingSphere();
    return geo;
  }
  return {tri, quad, tread, box, tube, limb, boulder, rubbleCluster, leafCrown, grassTuft, addLantern, endBlock, blocks, finish};
}

// One continuous pile with a cut end, rope turns and no detached rings.
function piling(b, x, z, height, lean, radius = 0.1) {
  const at = y => [x + lean * y, y, z];
  b.tube(at(-0.4), at(height), radius * 1.18, radius, 0x86614a, 8);
  b.tube(at(height - 0.015), at(height + 0.012), radius, 0, 0xae926d, 8);
  for (const off of [0.09, 0.126, 0.162]) {
    b.tube(at(height - off), at(height - off + 0.031), radius * 1.12, radius * 1.09, 0xc0a071, 7);
  }
}

function addWatersideHall(b, halos, cx, baseY, cz, width, depth, floors, rotY) {
  const ca = Math.cos(rotY), sa = Math.sin(rotY);
  const toWorld = (lx, ly, lz) => [cx + lx * ca - lz * sa, baseY + ly, cz + lx * sa + lz * ca];

  // Keep the foundation within the hall footprint. Even the raised gallery
  // has to reach below the waterline, with the channel open behind it.
  const top = baseY + 0.10, footing = -0.35;
  b.box(cx, (top + footing) / 2, cz, width + 0.65, top - footing, depth + 0.65, 0x768585, rotY, true, 0.25);
  b.box(cx, top - 0.09, cz, width + 0.82, 0.14, depth + 0.82, 0x929894, rotY, true);

  let y = 0.1;
  for (let f = 0; f < floors; f++) {
    const s = 1 - f * 0.08;
    const w = width * s;
    const d = depth * s;
    const h = f === 0 ? 2.22 : 2.02;

    // Window coordinates follow the rotated walls, so a room stays lit
    // continuously around a pane, including on the return elevation.
    for (const side of [-1, 1]) {
      for (const front of [true, false]) {
        const corner = (u, v) => front
          ? toWorld(u * w * 0.45, y + v * h, side * d * 0.45)
          : toWorld(side * w * 0.45, y + v * h, u * d * 0.45);
        const bays = front ? 3 : 2;
        b.quad(corner(-1, 0.25), corner(1, 0.25), corner(1, 0.86), corner(-1, 0.86),
          0xffe096, false, 1 + f + (front ? 0 : 2) + (baseY > 1.2 ? 4 : 0),
          [[0, 0, 0], [bays, 0, 0], [bays, 1, 0], [0, 1, 0]]);
      }
    }
    b.box(cx, baseY + y + h * 0.28, cz, w * 0.96, 0.075, d * 0.96, 0x895036, rotY);
    b.box(cx, baseY + y + h * 0.14, cz, w * 0.93, h * 0.28, d * 0.93, 0x41241d, rotY, false, 0);
    b.box(cx, baseY + y + h * 0.92, cz, w * 0.98, h * 0.18, d * 0.98, 0x351f19, rotY, false, 0);

    for (const sx of [-0.48, -0.16, 0.16, 0.48]) {
      for (const sz of [-0.48, 0.48]) {
        const p = toWorld(sx * w, y + h * 0.5, sz * d);
        b.box(p[0], p[1], p[2], 0.13, h, 0.13, 0x6b2f23, rotY, false, 0);
      }
    }
    if (f > 0) {
      b.box(cx, baseY + y - 0.04, cz, w + 0.62, 0.14, d + 0.62, 0x573223, rotY, false, 0);
      const railFront = toWorld(0, y + 0.34, d * 0.5 + 0.27);
      b.box(railFront[0], railFront[1], railFront[2], w + 0.54, 0.08, 0.08, 0x7a3825, rotY, false, 0);
    }

    // Sweeping upturned slate-blue roof with fascia lip & ridge beam
    const eaveY = y + h + 0.02;
    const eaveW = w * 0.66;
    const eaveD = d * 0.68;
    const ridgeH = f === floors - 1 ? 1.52 : 0.92;
    const ridgeW = f === floors - 1 ? w * 0.34 : w * 0.50;
    const segs = 10;
    const tile = (u, v) => [u * 15, v * 8, -1];

    for (const side of [-1, 1]) {
      for (let i = 0; i < segs; i++) {
        const u0 = (i / segs) * 2 - 1;
        const u1 = ((i + 1) / segs) * 2 - 1;
        const roofPt = (u, v, drop = 0) => {
          const upturn = Math.pow(Math.abs(u), 3.0) * Math.pow(v, 2.0) * 0.44;
          const sag = Math.pow(1 - v, 1.65) * ridgeH;
          const lx = u * (ridgeW + (eaveW - ridgeW) * v);
          const lz = side * (eaveD * v);
          return toWorld(lx, eaveY + sag + upturn + drop, lz);
        };
        for (let r = 0; r < 4; r++) {
          const v0 = r / 4, v1 = (r + 1) / 4;
          b.quad(roofPt(u0, v1), roofPt(u1, v1), roofPt(u1, v0), roofPt(u0, v0), 0x355365, false, 0,
            [tile(u0, v1), tile(u1, v1), tile(u1, v0), tile(u0, v0)]);
        }
        // Thick dark eave fascia lip & warm timber soffit underside
        b.quad(roofPt(u0, 1, 0), roofPt(u1, 1, 0), roofPt(u1, 1, -0.11), roofPt(u0, 1, -0.11), 0x263d47, false, 0,
          [tile(u0, 1), tile(u1, 1), tile(u1, 1.04), tile(u0, 1.04)]);
        b.quad(roofPt(u0, 1, -0.11), roofPt(u1, 1, -0.11), roofPt(u1, 0.65, -0.18), roofPt(u0, 0.65, -0.18), 0x5c3424, false, 0);
      }
    }
    // Close the hipped ends along the same eased curve as the roof.
    for (const sx of [-1, 1]) {
      const hip = (side, v) => toWorld(sx * (ridgeW + (eaveW - ridgeW) * v),
        eaveY + (1 - v) ** 1.65 * ridgeH + v * v * 0.44, side * eaveD * v);
      for (let i = 0; i < 4; i++) {
        const v = i / 4;
        b.quad(hip(-1, v), hip(1, v), hip(1, v + 0.25), hip(-1, v + 0.25), 0x29414d);
      }
    }
    if (f === floors - 1) {
      b.tube(toWorld(-ridgeW, eaveY + ridgeH + 0.05, 0), toWorld(ridgeW, eaveY + ridgeH + 0.05, 0), 0.08, 0.08, 0x172b38, 6);
    }

    const lanternCount = Math.max(2, Math.round(w / 1.65));
    for (let k = 0; k < lanternCount; k++) {
      const frac = lanternCount === 1 ? 0 : (k / (lanternCount - 1)) * 2 - 1;
      const lp = toWorld(frac * (eaveW * 0.76), eaveY - 0.04, eaveD * 0.85);
      b.addLantern(halos, lp[0], lp[1], lp[2], 0.88);
    }

    y += h + 0.60;
  }
}

// uReflection negates world Y in the vertex shader. Three only tests
// upright geometry, so perform this selection again for the mirrored pass.
function shoreVisibility(bank, blocks) {
  const projection = new Matrix4();
  const flipY = new Matrix4().makeScale(1, -1, 1);
  const frustum = new Frustum();
  const fixed = [], batches = [];
  const spans = blocks.map(() => ({start: 0, count: 0, materialIndex: 0}));
  bank.frustumCulled = false;

  function track(mesh, transforms) {
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    mesh.frustumCulled = false;
    if (!transforms) {
      mesh.updateMatrix();
      fixed.push({mesh, box: geo.boundingBox.clone().applyMatrix4(mesh.matrix).expandByScalar(0.06)});
      return;
    }
    // Wind in the instance shader is applied after scaling (up to 0.05 m).
    const boxes = transforms.map(m => geo.boundingBox.clone().applyMatrix4(m).expandByScalar(0.10));
    batches.push({mesh, boxes, transforms, order: transforms.map((_, i) => i)});
  }

  function select(camera, reflected) {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (reflected) projection.multiply(flipY);
    frustum.setFromProjectionMatrix(projection);
    const groups = bank.geometry.groups;
    let n = 0, end = -1;
    for (const block of blocks) {
      if (!frustum.intersectsBox(block.box)) continue;
      if (block.start !== end) {
        const span = spans[n];
        span.start = block.start;
        groups[n++] = span;
      }
      end = block.end;
      groups[n - 1].count = end - groups[n - 1].start;
    }
    groups.length = n;
    bank.visible = n !== 0;
    for (const {mesh, box} of fixed) mesh.visible = frustum.intersectsBox(box);
    for (const {mesh, boxes, transforms, order} of batches) {
      let count = 0, changed = false;
      for (let i = 0; i < boxes.length; i++) {
        if (!frustum.intersectsBox(boxes[i])) continue;
        if (order[count] !== i) {
          mesh.setMatrixAt(count, transforms[i]);
          order[count] = i;
          changed = true;
        }
        count++;
      }
      mesh.visible = count > 0;
      mesh.count = count;
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {track, select};
}

export function buildBoatStage(scene, worldMat, haloMat, moteMat, compact) {
  const rng = makeRng(20261228);
  const b = stageBuilder();
  const halos = [];
  const staticGroup = new Group();
  const upgradesGroup = new Group();
  const glbAnchors = [];

  // =========================================================================
  // 1. FOREGROUND OCCLUSION & REVEAL (z = +16 .. -6)
  // =========================================================================
  const rightPilings = [
    [4.45, 11.4, 1.35], [4.95, 10.6, 1.05], [4.62, 9.7, 1.52],
    [4.18, 5.2, 1.18], [4.55, 4.4, 0.92],
  ];
  for (const [px, pz, ph] of rightPilings) {
    piling(b, px, pz, ph, (rng() - 0.5) * 0.08, 0.09 + 0.016 * rng());
  }
  // The lamp sits on a short arm on the channel side of the last post.
  b.box(4.46, 1.50, 9.7, 0.50, 0.06, 0.07, 0x946847);
  b.tube([4.56, 1.28, 9.7], [4.37, 1.5, 9.7], 0.022, 0.024, 0x8d663e, 5);
  b.addLantern(halos, 4.26, 1.49, 9.70, 0.86);

  // An old water pine comes out of a split in the bank. Keep a light gap
  // between the lower needles and the bridge rail.
  const barkHex = 0x805c43;
  const twigHex = 0x725642;
  b.limb([[7.5, 0.0, 8.8], [7.0, 1.1, 8.6], [6.98, 1.82, 8.4],
    [6.02, 2.62, 8.0], [5.7, 3.2, 7.6], [4.75, 3.49, 7.45], [3.94, 3.38, 7.6]],
    [0.24, 0.17, 0.13, 0.091, 0.069, 0.034, 0.009], barkHex, 16, 7);
  b.limb([[6.99, 1.78, 8.44], [6.3, 1.97, 8.8], [5.74, 2.45, 8.9], [5.11, 2.52, 9.2]],
    [0.088, 0.059, 0.032, 0.008], barkHex, 9, 5);
  b.limb([[6.0, 2.6, 8.0], [6.45, 3.14, 7.75], [6.34, 3.7, 7.7]], [0.064, 0.038, 0.01], twigHex, 6, 5);
  b.limb([[5.75, 3.13, 7.64], [4.96, 3.04, 7.32], [4.47, 3.26, 7.25], [3.42, 3.15, 7.04]],
    [0.055, 0.035, 0.02, 0.006], twigHex, 7, 5);
  b.limb([[4.86, 3.46, 7.46], [4.39, 3.95, 7.64], [3.98, 4.1, 7.83]], [0.029, 0.019, 0.007], twigHex, 5, 5);
  b.leafCrown(rng, 6.03, 3.67, 7.68, 1.17, 0.58, 0.78, 14, 0xadd4bc);
  b.leafCrown(rng, 4.32, 3.99, 7.86, 1.16, 0.51, 0.72, 18, 0xc7e0ce);
  b.leafCrown(rng, 3.87, 3.32, 7.25, 0.93, 0.33, 0.72, 17, 0xbfd9ca);
  b.leafCrown(rng, 5.59, 2.59, 9.08, 0.97, 0.38, 0.6, 10, 0x99b8aa);

  b.endBlock();
  // Left-bank foreground pilings, chiseled limestone boulders, shore rubble & tapering pine branch
  b.boulder(rng, -6.24, 0.12, 4.4, 1.67, 1.85, 1.65, 0x7c8984, 7, 14);
  const bank = makeRng(411);
  b.boulder(bank, -5.12, 0.12, 4.74, 1.06, 1.21, 1.48, 0x829288, 5, 9);
  b.boulder(bank, -4.27, 0.06, 4.62, 0.75, 0.52, 1.26, 0x899390);
  b.boulder(bank, -6.32, 0.1, 5.86, 1.32, 0.64, 0.84, 0x96a196, 4, 9);
  b.rubbleCluster(bank, -4.7, 0.05, 5.82, 1.02, 10, 0.79);
  b.rubbleCluster(bank, -3.92, 0.02, 4.34, 0.89, 6, 0.55);
  b.endBlock();
  for (const [x, y, z, w] of [
    [-6.5, 1.57, 4.78, 1.02], [-5.6, 1.13, 5.2, 0.76], [-4.65, 0.45, 5.2, 0.45],
    [-4.64, 0.56, 3.46, 0.7], [6.38, 0.65, 9.1, 0.84], [5.5, 0.31, 9.2, 0.52],
  ]) {
    b.leafCrown(bank, x, y, z, w, w * 0.47, w * 0.7, 9, 0xd4e3b6);
    b.grassTuft(bank, x - 0.12, y - 0.09, z + w * 0.6, w + 0.26, 8);
  }
  b.boulder(rng, -4.6, 0.04, 2.4, 1.20, 0.65, 1.30, 0x929995, 6, 12);
  b.rubbleCluster(rng, -4.6, 0.02, 3.5, 1.4, 6, 1.0);
  b.rubbleCluster(rng, 5.2, 0.04, 9.6, 1.8, 7, 1.1);
  b.grassTuft(rng, -4.8, 0.42, 2.8, 0.95, 10);
  b.grassTuft(rng, 5.6, 0.48, 8.8, 0.95, 10);
  b.endBlock();
  b.tube([-4.2, -0.5, 1.8], [-4.15, 1.15, 1.85], 0.10, 0.085, 0x523c30, 7);
  b.limb([[-7.22, 0.11, 2.74], [-6.88, 1.43, 2.44], [-6.34, 1.75, 2.62],
    [-6.12, 2.28, 2.36], [-5.54, 2.55, 2.14], [-4.84, 2.47, 1.92], [-4.0, 2.67, 1.65]],
    [0.2, 0.14, 0.11, 0.073, 0.046, 0.033, 0.008], barkHex, 15, 7);
  b.limb([[-6.34, 1.75, 2.62], [-5.74, 1.76, 2.96], [-5.34, 2.05, 3.28]],
    [0.05, 0.036, 0.012], twigHex, 6, 5);
  b.limb([[-5.55, 2.55, 2.14], [-5.38, 3.12, 2.02], [-4.55, 3.35, 1.68]],
    [0.044, 0.028, 0.01], twigHex, 6, 5);
  b.leafCrown(bank, -5.36, 2.04, 3.28, 0.86, 0.38, 0.67, 10, 0xb4d1ad);
  b.leafCrown(rng, -4.95, 3.28, 1.85, 1.27, 0.52, 0.84, 13, 0xabbfae);
  b.leafCrown(rng, -4.21, 2.68, 1.68, 1.03, 0.39, 0.7, 14, 0xc3dbcb);

  // Varied angular channel limestone outcrops leading toward bridge (broken silhouette heights, no repeated pointy cones!)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      // The nearest pair leaves the opening view before the rest of the bank.
      if (i === 0 || i === 2 || i === 5) b.endBlock();
      const rz = 17 - i * 4.4 + (rng() - 0.5) * 1.2;
      const rx = riverCenterX(rz) + side * (8.1 + rng() * 2.2);
      const isLowShelf = i % 3 === 1;
      const rRx = (isLowShelf ? 2.6 : 2.1) + rng() * 1.0;
      const rRy = (isLowShelf ? 1.05 : 1.55) + rng() * 1.1;
      const rRz = 2.3 + rng() * 1.0;
      b.boulder(rng, rx, 0.25, rz, rRx, rRy, rRz, i % 2 ? 0x828c8b : 0x8e9692, 6, 12);
      if (i % 2 === 0 && Math.abs(rz + 6) > 4.0) {
        b.rubbleCluster(rng, rx - side * 1.8, 0.02, rz + 0.6, 1.1, 4, 0.9);
      }
    }
  }

  b.endBlock();
  // Bridge lanterns & instant lightweight arch placeholder
  b.addLantern(halos, -4.05, 5.15, -4.35, 1.15);
  b.addLantern(halos, 4.05, 5.15, -4.35, 1.15);
  const bridgePlaceholder = stageBuilder();
  for (let i = 0; i < 18; i++) {
    const a0 = Math.PI * (i / 18 - 0.5), a1 = Math.PI * ((i + 1) / 18 - 0.5);
    const x0 = 7.7 * Math.sin(a0), y0 = 4.95 * Math.cos(a0) - 0.45;
    const x1 = 7.7 * Math.sin(a1), y1 = 4.95 * Math.cos(a1) - 0.45;
    const d0 = 5.28 - 3.75 * (x0 / 11) ** 2, d1 = 5.28 - 3.75 * (x1 / 11) ** 2;
    bridgePlaceholder.quad([x0, y0, -7.0], [x1, y1, -7.0], [x1, y1, -5.0], [x0, y0, -5.0], 0x6c726d, true);
    for (const sz of [-7.0, -5.0]) {
      bridgePlaceholder.quad([x0, y0, sz], [x1, y1, sz], [x1, d1, sz], [x0, d0, sz], 0xb4b19f, true);
    }
  }
  const bridgeProxyMesh = new Mesh(bridgePlaceholder.finish(), worldMat);
  upgradesGroup.add(bridgeProxyMesh);
  glbAnchors.push({name: 'Bridge', pos: [0, 0, -6], scale: 1.0, rotY: 0, proxy: bridgeProxyMesh});

  // =========================================================================
  // 2. Landing and waterside garden at 问津渡
  // =========================================================================
  b.endBlock();
  const promX = -5.4, promZ = -35.8;
  b.boulder(rng, promX - 0.42, 0.32, promZ - 0.1, 3.6, 1.81, 3.19, 0x81938b, 7, 14);
  b.boulder(rng, promX - 2.7, 0.55, promZ + 1.4, 2.35, 1.35, 2.15, 0x82918f, 6, 12);
  b.boulder(rng, promX - 3.4, 0.55, promZ - 0.7, 1.90, 2.05, 1.95, 0x83918b, 6, 12);
  b.boulder(rng, promX + 3.55, 0.22, promZ + 0.55, 1.35, 0.72, 1.25, 0x899895, 6, 12);
  b.boulder(rng, promX - 0.85, 0.14, promZ + 4.35, 1.25, 0.52, 1.15, 0x93a19c, 5, 12);
  b.boulder(rng, promX - 2.55, 0.08, promZ + 4.10, 1.15, 0.46, 1.10, 0x839290, 5, 12);

  // Varied angular shoreline rubble & stepping stones cradling pavilion promontory & step flanks (strictly clear of step treads!)
  b.rubbleCluster(rng, promX - 1.55, 0.06, promZ + 4.35, 1.35, 7, 1.05);
  b.rubbleCluster(rng, promX - 3.65, 0.10, promZ + 2.55, 1.25, 6, 1.10);
  b.rubbleCluster(rng, promX + 3.85, 0.08, promZ + 1.85, 1.15, 6, 0.95);
  b.rubbleCluster(rng, promX + 3.65, 0.04, promZ + 4.45, 0.85, 4, 0.82);
  b.rubbleCluster(rng, 2.15, 0.04, -36.5, 1.30, 5, 0.95);

  // Kiosk's lower course is 2 * 1.07 * 1.52 wide. Tie it to the
  // bank and bury the backs of the risers in a continuous masonry core.
  b.box(promX, 0.83, promZ, 3.43, 2.1, 3.43, 0x79807a, -0.34, true, 0.25);
  b.box(promX, 1.77, promZ, 3.5, 0.14, 3.5, 0x697770, -0.34, true);
  const lampX = promX + 3.5, lampZ = promZ + 4;
  const stone = makeRng(5677);
  const course = t => {
    const x = promX + 1.34 + t * 1.76 + Math.sin(t * Math.PI) * 0.32;
    const z = promZ + 1.34 + t * 3.15;
    const angle = 0.47 - 0.25 * t;
    return (u, h, d = 0) => [
      x + u * Math.cos(angle) + d * Math.sin(angle), h,
      z - u * Math.sin(angle) + d * Math.cos(angle),
    ];
  };
  for (let i = 0; i < 11; i++) {
    const t = i / 10, h = 2.10 - t * 2.18;
    const front = course(t + 0.05), rear = course(t - 0.05);
    const w = 0.73 + 0.12 * t + 0.025 * stone();
    const tint = [0xbab5a4, 0xb3b2a2, 0xc2bdaf][i % 3];
    // Cut-stone curbs follow the grade. Short bevels catch the sky
    // between the planting and the worn central path.
    if (i < 9) {
      for (const side of [-1, 1]) {
        if (side === 1 && i > 5) continue;
        const lo = side * (w - 0.02), hi = side * (w + 0.16);
        const crown = h + 0.08 + 0.03 * Math.sin(i * 3);
        const start = rear(lo, crown, -0.02), end = front(lo, crown - 0.1);
        b.quad(start, end, front(hi, crown - 0.105), rear(hi, crown, -0.02), 0x92978a, true);
        b.quad(end, front(hi, crown - 0.105), front(hi, h - 0.29), front(lo, h - 0.29), 0x808779, true);
        for (const x of [lo, hi]) b.quad(front(x, crown - 0.1), rear(x, crown, -0.02),
          rear(x, h - 0.32, -0.02), front(x, h - 0.29), 0x70786e, true);
      }
    }
    // A worn, slightly bowed nosing. Each cross-section runs all the way
    // through the slab, with a darker bed joint under the projecting lip.
    let prev;
    for (const f of [-1, -0.78, -0.3, 0.1, 0.62, 0.91, 1]) {
      const x = f * w;
      const y = h - 0.013 * (1 - f * f) - 0.011 * stone();
      const wear = 0.010 + stone() * 0.026;
      const row = [rear(x, h, -0.04), front(x, y, -wear), front(x, y - wear),
        front(x, h - 0.15, -0.006), front(x, h - 0.17, -0.034),
        front(x, h - 0.17, -0.061), front(x, h - 0.27, -0.061)];
      if (prev) {
        b.tread(prev[0], row[0], row[1], prev[1], tint, lampX, lampZ);
        const tones = [0xb8b5a3, tint, 0x727672, 0x4e5652, 0x767972];
        tones.forEach((hex, j) => b.quad(prev[j + 1], row[j + 1], row[j + 2], prev[j + 2], hex, true));
      }
      if (Math.abs(f) === 1) {
        b.quad(row[0], row[1], row[3], rear(x, h - 0.17, -0.04), 0x878b80, true);
        b.quad(rear(x * 0.94, h - 0.09, -0.08), front(x * 0.94, h - 0.09, -0.04),
          front(x * 0.94, -0.29), rear(x * 0.94, -0.29, -0.08), 0x687575, true, 0.25);
      }
      prev = row;
    }
    // Rough shoulders follow the stonework down to the water. Keep the
    // walking line and lamp clear, especially on the last three steps.
    if (i % 2 === 0) {
      const [x, , z] = front(-w - 0.44, 0);
      b.boulder(stone, x, 0.04, z, 0.68, Math.max(0.25, h * 0.89), 0.79, 0x778581, 4, 8);
      if (i < 9) b.grassTuft(stone, x, h * 0.64, z + 0.18, 0.78, 10);
    }
  }
  // Squat stone lantern with a foot and a cap instead of a floating flame.
  for (const [y, w, h, hex] of [[0.1, 0.55, 0.42, 0x788381], [0.52, 0.31, 0.53, 0x909589],
    [0.79, 0.47, 0.105, 0xb2ae9d], [1.16, 0.47, 0.072, 0x626d68]]) {
    b.box(lampX, y, lampZ, w, h, w, hex, -0.22, true);
  }
  for (const dx of [-0.13, 0.13]) b.box(lampX + dx, 0.98, lampZ, 0.036, 0.34, 0.036, 0x583c26);
  b.tube([lampX, 1.18, lampZ], [lampX, 1.32, lampZ], 0.32, 0.058, 0x526262, 6, true);
  b.addLantern(halos, lampX, 1.27, lampZ, 1.08);

  // Sculpted gnarled ancient tree leaning over the lone pavilion
  const tx = promX - 2.15, ty = 1.35, tz = promZ - 0.95;
  b.limb(
    [[tx, ty - 0.4, tz], [tx - 0.15, ty + 1.3, tz - 0.1], [tx + 0.35, ty + 2.8, tz + 0.15],
     [tx + 1.15, ty + 4.0, tz + 0.35], [tx + 0.55, ty + 5.1, tz + 0.2]],
    [0.44, 0.34, 0.25, 0.17, 0.08],
    0x3d3028, 18, 8,
  );
  b.limb(
    [[tx + 0.35, ty + 2.8, tz + 0.15], [tx - 1.1, ty + 3.6, tz + 0.5], [tx - 2.4, ty + 3.95, tz + 0.8]],
    [0.18, 0.11, 0.04],
    0x3d3028, 10, 6,
  );
  b.limb(
    [[tx + 0.85, ty + 3.65, tz + 0.3], [tx + 2.25, ty + 4.35, tz + 0.65], [tx + 3.25, ty + 4.65, tz + 0.9]],
    [0.16, 0.095, 0.035],
    0x3d3028, 10, 6,
  );
  b.limb(
    [[tx + 0.55, ty + 4.8, tz + 0.2], [tx - 0.5, ty + 5.7, tz - 0.2], [tx - 1.5, ty + 6.0, tz - 0.1]],
    [0.12, 0.075, 0.03],
    0x3d3028, 8, 6,
  );
  b.leafCrown(rng, tx - 1.7, ty + 4.1, tz + 0.65, 2.0, 0.95, 1.5, 20, 0xd8e0b8);
  b.leafCrown(rng, tx - 0.1, ty + 5.6, tz + 0.15, 2.3, 1.15, 1.8, 22, 0xe2e4be);
  b.leafCrown(rng, tx + 2.0, ty + 4.8, tz + 0.55, 1.9, 0.88, 1.45, 18, 0xd4deb6);

  // Spreading roots and staggered fans of leaves in the rock joints.
  b.limb([[tx, 2.96, tz], [tx + 0.04, 1.94, tz + 1], [tx + 0.42, 1.56, tz + 2.46],
    [tx + 1.3, 1.06, tz + 3.07]], [0.23, 0.18, 0.1, 0.028], barkHex, 9, 6);
  b.endBlock();
  for (const [x, z, h, w, d] of [
    [-7.34, -33.7, 1.6, 1.47, 1.06], [-6.18, -33.53, 1.84, 1.12, 0.89],
    [-5.1, -33.5, 1.47, 0.93, 0.98], [-4.87, -32.79, 0.88, 1.21, 0.71],
    [-5.73, -32.29, 0.73, 0.8, 0.6], [-4.33, -32.15, 0.39, 0.87, 0.61],
    [-3.8, -31.9, 0.2, 0.51, 0.44], [-1.23, -32.84, 0.56, 0.77, 0.92],
    [4.78, -33.01, 0.73, 1.1, 0.89], [6.05, -32.45, 0.58, 1.23, 0.82],
    [3.27, -46.34, 1.22, 1.32, 1.77],
  ]) {
    b.boulder(stone, x, 0.04, z, w, h, d, 0x829185, 4, 9);
    b.rubbleCluster(stone, x + w * 0.27, 0.04, z + d * 0.88, w * 0.7, 5, 0.75);
    const bush = w * (0.59 + stone() * 0.30);
    b.leafCrown(stone, x, h * 0.81, z, bush, bush * 0.69, bush, 14, 0xd9e5a4);
    b.grassTuft(stone, x + 0.21, h * 0.62, z + d * 0.41, 0.5 + stone() * 0.48, 10);
  }
  b.leafCrown(stone, -1.94, 0.92, -34.95, 1.12, 0.52, 0.98, 15, 0xc9d8b0);
  b.leafCrown(stone, -7.37, 1.94, -34.4, 1.24, 0.64, 0.76, 14, 0xbad39e);

  b.endBlock();
  // Keep the ferry approach open. Cup the pads and fold overlapping
  // petals around a small heart, rather than scattering spikes.

  const lotusClusters = [
    {cx: promX - 1.6, cz: promZ + 5.4, r: 2.1, count: 22},
    {cx: promX + 1.2, cz: promZ + 5.6, r: 1.6, count: 16},
    {cx: promX - 4.8, cz: promZ + 3.6, r: 1.8, count: 14},
  ];
  let lotusIdx = 0;
  for (const cl of lotusClusters) {
    for (let i = 0; i < cl.count; i++) {
      const a = rng() * TAU;
      const distR = Math.pow(rng(), 0.72) * cl.r;
      const lx = cl.cx + Math.cos(a) * distR;
      const lz = cl.cz + Math.sin(a) * distR;
      if (lx > -3.48 || lz > -29.56) continue;
      // Varied natural pad sizes (small young pads + broader mature pads) with a classic V-notch!
      const padR = 0.09 + Math.pow(rng(), 1.3) * 0.24;
      const padSeg = 9;
      const notch = rng() * TAU;
      const padHex = [0x527e54, 0x396950, 0x4a8464][lotusIdx % 3];
      const center = [lx, 0.022, lz];
      const rim = angle => [lx + Math.cos(angle) * padR, 0.034 + padR *
        (0.08 + 0.091 * Math.sin(3 * angle) + 0.054 * Math.cos(angle)), lz + Math.sin(angle) * padR];
      for (let k = 0; k < padSeg; k++) {
        const step = (TAU - 0.48) / padSeg;
        b.tri(center, rim(notch + k * step), rim(notch + (k + 1) * step), padHex);
      }
      if (lotusIdx % 6 === 1 || (lx > -4.6 && lz > -30.2 && lotusIdx % 2 === 1)) {
        const bud = 0.73 + stone() * 0.4;
        const pt = (angle, radius, y) => [lx + bud * radius * Math.cos(angle), 0.046 + y * bud, lz + bud * radius * Math.sin(angle)];
        for (let j = 0; j < 10; j++) {
          const a = j * 2.4, outer = j < 6;
          const tip = pt(a, outer ? 0.132 : 0.064, outer ? 0.082 : 0.14);
          const l = pt(a - 0.59, outer ? 0.084 : 0.058, outer ? 0.043 : 0.088);
          const r = pt(a + 0.59, outer ? 0.084 : 0.058, outer ? 0.043 : 0.088);
          const crest = pt(a, outer ? 0.104 : 0.064, outer ? 0.079 : 0.13);
          b.tri(center, l, r, 0xda9695);
          b.tri(l, crest, r, 0xeeb6ac);
          b.tri(l, tip, crest, 0xfbbab1);
          b.tri(crest, tip, r, 0xffe3cd);
        }
      }

      lotusIdx++;
    }
  }

  b.addLantern(halos, promX, 3.60, promZ, 1.38);
  glbAnchors.push({name: 'Kiosk', pos: [promX, 1.88, promZ], scale: 1.52, rotY: 0.34});

  // =========================================================================
  // 3. Pile-supported wharf and two staggered galleries.
  // =========================================================================
  b.endBlock();
  const pierX = 3.5, pierZ = -34.2;
  for (const side of [-1.12, 1.12]) {
    b.box(pierX + side, 0.43, pierZ - 2.7, 0.15, 0.19, 5.78, 0x624735);
  }
  for (let i = 0; i < 16; i++) {
    const pz = pierZ - i * 0.36;
    b.box(pierX, 0.56, pz, 2.75, 0.10, 0.342, i % 2 ? 0x886343 : 0x785741);
  }
  for (let p = 0; p < 4; p++) {
    const pz = pierZ + 0.10 - p * 1.6;
    for (const side of [-1.2, 1.2]) {
      piling(b, pierX + side, pz, side < 0 && p % 2 === 0 ? 1.28 : 1.04, 0.0);
    }
    b.box(pierX, 0.39, pz, 2.56, 0.24, 0.18, 0x644634);
    if (p === 0 || p === 2) b.addLantern(halos, pierX - 1.2, 1.65, pz, 0.94);
  }
  for (let j = 0; j < 2; j++) {
    b.box(4.18 + j * 0.26, 0.68 + j * 0.135, -35.4, 0.33, 0.15, 1.65, 0x805d3e, 0.14);
  }
  b.box(8.8, 0.35, -39.5, 7.6, 1.35, 13.5, 0x728081, 0.14, true, 0.25);

  // Only two spaced, staggered waterside galleries on the right bank — generous open water left!
  addWatersideHall(b, halos, 8.2, 1.02, -36.6, 4.6, 3.2, 2, -0.36);
  addWatersideHall(b, halos, 5.8, 1.50, -47.8, 4.8, 3.4, 2, -0.18);

  b.endBlock();
  // Defect (a) FIX: Broad, terraced cliff plinth grounding BOTH Terrace & Library deeply into y < 0 water
  // from every desktop, portrait & landscape angle so zero distant mountain ever leaks under the base!
  b.box(11.6, 0.95, -45.5, 5.2, 2.75, 5.2, 0x657475, -0.30, true, 0);
  b.box(3.2, 1.35, -59.5, 6.4, 3.65, 6.2, 0x5c6e71, 0.08, true, 0);
  b.boulder(rng, 3.2, 1.30, -59.5, 6.4, 2.35, 5.8, 0x5a7072, 6, 12);
  b.boulder(rng, 0.6, 0.55, -57.4, 3.6, 1.45, 3.4, 0x566c6f, 5, 10);
  b.boulder(rng, 6.4, 0.80, -56.8, 4.2, 1.75, 3.8, 0x566c6f, 5, 10);
  glbAnchors.push({name: 'Terrace', pos: [11.6, 2.15, -45.5], scale: 1.72, rotY: -0.30});
  glbAnchors.push({name: 'Library', pos: [3.2, 3.05, -59.5], scale: 1.92, rotY: 0.08});
  b.addLantern(halos, 11.6, 5.1, -43.8, 1.15);
  b.addLantern(halos, 3.2, 6.6, -57.6, 1.25);

  // =========================================================================
  // 4. Successive folded ridges in the last light.
  // =========================================================================
  b.endBlock();
  function undulatingRange(cz, spanX, baseH, depth, hex, profileFn) {
    const cols = 152;
    let prev;
    for (let c = 0; c <= cols; c++) {
      const f = c / cols * 2 - 1;
      const u = f * (0.39 + 0.61 * Math.abs(f));
      const a = u * 52 + cz;
      const folds = Math.sin(a) + 0.48 * Math.sin(2.47 * a) + 0.23 * Math.sin(5.64 * a);
      const x = u * spanX;
      const h = Math.max(0.08, profileFn(u) + folds * 0.020 + 0.006 * Math.sin(c * 2.42)) * baseH;
      const row = [0, 0.55, 1].map(v => [
        x + (1 - v) * 3 * Math.sin(u * 12), v * h - 1.4,
        cz + (1 - v) * depth * (0.85 + 0.15 * Math.cos(u * 4.5)) + 0.54 * folds,
      ]);
      if (prev) {
        for (let i = 0; i < 2; i++) b.quad(prev[i], row[i], row[i + 1], prev[i + 1], hex);
      }
      prev = row;
    }
  }
  // Layer 1 (Near-mid range, z=-96m, firmer cool slate-blue): gentle valley saddle behind bridge arch & pavilion,
  // flanked by organically rolling multi-peak shoulders left and right!
  undulatingRange(-96, 128, 22, 16, 0x243f52, u => {
    const saddle = 0.42 + 0.58 * (1 - Math.exp(-Math.pow((u + 0.04) / 0.34, 2)));
    const waves = 0.58 + 0.24 * Math.sin(u * 7.8 + 0.8) + 0.16 * Math.cos(u * 13.4 - 0.6) + 0.10 * Math.sin(u * 21.0 + 1.5);
    const taper = Math.pow(Math.max(0, 1 - u * u * 0.92), 0.45);
    return saddle * waves * taper;
  });
  // Layer 2 (Far range, z=-152m, softer pale misty celadon-blue): higher undulating peaks rising gently
  // behind the Layer-1 saddles, backlit by the luminous twilight horizon sky band!
  undulatingRange(-152, 168, 33, 22, 0x385c70, u => {
    const peaks = 0.54 + 0.26 * Math.cos(u * 5.6 - 0.55) + 0.18 * Math.sin(u * 11.2 + 1.4) + 0.09 * Math.cos(u * 18.5 + 0.4);
    const vistaDip = 0.72 + 0.28 * (1 - Math.exp(-Math.pow((u - 0.08) / 0.28, 2)));
    const taper = Math.pow(Math.max(0, 1 - u * u * 0.94), 0.40);
    return peaks * vistaDip * taper;
  });

  const staticMesh = new Mesh(b.finish(), [worldMat]);
  const visibility = shoreVisibility(staticMesh, b.blocks);
  staticGroup.add(staticMesh);

  const haloInst = new InstancedMesh(new PlaneGeometry(1, 1), haloMat, halos.length);
  const hMat = new Matrix4();
  halos.forEach(([x, y, z, s], i) => {
    haloInst.setMatrixAt(i, hMat.makeScale(s, s, s).setPosition(x, y, z));
  });
  haloInst.frustumCulled = false;
  staticGroup.add(haloInst);

  const moteCount = compact ? 16 : 26;
  const motePos = new Float32Array(moteCount * 3);
  const motePhase = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    const anchor = halos[i % halos.length];
    motePos[i * 3] = anchor[0] + (rng() - 0.5) * 4.2;
    motePos[i * 3 + 1] = Math.max(0.45, anchor[1] + (rng() - 0.35) * 2.4);
    motePos[i * 3 + 2] = anchor[2] + (rng() - 0.5) * 4.2;
    motePhase[i] = rng();
  }
  const moteGeo = new BufferGeometry();
  moteGeo.setAttribute('position', new BufferAttribute(motePos, 3));
  moteGeo.setAttribute('aPhase', new BufferAttribute(motePhase, 1));
  const motes = new Points(moteGeo, moteMat);
  motes.frustumCulled = false;
  staticGroup.add(motes);

  scene.add(staticGroup, upgradesGroup);

  const ownedGeos = new Set([staticMesh.geometry, bridgeProxyMesh.geometry, haloInst.geometry, moteGeo]);

  // Time-sliced GLB installation across 4 short rAF micro-batches so startup never spikes 250-300ms!
  function installGlbModels(make, foliageTex, nextFrame, onDone) {
    let rockLevels = null;
    let cragLevels = null;
    let pineGeo = null;

    // Step 1: Landmark architecture (Bridge, Kiosk, Terrace, Library)
    for (const item of glbAnchors) {
      const geo = make(item.name);
      geo.computeVertexNormals();
      ownedGeos.add(geo);
      const mesh = new Mesh(geo, worldMat);
      mesh.position.set(...item.pos);
      mesh.scale.setScalar(item.scale);
      mesh.rotation.y = item.rotY;
      visibility.track(mesh);
      upgradesGroup.add(mesh);
      if (item.proxy) {
        upgradesGroup.remove(item.proxy);
        item.proxy.geometry.dispose();
        ownedGeos.delete(item.proxy.geometry);
      }
    }

    // Step 2: Weathered Rock LOD
    nextFrame(() => {
      rockLevels = weatherStone(make('Rock'), {refine: false});
      ownedGeos.add(rockLevels.far);

      // Step 3: Weathered Crag LOD
      nextFrame(() => {
        cragLevels = weatherStone(make('Crag'), {refine: false});
        ownedGeos.add(cragLevels.far);

        // Step 4: Pine crown foliage + instanced placement + dual-frustum culling
        nextFrame(() => {
          pineGeo = make('Pine');
          if (foliageTex) dressCrown(pineGeo, false, makeRng(771), compact);
          ownedGeos.add(pineGeo);

          const rockLocs = [], pineLocs = [], cragLocs = [];
          const dummy = new Object3D();
          const pushM = (arr, x, y, z, sx, sy, sz, ry) => {
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, ry, 0);
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            arr.push(dummy.matrix.clone());
          };

          const gRng = makeRng(9931);
          for (const side of [-1, 1]) {
            for (let i = 0; i < 8; i++) {
              const rz = 14 - i * 6.5;
              if (Math.abs(rz + 6) < 4.5) continue;
              if (side < 0 && rz < -22) continue;
              const rx = riverCenterX(rz) + side * (9.2 + gRng() * 3.8);
              pushM(rockLocs, rx, -0.1, rz, 2.2 + gRng(), 1.3 + gRng() * 1.4, 2.4 + gRng(), gRng() * TAU);
              if (i % 2 === 0) {
                pushM(pineLocs, rx + side * 0.8, 0.8 + gRng() * 0.6, rz - 0.5, 4.4 + gRng() * 2.2, 4.6 + gRng() * 2.2, 4.4 + gRng() * 2.2, gRng() * TAU);
              }
            }
            pushM(cragLocs, side * 26, -0.5, -24, 9.0, 12.5, 10.0, gRng() * TAU);
            if (side > 0) pushM(cragLocs, 30, -0.8, -56, 12.0, 16.5, 11.5, gRng() * TAU);
          }
          pushM(rockLocs, promX - 4.4, 0.1, promZ - 2.4, 2.3, 1.8, 2.1, 0.7);
          pushM(pineLocs, 12.8, 1.4, -39.5, 5.2, 5.6, 5.2, 1.1);
          pushM(pineLocs, 9.2, 2.0, -54.0, 6.0, 6.4, 6.0, 0.4);

          const addBatch = (geo, list) => {
            if (!list.length) return;
            const inst = new InstancedMesh(geo, worldMat, list.length);
            list.forEach((m, i) => inst.setMatrixAt(i, m));
            visibility.track(inst, list);
            upgradesGroup.add(inst);
          };
          addBatch(rockLevels.far, rockLocs);
          addBatch(cragLevels.far, cragLocs);
          addBatch(pineGeo, pineLocs);

          onDone?.();
        });
      });
    });
  }

  return {
    group: staticGroup,
    installGlbModels,
    cull(camera, reflected) {
      // The particle shader sets alpha to zero in the reflection.
      motes.visible = !reflected;
      visibility.select(camera, reflected);
    },
    dispose() {
      upgradesGroup.traverse(o => {
        if (o.isInstancedMesh) o.dispose();
      });
      haloInst.dispose();
      ownedGeos.forEach(g => g.dispose());
    },
  };
}
