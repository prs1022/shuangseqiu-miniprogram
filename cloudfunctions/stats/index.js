// stats 云函数入口（移植 analyze.py 各策略为结构化返回，去掉 print）
// 复用 predict 的分页读库模式；统计算法零改动，仅把 print 改成 return 结构
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// ---------- 数据读取（复用 predict 的分页升序读库）----------
async function loadRecords() {
  const MAX = 5000;
  const PAGE = 100;
  let all = [];
  let skip = 0;
  while (skip < MAX) {
    const res = await db.collection('lottery_history')
      .orderBy('issue', 'asc')
      .skip(skip)
      .limit(PAGE)
      .get();
    if (!res.data.length) break;
    all = all.concat(res.data);
    if (res.data.length < PAGE) break;
    skip += PAGE;
  }
  // 转成引擎/统计入参结构 {期号,日期,彩球,特球}
  return all.map((d) => ({
    期号: d.issue,
    日期: d.openTime,
    红球: d.reds,
    蓝球: d.blue,
  }));
}

// ---------- 辅助：AC 值（移植 analyze.py strategy_extra.calc_ac）----------
function calcAc(reds) {
  const diffs = new Set();
  for (let i = 0; i < reds.length; i++) {
    for (let j = i + 1; j < reds.length; j++) {
      diffs.add(Math.abs(reds[i] - reds[j]));
    }
  }
  return diffs.size - (reds.length - 1);
}

// ---------- 辅助：连号组（移植 analyze.py strategy2.count_consecutive）----------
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

// 把 {num:count} 转成 [{num,count,pct}] 并按 count 降序
function counterToList(counter, max, total) {
  const list = [];
  for (let num = 1; num <= max; num++) {
    const count = counter[num] || 0;
    list.push({ num, count, pct: +(count / total * 100).toFixed(2) });
  }
  list.sort((a, b) => b.count - a.count || a.num - b.num);
  return list;
}

// ---------- 策略3：彩/特球频率 + 近 N 期冷热 ----------
function hotCold(records, recentN) {
  const total = records.length;
  const recent = records.slice(-recentN);
  const rN = recent.length;

  // 全量
  const redCounter = {};
  const blueCounter = {};
  for (const r of records) {
    for (const x of r['红球']) redCounter[x] = (redCounter[x] || 0) + 1;
    blueCounter[r['蓝球']] = (blueCounter[r['蓝球']] || 0) + 1;
  }
  // 近期
  const recentRed = {};
  const recentBlue = {};
  for (const r of recent) {
    for (const x of r['红球']) recentRed[x] = (recentRed[x] || 0) + 1;
    recentBlue[r['蓝球']] = (recentBlue[r['蓝球']] || 0) + 1;
  }

  const redAll = counterToList(redCounter, 33, total);
  const blueAll = counterToList(blueCounter, 16, total);
  const redRecent = counterToList(recentRed, 33, rN);
  const blueRecent = counterToList(recentBlue, 16, rN);

  return {
    red: {
      all: redAll,
      recent: redRecent,
      hot: redAll.slice(0, 10).map((x) => x.num),
      cold: redAll.slice(-10).reverse().map((x) => x.num),
      recentHot: redRecent.slice(0, 8).map((x) => x.num),
      recentCold: redRecent.slice(-8).reverse().map((x) => x.num),
    },
    blue: {
      all: blueAll,
      recent: blueRecent,
      hot: blueAll.slice(0, 5).map((x) => x.num),
      cold: blueAll.slice(-5).reverse().map((x) => x.num),
      recentHot: blueRecent.slice(0, 3).map((x) => x.num),
      recentCold: blueRecent.slice(-3).reverse().map((x) => x.num),
    },
  };
}

