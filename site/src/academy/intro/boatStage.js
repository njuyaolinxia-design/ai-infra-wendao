import {
  Box3, BufferAttribute, BufferGeometry, CatmullRomCurve3, Frustum, Group, InstancedMesh,
  Matrix4, Mesh, PlaneGeometry, Points, Vector3,
} from 'three';
import {landmarkRegistry,dressLandmark} from './landmarkRegistry.js';

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

// Indexed geometry builder supporting smooth-shaded organic rocks, painterly
// alpha-cutout foliage sprigs (using foliageAtlas!), architectural timber & glowing windows.
function stageBuilder() {
  const pos = [];
  const col = [];
  const stone = [];
  const sprig = [];
  // The shader uses this channel for falls (-3), flame (-2), lamps (-1),
  // unlit (0), laid stone (.25) and numbered banks of paper windows.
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
    const mountain=cx*cx+cz*cz>65*65 && ry>5;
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
        const profile=mountain?1.17-.99*Math.pow(v,1.7):1-v*.16-run*.5;
        const r = (profile + lip) * rib[i] * (0.93 + 0.1 * joint);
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
  return {tri, quad, box, tube, limb, boulder, leafCrown, grassTuft, addLantern, endBlock, blocks, finish};
}

// One continuous pile with a cut end, rope turns and no detached rings.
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
  const fixed = new Map();
  const spans = blocks.map(() => ({start: 0, count: 0, materialIndex: 0}));
  bank.frustumCulled = false;

  function track(mesh) {
    const geo = mesh.geometry;
    if (!geo.boundingBox) geo.computeBoundingBox();
    mesh.frustumCulled = false;
    mesh.updateMatrix();
    const box=geo.boundingBox.clone();
    for(const part of mesh.children){
      part.geometry.computeBoundingBox();
      part.updateMatrix();
      box.union(part.geometry.boundingBox.clone().applyMatrix4(part.matrix));
    }
    fixed.set(mesh.name,{mesh, box:box.applyMatrix4(mesh.matrix).expandByScalar(.1)});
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
    for (const {mesh, box} of fixed.values()) mesh.visible = frustum.intersectsBox(box);
  }
  return {track, select};
}

// Stagger headlands, leaving channels through the foothills in the high view.
// The bank and its reflection still share one culled mesh.
function hills(compact) {
  const b=stageBuilder(),rng=makeRng(117);
  for(let layer=0;layer<3;layer++){
    const count=compact?48:72;
    for(let i=0;i<count;i++){
      const a=(i+rng()*.94)*TAU/count+layer*.19;
      const ridge=.5+.29*Math.sin(4*a+layer*2.3)+.21*Math.cos(9*a-layer);
      const r=91+layer*36+rng()*24+Math.sin(3*a+layer)*14;
      const h=(16+layer*14)*(.12+ridge*(.48+rng()*.85));
      const x=Math.cos(a)*r,z=Math.sin(a)*r;
      const size=(10+layer*7)*(.7+rng()*.83);
      if(layer || ridge>.27)b.boulder(rng,x,0,z,size,h,size*(.62+rng()*.53),[0x526f61,0x41646a,0x567280][layer],6,12);
      if(!layer && ridge>.35){
        const bank=.88+.08*rng();
        b.boulder(rng,x*bank,0,z*bank,6,h*.54,7,0x526754,4,9);
        for(let k=0;k<4;k++)b.leafCrown(rng,x*bank+k,h*.34,z*bank,4,3,4,8);
      }
      if(i%2===1)b.endBlock();
    }
  }
  return b;
}

