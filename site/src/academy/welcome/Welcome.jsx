import React, {useEffect, useRef, useState} from 'react';
import useIsomorphicLayoutEffect from '@docusaurus/useIsomorphicLayoutEffect';
import {defaultPoster, posters, rememberGuide} from './introRoute';
import {createExitHold, guardLessonTap} from './introInput';
import {Icon} from '../common';
import './Welcome.css';

function canRunWebGL2() {
  if (typeof window === 'undefined' || !window.WebGL2RenderingContext || !window.ResizeObserver) return false;
  if (navigator.connection?.saveData) return false;
  return true;
}

const stages = ['强化学习基础', '采样与训练', '显存、推理与并行', 'verl 实战与排障'];

// Opening the orientation never changes lesson scores or awards a seal.
export default function Welcome({onChoose}) {
  const dialog = useRef(null);
  const primary = useRef(null);
  const touchStart = useRef(false);
  const pauseButton = useRef(null);
  const strokeButton = useRef(null);
  const returnToStroke = useRef(false);
  const stageRef = useRef(null);
  const introRef = useRef(null);
  const [exitHold] = useState(createExitHold);
  const [live, setLive] = useState(canRunWebGL2);
  const [ready, setReady] = useState(false);
  const [playback, setPlayback] = useState('auto');
  const [strokeAvailable, setStrokeAvailable] = useState(false);
  const [reduced, setReduced] = useState(false);
  const paused = playback === 'paused';
  const showStroke = ready && !reduced && paused && strokeAvailable;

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
    function beforeToolsHide() {
      const active = document.activeElement;
      if (document.hasFocus() && dialog.current?.contains(active) &&
          active.matches('.intro-pause, .intro-stroke')) {
        primary.current?.focus({preventScroll: true});
      }
    }
    function updateMotion() {
      if (motion.matches) {
        beforeToolsHide();
        // A manual stroke started from pause. Never resume it as autoplay.
        setPlayback(mode => mode === 'stroke' ? 'paused' : mode);
      }
      setReduced(motion.matches);
    }
    updateMotion();
    motion.addEventListener('change', updateMotion);
    function fail() {
      if (cancelled) return;
      beforeToolsHide();
      introRef.current?.dispose();
      introRef.current = null;
      setReady(false);
      setLive(false);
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
          deferBoot: exitHold.defer,
          onReady: () => { if (!cancelled) setReady(true); },
          onStrokeAvailable: setStrokeAvailable,
          onStrokeEnd: () => {
            if (cancelled) return;
            returnToStroke.current = document.activeElement === pauseButton.current;
            setPlayback('paused');
          },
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

  // The first advancing frame follows the React commit that reveals the canvas.
  useIsomorphicLayoutEffect(() => {
    if (ready && playback !== 'stroke') introRef.current?.setPaused(paused || reduced);
  }, [ready, playback, paused, reduced]);

  useIsomorphicLayoutEffect(() => {
    if (!returnToStroke.current || playback === 'stroke') return;
    returnToStroke.current = false;
    if (showStroke && !document.hidden && document.hasFocus() &&
        document.activeElement === pauseButton.current) {
      strokeButton.current?.focus({preventScroll: true});
    }
  }, [playback, showStroke]);

  function togglePause() {
    setPlayback(paused ? 'auto' : 'paused');
  }

  function strokeOnce(e) {
    if (!showStroke || !introRef.current?.strokeOnce()) return;
    // The one-shot control leaves the tab order during the stroke. Move
    // only its own focus to the stable stop button while rowing.
    if (document.activeElement === e.currentTarget) pauseButton.current?.focus({preventScroll: true});
    setPlayback('stroke');
  }

  function choose(start) {
    // Release the boat WebGL2 context synchronously BEFORE handing off to MountainStage or #room.
    introRef.current?.dispose();
    introRef.current = null;
    rememberGuide(start);
    onChoose(start);
  }

  function handleKeyDown(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    if (e.key === 'Tab') {
      const buttons = e.currentTarget.querySelectorAll('button:not(:disabled)');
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
    if (e.key === ' ' && ready && !reduced && !e.target.closest('button,a,input,select')) {
      e.preventDefault();
      togglePause();
    }
  }

  return <dialog
    className="atlas-welcome"
    ref={dialog}
    aria-labelledby="intro-title"
    aria-describedby="intro-desc"
    onPointerDownCapture={live && !ready ? exitHold.hold : undefined}
    onKeyDown={handleKeyDown}
    onCancel={e => { e.preventDefault(); choose(false); }}
  >
    <div className="boat-intro-viewport" data-live={live} data-ready={ready}>
      {!ready && <picture>
        {posters.map(([media, src]) => <source key={media} media={media} srcSet={src}/>)}
        <img className="boat-intro-poster" src={defaultPoster} alt=""/>
      </picture>}
      {live && <div ref={stageRef} className={'boat-intro-stage' + (ready ? ' is-ready' : '')} aria-hidden="true"/>}

      <div className="boat-intro-top" data-stroke={showStroke || undefined}>
        <span className="boat-intro-badge">
          <i>渡</i><span>问津渡 · 暮水行舟</span>
        </span>
        <div className="boat-intro-tools">
          {showStroke && <button ref={strokeButton} type="button" className="intro-stroke" onClick={strokeOnce}>
            划一桨
          </button>}
          {ready && !reduced && <button
            ref={pauseButton}
            type="button"
            className="intro-pause"
            aria-pressed={paused}
            aria-label={paused ? '继续划舟' : '暂停划舟'}
            onClick={togglePause}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <path d={paused ? 'M4 2.5 13.5 8 4 13.5z' : 'M3.5 2.5h3v11h-3zm6 0h3v11h-3z'}/>
            </svg>
            <span>{paused ? '继续划舟' : '暂停划舟'}</span>
          </button>}
          <button
            type="button"
            className="intro-dismiss"
            onClick={() => choose(false)}
            aria-label="关闭指南"
            title="进入八境总图 (Esc)"
          >
            <Icon name="close" size={20}/>
          </button>
        </div>
      </div>

      <div className="atlas-welcome-paper">
        <div className="intro-copy">
          <div className="arl-kicker">问道 AI Infra　·　新手指南</div>
          <h2 id="intro-title">从划一桨到搭建训练系统</h2>
          <p id="intro-desc">
            AI 怎么学会绕礁？训练中断了怎么办？跟着小舟驶向问津渡，从零搭建<span>强化学习训练系统</span><span>（RL Infra）</span>。
          </p>
          <ol>{stages.map((title, i) => <li key={title}><i>0{i + 1}</i>{title}</li>)}</ol>
        </div>
        <div className="intro-cta">
          <button ref={primary} type="button" className="arl-btn" data-guide="begin"
            onPointerDown={e => { touchStart.current = e.pointerType === 'touch'; }}
            onClick={e => {
              if (touchStart.current && e.detail) guardLessonTap(e);
              choose(true);
            }}>
            <span><span className="intro-prefix">我是新手，</span>从问津渡开始</span> <Icon name="arrow" size={18}/>
          </button>
          <button type="button" className="intro-browse" data-guide="browse" onClick={() => choose(false)}>
            {live ? '先逛逛 3D 全景地图' : '先逛逛八境地图'}
          </button>
        </div>
      </div>
    </div>
  </dialog>;
}
