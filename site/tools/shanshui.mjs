// npm run art -- "/path/to/原画" (requires cwebp from libwebp).
// Existing plates survive incremental deliveries. Absent plates use a seal.
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {stations} from '../src/academy/scroll/stations.js';

const source = process.argv[2];
if (!source || !existsSync(source)) throw Error('请指定原画目录');
const output = fileURLToPath(new URL('../static/img/shanshui/', import.meta.url));
mkdirSync(join(output,'full'), {recursive: true});
function convert(name, id, width) {
  const png = join(source, name + '.png');
  const target = join(output, id + '.webp');
  if (existsSync(png)) {
    execFileSync('cwebp', ['-quiet','-mt','-m','6','-q',width ? '83' : '86',
      ...(width ? ['-resize',String(width),'0'] : []), png,'-o',target]);
    console.log(name, '→', id + '.webp');
  }
  return existsSync(target);
}
if (!convert('八境 · 终景','wide') || !convert('八境 · 竖屏','tall')) throw Error('缺少全景图');
const available = stations.filter(({id,place},i) => {
  const name=id==='peak'?'问道峰 · 月夜':'0'+(i+1)+'-'+place;
  convert(name,'full/'+id);
  return convert(name,id,800);
}).map(s => s.id);
writeFileSync(new URL('../src/academy/scroll/plates.json',import.meta.url), JSON.stringify(available,null,2)+'\n');
