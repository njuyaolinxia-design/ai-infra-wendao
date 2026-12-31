import React from 'react';
import Link from '@docusaurus/Link';
import {notes,readings} from './learningNotes';
import {infraSources} from './infraNotes';
import './LearnNotes.css';

export function Answers({id,items}){
  const sources=infraSources[id]||readings[id];
  return <div className="learn-answers">
    {items.map(({question,answer,example,pitfall,next})=>
      <details key={question} className="learn-question">
        <summary>{question}</summary>
        <div>
          <p>{answer}</p>
          <p><b>举个例子</b>{example}</p>
          <p><b>容易弄混</b>{pitfall}</p>
          <p><b>自己试试</b>{next}</p>
        </div>
      </details>)}
    {sources?.length>0&&<details className="learn-sources">
      <summary>查阅本关原始资料</summary>
      {sources.map(({title,url})=><a key={url} href={url} target="_blank" rel="noreferrer">{title} ↗</a>)}
    </details>}
  </div>;
}

export default function LearnNotes({id}){
  return <details className="learn-notes">
    <summary>还有疑问？展开本关 {notes[id].length} 个常见问题</summary>
    <Answers id={id} items={notes[id]}/>
    <Link to={'/handbook/#'+id}>在学习手册里查其他问题 →</Link>
  </details>;
}
