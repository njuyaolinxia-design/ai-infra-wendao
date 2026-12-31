import React,{useRef} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import {Icon} from '../common';
import {stations} from './stations';
import {wideLandmarks,tallLandmarks} from './landmarks';
import {guardLessonTap} from '../welcome/introInput';
import './RouteMap.css';

function Trail({tall=false}) {
  const path = tall
    ? 'M150 1060 Q125 1148 185 1158 C365 1184 456 1129 543 1158 S838 1208 901 1158 C738 1132 672 1090 733 984 S944 901 901 796 C804 756 707 822 543 796 S310 839 185 796 Q418 782 369 596 T272 434 C450 411 585 474 804 466 L808 391'
    : 'M276 714 C267 790 293 818 331 802 C545 735 620 781 836 802 C1041 820 1115 896 1358 831 C1428 797 1240 827 1155 776 C1084 733 1123 609 1203 574 Q1283 538 1349 524 C1398 473 1240 475 1149 515 C1051 555 929 511 805 522 Q552 544 303 522 C443 519 514 533 563 447 C601 380 542 327 426 312 Q617 335 743 300 C787 291 821 332 962 322';
  return <svg className={tall?'tall':'wide'} aria-hidden="true" viewBox={tall?'0 0 1086 1448':'0 0 1672 941'}>
    <path d={path} stroke="#794616" opacity=".42" strokeWidth="6"/>
    <path d={path} stroke="#ffe092" strokeWidth={tall?4:2.3}/>
    <path d={path} pathLength="1" stroke="#fff9bc" strokeWidth={tall?9:6} strokeDasharray=".0003 .016"/>
  </svg>;
}

export default function RouteMap({loadArt,curriculum,resume,go,replay,bag,unavailable}) {
  const base = useBaseUrl('/img/shanshui/');
  const explore = useBaseUrl('/world/');
  const {world,course,saved,items,recommended} = curriculum;
  const current = resume?.region.id || recommended?.id || 'ferry';
  const progress = stations.map(({id},i) => {
    if(world.passed.includes(id))return '已突破';
    return world.scores[id] || saved.voyages[id]?.attempts || items[i].done ? '已修习' : '';
  });
  const press = useRef(null);
  function startTap(e) {
    // Touch browsers may retarget a near miss on the water to a nearby path.
    const {clientX:x,clientY:y}=e;
    const pin=document.elementFromPoint(x,y)?.closest('.ink-pin');
    press.current = {x,y,pin,moved:!e.isPrimary};
  }
  function trackTap(e) {
    const p = press.current;
    if(p && Math.hypot(e.clientX-p.x,e.clientY-p.y)>5)p.moved=true;
  }
  function stationButtons(pins) {
    return stations.map(({id,number,place,skill,wide,tall,task},i) => {
      const state = progress[i];
      const control = <button type="button" key={id} data-realm={id} data-current={id===current}
        aria-label={place+'，'+skill+'。'+task+state} className={pins?'ink-pin':'ink-entry'}
        style={pins?{'--x':wide[0]+'%','--y':wide[1]+'%','--tx':tall[0]+'%','--ty':tall[1]+'%'}:undefined}
        onClick={e=>{
          const p=press.current;
          if(pins && e.detail && p && (p.moved || p.pin!==e.currentTarget))return;
          if(id==='ferry' && e.detail) guardLessonTap(e);
          go(id);
        }}>
        {pins&&<>
          <svg className="ink-hit wide" aria-hidden="true" viewBox="0 0 1672 941"><path d={wideLandmarks[id]}/></svg>
          <svg className="ink-hit tall" aria-hidden="true" viewBox="0 0 1086 1448"><path d={tallLandmarks[id]}/></svg>
        </>}
        <b>{number}</b>
        {pins?<>{place}<small>{skill}</small></>:<span><strong>{place}</strong><em>{skill}</em><span>{task}</span></span>}
        {state&&<i title={state}><Icon name="check" size={14}/></i>}
      </button>;
      return pins?control:<li key={id}>{control}</li>;
    });
  }
  return <>
    <div className="ink-layout">
      <header className="ink-title">
        <h1 id="campus-title">八境行舟</h1>
        <span>已修习 {progress.filter(Boolean).length} / {stations.length}</span>
        {resume?<button className="campus-start" type="button" onClick={()=>go(current,resume.step)}>
          继续{resume.region.place} · {{read:'讲解',lab:'实验',battle:'挑战',code:'代码'}[resume.step]} <Icon name="arrow" size={18}/>
        </button>:course.started?
          <Link className="campus-start" to={'/journey/'+(course.recent||course.berth)+'/'}>
            继续入门第{course.recent||course.berth}关 <Icon name="arrow" size={18}/>
          </Link>:
          <button className="campus-start" type="button" onClick={e=>{
            if(e.detail)guardLessonTap(e);
            go('ferry');
          }}>从问津渡开始 <Icon name="arrow" size={18}/></button>}
      </header>
      <figure className="ink-map" aria-label="八站路线图，选择地标进入课程"
        onPointerDown={startTap} onPointerMove={trackTap} onPointerUp={trackTap}
        onPointerCancel={()=>{if(press.current)press.current.moved=true;}}>
        {loadArt&&<picture>
          <source media="(max-width: 640px)" srcSet={base+'tall.webp'}/>
          <img loading="eager" fetchPriority="high" src={base+'wide.webp'} alt="金线从问津渡的石桥出发，依次串起八站，到达瀑布上的问道峰。"/>
        </picture>}
        <Trail/><Trail tall/>
        {stationButtons(true)}
      </figure>
      {unavailable&&<p role="status">三维行舟暂不可用，点站名即可进课。</p>}
      <div className="ink-tools">
        <button type="button" onClick={replay}><Icon name="refresh" size={16}/>重看动画导课</button>
        <a href={explore}><Icon name="compass" size={17}/>自由御剑 · 时辰</a>
        <button type="button" onClick={bag}><Icon name="seal" size={17}/>法宝囊 {world.relics.length}/8</button>
      </div>
      <details className="ink-courses">
        <summary><Icon name="map" size={19}/>八站课程目录 <Icon name="chevron" size={16}/></summary>
        <ol className="ink-index" aria-label="八站课程目录">{stationButtons(false)}</ol>
      </details>
    </div>
  </>;
}
