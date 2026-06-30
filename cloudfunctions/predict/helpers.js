// helpers.js — 预测引擎辅助函数（移植自 analyzer.py）

// 计算 AC 值（算术复杂性）
function calcAc(reds) {
  const diffs = new Set();
  for (let i = 0; i < reds.length; i++) {
    for (let j = i + 1; j < reds.length; j++) {
      diffs.add(Math.abs(reds[i] - reds[j]));
    }
  }
  return diffs.size - (reds.length - 1);
}

// 计算连号组
function countConsecutive(reds) {
  const groups = [];
  let current = [reds[0]];
  for (let i = 1; i < reds.length; i++) {
    if (reds[i] === reds[i - 1] + 1) {
      current.push(reds[i]);
    } else {
      if (current.length >= 2) groups.push(current.slice());
      current = [reds[i]];
    }
  }
  if (current.length >= 2) groups.push(current.slice());
  return groups;
}

// 检查额外策略约束，全部满足返回 true
function checkExtraConstraints(reds, lastRedsSet, constraints) {
  for (const c of constraints) {
    if (c === 'must_consecutive') {
      let ok = false;
      for (let i = 0; i < reds.length - 1; i++) {
        if (reds[i + 1] === reds[i] + 1) { ok = true; break; }
      }
      if (!ok) return false;
    } else if (c === 'must_triple_consecutive') {
      // 至少3连号
      let count = 1, found = false;
      for (let i = 1; i < reds.length; i++) {
        if (reds[i] === reds[i - 1] + 1) {
          count++;
          if (count >= 3) { found = true; break; }
        } else {
          count = 1;
        }
      }
      if (!found) return false;
    } else if (c === 'overlap_1') {
      if (intersectionSize(reds, lastRedsSet) !== 1) return false;
    } else if (c === 'overlap_2') {
      if (intersectionSize(reds, lastRedsSet) !== 2) return false;
    } else if (c === 'ac_high') {
      if (calcAc(reds) < 8) return false;
    } else if (c === 'ac_medium') {
      const ac = calcAc(reds);
      if (!(ac >= 6 && ac <= 8)) return false;
    } else if (c === 'tail_diverse') {
      if (new Set(reds.map((x) => x % 10)).size !== 6) return false;
    } else if (c === 'odd_even_3_3') {
      if (reds.filter((x) => x % 2 === 1).length !== 3) return false;
    } else if (c === 'zone_222') {
      const z1 = reds.filter((x) => x >= 1 && x <= 11).length;
      const z2 = reds.filter((x) => x >= 12 && x <= 22).length;
      const z3 = reds.filter((x) => x >= 23 && x <= 33).length;
      if (!(z1 === 2 && z2 === 2 && z3 === 2)) return false;
    }
  }
  return true;
}

// 红球数组与 lastRedsSet 的交集大小
function intersectionSize(reds, lastRedsSet) {
  let n = 0;
  for (const r of reds) if (lastRedsSet.has(r)) n++;
  return n;
}

// 根据策略类型调整权重
function applyWeightOverride(baseScores, overrideType, hotNums, coldNums, tailFreq) {
  const scores = Object.assign({}, baseScores);
  if (overrideType === 'boost_hot') {
    for (const num of hotNums) scores[num] = (scores[num] || 0) * 2.0;
  } else if (overrideType === 'boost_cold') {
    for (const num of coldNums) scores[num] = (scores[num] || 0) * 2.0;
    for (const num of hotNums) scores[num] = (scores[num] || 0) * 0.5;
  } else if (overrideType === 'boost_hot_tail') {
    if (tailFreq) {
      for (const num in scores) {
        const tail = num % 10;
        scores[num] = (scores[num] || 0) * (1 + (tailFreq[tail] || 0) * 0.5);
      }
    }
  }
  return scores;
}

// 根据实际选号结果分析特征，生成原因字符串
function generateReason(reds, blue, profile, lastRedsSet, hotReds, coldReds, hotBlues, coldBlues) {
  const parts = [`【${profile.name}】`];

  // 连号
  const cons = countConsecutive(reds);
  if (cons.length) {
    parts.push('连号' + cons.map((g) => g.map((x) => String(x)).join('-')).join(','));
  }

  // 与上期重号
  const overlap = reds.filter((x) => lastRedsSet.has(x));
  if (overlap.length) {
    parts.push('与上期重号' + overlap.slice().sort((a, b) => a - b).map((x) => pad2(x)).join(','));
  }

  // 热门号
  const hotIn = reds.filter((x) => hotReds.includes(x));
  if (hotIn.length) parts.push('热门' + hotIn.map((x) => pad2(x)).join(','));

  // 冷门号
  const coldIn = reds.filter((x) => coldReds.includes(x));
  if (coldIn.length) parts.push('冷门' + coldIn.map((x) => pad2(x)).join(','));

  // 蓝球冷热
  if (hotBlues.includes(blue)) parts.push(`蓝${pad2(blue)}热门`);
  else if (coldBlues.includes(blue)) parts.push(`蓝${pad2(blue)}冷门`);

  // AC值
  const ac = calcAc(reds);
  if (ac >= 8) parts.push(`AC=${ac}(高)`);

  // 奇偶比
  const odd = reds.filter((x) => x % 2 === 1).length;
  parts.push(`奇偶${odd}:${6 - odd}`);

  return parts.join(' ');
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

module.exports = {
  calcAc,
  countConsecutive,
  checkExtraConstraints,
  applyWeightOverride,
  generateReason,
  pad2,
};