// ---------- 遗漏值（新开发）：从最新期往前扫，首次命中的距离即遗漏期数 ----------
function calcMiss(records, isRed) {
  const total = records.length;
  const max = isRed ? 33 : 16;
  const result = [];
  for (let num = 1; num <= max; num++) {
    let miss = total; // 全程未出 = 总期数
    for (let i = total - 1; i >= 0; i--) {
      const balls = isRed ? records[i]['红球'] : [records[i]['蓝球']];
      if (balls.indexOf(num) >= 0) {
        miss = (total - 1) - i;
        break;
      }
    }
    result.push({ num, miss });
  }
  result.sort((a, b) => b.miss - a.miss || a.num - b.num);
  return result;
}

// ---------- 策略4：奇偶比 / 和值 / 跨度（移植 strategy4_odd_even_sum_span）----------
function oddEvenSumSpan(records) {
  const total = records.length;
  const oddEven = {};
  const sums = [];
  const spans = [];
  for (const r of records) {
    const reds = r['红球'];
    const odd = reds.filter((x) => x % 2 === 1).length;
    const even = 6 - odd;
    const key = odd + ':' + even;
    oddEven[key] = (oddEven[key] || 0) + 1;
    sums.push(reds.reduce((a, b) => a + b, 0));
    spans.push(reds[reds.length - 1] - reds[0]);
  }

  const oddEvenList = Object.keys(oddEven).map((k) => ({
    label: k,
    count: oddEven[k],
    pct: +(oddEven[k] / total * 100).toFixed(1),
  })).sort((a, b) => b.count - a.count);

  const avg = (arr) => +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1);

  // 和值区间分布
  const sumRanges = [
    { label: '21-50', min: 0, max: 50 },
    { label: '51-70', min: 51, max: 70 },
    { label: '71-90', min: 71, max: 90 },
    { label: '91-110', min: 91, max: 110 },
    { label: '111-130', min: 111, max: 130 },
    { label: '131-150', min: 131, max: 150 },
    { label: '151-183', min: 151, max: 999 },
  ].map((rng) => {
    const count = sums.filter((s) => s >= rng.min && s <= rng.max).length;
    return { label: rng.label, count, pct: +(count / total * 100).toFixed(1) };
  });

  // 跨度分布 top 10
  const spanCounter = {};
  for (const s of spans) spanCounter[s] = (spanCounter[s] || 0) + 1;
  const spanTop = Object.keys(spanCounter).map((k) => ({
    span: +k, count: spanCounter[k], pct: +(spanCounter[k] / total * 100).toFixed(1),
  })).sort((a, b) => b.count - a.count).slice(0, 10);

  return {
    odd_even: oddEvenList,
    sum: { avg: avg(sums), min: Math.min(...sums), max: Math.max(...sums), ranges: sumRanges },
    span: { avg: avg(spans), min: Math.min(...spans), max: Math.max(...spans), top: spanTop },
  };
}

// ---------- 策略2：连号（移植 strategy2_consecutive）----------
function consecutive(records) {
  const total = records.length;
  let has = 0, no = 0;
  const lenDist = {};   // 参与连号的彩球个数 → 次数
  const groupDist = {}; // 每期连号组数 → 次数
  for (const r of records) {
    const groups = countConsecutive(r['红球']);
    if (groups.length) {
      has++;
      const totalLen = groups.reduce((a, g) => a + g.length, 0);
      lenDist[totalLen] = (lenDist[totalLen] || 0) + 1;
      groupDist[groups.length] = (groupDist[groups.length] || 0) + 1;
    } else {
      no++;
    }
  }
  const toList = (obj) => Object.keys(obj).map((k) => ({
    key: +k, count: obj[k], pct: +(obj[k] / total * 100).toFixed(1),
  })).sort((a, b) => a.key - b.key);
  return {
    hasCount: has, noCount: no,
    hasPct: +(has / total * 100).toFixed(1),
    noPct: +(no / total * 100).toFixed(1),
    lenDist: toList(lenDist),
    groupDist: toList(groupDist),
  };
}

