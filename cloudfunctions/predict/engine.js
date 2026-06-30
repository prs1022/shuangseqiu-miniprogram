// engine.js — 预测引擎主逻辑（移植自 analyzer.py generate_predictions）
const { STRATEGY_PROFILES } = require('./config');
const {
  calcAc, checkExtraConstraints, applyWeightOverride, generateReason, pad2,
} = require('./helpers');

// 简易频率计数器（替代 Python collections.Counter）
class Counter {
  constructor() { this._d = {}; }
  update(arr) { for (const x of arr) this._d[x] = (this._d[x] || 0) + 1; }
  inc(x) { this._d[x] = (this._d[x] || 0) + 1; }
  get(x) { return this._d[x] || 0; }
  items() { return Object.entries(this._d).map(([k, v]) => [Number(k), v]); }
}

// 加权无放回抽样（移植 weighted_sample）
function weightedSample(scores, k) {
  const items = Object.keys(scores).map(Number);
  const weights = items.map((i) => scores[i] + Math.random() * 0.02);
  const totalW = weights.reduce((a, b) => a + b, 0);
  const probs = weights.map((w) => w / totalW);
  const selected = [];
  let remItems = items.slice();
  let remProbs = probs.slice();
  for (let n = 0; n < k; n++) {
    const chosen = weightedChoice(remItems, remProbs);
    selected.push(chosen);
    const idx = remItems.indexOf(chosen);
    remItems.splice(idx, 1);
    remProbs.splice(idx, 1);
  }
  return selected;
}

// 单次按权重选一个（替代 random.choices(k=1)）
function weightedChoice(items, probs) {
  const r = Math.random();
  let acc = 0;
  for (let i = 0; i < items.length; i++) {
    acc += probs[i];
    if (r < acc) return items[i];
  }
  return items[items.length - 1];
}

/**
 * 基于策略生成预测号码（每组采用不同策略侧重）
 * @param {Array<{期号,日期,红球:number[],蓝球:number}>} records
 * @param {number} count 生成组数，默认 20
 * @returns {Array<{reds:number[],blue:number,reason:string,strategy_name:string}>}
 */
