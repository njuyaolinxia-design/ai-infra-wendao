import {CatmullRomCurve3,Vector3} from 'three';
import {STROKE_PERIOD} from './boatHull.js';

export const duration = 26;
export const stops = [0, 2.9, 5.55, 8.25, 12.2, 15.5, 17.95, 20.43];
const smooth = x => {
  const t = Math.max(0,Math.min(x,1));
  return t*t*(3-2*t);
};

// One knot per second, +X east, -Z north. The bridge and gate have
// straight approaches to leave clearance for the tracking camera.
const route = new CatmullRomCurve3([
  [-44,35],[-37,35],[-29,35],[-21,35],[-13,35],[-4,35],[5,35],[14,34],
  [21,29],[25,22],[26,13],[26,4],[24,-3],[17,-5],[8,-4],[-1,-3],
  [-10,-3],[-18,-5],[-20,-15],[-18,-26],[-11,-34],[-2,-39],[4.25,-41],[5,-43],
].map(([x,z])=>new Vector3(x,0,z)));

// Orbit independently of the oarlocks to look ashore, then realign for
// each crossing. Keyframes are seconds, azimuth, aim height and eye height.
const views = [
  [0,1.48,1.42,3.95],[1.8,1.57,1.2,3.2],[3.28,1.57,1.1,3.2],
  [4.92,.19,1.35,4.1],[5.27,.15,1.35,4.1],[6.85,1.41,1.65,4.1],
  [7.45,1.52,1.67,4.1],[8.95,.05,2.05,4],[12.19,0,1.6,3.65],
  [13.45,-.85,1.3,4],[14.62,-.07,1.2,3.7],[15.15,.13,1.3,3.75],
  [16.75,-1.45,1.4,4.25],[17.3,-1.5,1.5,4.2],[18.8,-.31,2.24,4.32],
  [19.5,-.6,2.4,4.45],[21.5,.36,2.51,4.55],[23,.16,2.48,4.52],
];
function viewAt(t) {
  const end = views.findIndex(row=>row[0]>t);
  if (end<0) return views.at(-1);
  const a=views[end-1], b=views[end];
  const mix=smooth((t-a[0])/(b[0]-a[0]));
  return a.map((v,i)=>v+(b[i]-v)*mix);
}

export function sampleVoyage(time, manual='auto') {
  const t=Math.min(duration,Math.max(0,time));
  const phase=t/STROKE_PERIOD%1;
  const drive=Math.max(0,Math.min(1,(phase-.24)/.30));
  const brake=1-smooth((t-20.5)/2.5);
  const surge=(.5-.5*Math.cos(Math.PI*drive)-phase)*.07*brake;
  // Ease the last metre to rest without a speed discontinuity at 22 s.
  const u=Math.max(0,Math.min(1,t-22));
  const progress=(Math.min(t,22) + u + u*u*(1-u) + surge)/23;
  const point=route.getPoint(progress);
  const forward=route.getTangent(progress);
  const [,yaw,aim,eye]=viewAt(t);
  const hour=manual==='auto'?Math.min(3,progress*3.24):Number(manual);
  return {
    t,point,heading:Math.atan2(-forward.x,-forward.z),yaw,aim,eye,hour,
    speed:(.72+.62*Math.sin(drive*Math.PI))*brake,
    index:stops.filter(start=>start<=t).length-1,
    lift:smooth((t-22.9)/2.7),
  };
}

export function frameCamera(camera, sample) {
  const {point,yaw,aim,eye,lift}=sample;
  const portrait=smooth((1.25-camera.aspect)/.82);
  const pullBack=smooth((sample.t-17.6)/1.5);
  const distance=11.8+portrait*1.2+pullBack*2.25;
  const dx=Math.sin(yaw), dz=-Math.cos(yaw);
  const range=Math.max(129,65/camera.aspect/Math.tan(camera.fov*Math.PI/360));
  camera.position.set(point.x-dx*distance,eye,point.z-dz*distance)
    .lerp(new Vector3(-2,range*.81,range*.62),lift);
  const target=new Vector3(point.x+dx*10,aim,point.z+dz*10).lerp(new Vector3(-2,0,-4),lift);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}
