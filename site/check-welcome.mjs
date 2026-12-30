import assert from 'node:assert/strict';
import {regions} from './src/academy/world/regions.js';
import {syllabus} from './src/academy/curriculum.js';
import {roomPath} from './src/academy/roomRoute.js';

const key='arl.intro.v2';
export async function checkWelcome(withPage,site){
  const saved=await withPage('',async(w,doc,ready)=>{
    const get=s=>doc.querySelector(s);
    // jsdom has no WebGL2. The full directory remains interactive.
    await ready(()=>get('.ink-map'));
    assert(!get('.atlas-welcome'));
    get('.ink-tools button').click();
    await ready(()=>get('.atlas-welcome[open]'));
    assert.equal(get('#intro-title').textContent,'问津渡');
    assert(get('#intro-desc').textContent.includes('礁石'));
    assert(!get('.wd-fly'),'首访指南不等三维场景加载');
    assert.equal(doc.querySelectorAll('.arl-links .nav-root').length,5);
    assert(!get('.academy-stage,.sm-stage,.vo-route'));
    get('[data-guide=browse]').click();
    await ready(()=>!get('.atlas-welcome'));
    assert.equal(w.localStorage.getItem(key),'explore');
    const pins=doc.querySelectorAll('.ink-pin');
    assert.equal(pins.length,8);
    assert.equal(doc.querySelectorAll('.ink-map button,.ink-map [tabindex]').length,8);
    for(const [i,pin] of [...pins].entries()){
      for(const shape of ['wide','tall'])assert(pin.querySelector('.ink-hit.'+shape+' path')?.getAttribute('d'));
      assert.equal(pin.dataset.realm,regions[i].id);
      assert(pin.textContent.includes(regions[i].place));
      const row=doc.querySelectorAll('.ink-entry')[i];
      assert.equal(row.dataset.realm,regions[i].id);
      assert(row.textContent.includes(syllabus[i].label));
      assert(pin.getAttribute('aria-label').includes(syllabus[i].label));
    }
    assert(get('.ink-map').dispatchEvent(new w.WheelEvent('wheel',{deltaY:42,bubbles:true,cancelable:true})));
    assert(!get('.campus-directory').open);
    const trigger=get('.nav-trigger');
    trigger.click();
    await ready(()=>trigger.getAttribute('aria-expanded')==='true');
    get('.nav-panel a').focus();
    doc.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    await ready(()=>trigger.getAttribute('aria-expanded')==='false');
    assert.equal(doc.activeElement,trigger);
    get('.nav-help').click();
    await ready(()=>get('.atlas-welcome[open]'));
    get('[data-guide=begin]').click();
    await ready(()=>get('#room[data-realm=ferry][data-step=read]'));
    assert.equal(w.location.href,site+roomPath('ferry').slice(1));
    for(const word of ['智能体','观察','动作','奖励','环境','策略'])assert(get('#room').textContent.includes(word));
    assert(!get('#room .vo-lab,#room .wd-question'));
    get('.rr-next').click();
    await ready(()=>get('.steer'));
    get('.nav-glossary').click();
    await ready(()=>get('.focus-dictionary'));
    get('dialog .dismiss').click();
    await ready(()=>!get('dialog'));
    assert(get('.steer'));
    for(const k of ['arl.academy.v1','arl.learning.v1','arl.world.v1'])assert.equal(w.localStorage.getItem(k),null);
    return {...w.localStorage};
  });
  await withPage('',async(w,doc,ready)=>{
    await ready(()=>doc.querySelector('.campus-start')?.textContent.includes('继续问津渡'));
    assert(!doc.querySelector('.atlas-welcome'));
    doc.querySelector('.campus-start').click();
    await ready(()=>doc.querySelector('.steer'));
    doc.querySelector('.rr-header button').click();
    await ready(()=>doc.querySelectorAll('.ink-pin').length===8);
    assert(!doc.querySelector('#room'));
  },saved);
  await withPage('?guide=1',async(w,doc,ready)=>{
    await ready(()=>doc.querySelector('.atlas-welcome[open]'));
    doc.querySelector('.intro-dismiss').click();
    await ready(()=>!doc.querySelector('dialog')&&!w.location.search);
  },saved);
  await withPage('',async(w,doc,ready)=>{
    for(const {id} of regions)for(const area of ['pin','entry','wide','tall']){
      const pin='.ink-pin[data-realm='+id+']';
      const target=doc.querySelector(area==='entry'?'.ink-entry[data-realm='+id+']':
        area==='pin'?pin:pin+' .'+area+' path');
      target.dispatchEvent(new w.MouseEvent('click',{bubbles:true,detail:1}));
      await ready(()=>doc.querySelector('#room[data-realm='+id+'][data-step=read]'));
      assert.equal(w.location.href,site+roomPath(id).slice(1));
      assert(doc.querySelector('.rr-thumbnail[aria-haspopup=dialog]'));
      assert(!doc.querySelector('.rr-painting img'));
      doc.querySelector('.rr-header button').click();
      await ready(()=>doc.querySelector('.ink-map'));
    }
  },saved);
  console.log('OK 首访、全景选境、无 WebGL 回退、同页查词、回访续学与指南重开');
}
