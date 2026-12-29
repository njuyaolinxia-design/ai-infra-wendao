import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {Frustum, Matrix4, PerspectiveCamera, Scene, Vector3} from 'three';
import {buildBoatStage} from './src/academy/intro/boatStage.js';
import {createBoatClock, strokeEndTime} from './src/academy/intro/boatIntro.js';
import {STROKE_PERIOD} from './src/academy/intro/boatHull.js';
import {createExitHold, guardLessonTap} from './src/academy/welcome/introInput.js';

// Only the immediate duplicate touch into the first experiment is ignored.
const {window} = new JSDOM('<section id="room" data-realm="ferry" data-step="read"><button class="rr-next"><i></i></button></section>');
globalThis.document = window.document;
globalThis.window = window;
try {
  const target = document.querySelector('i');
  function tap({x = 125, pointer = 'touch', delay = 100, detail = 1} = {}) {
    const click = new window.MouseEvent('click', {clientX: x, clientY: 799, detail, bubbles: true, cancelable: true});
    guardLessonTap({clientX: 125, clientY: 799, timeStamp: click.timeStamp - delay});
    const down = new window.Event('pointerdown', {bubbles: true});
    target.dispatchEvent(Object.assign(down, {pointerType: pointer, isPrimary: true}));
    return target.dispatchEvent(click);
  }
  assert(!tap());
  assert(tap({x: 195}));
  assert(tap({pointer: 'mouse'}));
  assert(tap({detail: 0}));
  assert(tap({delay: 400}));
  document.querySelector('#room').dataset.realm = 'other';
  assert(tap());

  const exit = document.createElement('button');
  exit.dataset.guide = 'begin';
  const hold = createExitHold();
  const press = {pointerId: 2, button: 0, isPrimary: true, target: exit};
  let resumed = 0;
  const resume = () => { resumed++; };
  assert(!hold.defer(resume));
  hold.hold(press);
  assert(hold.defer(resume));
  window.dispatchEvent(Object.assign(new window.Event('pointercancel'), {pointerId: 2}));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(resumed, 1);
  hold.hold(press);
  assert(hold.defer(resume));
  window.dispatchEvent(Object.assign(new window.Event('pointerup'), {pointerId: 2}));
  hold.clear();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(resumed, 1);
  assert(!hold.defer(resume));
} finally {
  delete globalThis.document;
  delete globalThis.window;
  window.close();
}

// A step advances a full period, including from mid-drive. Never cross
// the switch to the landing pose, even by a single frame.
for (const start of [0, 0.78, 1.9, 2.4, 10.5, 15.8, 18.939]) {
  assert.equal(strokeEndTime(start), start + STROKE_PERIOD);
}
for (const start of [-1, 18.941, 19.95, 22.8, 28.4]) {
  assert.equal(strokeEndTime(start), null);
}

// Run with node check-boat-intro.mjs. Frame 1 is the first render behind the poster.
for (const compact of [false, true]) {
  const clock = createBoatClock(compact);
  let elapsed = 0;
  for (let frame = 1; frame <= 54; frame++) {
    elapsed += clock.advance(50 * frame, frame);
    assert.equal(clock.quality, frame < 26 ? 1 : frame < 40 ? 0.78 : 0.64);
  }
  assert(Math.abs(elapsed - 2.65) < 1e-8);
  assert.equal(clock.advance(2750, 55), 0.05);
  assert.equal(clock.advance(2766, 56), 0.016);
  clock.reset();
  assert.equal(clock.advance(12000, 57), 0);
  assert.equal(clock.advance(12016, 58), 0.016);

  // A missed presentation followed by a quick callback must not cancel out
  // forever. Ignore an isolated compilation stall and drop disconnected runs.
  const alternating = createBoatClock(compact);
  let now = 0;
  alternating.advance(now, 12);
  for (let i = 0; i < 14; i++) alternating.advance(now += i === 3 ? 310 : 16, 13 + i);
  assert.equal(alternating.quality, 1);
  for (let i = 0; i < 14; i++) alternating.advance(now += i % 2 ? 16 : 64, 27 + i);
  assert.equal(alternating.quality, 0.78);
  for (let i = 0; i < 12; i++) alternating.advance(now += i % 2 ? 16 : 64, 41 + i);
  alternating.reset();
  for (let i = 0; i < 14; i++) alternating.advance(now += 16, 53 + i);
  assert.equal(alternating.quality, 0.78);

  // Pausing, losing visibility or a scheduling gap must break a pending downgrade.
  const budget = compact ? 46 : 34;
  for (const reset of [false, true]) {
    const edge = createBoatClock(compact);
    let time = 0;
    for (let i = 0; i < 30; i++) edge.advance(time += budget, 20 + i);
    for (let i = 0; i < 13; i++) edge.advance(time += budget + 1, 50 + i);
    if (reset) edge.reset();
    edge.advance(time += reset ? 50 : 500, 63);
    edge.advance(time + 50, 64);
    assert.equal(edge.quality, 1);
  }
}
// A temporary burst followed by recovery should leave a phone at native
// quality. Sustained 50 ms frames must still reach the original safety floor.
const mobile = createBoatClock(true);
let stamp = 0;
mobile.advance(stamp, 12);
for (let i = 0; i < 112; i++) mobile.advance(stamp += i % 14 < 6 ? 70 : 16, i + 13);
assert.equal(mobile.quality, 1);
for (let i = 0; i < 28; i++) mobile.advance(stamp += 50, i + 125);
assert.equal(mobile.quality, 0.64);

// Verify both passes independently. A vertex inside the actual camera
// must survive even if its section was hidden by the previous pass.
const scene = new Scene();
const stage = buildBoatStage(scene, null, null, null, false);
const bank = stage.group.children[0].geometry;
const camera = new PerspectiveCamera(58, 0.53, 0.14, 240);
const view = new Frustum(), vp = new Matrix4(), point = new Vector3();
const mask = new Uint8Array(bank.index.count);
let different = false;
for (const z of [18, 9, 2, -4, -22, 18]) {
  camera.position.set(0, 1.32, z);
  camera.lookAt(0, 3.4, z - 12);
  camera.updateMatrixWorld();
  view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let mirrorCount;
  for (const reflected of [true, false]) {
    stage.cull(camera, reflected);
    mask.fill(0);
    for (const {start, count} of bank.groups) mask.fill(1, start, start + count);
    for (let i = 0; i < mask.length; i++) {
      if (mask[i]) continue;
      point.fromBufferAttribute(bank.attributes.position, bank.index.getX(i));
      if (reflected) point.y *= -1;
      assert(!view.containsPoint(point));
    }
    const submitted = mask.reduce((a, b) => a + b, 0);
    if (reflected) mirrorCount = submitted;
    else if (submitted !== mirrorCount) different = true;
  }
}
assert(different);
stage.dispose();

console.log('OK 行舟慢帧、恢复、降档边界与双视角岸景裁剪');