export function buildBoatStage(scene,worldMat,haloMat,moteMat,compact,registry=landmarkRegistry,initial={}) {
  const group=new Group(), animations=new Map(), lights=new Map();
  const terrain=hills(compact);
  const bank=new Mesh(terrain.finish(),[worldMat]);
  const visibility=shoreVisibility(bank,terrain.blocks);
  group.add(bank);
  const glow=new InstancedMesh(new PlaneGeometry(),haloMat,128);
  const matrix=new Matrix4();
  glow.frustumCulled=false;
  const sparks=new BufferGeometry(), motes=new Points(sparks,moteMat);
  const positions=new BufferAttribute(new Float32Array(128*3),3);
  const phases=new BufferAttribute(new Float32Array(128),1);
  sparks.setAttribute('position',positions);
  sparks.setAttribute('aPhase',phases);
  motes.frustumCulled=false;
  function refreshLights(){
    const rng=makeRng(132);
    let i=0;
    for(const list of lights.values())for(const [x,y,z,size] of list){
      glow.setMatrixAt(i,matrix.makeScale(size,size,size).setPosition(x,y,z));
      phases.setX(i,rng());
      positions.setXYZ(i++,x+rng()-.5,y-rng(),z+rng());
    }
    glow.count=i;
    // Reuse the particle pass. Negative phases are soft impact spray,
    // centred at the two foot pools rather than the middle of the boat.
    const peak=group.getObjectByName('peak');
    if(peak)for(let j=0;j<58 && i<128;j++){
      const x=(j%2===0?-1.54:1.41)+(rng()-.5)*2.2;
      const foot=new Vector3(x,.05+rng()*.53,6.8+rng()*1.2).applyMatrix4(peak.matrix);
      phases.setX(i,-1-rng());
      positions.setXYZ(i++,foot.x,foot.y,foot.z);
    }
    sparks.setDrawRange(0,i);
    glow.instanceMatrix.needsUpdate=phases.needsUpdate=positions.needsUpdate=true;
  }
  function mountIsland(id,models){
    const {x,z,yaw,mount}=registry[id];
    const b=stageBuilder(), lamps=[], parts=[], updates=[];
    function moving(position,update){
      const builder=stageBuilder();
      parts.push({builder,position,update});
      return builder;
    }
    const ctx={b,lamps,moving,compact,hall:addWatersideHall,rng:makeRng(351+x)};
    const carved=models[id];
    const geometry=carved || mount(ctx) || b.finish();
    const island=new Mesh(geometry,worldMat);
    island.name=id;
    island.position.set(x,0,z);
    island.rotation.y=yaw;
    if(carved){
      if(registry[id].scale)island.scale.set(...registry[id].scale);
      dressLandmark(id,ctx);
      const detail=b.finish();
      if(detail.index.count)island.add(new Mesh(detail,worldMat));
      if(id==='mill' && models.wheel_rotor){
        const wheel=new Mesh(models.wheel_rotor,worldMat);
        wheel.position.set(-.504,2.86,3.089);
        island.add(wheel);
        updates.push(t=>wheel.rotation.set(0,.391,-t*.63,'YXZ'));
      }
    }
    for(const {builder,position,update} of parts){
      const part=new Mesh(builder.finish(),worldMat);
      part.position.set(...position);
      island.add(part);
      updates.push(t=>update(part,t));
    }
    for(const part of island.children)part.frustumCulled=false;
    const old=group.getObjectByName(id);
    old?.removeFromParent();
    old?.traverse(child=>child.geometry.dispose());
    group.add(island);
    visibility.track(island);
    animations.set(id,updates);
    lights.set(id,lamps.map(([lx,y,lz,size])=>{
      const p=new Vector3(lx,y,lz).applyMatrix4(island.matrix);
      return [p.x,p.y,p.z,size];
    }));
  }
  for(const id of Object.keys(registry))mountIsland(id,initial);
  group.add(glow,motes);
  refreshLights();
  scene.add(group);
  return {
    group,
    install(models){
      for(const id of Object.keys(registry))if(models[id])mountIsland(id,models);
      refreshLights();
    },
    animate(t){for(const list of animations.values())for(const update of list)update(t);},
    cull(camera,reflected){
      motes.visible=!reflected;
      visibility.select(camera,reflected);
    },
    dispose(){
      group.removeFromParent();
      group.traverse(child=>child.geometry?.dispose());
      glow.dispose();
    },
  };
}
