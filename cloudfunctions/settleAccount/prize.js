// prize.js — 彩球数匹配判定（纯函数，无云/数据库依赖）
// checkPrize 与 settleAccount 共用同一份逻辑。
// 注意：微信云函数各自独立部署，无法 require 兄弟目录，故 checkPrize/ 与 settleAccount/
// 各保留一份内容相同的 prize.js。修改时请同步两处。

// ── 匹配等级规则 ──
// 一等: 6彩+1特 / 二等: 6彩+0特 / 三等: 5彩+1特
// 四等: 5彩+0特 或 4彩+1特 / 五等: 4彩+0特 或 3彩+1特
// 六等: 2彩+1特 或 1彩+1特 或 0彩+1特

const PRIZE_NAMES = {
  1: '一等',
  2: '二等',
  3: '三等',
  4: '四等',
  5: '五等',
  6: '六等',
};

// 点数：三至六等固定，一二等浮动取典型均值（用于模拟）
const PRIZE_AMOUNTS = {
  1: 5000000,
  2: 200000,
  3: 3000,
  4: 200,
  5: 10,
  6: 5,
};

// 根据彩球命中数和特球命中判断匹配等
function determinePrize(redHits, blueHit) {
  if (redHits === 6 && blueHit) return 1;
  if (redHits === 6 && !blueHit) return 2;
  if (redHits === 5 && blueHit) return 3;
  if ((redHits === 5 && !blueHit) || (redHits === 4 && blueHit)) return 4;
  if ((redHits === 4 && !blueHit) || (redHits === 3 && blueHit)) return 5;
  if (blueHit && redHits <= 2) return 6;
  return null;
}

// 判定单组推荐的匹配情况
// prediction: {reds:[6int], blue:int}  result: {reds:[6int], blue:int}
function checkPrize(prediction, result) {
  const predReds = new Set(prediction.reds);
  const resultReds = new Set(result.reds);
  const hitReds = [];
  predReds.forEach((n) => {
    if (resultReds.has(n)) hitReds.push(n);
  });
  hitReds.sort((a, b) => a - b);
  const redHits = hitReds.length;
  const blueHit = prediction.blue === result.blue;
  const prizeLevel = determinePrize(redHits, blueHit);
  return {
    red_hits: redHits,
    blue_hit: blueHit,
    prize_level: prizeLevel,
    prize_name: prizeLevel ? (PRIZE_NAMES[prizeLevel] || '未匹配') : '未匹配',
    hit_reds: hitReds,
  };
}

// 批量判定所有推荐的匹配情况
function checkAllPredictions(predictions, result) {
  const results = [];
  predictions.forEach((pred, i) => {
    const check = checkPrize(pred, result);
    results.push({
      index: i + 1,
      reds: pred.reds,
      blue: pred.blue,
      reason: pred.reason || '',
      strategy_name: pred.strategy_name || '',
      ...check,
    });
  });
  return results;
}

// 计算所有推荐的总匹配点数
function calcTotalWinnings(results) {
  let total = 0;
  for (const r of results) {
    if (r.prize_level && PRIZE_AMOUNTS[r.prize_level] !== undefined) {
      total += PRIZE_AMOUNTS[r.prize_level];
    }
  }
  return total;
}

module.exports = {
  PRIZE_NAMES,
  PRIZE_AMOUNTS,
  determinePrize,
  checkPrize,
  checkAllPredictions,
  calcTotalWinnings,
};
