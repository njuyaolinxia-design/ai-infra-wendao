import React,{useState} from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import {stations} from '../academy/scroll/stations';
import {roomPath} from '../academy/roomRoute';
import {notes} from '../academy/room/learningNotes';
import {Answers} from '../academy/room/LearnNotes';

const sequence={
  ferry:'先写清楚要助手做什么，怎样才算做对。再让它多试几次。',
  mill:'同一道题可以试很多回。每一回留一份记录，收齐以后才能一起训练。',
  kiln:'一次处理多份回答，得给每一份留足空间。先弄懂数据怎样存进显卡。',
  gate:'一边更新模型，一边让多台机器答题。先查清每份答案出自哪一版。',
  lake:'把回答变成学习信号。换一组没练过的题，检查助手是否真的进步了。',
  bamboo:'助手开始动用工具。判断什么能重试，什么得先核实结果。',
  tower:'把模型、样本和操作记录对起来，意外停机后也能接着练。',
  peak:'确认结果可信，再测各段耗时。只改一个条件，用证据解释快在何处。',
};

const normalize=value=>value.toLowerCase().replace(/[\s_\-]/g,'');
export default function Handbook(){
  const [query,setQuery]=useState('');
  const key=normalize(query);
  const groups=stations.map(station=>{
    const {id,place,skill}=station;
    const items=notes[id].filter(entry=>normalize([place,skill,...Object.values(entry)].join(' ')).includes(key));
    return {...station,items};
  }).filter(group=>group.items.length);
  const count=groups.reduce((n,g)=>n+g.items.length,0);
  return <Layout title="学习手册 · 从加法助手到训练系统" description="按问题读懂强化学习基础设施。从一个加法助手开始，配合八关小实验，弄懂模型、显存、推理、工具、恢复与性能。">
    <main className="arl-wrap learn-book">
      <Link to="/">← 返回八境地图</Link>
      <header>
        <h1>学习手册</h1>
        <p>从「2 + 3 为什么答成了 23」开始，跟着加法助手走完一轮训练。遇到陌生的词，也可以直接查。</p>
        <label>搜索八关问答
          <input type="search" value={query} onChange={e=>setQuery(e.target.value)}
            placeholder="试试「显存」「采样」或「KV Cache」"/>
        </label>
        <div role="status">{key?'找到 '+count+' 个相关问题':'共 '+count+' 个问题，按学习顺序排列'}
          {query&&<button type="button" onClick={()=>setQuery('')}>清除搜索</button>}</div>
        {!count&&<p>换一个短词试试，比如「模型」或「延迟」。</p>}
        {!key&&<nav aria-label="按主题查阅">{stations.map(({id,number,skill})=>
          <a href={'#'+id} key={id}><small>{number}</small>{skill}</a>)}</nav>}
      </header>
      {groups.map(({id,number,place,skill,items})=><section id={id} key={id}>
        <h2><span>{number} · {place}</span>{skill}</h2>
        <p>{sequence[id]}</p>
        <Answers {...{id,items}}/>
        <Link to={roomPath(id)}>去{place}看演示 →</Link>
      </section>)}
    </main>
  </Layout>;
}
