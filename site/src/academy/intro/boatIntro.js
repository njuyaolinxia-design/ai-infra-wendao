import {
  InstancedMesh, LinearFilter, LinearSRGBColorSpace, Mesh, PerspectiveCamera, PlaneGeometry, Scene,
  SphereGeometry, Vector3, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import {createWash} from '../riverInk.js';
import {foliageAtlas} from '../riverFoliage.js';
import {createBoatHero, createWoodTexture, STROKE_PERIOD} from './boatHull.js';
import {createBoatMaterials} from './boatShaders.js';
import {buildBoatStage, riverCenterX, riverHeading} from './boatStage.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = t => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

// Blend only on narrow portraits. The added seat offset and field of view
// stay fixed throughout the voyage, including the turn back to the bridge.
const narrowPortrait = aspect => smooth((0.68 - aspect) / 0.18);

function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

// Physically coupled stroke-surge & glide voyage along z:
//   Forward thrust pulse occurs STRICTLY during the submerged Drive phase (u in [0.18..0.54]),
//   followed by smooth momentum-conserving coasting glide during Extract, Feather & Aerial Recovery!
//   Position, speed and oar phase all follow one scene clock.
function drivePulseIntegral(cycU) {
  // Exact integral of sin(PI * (u - 0.24) / 0.30) over [0.24, 0.54], normalized to [0, 1] per cycle
  if (cycU <= 0.24) return 0;
  if (cycU >= 0.54) return 1;
  return 0.5 * (1 - Math.cos(Math.PI * (cycU - 0.24) / 0.30));
}

function sampleVoyage(t) {
  const startZ = 16.2;
  const endZ = -25.4;
  const totalDist = startZ - endZ; // 41.6m
  const cruiseDur = 24.5;
  if (t <= 0) return {z: startZ, speed: 0.74, cruising: true};
  if (t < cruiseDur) {
    const u = t / cruiseDur;
    const base = u > 0.78
      ? 0.78 + 0.22 * (1 - Math.pow(1 - (u - 0.78) / 0.22, 2.2))
      : u;
    const cycles = t / STROKE_PERIOD;
    const cycIdx = Math.floor(cycles);
    const cycU = cycles - cycIdx;
    const decel = u > 0.78 ? Math.max(0.1, 1 - (u - 0.78) / 0.22) : 1.0;
    // Oscillating surge offset (zero net drift over each cycle, peaks forward acceleration strictly during submerged Drive [0.24..0.54])
    const surgeDev = (drivePulseIntegral(cycU) - cycU) * 0.44 * decel;
    const z = clamp(startZ - base * totalDist - surgeDev, endZ, startZ);
    const pullPulse = (cycU >= 0.24 && cycU <= 0.54) ? Math.sin(Math.PI * (cycU - 0.24) / 0.30) : 0;
    const speed = (0.74 + 0.64 * pullPulse) * decel;
    return {z, speed, cruising: u < 0.92};
  }
  const drift = Math.sin((t - cruiseDur) * 0.22) * 0.55;
  return {z: endZ + drift, speed: 0.16, cruising: false};
}

// At the landing the oars switch to a different period and amplitude.
// Only finish a manual cycle while both endpoints use the cruise pose.
export function strokeEndTime(time) {
  const end = time + STROKE_PERIOD;
  return time >= 0 && sampleVoyage(end).cruising ? end : null;
}

// Natural first-stroke human glance curve (STROKE_PERIOD = 3.6s):
//   t = 0.0s: straight ahead (wooden bow, gunwales, oarlocks AND bridge arch + pavilion ahead!)
//   t = 0.03..0.44s: smooth gentle turn so by pre-entry (t=0.45..0.55s) portrait ALREADY frames starboard blade ABOVE open water!
//   t = 0.44..2.75s: holds across pre-entry -> just touch (0.78s) -> submerged drive (1.4s) -> just lifted (2.1s) -> afterglow wake (2.65s)
//   t = 2.75..4.35s: silky continuous return to gazing straight ahead toward the 22m stone bridge & 问津渡!
function firstStrokeGlance(t) {
  if (t <= 0.02 || t >= 4.35) return 0;
  if (t < 0.44) return smooth((t - 0.02) / 0.42);
  if (t <= 2.75) return 1.0;
  return 1.0 - smooth((t - 2.75) / 1.60);
}

// Frame delivery controls pixel cost only. Background throttling and a slow GPU
// must never change the user's motion preference or remove the pause control.
export function createBoatClock(compact) {
  const budget = compact ? 46 : 34;
  const windowBudget = compact ? 36 : 30;
  let last = null;
  let slow = 0;
  let quality = 1;
  let count = 0;
  let cost = 0;
  let late = 0;
  let previousLate = false;
  function resetBudget() {
    previousLate = false;
    count = cost = late = slow = 0;
  }
  return {
    get quality() { return quality; },
    reset() {
      last = null;
      resetBudget();
    },
    advance(ts, frameIndex) {
      const interval = last === null ? 0 : ts - last;
      last = ts;
      if (interval >= 500) resetBudget();
      else if (frameIndex > 12 && quality > 0.64) {
        slow = interval > budget ? slow + 1 : Math.max(0, slow - 1);
        // On phones, keep the original sustained-pressure threshold.
        // Reserve the extra window for genuine long/short alternation,
        // not a burst interleaved with quick callbacks. Only sustained
        // pressure may take a phone down to the lowest grade.
        const missed = interval > budget;
        if (compact && missed === previousLate) count = cost = late = 0;
        previousLate = missed;
        cost += Math.min(interval, 90);
        if (interval > budget + 2) late++;
        count++;
        const alternating = count === 14 && late >= 4 && cost > 14 * windowBudget;
        if (slow >= 14 || (alternating && (!compact || quality === 1))) {
          quality = quality === 1 ? 0.78 : 0.64;
          resetBudget();
        } else if (count === 14) {
          count = cost = late = 0;
        }
      }
      return clamp(interval * 0.001, 0, 0.06);
    },
  };
}

export function createBoatIntro(container, {onReady, onError, onStrokeEnd, onStrokeAvailable, deferBoot} = {}) {
  const compact = container.clientWidth <= 700
    || window.matchMedia('(pointer: coarse)').matches
    || (navigator.deviceMemory && navigator.deviceMemory <= 4);

  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
    failIfMajorPerformanceCaveat: true,
  });
  if (!gl) {
    onError?.(new Error('webgl2-unavailable'));
    return null;
  }
  const renderer = new WebGLRenderer({
    canvas,
    context: gl,
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  });
  // All materials here write their final display RGB explicitly. Using the
  // same output transform as the mirror lets both passes share GL programs.
  renderer.outputColorSpace = LinearSRGBColorSpace;
  // Three otherwise logs a failed program and may present a blank frame.
  renderer.debug.onShaderError = () => { throw new Error('boat-shader-failed'); };
  canvas.className = 'boat-intro-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
  });

  const scene = new Scene();
  const camera = new PerspectiveCamera(48, 1, 0.14, 240);
  const mirror = new WebGLRenderTarget(2, 2, {
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });

  let disposed = false;
  // Fetch the existing model chunk while the CPU prepares the procedural textures.
  const models = !navigator.connection?.saveData && typeof DecompressionStream === 'function'
    ? import('../riverModels.js').then(m => !disposed && m.riverModels()).catch(() => null)
    : null;
  let scrollTex, woodTex, foliageTex;
  const materials = createBoatMaterials({mirrorTex: mirror.texture});
  const {shared, hullMat, worldMat, waterMat, skyMat, harborHaloMat, moteMat} = materials;

  const sky = new Mesh(new SphereGeometry(210, 20, 12), skyMat);
  sky.frustumCulled = false;
  // Fill the sky only where opaque geometry and water left the depth clear.
  sky.renderOrder = 1;

  const water = new Mesh(new PlaneGeometry(260, 260), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -35);

  const boat = createBoatHero(hullMat, shared);
  let stage = null;
  scene.add(sky, water, boat.group);

  // Wait for the dialog to expose the rendered canvas before advancing time.
  let paused = true;
  let stopAt = null;
  let bootStep = prime;
  let textureTask = 0;
  let modelTimer = 0;
  let readySent = false;
  let rafId = 0;
  const clock = createBoatClock(compact);
  let simTime = 0;
  let frameIndex = 0;
  let hasMirror = false;
  let eventSlot = 0;

  let targetLookX = 0, targetLookY = 0;
  let lookX = 0, lookY = 0;

  const eyeLocal = new Vector3();
  const aimLocal = new Vector3();
  const eyeWorld = new Vector3();
  const aimWorld = new Vector3();

  function recordWaterEvent(wx, wz, t, kind) {
    shared.uOarEvents.value[eventSlot].set(wx, wz, t);
    shared.uOarKinds.value[eventSlot] = kind;
    eventSlot = (eventSlot + 1) & 7;
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const pixelLimit = compact ? 420000 : 1250000;
    const maxDpr = compact ? 1.45 : 1.65;
    const dpr = clock.quality * Math.min(window.devicePixelRatio || 1, maxDpr, Math.sqrt(pixelLimit / (w * h)));
    const rw = Math.max(1, Math.round(w * dpr));
    const rh = Math.max(1, Math.round(h * dpr));
    renderer.setSize(rw, rh, false);
    shared.uResolution.value.set(rw, rh);

    const mirrorScale = compact ? 0.34 : 0.38;
    mirror.setSize(Math.max(2, Math.round(rw * mirrorScale)), Math.max(2, Math.round(rh * mirrorScale)));
    hasMirror = false;

    const aspect = w / h;
    camera.aspect = aspect;
    const portrait = clamp((1.15 - aspect) / 0.72, 0, 1);
    const ultraWide = clamp((aspect - 1.85) / 0.55, 0, 1);
    const baseFov = 50 + portrait * 8.0 - ultraWide * 2.0;
    // At full extension the bow cap and the outer blade span ~28°.
    // Reserve ~32.5° horizontally on tall phones, limiting vertical stretch.
    const phoneFov = clamp(2 * Math.atan(0.292 / aspect) * 180 / Math.PI, 64.5, 69);
    camera.fov = baseFov + narrowPortrait(aspect) * (phoneFov - baseFov);
    camera.updateProjectionMatrix();
    if (readySent && paused) renderFrame(0);
  }

  function includeWave(bounds, x, z) {
    bounds.x = Math.min(bounds.x, x - 1.6);
    bounds.y = Math.min(bounds.y, z - 1.6);
    bounds.z = Math.max(bounds.z, x + 1.6);
    bounds.w = Math.max(bounds.w, z + 1.6);
  }

  function renderFrame(dt) {
    if (disposed) return;

    const {z, speed, cruising} = sampleVoyage(simTime);
    const cx = riverCenterX(z);
    const heading = riverHeading(z);

    const harborBlend = clamp((-z - 12.0) / 14.0, 0, 1);
    const aheadZ = z - 16.0;
    const aheadX = riverCenterX(aheadZ) * (1 - harborBlend) + (-1.15) * harborBlend;

    const heave = Math.sin(simTime * 1.45) * 0.020;
    const baseRoll = Math.sin(simTime * 0.92) * 0.012;
    const basePitch = Math.sin(simTime * 1.28) * 0.008;

    boat.group.position.set(cx, heave, z);
    boat.group.rotation.set(basePitch, heading, baseRoll, 'YXZ');
    const motion = boat.update(simTime, cruising, recordWaterEvent);

    const hullPitch = basePitch + motion.strokePitch;
    const hullRoll = baseRoll + motion.strokeRoll;
    boat.group.rotation.set(hullPitch, heading, hullRoll, 'YXZ');
    boat.group.updateMatrixWorld(true);

    const aspect = camera.aspect || 1.6;
    const portrait = clamp((1.15 - aspect) / 0.72, 0, 1);
    const ultraWide = clamp((aspect - 1.85) / 0.55, 0, 1);
    const glance = firstStrokeGlance(simTime);

    const narrow = narrowPortrait(aspect);
    const leanX = portrait * glance * 0.12;
    // Ease back once as the blade lifts. The wake stays fixed in the water
    // while the boat advances. Both the poster pose and the bridge view stay fixed.
    const leanBack = glance * smooth((simTime - 1.75) / 0.95) * (0.58 + portrait * 0.17);
    eyeLocal.set(leanX, 1.32 + portrait * 0.02 - ultraWide * 0.06,
      1.66 + portrait * 0.06 + ultraWide * 0.06 + narrow * 0.32 + leanBack);
    eyeWorld.copy(eyeLocal);
    const ch = Math.cos(heading), sh = Math.sin(heading);
    const ex = cx + eyeWorld.x * ch + eyeWorld.z * sh;
    const ez = z - eyeWorld.x * sh + eyeWorld.z * ch;
    const ey = eyeWorld.y + heave * 0.65;
    camera.position.set(ex, ey, ez);

    const damp = 1 - Math.exp(-dt * 5.2);
    lookX += (targetLookX - lookX) * damp;
    lookY += (targetLookY - lookY) * damp;

    // Gentle gaze tracking during first stroke (smoothly returns to 0 after t=4.35s!)
    const strokeTrack = glance * smooth(clamp((simTime - 0.75) / 1.4, 0, 1));
    const baseYaw = portrait * (0.24 + 0.035 * strokeTrack);
    const glanceYaw = glance * (baseYaw + narrow * (0.218 + 0.026 * strokeTrack - baseYaw));
    const glanceDown = glance * (portrait * 1.85 + (1 - portrait) * (1.15 - ultraWide * 0.25));

    aimLocal.set(aheadX, 0.76 + harborBlend * 1.18 - glanceDown + lookY * 1.1, aheadZ);
    const dx = aimLocal.x - ex;
    const dz = aimLocal.z - ez;
    const distHoriz = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, -dz) + glanceYaw + lookX * 0.085;
    const aimY = aimLocal.y + hullPitch * 3.0;
    aimWorld.set(ex + Math.sin(yaw) * distHoriz, aimY, ez - Math.cos(yaw) * distHoriz);
    camera.up.set(Math.sin(hullRoll * 0.28), Math.cos(hullRoll * 0.28), 0);
    camera.lookAt(aimWorld);
    camera.updateMatrixWorld();

    shared.uTime.value = simTime;
    shared.uBowLamp.value.copy(motion.lanternWorld);
    shared.uBoatPos.value.set(cx, heave, z);
    shared.uBoatAxis.value.set(ch, sh);
    shared.uBoatSpeed.value = speed;
    shared.uBladeR.value.copy(motion.cutWorldR);
    shared.uBladeL.value.copy(motion.cutWorldL);
    shared.uBladeAxisR.value.set(motion.axisR[0], motion.axisR[1]);
    shared.uBladeAxisL.value.set(motion.axisL[0], motion.axisL[1]);
    shared.uBladeSub.value.set(motion.subDepthR, motion.subDepthL);

    // The two live blade footprints fit inside one metre. Detached waves
    // reach 1.55 m from a fixed world-space event, even as the boat moves on.
    const bounds = shared.uOarBounds.value;
    bounds.set(1e3, 1e3, -1e3, -1e3);
    if (motion.subDepthR) includeWave(bounds, motion.cutWorldR.x, motion.cutWorldR.z);
    if (motion.subDepthL) includeWave(bounds, motion.cutWorldL.x, motion.cutWorldL.z);
    for (const event of shared.uOarEvents.value) {
      if (simTime - event.z < 2.2) includeWave(bounds, event.x, event.y);
    }

    // The first visible frame includes its reflection, like the captured poster.
    const updateMirror = !hasMirror || frameIndex % 2 === 0;
    if (updateMirror) {
      water.visible = false;
      shared.uReflection.value = -1.0;
      stage.cull(camera, true);
      renderer.setRenderTarget(mirror);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      shared.uReflection.value = 1.0;
      water.visible = true;
      hasMirror = true;
    }

    stage.cull(camera, false);
    renderer.render(scene, camera);
    frameIndex++;
  }

  function reveal() {
    hasMirror = false;
    renderFrame(0);
    if (gl.isContextLost()) throw new Error('webglcontextlost');
    if (!readySent) {
      readySent = true;
      canvas.dataset.ready = 'true';
      onReady?.();
    } else {
      schedule();
    }
  }

  // The same resumable frame queue runs the stage build, each model batch
  // and playback. Never lose a pending initialization step to a hidden tab.
  function nextFrame(step) {
    if (disposed) return;
    bootStep = step;
    schedule();
  }

  // Return control after GL allocation, before generating any textures.
  // This also lets a queued lesson click dispose the unfinished scene.
  function prime() {
    renderer.compile(scene, camera);
    if (models) {
      // Link the USE_INSTANCING variant before the first reflected pine.
      // The empty compile target borrows a geometry and is never drawn.
      const instances = new InstancedMesh(water.geometry, worldMat, 0);
      renderer.compile(instances, camera, scene);
      instances.dispose();
    }
    // Give input a task boundary between compilation and texture uploads.
    // There is no requirement to wait for another display refresh.
    textureTask = setTimeout(() => {
      textureTask = 0;
      if (disposed) return;
      bootStep = () => {
        prepareTextures();
        nextFrame(prepare);
      };
      tick();
    }, 0);
  }

  function prepareTextures() {
    if (scrollTex) return;
    scrollTex = createWash(makeRng(5421));
    woodTex = createWoodTexture();
    foliageTex = foliageAtlas(makeRng(2901), compact, {pineOnly: true});
    shared.uScroll.value = scrollTex;
    shared.uWood.value = woodTex;
    shared.uFoliage.value = foliageTex;
    for (const texture of [scrollTex, woodTex, foliageTex]) {
      if (texture) renderer.initTexture(texture);
    }
  }

  function prepare() {
    ensureStage();
    renderer.compile(stage.group, camera, scene);
    if (!models) {
      reveal();
      return;
    }
    // Keep the poster until the detailed bridge is installed. If the request
    // stalls, the procedural arch can still carry a real 3D voyage.
    modelTimer = setTimeout(() => nextFrame(reveal), 3500);
    models.then(make => {
      if (disposed) return;
      clearTimeout(modelTimer);
      if (!make) return nextFrame(reveal);
      nextFrame(() => stage.installGlbModels(make, foliageTex, nextFrame, () => {
        canvas.dataset.models = 'glb';
        reveal();
      }));
    });
  }

  function tick(ts) {
    rafId = 0;
    if (disposed || document.hidden) return;
    try {
      if (bootStep) {
        if (deferBoot?.(schedule)) return;
        const run = bootStep;
        bootStep = null;
        run();
        return;
      }
      if (paused) return;
      const quality = clock.quality;
      const dt = clock.advance(ts, frameIndex);
      if (quality !== clock.quality) resize();
      const previous = simTime;
      simTime += dt;
      const finished = stopAt !== null && simTime >= stopAt;
      if (finished) {
        simTime = stopAt;
        // Freeze the mirror at the same phase as the visible blade.
        hasMirror = false;
      }
      renderFrame(finished ? simTime - previous : dt);
      if (finished) {
        setPaused(true);
        onStrokeEnd?.();
        return;
      }
      schedule();
    } catch (err) {
      onError?.(err);
    }
  }

  function schedule() {
    if (!disposed && !document.hidden && !rafId && (bootStep || (readySent && !paused))) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function onPointerMove(e) {
    if (e.pointerType !== 'mouse' || paused || !readySent || simTime < 4.35) return;
    const rect = container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    targetLookX = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    targetLookY = clamp((0.5 - (e.clientY - rect.top) / rect.height) * 2, -1, 1);
  }
  function onPointerLeave() {
    targetLookX = 0;
    targetLookY = 0;
  }
  function onVisibility() {
    clock.reset();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    schedule();
  }
  function onContextLost(e) {
    e.preventDefault();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    onError?.(new Error('webglcontextlost'));
  }

  const ro = new ResizeObserver(() => {
    try { resize(); }
    catch (err) { onError?.(err); }
  });
  container.appendChild(canvas);
  ro.observe(container);
  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', onVisibility);
  window.addEventListener('focus', onVisibility);
  canvas.addEventListener('webglcontextlost', onContextLost, false);

  function ensureStage() {
    if (!stage) stage = buildBoatStage(scene, worldMat, harborHaloMat, moteMat, compact);
  }

  function setPaused(value) {
    paused = !!value;
    stopAt = null;
    clock.reset();
    onStrokeAvailable?.(paused && readySent && strokeEndTime(simTime) !== null);
    schedule();
  }

  resize();
  schedule();

  return {
    setPaused,
    strokeOnce() {
      if (disposed || !readySent || !paused || document.hidden ||
          window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      const end = strokeEndTime(simTime);
      if (end === null) return false;
      stopAt = end;
      paused = false;
      clock.reset();
      schedule();
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(textureTask);
      clearTimeout(modelTimer);
      bootStep = null;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ro.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
      window.removeEventListener('focus', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.remove();
      boat.dispose();
      stage?.dispose();
      sky.geometry.dispose();
      water.geometry.dispose();
      materials.dispose();
      scrollTex?.dispose();
      foliageTex?.dispose();
      mirror.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
