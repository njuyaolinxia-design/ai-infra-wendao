import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeModels} from './src/academy/intro/models.js';
import {JSDOM} from 'jsdom';
import {Raycaster, Frustum, Matrix4, PerspectiveCamera, Scene, Vector3} from 'three';
import {duration, sampleVoyage, frameCamera, stops} from './src/academy/intro/journey.js';
import {initialGuide} from './src/academy/welcome/introRoute.js';
import {landmarkRegistry} from './src/academy/intro/landmarkRegistry.js';
import {stations} from './src/academy/scroll/stations.js';
import {createBoatMaterials} from './src/academy/intro/boatShaders.js';
import {buildBoatStage} from './src/academy/intro/boatStage.js';
import {createBoatClock, strokeEndTime} from './src/academy/intro/boatIntro.js';
import {STROKE_PERIOD,createBoatHero} from './src/academy/intro/boatHull.js';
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

// A complete stroke, or a precise stop at the end of the lift.
for (const start of [0,.78,1.9,2.4,10.5,15.8,18.939,19.95,22.8,25.96]) {
  assert.equal(strokeEndTime(start),Math.min(duration,start+STROKE_PERIOD));
}
for (const start of [-1,duration,28.4]) assert.equal(strokeEndTime(start),null);
const location={search:'',hash:''};
const env={WebGL2RenderingContext:true,navigator:{},matchMedia:()=>({matches:false})};
for(const key of ['arl.learning.v1','arl.world.v1','arl.academy.v1','arl.academy.berth.v1',
  'arl.room.v1','arl.intro.v2','arl.engineer.design.v1','arl.incident.v1.replay']){
  const {window:w}=new JSDOM('',{url:'https://example.org/'});
  env.localStorage=w.localStorage;
  assert(initialGuide(location,false,env));
  w.localStorage.setItem(key,'saved');
  assert(initialGuide(location,false,env),key);
  w.localStorage.setItem('arl.course-film.v1','explore');
  assert(!initialGuide(location,false,env));
  assert(initialGuide({...location,search:'?guide=1'},true,env));
  assert.equal(w.localStorage.getItem(key),'saved');
  w.close();
}
assert(!initialGuide({...location,hash:'#room'},false,env));
const noGL={localStorage:{getItem:()=>null},WebGL2RenderingContext:undefined};
assert(initialGuide(location,false,noGL));
assert(initialGuide(location,false,{...noGL,matchMedia:()=>({matches:true})}));
assert(initialGuide(location,false,{...noGL,navigator:{connection:{saveData:true}}}));
assert(!initialGuide({...location,search:'?realm=mill&step=read'},false,noGL));
assert(!initialGuide(location,true,noGL));
assert.deepEqual(stations.map(s=>s.id),Object.keys(landmarkRegistry));
assert.equal(stops.length,8);
assert.equal(duration,26);
// A caption must start with its landmark in view even when paused on
// the first frame of a portrait approach.
for(const [i,sec] of stops.entries()){
  const sample=sampleVoyage(sec);
  assert.equal(sample.index,i);
  assert(!sample.turning && !sampleVoyage(sec+1.3).turning);
  const {id}=stations[i],{x,z}=landmarkRegistry[id];
  for(const aspect of [1.6,390/844,320/844]){
    const eye=new PerspectiveCamera(aspect<1?74:55,aspect,.14,650);
    frameCamera(eye,sample);
    const centre=new Vector3(x,4,z).project(eye);
    assert(Math.abs(centre.x)<.8 && Math.abs(centre.y)<.65 && centre.z<1,id);
  }
}
for(let i=0;i<=260;i++){
  const t=i/10;
  assert(sampleVoyage(t).hour>=sampleVoyage(t-.1).hour);
  assert.equal(sampleVoyage(t,'1').hour,1);
  assert.equal(sampleVoyage(t,'2').hour,2);
}
assert.deepEqual(sampleVoyage(26),sampleVoyage(66));
assert.equal(sampleVoyage(26).speed,0);
assert.equal(sampleVoyage(26).lift,1);
assert(sampleVoyage(7).point.x>sampleVoyage(0).point.x);
assert(sampleVoyage(17).point.x<sampleVoyage(10).point.x);
assert(sampleVoyage(23).point.z<sampleVoyage(17).point.z);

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
const materials=createBoatMaterials({});
const stage = buildBoatStage(scene,materials.worldMat,materials.harborHaloMat,materials.moteMat,false);
function checkClearance(){
  scene.updateMatrixWorld(true);
  stage.group.traverse(o=>{
    if (o.geometry)assert(o.geometry.attributes.position.array.every(Number.isFinite),o.name);
  });
  for(const aspect of [1.6,.46]){
    const eye = new PerspectiveCamera(aspect<1?74:55,aspect,.14,650);
    for(let i=0;i<=230;i++){
      const t=i/10,sample=sampleVoyage(t);
      frameCamera(eye,sample);
      const ray=new Raycaster(eye.position,sample.point.clone().sub(eye.position).normalize(),0,sample.point.distanceTo(eye.position));
      const [hit]=ray.intersectObjects(stations.map(({id})=>stage.group.getObjectByName(id)));
      assert(!hit,'obstruction at '+t+': '+hit?.object.name);
    }
  }
}
checkClearance();
const models={};
for(const leg of ['crossing','locks','summit']){
  const model=readFileSync(new URL('./static/models/river/'+leg+'.bin',import.meta.url));
  const raw=gunzipSync(model);
  const batch=decodeModels(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
  stage.install(batch);
  Object.assign(models,batch);
}
for(const {id} of stations)assert.equal(stage.group.getObjectByName(id).geometry,models[id]);
for(const part of ['boat','oar_left','oar_right','wheel_rotor'])assert(models[part].index.count>0);
const boat=createBoatHero(materials.hullMat,materials.shared,models);
const contacts=[];
for(let i=0;i<72;i++)boat.update(i*.05,(x,z,time,kind)=>contacts.push(kind));
assert(contacts.includes(0)&&contacts.includes(1)&&contacts.includes(2));
assert.equal(boat.update(23).subDepthR,0);
boat.dispose();
checkClearance();
const bank = stage.group.children[0].geometry;
const camera = new PerspectiveCamera(58, 0.53, 0.14, 240);
const view = new Frustum(), vp = new Matrix4(), point = new Vector3();
const mask = new Uint8Array(bank.index.count);
let different = false;
for (const z of [18, 9, 2, -4, -22, -58, -68, 18]) {
  camera.position.set(0, 1.32, z);
  camera.lookAt(0, z<-50?11:3.4, z - 12);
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
materials.dispose();

console.log('OK 行舟慢帧、恢复、降档边界与双视角岸景裁剪');
