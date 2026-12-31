import React from 'react';

const clamp=x=>Math.min(1,Math.max(0,x));
const ease=x=>clamp(x)**2*(3-2*clamp(x));
const list=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const gold='#ffda8e',light='#fffae7',jade='#87e7c1',red='#ffaf95',ink='#102e2a';

function Word({x,y,size=22,color=light,children}){
  return <text x={x} y={y} fontSize={size} fill={color} textAnchor="middle" dy=".34em">{children}</text>;
}

function Tile({x,y,w=94,h=70,color=gold,label,size=28}){
  return <g transform={`translate(${x} ${y})`}>
    <rect x={-w/2} y={-h/2} width={w} height={h} rx="7" fill={ink} stroke={color} strokeWidth="1.6"/>
    <Word x={0} y={-2} color={color} size={size}>{label}</Word>
  </g>;
}

function Flow({x,y,to,end=y,t,color=gold}){
  const dx=to-x;
  const path=`M${x},${y} C${x+dx*.55},${y} ${to-dx*.55},${end} ${to},${end}`;
  return <g stroke={color} strokeWidth="3" fill="none" strokeLinecap="round">
    <path d={path} opacity=".2"/>
    <path d={path} pathLength="1" strokeDasharray="1" strokeDashoffset={1-t}/>
    {t>.98&&<path d={`M${to-10},${end-8}l10 8-10 8`}/>}
  </g>;
}

