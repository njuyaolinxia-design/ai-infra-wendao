import assert from 'node:assert/strict';
import {notes} from './src/academy/room/learningNotes.js';
import {film,duration} from './src/academy/welcome/filmScript.js';
import {regions} from './src/academy/world/regions.js';
import {syllabus} from './src/academy/curriculum.js';
import {roomPath} from './src/academy/roomRoute.js';

const key='arl.course-film.v1';
export async function checkWelcome(withPage,site){
  assert.equal(duration,120);
  assert.deepEqual(film.map(f=>f.id),regions.map(r=>r.id));
  for(const {id,lines} of film){
    assert.equal(lines.length,3);
    assert(notes[id]?.length>=4);
    for(const item of notes[id])for(const field of ['question','answer','example','pitfall','next']){
      assert(item[field]?.trim(),id+' '+field);
    }
  }
  await withPage('handbook/',async(w,doc,ready)=>{
    const search=doc.querySelector('.learn-book input');
    const questions=()=>doc.querySelectorAll('.learn-question').length;
    assert.equal(questions(),Object.values(notes).flat().length);
    const value=Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set;
    value.call(search,'kv cache');
    search.dispatchEvent(new w.Event('input',{bubbles:true}));
    await ready(()=>doc.querySelector('#kiln .learn-question')&&!doc.querySelector('#ferry'));
    doc.querySelector('.learn-question summary').click();
    assert(doc.querySelector('.learn-question[open]'));
    doc.querySelector('.learn-book [role=status] button').click();
    await ready(()=>doc.querySelectorAll('.learn-book section').length===8);
  });
  const saved=await withPage('',async(w,doc,ready)=>{
    const get=s=>doc.querySelector(s);
    // No WebGL required. Playing, pausing or seeking a chapter never grades it.
    await ready(()=>get('.course-film[open]'));
    assert(get('.film-heading').textContent.includes('问津渡'));
    assert(get('.film-line').textContent.includes('二十三'));
    assert.equal(doc.querySelectorAll('.film-chapters button').length,8);
    get('.film-play').click();
    await ready(()=>get('.course-film').dataset.play==='false');
    for(const [i,button] of [...doc.querySelectorAll('.film-chapters button')].entries()){
      button.click();
      await ready(()=>get('.course-film').dataset.realm===regions[i].id);
      assert(get('.film-heading').textContent.includes(regions[i].place));
      assert(get('.film-scene text'));
    }
    assert.equal(w.localStorage.getItem('arl.room.v1'),null);
    assert(!get('.wd-fly'),'首访指南不等三维场景加载');
    assert.equal(doc.querySelectorAll('.arl-links .nav-root').length,5);
    assert(!get('.academy-stage,.sm-stage,.vo-route'));
    get('[data-guide=browse]').click();
    await ready(()=>!get('.course-film'));
    assert.equal(w.localStorage.getItem(key),'explore');
    get('.ink-tools button').click();
    await ready(()=>get('.course-film[open]'));
    get('[data-guide=browse]').click();
    await ready(()=>!get('.course-film'));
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
    await ready(()=>get('.course-film[open]'));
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
    assert(!doc.querySelector('.course-film'));
    doc.querySelector('.campus-start').click();
    await ready(()=>doc.querySelector('.steer'));
    doc.querySelector('.rr-header button').click();
    await ready(()=>doc.querySelectorAll('.ink-pin').length===8);
    assert(!doc.querySelector('#room'));
  },saved);
  await withPage('?guide=1',async(w,doc,ready)=>{
    await ready(()=>doc.querySelector('.course-film[open]'));
    doc.querySelector('[data-guide=browse]').click();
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
      if(area==='pin'){
        assert.equal(doc.querySelectorAll('.learn-question').length,notes[id].length);
        assert(!doc.querySelector('.learn-notes').open);
        const options=doc.querySelectorAll('.rr-demo button');
        assert.equal(options.length,3);
        for(const option of options){
          option.click();
          await ready(()=>option.getAttribute('aria-pressed')==='true');
        }
        assert(doc.querySelector('.rr-next'));
      }
      assert(doc.querySelector('.rr-thumbnail[aria-haspopup=dialog]'));
      assert(!doc.querySelector('.rr-painting img'));
      doc.querySelector('.rr-header button').click();
      await ready(()=>doc.querySelector('.ink-map'));
    }
  },saved);
  console.log('OK 首访、全景选境、无 WebGL 回退、同页查词、回访续学与指南重开');
}