// ---------- 策略5：与上一期重号（移植 strategy5_repeat_with_previous）----------
function repeatWithPrev(records) {
  const total = records.length;
  const pairs = total - 1;
  const redDist = {};
  for (let i = 1; i < total; i++) {
    const prev = new Set(records[i - 1]['红球']);
    const overlap = records[i]['红球'].filter((x) => prev.has(x)).length;
    redDist[overlap] = (redDist[overlap] || 0) + 1;
  }
  let blueRepeat = 0;
  for (let i = 1; i < total; i++) {
    if (records[i]['蓝球'] === records[i - 1]['蓝球']) blueRepeat++;
  }
  const redList = [];
  for (let n = 0; n <= 6; n++) {
    const count = redDist[n] || 0;
    redList.push({ n, count, pct: +(count / pairs * 100).toFixed(1) });
  }
  return {
    redDist: redList,
    blueRepeat: { count: blueRepeat, pct: +(blueRepeat / pairs * 100).toFixed(1) },
    pairs,
  };
}

// ---------- 策略补充：区间 / 尾数 / AC（移植 strategy_extra）----------
function extra(records) {
  const total = records.length;
  // 三区间 (1-11, 12-22, 23-33)
  const zoneCounter = {};
  for (const r of records) {
    const z1 = r['红球'].filter((x) => x >= 1 && x <= 11).length;
    const z2 = r['红球'].filter((x) => x >= 12 && x <= 22).length;
    const z3 = r['红球'].filter((x) => x >= 23 && x <= 33).length;
    const key = z1 + ':' + z2 + ':' + z3;
    zoneCounter[key] = (zoneCounter[key] || 0) + 1;
  }
  const zone = Object.keys(zoneCounter).map((k) => {
    const [z1, z2, z3] = k.split(':').map(Number);
    return { label: k, z1, z2, z3, count: zoneCounter[k], pct: +(zoneCounter[k] / total * 100).toFixed(1) };
  }).sort((a, b) => b.count - a.count).slice(0, 10);

  // 尾数分布 (0-9)
  const tailCounter = {};
  for (const r of records) {
    for (const x of r['红球']) {
      const t = x % 10;
      tailCounter[t] = (tailCounter[t] || 0) + 1;
    }
  }
  const tail = [];
  for (let t = 0; t <= 9; t++) {
    const count = tailCounter[t] || 0;
    tail.push({ tail: t, count, pct: +(count / (total * 6) * 100).toFixed(1) });
  }

  // AC 值分布
  const acCounter = {};
  for (const r of records) {
    const ac = calcAc(r['红球']);
    acCounter[ac] = (acCounter[ac] || 0) + 1;
  }
  const ac = Object.keys(acCounter).map((k) => ({
    ac: +k, count: acCounter[k], pct: +(acCounter[k] / total * 100).toFixed(1),
  })).sort((a, b) => a.ac - b.ac);

  return { zone, tail, ac };
}

// ---------- 入口 ----------
exports.main = async (event) => {
  const recentN = event.recentN || 50;
  try {
    const records = await loadRecords();
    if (records.length < 50) {
      return { ok: false, msg: '历史数据不足（少于50期），请先导入历史数据', total: records.length };
    }
    const total = records.length;
    const last = records[total - 1];
    const first = records[0];

    const hc = hotCold(records, recentN);
    const oes = oddEvenSumSpan(records);
    const cons = consecutive(records);
    const rep = repeatWithPrev(records);
    const ext = extra(records);

    return {
      ok: true,
      total,
      recentN,
      range: {
        first: first['期号'], firstDate: first['日期'],
        last: last['期号'], lastDate: last['日期'],
      },
      red: hc.red,
      blue: hc.blue,
      miss: { red: calcMiss(records, true), blue: calcMiss(records, false) },
      odd_even: oes.odd_even,
      sum: oes.sum,
      span: oes.span,
      consecutive: cons,
      repeat: rep,
      zone: ext.zone,
      tail: ext.tail,
      ac: ext.ac,
    };
  } catch (e) {
    return { ok: false, msg: (e && e.message) || '统计云函数异常' };
  }
};
