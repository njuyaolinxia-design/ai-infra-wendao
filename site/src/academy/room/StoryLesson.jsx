import React,{useState} from 'react';
import {storyLessons} from './storyLessons';
import './StoryLesson.css';

function Log({head,rows}){
  return <table className="rr-log">
    <thead><tr>{head.map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{row.map((item,j)=><td key={j}>{item}</td>)}</tr>)}</tbody>
  </table>;
}

function Tickets({tickets}){
  return <div className="rr-slips">{tickets.map(([id,answer],i)=>
    <span key={i}>
      <small>0{id} 号</small>
      <strong>答 {answer}</strong>
      <span className={answer===5?'':'rr-alert'}>{answer===5?'+1':'−1'} 分</span>
    </span>
  )}</div>;
}

function Pages({length}){
  const count=Math.ceil(length/16);
  return <>
    <div className="rr-cache" aria-hidden="true">
      {[0,1,2].map(page=><div key={page} className={page>=count?'rr-free':''}>
        <div>{Array.from({length:16},(_,i)=><i key={i} className={page*16+i<length?'rr-filled':''}/>)}</div>
        {page>=count?'未占用':Math.min(length-page*16,16)+' / 16 格'}
      </div>)}
    </div>
    <div className="rr-metric">每份占 {count} 页 · 最多同时放 {Math.floor(24/count)} 份</div>
  </>;
}

const test=[[1,2],[3,4],[4,1],[7,2]];

function Scores({train,answers}){
  const hits=test.filter(([a,b],i)=>a+b===answers[i]).length;
  return <>
    <div className="rr-metric">练习题 2 + 3 答 {train} · 新题答对 {hits} / {test.length}</div>
    <div className="rr-slips">{test.map(([a,b],i)=>{
      const ok=answers[i]===a+b;
      return <span key={i}>
        <small>{a} + {b}</small>
        <strong>答 {answers[i]}</strong>
        <span className={ok?'':'rr-alert'}>{ok?'正确':'应为 '+(a+b)}</span>
      </span>;
    })}</div>
  </>;
}

function Resume({start}){
  return <>
    <div className="rr-batches" aria-hidden="true">
      {Array.from({length:8},(_,i)=>{
        const learned=i<4,willRun=i+1>=start;
        const error=learned===willRun;
        return <div key={i} className={error?'rr-alert':''}>
          <strong>{i+1}</strong>
          {learned?(willRun?'重复':'已学'):(willRun?'续学':'遗漏')}
        </div>;
      })}
    </div>
    <div className="rr-metric">已学 64 份 · 重启后再学 {(9-start)*16} 份</div>
  </>;
}

function Timeline({times}){
  const total=times.reduce((sum,time)=>sum+time,0);
  return <>
    <div className="rr-bar" aria-hidden="true">
      {times.map((time,i)=><span key={i} style={{width:time/400*100+'%'}}/>)}
    </div>
    <div className="rr-durations">{['作答','判分','更新'].map((label,i)=>
      <span key={label}>{label} {times[i]}</span>)}
    </div>
    <div className="rr-metric">一轮 {total} 毫秒 · 每秒约 {Math.round(128000/total)} 份</div>
  </>;
}

function Diagram({id,option}){
  switch(id){
    case 'ferry':return <Log head={['观察','动作','奖励']} rows={option.rows}/>;
    case 'mill':return <Tickets tickets={option.tickets}/>;
    case 'kiln':return <Pages length={option.length}/>;
    case 'gate':return <Log head={['要求版本','实际版本','处理方式']} rows={[[ 'v8',option.version,option.decision ]]}/>;
    case 'lake':return <Scores train={option.train} answers={option.answers}/>;
    case 'bamboo':return <Log head={['下一步','发生了什么','账本结果']} rows={[[option.action,option.receipt,option.outcome]]}/>;
    case 'tower':return <Resume start={option.start}/>;
    case 'peak':return <Timeline times={option.times}/>;
    default:return null;
  }
}

// Reading is always optional to interact with. Only the real lab records a score.
export default function StoryLesson({id}){
  const lesson=storyLessons[id];
  const [index,select]=useState(0);
  const option=lesson.options[index];
  return <>
    <h2>{lesson.title}</h2>
    <p>{lesson.hook}</p>
    {lesson.before&&<p>{lesson.before}</p>}
    <section className="rr-demo" aria-label="不计分的对照演示">
      <h3>{lesson.prompt}</h3>
      <div className="rr-input" role="group" aria-label={lesson.prompt}>
        {lesson.options.map(({label},i)=>
          <button type="button" key={label} aria-pressed={i===index} onClick={()=>select(i)}>{label}</button>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <div className="rr-sketch" key={index}><Diagram id={id} option={option}/></div>
        <p>{option.result}</p>
      </div>
    </section>
    <h3 className="rr-principle">{lesson.heading}</h3>
    <p>{lesson.explain}</p>
    <p>{lesson.transfer}</p>
    <details className="rr-reflect">
      <summary>{lesson.think}</summary>
      {lesson.answer.map((paragraph,i)=><p key={i}>{paragraph}</p>)}
    </details>
    <p className="rr-to-lab">{lesson.lab}</p>
  </>;
}
