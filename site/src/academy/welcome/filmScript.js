// Three five-second beats per chapter: a visible problem, an intervention, a result.
// Chapter IDs are shared by the atlas, classroom and handbook.
export const film = [
  {id:'ferry',title:'怎样教 AI 算加法？',lines:[
    '二加三等于几？助手把数字拼成了二十三。',
    '答错扣一分。再试一次，答对了，加一分。',
    '用得分调整它下次怎么答，这就是强化学习。']},
  {id:'mill',title:'四份回答，齐了吗？',lines:[
    '让助手独立试四次。给每次尝试编个号。',
    '收到了四份，四号却来了两回。谁没到？',
    '找回二号，去掉重复件，再把四次尝试放进一批。']},
  {id:'kiln',title:'能同时答几题？',lines:[
    '显存像草稿本。每题的中间结果要占几页纸。',
    '每页十六格，三十二格刚好两页。多一格呢？',
    '每题得领三页了。同样二十四页，只够八题同时用。']},
  {id:'gate',title:'先到的就能用吗？',lines:[
    '助手更新到了第八版。两台机器都在答题。',
    '快的那台还在用第七版。这一批只收第八版。',
    '边更新边答题能少等一会儿，也得核对版本。']},
  {id:'lake',title:'真的学会了吗？',lines:[
    '背住二加三没用。留一套没拿去训练的考题。',
    '让新旧助手做同一套题，用同一把尺打分。',
    '新版多答对了两题。换一类题，还得再测。']},
  {id:'bamboo',title:'没回信，要再试吗？',lines:[
    '答对题就加一分。给这次记分操作编个号。',
    '回信丢了。再发一遍，可能就重复加分了。',
    '按原编号查到回执，确认已经加过分了。']},
  {id:'tower',title:'停电了，从哪儿接？',lines:[
    '训练要跑八批。第四批结束，存好模型和进度。',
    '第五批还没学完就停电了。哪些进度算数？',
    '读回第四批的完整存档。从第五批接着练。']},
  {id:'peak',title:'怎么知道变快了？',lines:[
    '试着把答卷合起来判分，能快多少？',
    '同样一百二十八份，得分不变，少用二十毫秒。',
    '判分每秒多做四分之一。整轮训练还要再计时。']},
];
export const beatSeconds=5;
export const chapterSeconds=beatSeconds*3;
export const duration=chapterSeconds*film.length;
