import React, {useEffect, useRef, useState} from 'react';
import useIsomorphicLayoutEffect from '@docusaurus/useIsomorphicLayoutEffect';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {stations} from '../scroll/stations';
import {rememberGuide} from './introRoute';
import {createExitHold, guardLessonTap} from './introInput';
import './Welcome.css';

function canRunWebGL2() {
  if (typeof window === 'undefined' || !window.WebGL2RenderingContext || !window.ResizeObserver) return false;
  if (navigator.connection?.saveData) return false;
  return true;
}

// Opening the orientation never changes lesson scores or awards a seal.
export default function Welcome({onChoose,poster,portrait,prepareMap}) {
  const modelBase=useBaseUrl('/models/river/');
  const dialog = useRef(null);
  const primary = useRef(null);
  const touchStart = useRef(false);
  const stageRef = useRef(null);
  const introRef = useRef(null);
  const [exitHold] = useState(createExitHold);
  const [live] = useState(canRunWebGL2);
  const [ready, setReady] = useState(false);
  const [playback, setPlayback] = useState('auto');
  const [index,setIndex]=useState(0);
  const [hour,setHour]=useState('auto');
  const [reduced,setReduced]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const paused=playback==='paused' || reduced;
  const finished=playback==='finished';

  useIsomorphicLayoutEffect(() => {
    const el = dialog.current;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    if (el.showModal) el.showModal();
    else el.setAttribute('open', '');
    document.documentElement.removeAttribute('data-boat-preview');
    document.body.style.overflow = 'hidden';
    primary.current?.focus({preventScroll: true});
    return () => {
      exitHold.clear();
      introRef.current?.dispose();
      introRef.current = null;
      el.close?.();
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus({preventScroll: true});
    };
  }, [exitHold]);

  useEffect(() => {
    if (!live) return;
    let cancelled = false;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    function updateMotion() {
      if(motion.matches)setPlayback('paused');
      setReduced(motion.matches);
    }
    updateMotion();
    motion.addEventListener('change', updateMotion);
    function fail() {
      if (cancelled) return;
      introRef.current?.dispose();
      introRef.current = null;
      onChoose(false,true);
    }

    // Some browsers decline GPU allocation for a background window. Wait
    // for visibility, without making keyboard focus a prerequisite.
    let loading = false;
    async function start() {
      if (cancelled || loading || document.hidden) return;
      loading = true;
      try {
        const {createBoatIntro} = await import('../intro/boatIntro.js');
        // Let pending input (especially an immediate lesson choice) run
        // before the synchronous WebGL context request.
        await new Promise(resolve => setTimeout(resolve, 0));
        if (cancelled || !stageRef.current) return;
        if (document.hidden || exitHold.defer(start)) {
          loading = false;
          return;
        }
        stopWaiting();
        introRef.current = createBoatIntro(stageRef.current, {
          modelBase,
          deferBoot: exitHold.defer,
          onReady: () => { if (!cancelled) setReady(true); },
          onStation: i=>{
            setIndex(i);
            if(i===5)prepareMap();
          },
          onFinish: () => setPlayback('finished'),
          onStrokeEnd: () => setPlayback('paused'),
          onError: fail,
        });
      } catch { fail(); }
    }
    function stopWaiting() {
      document.removeEventListener('visibilitychange', start);
      window.removeEventListener('pageshow', start);
      window.removeEventListener('focus', start);
    }
    document.addEventListener('visibilitychange', start);
    window.addEventListener('pageshow', start);
    window.addEventListener('focus', start);
    start();

    return () => {
      cancelled = true;
      stopWaiting();
      motion.removeEventListener('change', updateMotion);
      introRef.current?.dispose();
      introRef.current = null;
    };
  }, [live, exitHold]);

  useIsomorphicLayoutEffect(() => {
    if (ready && playback !== 'stroke' && !finished) introRef.current?.setPaused(paused);
  }, [ready, playback, paused, finished]);

  useEffect(()=>{
    if(!finished)return;
    const timer=setTimeout(()=>choose(false),reduced?0:690);
    return ()=>clearTimeout(timer);
  },[finished,reduced]);

  function togglePause() {
    setPlayback(paused ? 'auto' : 'paused');
  }
  function strokeOnce() {
    if (playback!=='stroke' && introRef.current?.strokeOnce() && !reduced) setPlayback('stroke');
  }
  function replay(){
    introRef.current?.replay();
    setPlayback(reduced?'paused':'auto');
    introRef.current?.setPaused(reduced);
  }

  function choose(start) {
    // Release the WebGL context before handing off to the map or classroom.
    introRef.current?.dispose();
    introRef.current = null;
    rememberGuide(start);
    onChoose(start);
  }

  function handleKeyDown(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (e.key === 'Tab') {
      const buttons = e.currentTarget.querySelectorAll('button:not(:disabled),select');
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (e.target === (e.shiftKey ? first : last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus({preventScroll: true});
      }
      return;
    }
    if (e.repeat && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault();
      return;
    }
    if (e.key === ' ' && !finished && ready && !reduced && !e.target.closest('button,a,input,select')) {
      e.preventDefault();
      togglePause();
    }
  }

  return <dialog
    className="atlas-welcome" data-finished={finished}
    ref={dialog}
    aria-labelledby="intro-title"
    aria-describedby="intro-desc"
    onPointerDownCapture={live && !ready ? exitHold.hold : undefined}
    onKeyDown={handleKeyDown}
    onCancel={e => { e.preventDefault(); choose(false); }}
  >
    <div className="boat-intro-viewport" data-live={live} data-ready={ready}>
      {!ready && <picture>
        <source media="(max-width:640px)" srcSet={portrait}/>
        <img className="boat-intro-poster" src={poster} alt=""/>
      </picture>}
      {live && <div ref={stageRef} className={'boat-intro-stage' + (ready ? ' is-ready' : '')} aria-hidden="true"/>}
      <header className="boat-stop" data-stop={stations[index].id} aria-live="polite" aria-atomic="true">
        <h2 id="intro-title">{stations[index].place}</h2>
        <p id="intro-desc">{stations[index].task}</p>
      </header>
      {/* Disabled slots hit the bar. Only a touch that began on a button
          should generate a click when the browser hit-tests again on lift. */}
      <div className="boat-controls" onTouchEnd={e => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}>
        <button ref={primary} type="button" data-guide="begin"
          onPointerDown={e => { touchStart.current = e.pointerType === 'touch'; }}
          onClick={e => {
            if (touchStart.current && e.detail) guardLessonTap(e);
            choose(true);
          }}>从问津渡开始</button>
        {/* Keep both exits in their final slots while the scene loads. */}
        {live&&!reduced&&<button type="button" className="intro-pause" disabled={!ready} aria-pressed={paused}
          onClick={togglePause}>{paused?'继续':'停桨'}</button>}
        {live&&<button type="button" className="intro-stroke" disabled={!ready} aria-disabled={!ready||playback==='stroke'} onClick={strokeOnce}>{playback==='stroke'?'划行中':'手划一桨'}</button>}
        <button type="button" data-guide="browse" className="intro-dismiss" title="进入八境全景 (Esc)"
          onClick={()=>choose(false)}>跳全景</button>
        {live&&<button type="button" className="intro-replay" disabled={!ready} onClick={replay}>重播</button>}
      </div>
      {ready&&<select className="boat-hour" aria-label="行舟时辰" value={hour}
        onChange={e=>{setHour(e.target.value);introRef.current?.setHour(e.target.value);}}>
        <option value="auto">随行舟</option>
        {['晨岚','碧昼','暮色流金','灯火月夜'].map((name,i)=><option key={name} value={i}>{name}</option>)}
      </select>}
    </div>
  </dialog>;
}
