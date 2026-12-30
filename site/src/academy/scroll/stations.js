import {regions} from '../world/regions.js';

// Label anchors are percentages of the two uncropped paintings. Keep the
// course identifiers, names and subjects owned by the curriculum.
const plates = {
  ferry:  [[19.8,85.2], [17,80], '桥', '看清礁石再打舵，按这一桨的得分调整方向。'],
  mill:   [[50,85.2],   [50,80], '轮', '给每份回答对上编号，查重补缺再组批。'],
  kiln:   [[81.2,88],   [83,80], '炉', '算出每题要用多少显存，决定能同时跑几题。'],
  gate:   [[80.8,55.6], [83,55], '关', '核对回答来自哪版模型，判断能否先训练。'],
  lake:   [[48.1,55.6], [50,55], '月', '看一次奖励怎样影响下一次选路。'],
  bamboo: [[18.1,55.5], [17,55], '竹', '工具超时，重试前先查订单，避免重复扣库存。'],
  tower:  [[25.4,33.2], [25,30], '塔', '找回同一时刻保存的模型和进度，接着训练。'],
  peak:   [[48.75,29.7],[74,32.2], '峰', '先核对结果，再分段计时找出最慢的一步。'],
};
export const stations = regions.map(({id,place,skill}, index) => {
  const [wide, tall, emblem, task] = plates[id];
  return {id, place, skill, wide, tall, emblem, task, number:'一二三四五六七八'[index]};
});
