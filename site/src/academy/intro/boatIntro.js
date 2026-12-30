import {
  LinearFilter, LinearSRGBColorSpace, Mesh, PerspectiveCamera, PlaneGeometry, Scene,
  SphereGeometry, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import {createWash} from '../riverInk.js';
import {foliageAtlas} from '../riverFoliage.js';
import {createBoatHero, createWoodTexture, STROKE_PERIOD} from './boatHull.js';
import {createBoatMaterials} from './boatShaders.js';
import {riverSize} from '../riverQuality.js';
import {duration, frameCamera, sampleVoyage} from './journey.js';
import {fetchModels} from './models.js';
import {buildBoatStage} from './boatStage.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
function makeRng(seed) {
  let s = seed | 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

// The last gesture can finish the approach and crane shot.
export function strokeEndTime(time) {
  return time>=0 && time<duration ? Math.min(duration,time+STROKE_PERIOD) : null;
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
      return clamp(interval * 0.001, 0, 0.15);
    },
  };
}

export function createBoatIntro(container, {onReady, onError, onStation, onFinish, onStrokeEnd, deferBoot, modelBase} = {}) {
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
  const camera = new PerspectiveCamera(48, 1, 0.14, 650);
  const mirror = new WebGLRenderTarget(2, 2, {
    minFilter: LinearFilter,
    magFilter: LinearFilter,
  });

  let disposed = false;
  let scrollTex, woodTex, foliageTex;
  const materials = createBoatMaterials({mirrorTex: mirror.texture});
  const {shared, hullMat, worldMat, waterMat, skyMat, harborHaloMat, moteMat} = materials;

  const sky = new Mesh(new SphereGeometry(480, 20, 12), skyMat);
  sky.frustumCulled = false;
  // Fill the sky only where opaque geometry and water left the depth clear.
  sky.renderOrder = 1;

  const water = new Mesh(new PlaneGeometry(640, 640), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -35);

  const assets=new AbortController();
  let boat,stage;
  const loaded=[],requested=new Set();
  const first=fetchModels(modelBase,'crossing',assets.signal);
  function loadLeg(leg,until){
    if(requested.has(leg))return;
    requested.add(leg);
    fetchModels(modelBase,leg,assets.signal).then(models=>{
      if(!disposed && simTime<until)loaded.push(models);
    });
  }
  scene.add(sky,water);

  // Wait for the dialog to expose the rendered canvas before advancing time.
  let paused = true;
  let stopAt = null;
  let bootStep = prime;
  let textureTask = 0;
  let station = -1;
  let manual = 'auto';
  let readySent = false;
  let rafId = 0;
  const clock = createBoatClock(compact);
  let simTime = 0;
  let frameIndex = 0;
  let hasMirror = false;
  let eventSlot = 0;

  function recordWaterEvent(wx, wz, t, kind) {
    shared.uOarEvents.value[eventSlot].set(wx, wz, t);
    const heading=boat.group.rotation.y;
    shared.uOarImpact.value[eventSlot].set(kind,Math.sin(heading),Math.cos(heading));
    eventSlot = (eventSlot + 1) & 7;
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const {width,height,mirrorWidth,mirrorHeight}=riverSize(w,h,window.devicePixelRatio,compact,true,clock.quality);
    renderer.setSize(width,height,false);
    shared.uResolution.value.set(width,height);
    mirror.setSize(mirrorWidth,mirrorHeight);
    hasMirror = false;
    camera.aspect = w/h;
    camera.fov = 55 + 20 * clamp((1.2-camera.aspect)/.8,0,1);
    camera.updateProjectionMatrix();
    if (readySent && paused) renderFrame();
  }

  function includeWave(bounds, x, z) {
    bounds.x = Math.min(bounds.x, x - 1.6);
    bounds.y = Math.min(bounds.y, z - 1.6);
    bounds.z = Math.max(bounds.z, x + 1.6);
    bounds.w = Math.max(bounds.w, z + 1.6);
  }

  function renderFrame() {
    if (disposed) return;

    const sample=sampleVoyage(simTime,manual);
    const {point:{x:cx,z},speed,heading,hour,index,lift}=sample;
    if (station !== index) {
      station=index;
      onStation?.(index);
      if(index===0 && frameIndex===0)loadLeg('locks',2.8);
    }
    // Keep the original preload window independent of the caption timing.
    if(simTime>=5.55)loadLeg('summit',11.4);
    canvas.toggleAttribute('data-turning',sample.turning);
    for(const models of loaded.splice(0)){
      stage.install(models);
      hasMirror=false;
      canvas.dataset.models+=' '+Object.keys(models).join(' ');
    }
    // Surface the simulated frame (not wall time) for playback diagnostics.
    canvas.dataset.time=simTime.toFixed(4);
    canvas.dataset.hour=hour.toFixed(4);
    shared.uHour.value=hour;
    shared.uLift.value=lift;
    stage.animate(simTime);
    const heave = Math.sin(simTime * 1.45) * 0.020;
    const baseRoll = Math.sin(simTime * 0.92) * 0.012;
    const basePitch = Math.sin(simTime * 1.28) * 0.008;

    boat.group.position.set(cx, heave, z);
    boat.group.rotation.set(basePitch, heading, baseRoll, 'YXZ');
    const motion = boat.update(simTime, recordWaterEvent);

    const hullPitch = basePitch + motion.strokePitch;
    const hullRoll = baseRoll + motion.strokeRoll;
    boat.group.rotation.set(hullPitch, heading, hullRoll, 'YXZ');
    boat.group.updateMatrixWorld(true);

    frameCamera(camera,sample);
    const ch = Math.cos(heading), sh = Math.sin(heading);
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
    const updateMirror = !hasMirror || frameIndex % 2 === 0 || simTime===duration;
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
    renderFrame();
    if (gl.isContextLost()) throw new Error('webglcontextlost');
    if (!readySent) {
      readySent = true;
      canvas.dataset.ready = 'true';
      onReady?.();
    } else {
      schedule();
    }
  }

  // The same resumable frame queue runs the stage build, texture upload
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
    // Never change the player's hull halfway through the trip. A slow
    // model request has a bounded grace period, then stays procedural.
    const timeout=new Promise(resolve=>{textureTask=setTimeout(()=>resolve({}),320);});
    Promise.race([first,timeout]).then(models=>{
      clearTimeout(textureTask);
      if(disposed)return;
      nextFrame(()=>{
        boat=createBoatHero(hullMat,shared,models);
        scene.add(boat.group);
        stage=buildBoatStage(scene,worldMat,harborHaloMat,moteMat,compact,undefined,models);
        canvas.dataset.models=Object.keys(models).join(' ');
        renderer.compile(scene,camera);
        nextFrame(reveal);
      });
    });
  }

  function tick(ts) {
    rafId = 0;
    if (disposed || document.hidden) return;
    try {
      if (bootStep) {
        // Defer expensive setup during an exit press. Once compiled, the
        // scene can appear without moving or replacing the pressed button.
        if (bootStep !== reveal && deferBoot?.(schedule)) return;
        const run = bootStep;
        bootStep = null;
        run();
        return;
      }
      if (paused) return;
      const quality = clock.quality;
      const dt = clock.advance(ts, frameIndex);
      if (quality !== clock.quality) resize();

      simTime = Math.min(duration,simTime + dt);
      const finished = stopAt !== null && simTime >= stopAt;
      if (finished) {
        simTime = stopAt;
        // Freeze the mirror at the same phase as the visible blade.
        hasMirror = false;
      }
      renderFrame();
      if (simTime===duration) {
        setPaused(true);
        onFinish?.();
        return;
      }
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
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', onVisibility);
  window.addEventListener('focus', onVisibility);
  canvas.addEventListener('webglcontextlost', onContextLost, false);

  function setPaused(value) {
    paused = !!value;
    stopAt = null;
    clock.reset();
    schedule();
  }

  resize();
  schedule();

  return {
    setPaused,
    setHour(hour) {
      manual=hour;
      hasMirror=false;
      if (paused && readySent) renderFrame();
    },
    replay() {
      simTime=0;
      clock.reset();
      hasMirror=false;
      stopAt=null;
      boat.resetWaterTracking();
      for (const event of shared.uOarEvents.value) event.z=-99;
      renderFrame();
    },
    strokeOnce() {
      if (disposed || !readySent || document.hidden) return false;
      const end = strokeEndTime(simTime);
      if (end === null) return false;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        simTime=end;
        hasMirror=false;
        renderFrame();
        if (simTime===duration) onFinish?.();
        return true;
      }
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
      bootStep = null;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
      window.removeEventListener('focus', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.remove();
      assets.abort();
      boat?.dispose();
      stage?.dispose();
      sky.geometry.dispose();
      water.geometry.dispose();
      materials.dispose();
      woodTex?.dispose();
      scrollTex?.dispose();
      foliageTex?.dispose();
      mirror.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