function generatePredictions(records, count = 20) {
  const total = records.length;

  // 排除历史完全相同的组合
  const historicalCombos = new Set();
  for (const r of records) historicalCombos.add(`${r.红球.join(',')}|${r.蓝球}`);

  // 频率统计
  const redCounter = new Counter();
  const blueCounter = new Counter();
  for (const r of records) { redCounter.update(r.红球); blueCounter.inc(r.蓝球); }

  // 近50期频率
  const recent = records.length >= 50 ? records.slice(-50) : records;
  const recentRed = new Counter();
  const recentBlue = new Counter();
  for (const r of recent) { recentRed.update(r.红球); recentBlue.inc(r.蓝球); }

  // 综合频率得分 (近期 0.6, 历史 0.4)
  const redScore = {};
  for (let num = 1; num <= 33; num++) {
    const histFreq = redCounter.get(num) / total;
    const recentFreq = recentRed.get(num) / recent.length;
    redScore[num] = histFreq * 0.4 + recentFreq * 0.6;
  }
  const blueScore = {};
  for (let num = 1; num <= 16; num++) {
    const histFreq = blueCounter.get(num) / total;
    const recentFreq = recentBlue.get(num) / recent.length;
    blueScore[num] = histFreq * 0.4 + recentFreq * 0.6;
  }

  // 热门/冷门号码列表
  const recentRedSorted = recentRed.items().sort((a, b) => b[1] - a[1]);
  const hotReds = recentRedSorted.slice(0, 10).map((x) => x[0]);
  const coldReds = recentRedSorted.slice(-10).map((x) => x[0]);

  const recentBlueSorted = recentBlue.items().sort((a, b) => b[1] - a[1]);
  const hotBlues = recentBlueSorted.slice(0, 3).map((x) => x[0]);
  const coldBlues = recentBlueSorted.slice(-3).map((x) => x[0]);

  // 历史蓝球热门/冷门
  const histBlueSorted = blueCounter.items().sort((a, b) => b[1] - a[1]);
  const histHotBlues = histBlueSorted.slice(0, 5).map((x) => x[0]);
  const histColdBlues = histBlueSorted.slice(-5).map((x) => x[0]);

  // 尾数频率 (用于热尾偏重策略)
  const tailCounter = new Counter();
  for (const r of records) for (const x of r.红球) tailCounter.inc(x % 10);
  const tailValues = tailCounter.items().map((x) => x[1]);
  const maxTail = tailValues.length ? Math.max(...tailValues) : 1;
  const tailFreq = {};
  for (const [t, c] of tailCounter.items()) tailFreq[t] = c / maxTail;

  // 上一期红球
  const lastReds = new Set(records[records.length - 1].红球);

  // —— 8 项硬约束检查 ——
  function hardConstraintsOk(reds, blue) {
    // 1. 和历史不同号
    if (historicalCombos.has(`${reds.join(',')}|${blue}`)) return false;
    // 2. 奇偶比 2:4~4:2
    const odd = reds.filter((x) => x % 2 === 1).length;
    if (!(odd >= 2 && odd <= 4)) return false;
    // 3. 和值 70-130
    const s = reds.reduce((a, b) => a + b, 0);
    if (!(s >= 70 && s <= 130)) return false;
    // 4. 跨度 15-32
    const span = reds[reds.length - 1] - reds[0];
    if (!(span >= 15 && span <= 32)) return false;
    // 5. 重号 1-2个
    let overlap = 0;
    for (const r of reds) if (lastReds.has(r)) overlap++;
    if (!(overlap >= 1 && overlap <= 2)) return false;
    // 6. 含连号
    let hasConsec = false;
    for (let i = 0; i < reds.length - 1; i++) {
      if (reds[i + 1] === reds[i] + 1) { hasConsec = true; break; }
    }
    if (!hasConsec) return false;
    // 7. 三区间各至少1个
    const z1 = reds.filter((x) => x >= 1 && x <= 11).length;
    const z2 = reds.filter((x) => x >= 12 && x <= 22).length;
    const z3 = reds.filter((x) => x >= 23 && x <= 33).length;
    if (!(z1 >= 1 && z2 >= 1 && z3 >= 1)) return false;
    // 8. AC值 >= 6
    if (calcAc(reds) < 6) return false;
    return true;
  }

  function generateOne(profile) {
    // 根据策略调整权重
    let rScore = redScore;
    if (profile.red_weight) {
      rScore = applyWeightOverride(redScore, profile.red_weight, hotReds, coldReds, tailFreq);
    }
    let bScore = blueScore;
    if (profile.blue_weight === 'boost_hot') {
      bScore = applyWeightOverride(blueScore, 'boost_hot', histHotBlues, histColdBlues);
    } else if (profile.blue_weight === 'boost_cold') {
      bScore = applyWeightOverride(blueScore, 'boost_cold', histHotBlues, histColdBlues);
    }

    // 第一轮：严格（硬约束 + 策略特色约束）
    for (let attempt = 0; attempt < 500; attempt++) {
      const reds = weightedSample(rScore, 6).sort((a, b) => a - b);
      const blue = weightedSample(bScore, 1)[0];
      if (!hardConstraintsOk(reds, blue)) continue;
      if (!checkExtraConstraints(reds, lastReds, profile.extra)) continue;
      const reason = generateReason(reds, blue, profile, lastReds, hotReds, coldReds, histHotBlues, histColdBlues);
      return { reds, blue, reason, strategy_name: profile.name };
    }

    // 第二轮：兜底（仅放宽策略特色约束，硬约束全部保留）
    for (let attempt = 0; attempt < 200; attempt++) {
      const reds = weightedSample(rScore, 6).sort((a, b) => a - b);
      const blue = weightedSample(bScore, 1)[0];
      if (!hardConstraintsOk(reds, blue)) continue;
      const reason = generateReason(reds, blue, profile, lastReds, hotReds, coldReds, histHotBlues, histColdBlues) + ' [兜底]';
      return { reds, blue, reason, strategy_name: profile.name };
    }

    // 第三轮：最终兜底（仅保证不和历史上完全重复）
    let reds = weightedSample(rScore, 6).sort((a, b) => a - b);
    let blue = weightedSample(bScore, 1)[0];
    for (let attempt = 0; attempt < 100; attempt++) {
      if (!historicalCombos.has(`${reds.join(',')}|${blue}`)) break;
      reds = weightedSample(rScore, 6).sort((a, b) => a - b);
      blue = weightedSample(bScore, 1)[0];
    }
    const reason = generateReason(reds, blue, profile, lastReds, hotReds, coldReds, histHotBlues, histColdBlues) + ' [最终兜底-仅保历史不重复]';
    return { reds, blue, reason, strategy_name: profile.name };
  }

  const predictions = [];
  const seenCombos = new Set();

  // 确保使用足够的策略档案
  let profiles = STRATEGY_PROFILES.slice();
  while (profiles.length < count) profiles = profiles.concat(STRATEGY_PROFILES);
  profiles = profiles.slice(0, count);

  for (let i = 0; i < count; i++) {
    const profile = profiles[i];
    let p = generateOne(profile);
    if (p) {
      let comboKey = `${p.reds.join(',')}|${p.blue}`;
      if (seenCombos.has(comboKey)) {
        // 重新尝试最多10次
        for (let t = 0; t < 10; t++) {
          p = generateOne(profile);
          if (p) {
            comboKey = `${p.reds.join(',')}|${p.blue}`;
            if (!seenCombos.has(comboKey)) break;
          }
        }
      }
      if (p) {
        seenCombos.add(comboKey);
        predictions.push(p);
      }
    }
  }

  return predictions;
}

module.exports = { generatePredictions };
