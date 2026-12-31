import React,{useEffect,useRef,useState} from 'react';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useIsomorphicLayoutEffect from '@docusaurus/useIsomorphicLayoutEffect';
import {stations} from '../scroll/stations';
import {film,beatSeconds,chapterSeconds,duration} from './filmScript';
import FilmScenes from './FilmScenes';
import {rememberGuide} from './introRoute';
import './CourseFilm.css';

const time=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const motion='(prefers-reduced-motion: reduce)';

// Speech is opt-in. Wait at a caption boundary on devices that read slowly.
// A failed or missing voice never blocks the animation or course links.
function useReading(line,enabled,onError){
  const speaking=useRef(false);
  useEffect(()=>{
    if(!enabled)return;
    let active=true;
    const synth=window.speechSynthesis;
    const stop=()=>{speaking.current=false;};
    const fail=()=>{if(active){stop();onError();}};
    if(!synth||!window.SpeechSynthesisUtterance){fail();return;}
    const phrase=new SpeechSynthesisUtterance(line);
    phrase.lang='zh-CN';
    phrase.rate=1.12;
    const candidates=synth.getVoices().filter(v=>/^zh[-_](CN|Hans)/i.test(v.lang));
    const voice=candidates.find(v=>v.localService)||candidates[0];
    if(voice)phrase.voice=voice;
    phrase.onend=()=>{if(active)stop();};
    phrase.onerror=fail;
    speaking.current=true;
    try{synth.speak(phrase);}catch{fail();}
    const guard=setTimeout(()=>{if(speaking.current)fail();},10500);
    return ()=>{
      active=false;
      stop();
      clearTimeout(guard);
      synth.cancel();
    };
  },[line,enabled]);
  return speaking;
}

export default function CourseFilm({onChoose,resume}){
  const base=useBaseUrl('/img/shanshui/');
  const ref=useRef(null);
  const [reduced,setReduced]=useState(()=>matchMedia(motion).matches);
  const [playing,setPlaying]=useState(!reduced);
  const [voice,setVoice]=useState(false);
  const [unavailable,setUnavailable]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const end=elapsed>=duration;
  const index=Math.min(film.length-1,Math.floor(elapsed/chapterSeconds));
  const seconds=elapsed-index*chapterSeconds;
  const {id,title,lines}=film[index];
  const station=stations[index];
  const line=lines[Math.min(2,Math.floor(seconds/beatSeconds))];
  const speaking=useReading(line,playing&&voice&&!end,()=>{setVoice(false);setUnavailable(true);});
  function finish(begin){
    rememberGuide(begin);
    onChoose(begin);
  }
  function play(){
    if(end)setElapsed(0);
    setPlaying(end||!playing);
  }
  function jump(i){
    setElapsed(Math.min(duration,Math.max(0,i*chapterSeconds)));
  }

  useIsomorphicLayoutEffect(()=>{
    const node=ref.current,prior=document.activeElement;
    const overflow=document.body.style.overflow;
    if(node.showModal)node.showModal();
    else node.setAttribute('open','');
    document.documentElement.removeAttribute('data-boat-preview');
    document.body.style.overflow='hidden';
    node.querySelector('.film-play').focus({preventScroll:true});
    const pref=matchMedia(motion);
    const change=()=>{setReduced(pref.matches);if(pref.matches)setPlaying(false);};
    const visible=()=>{if(document.hidden)setPlaying(false);};
    pref.addEventListener?.('change',change);
    document.addEventListener('visibilitychange',visible);
    return ()=>{
      pref.removeEventListener?.('change',change);
      document.removeEventListener('visibilitychange',visible);
      node.close?.();
      document.body.style.overflow=overflow;
      if(prior?.isConnected)prior.focus({preventScroll:true});
    };
  },[]);
  useEffect(()=>{
    if(!playing||end)return;
    let frame,last=performance.now();
    function tick(now){
      if(now-last>=42){
        const delta=Math.min(.25,(now-last)/1000);
        last=now;
        const wait=speaking.current;
        setElapsed(old=>{
          const next=(Math.floor(old/beatSeconds)+1)*beatSeconds;
          return Math.min(old+delta,wait?next-.001:duration);
        });
      }
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[end,playing,speaking]);
  const skip=()=>finish(false);
  const caption=end?'第一关，帮小船绕开礁石，看看绕路值几分。':line;
  const label=end?'重播':playing?'暂停':'播放';
  return <dialog className="course-film" aria-label="问道 AI Infra · 两分钟动画导课" ref={ref}
    data-realm={id} data-play={playing&&!end} onCancel={e=>{e.preventDefault();skip();}}
    onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();skip();}
      if(!e.altKey&&!e.metaKey&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();jump(index+(e.key==='ArrowLeft'?-1:1));}
    }}>
    <img key={id} src={base+id+'.webp'} className="film-art" alt="" fetchPriority="high"/>
    {index<film.length-1&&!navigator.connection?.saveData&&<img hidden src={base+film[index+1].id+'.webp'} alt="" fetchPriority="low"/>}
    <div className="film-shell">
      <header>
        <div><b>问</b>道 AI Infra <span>· 强化学习系统入门</span></div>
        <button className="film-skip" data-guide="browse" type="button" onClick={skip}>{end?'八境地图':'跳过导课'} →</button>
      </header>
      <section className="film-stage">
        <div className="film-heading">
          <small>{end?'八关导览 · 完':station.number+' · '+station.place+'　/　'+station.skill}</small>
          <h2>{end?'轮到你试了':title}</h2>
        </div>
        {end?<div className="film-outro">
          <p>收集尝试，判分，更新模型。让这套流程跑稳、跑快，就是我们要学的 RL Infra。</p>
        </div>:<FilmScenes {...{id,seconds,reduced}}/>}
      </section>
      <div className="film-player">
        <p className="film-line" aria-live="polite">{caption}</p>
        <div className="film-chapters" role="group" aria-label="跳转到章节">
          {stations.map(({place,skill,id},i)=><button key={id} type="button"
            aria-label={'第'+(i+1)+'关 '+place+' '+skill} aria-current={i===index?'step':undefined}
            onClick={()=>jump(i)} style={{'--fill':(i<index?100:i===index?seconds/chapterSeconds*100:0)+'%'}}>
            <span>{place}</span>
          </button>)}
        </div>
        <footer>
          <div className="film-actions">
            <button type="button" className="film-play" aria-label={label} onClick={play}>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d={playing&&!end?'M3 2h5v16H3zM12 2h5v16h-5z':'M4 1l14 9-14 9z'}/>
              </svg>{label}
            </button>
            <span>{time(elapsed)} / {time(duration)}</span>
            <button type="button" className="film-audio" disabled={unavailable} aria-pressed={voice}
              onClick={()=>{setVoice(!voice);if(!voice&&(!playing||end))play();}}>
              {unavailable?'仅字幕':voice?'关闭朗读':'开启朗读'}</button>
          </div>
          <button type="button" className="film-start" data-guide="begin" onClick={()=>finish(resume?'resume':true)}>
            {resume?'继续'+resume.region.place:'从问津渡开始'} →
          </button>
        </footer>
      </div>
    </div>
  </dialog>;
}