// Motion, labels and numeric counters all use the same seekable playback clock.
function scene(id,t){
  const at=(start,span=1)=>ease((t-start)/span);
  if(id==='ferry')return <>
    <Word x={92} y={51} color={gold}>提问</Word>
    <Tile x={92} y={116} w={150} h={86} label="2 + 3" size={42}/>
    {[0,1].map(i=>{
      const y=56+i*118,p=at(i*5+.3,1.55),q=at(i*5+2.4,1.45),color=i?jade:red;
      return <g key={i} opacity={i||t<10?1:1-.52*at(10)}>
        <Flow x={168} y={116} to={249} end={y} color={color} t={p}/>
        <g opacity={.22+p*.78}><Tile x={315} y={y} label={i?'5':'23'} color={p>.9?color:light} size={38}/></g>
        <g opacity={q} transform={'translate(0 '+(12-12*q)+')'}>
          <Word x={420} y={y-13} color={color}>{i?'答对':'答错'}</Word>
          <Word x={420} y={y+16} size={24} color={color}>{i?'+1 分':'−1 分'}</Word>
        </g>
      </g>;
    })}
    <g opacity={at(10)}><Word x={95} y={191} color={jade}>下次更可能答 5</Word></g>
  </>;
  if(id==='mill')return <>
    <Word x={240} y={28} color={gold}>应收　1　2　3　4</Word>
    {[4,1,3,4].map((n,i)=>{
      const replace=at(10,1.8),last=i===3;
      return <g key={i} transform={`translate(${68+i*114} ${108-34*(1-at(i+.1))+(last?Math.sin(Math.PI*replace)*32:0)})`}
        opacity={(.2+.8*at(i+.15))*(last?Math.abs(1-2*replace):1)}>
        <Tile x={0} y={0} label={(last&&replace>.5?2:n)+' 号'} color={last&&replace>.5?jade:n===4&&t>=5?red:light}/>
      </g>;
    })}
    <Word x={240} y={195} color={t>=11?jade:t>=5?red:light}>{t>=11?'4 个编号，收齐了':t>=5?'4 号重复，少了 2 号':'按到达顺序收件'}</Word>
  </>;
  if(id==='kiln'){
    const n=Math.min(33,Math.floor(32*at(0,5))+Number(t>=8));
    return <>
      <Word x={240} y={24} color={gold}>每页 16 格</Word>
      {list(3,i=><g key={i} opacity={i<2?1:.2+.8*at(8)}>
        {list(16,j=><rect key={j} x={45+144*i+25*(j%4)} y={58+Math.floor(j/4)*25} width="20" height="20" rx="3"
          fill={i*16+j<n?(i===2?gold:jade):ink} stroke={light} strokeOpacity=".45"/>)}
      </g>)}
      <Word x={240} y={196}>{n<32?n+' 格':n===32?'32 格占 2 页，可同时答 12 题':t<10?'33 格，刚好要开第 3 页':'24 页 ÷ 每题 3 页 = 8 题'}</Word>
    </>;
  }
  if(id==='gate')return <>
    <Word x={240} y={24} color={gold}>本批只收第 8 版</Word>
    {['快','慢'].map((s,i)=>{
      const p=at(1+i*2,i?7:3.7),color=i?jade:red,y=88+i*86;
      return <g key={s}><Word x={25} y={y}>{s}</Word>
        <Flow x={56} y={y} to={320} t={p} color={color}/>
        <Tile x={110+185*p} y={y} h={56} label={'第 '+(7+i)+' 版'} size={23} color={color}/>
        <g opacity={at(5+i*5)}><Word x={409} y={y} color={color}>{i?'收下':'先搁置'}</Word></g>
      </g>;
    })}
  </>;
  if(id==='lake'||id==='peak'){
    const test=id==='lake';
    return <>
      <Word x={240} y={27} color={gold}>{test?'同一套 4 题 · 答对题数':'同一批 128 份 · 判分耗时'}</Word>
      {(test?[1,3]:[100,80]).map((n,i)=>{
        const p=at(.45+i*5,3.7),y=83+i*58,color=i?jade:light;
        return <g key={i}><Word x={39} y={y}>{(test?['旧版','新版']:['逐条','合并'])[i]}</Word>
          <rect x={80} y={y-11} width="265" height="22" fill={ink} rx="4"/>
          <rect x={80} y={y-11} width={265*n*p/(test?4:100)} height="22" fill={color} rx="4"/>
          <Word x={410} y={y} color={color}>{Math.round(n*p)+(test?' 题':' 毫秒')}</Word>
        </g>;
      })}
      <g opacity={at(10)}><Word x={240} y={202} color={gold}>{test?'3 − 1 = 2 题':'每秒 1,280 份 → 1,600 份'}</Word></g>
    </>;
  }
  if(id==='bamboo')return <>
    <Tile x={75} y={96} w={123} label="助手"/>
    <Tile x={405} y={96} w={123} label="积分簿"/>
    <Word x={240} y={39} color={gold}>操作 17 · 加 1 分</Word>
    <Flow x={143} y={79} to={337} t={at(.4,3)}/>
    <g transform="translate(480 0) scale(-1 1)">
      <Flow x={143} y={118} to={337} color={t<10?red:jade} t={t<10?.46*at(4):at(10,2)}/>
    </g>
    <g opacity={at(3.3)}><Word x={405} y={160} color={jade}>已加 1 分</Word></g>
    <Word x={240} y={201} color={t<5?light:t<10?red:jade}>{t<5?'发送加分请求':t<10?'回信丢了，先查 17 号':'查到回执 08，无需再加'}</Word>
  </>;
  return <>
    <Word x={240} y={30} color={gold}>训练进度 · 共 8 批</Word>
    {list(8,i=><g key={i} opacity={.33+.67*at(i+(i>3?6:0))}>
      <Tile x={44+i*56} y={101} w={45} h={59} size={26} color={i<4?jade:gold} label={i+1}/>
    </g>)}
    <path d="M23 144v9h210v-9" stroke={jade} strokeWidth="2" fill="none"/>
    <Word x={127} y={184} color={jade}>{t<4?'训练中':'存档完整'}</Word>
    <g opacity={at(5)}><Word x={355} y={184} color={t>=10?gold:red}>{t>=10?'从第 5 批继续':'第 5 批中断'}</Word></g>
  </>;
}

export default function FilmScenes({id,seconds,reduced}){
  return <svg viewBox="0 0 480 230" className="film-scene" aria-hidden="true">
    {scene(id,reduced?Math.floor(seconds/5)*5+4.99:seconds)}
  </svg>;
}
