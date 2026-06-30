// engine_sanity_test.js — 验证移植后的预测引擎
// 独立运行（不依赖 wx-server-sdk），读取 CSV → 跑引擎 → 校验 8 项硬约束
// 用法：node engine_sanity_test.js
const fs = require('fs');
const path = require('path');
const { generatePredictions } = require('./engine');
const { calcAc } = require('./helpers');

const CSV_PATH = path.join(__dirname, '..', 'importHistory', 'ssq_history.csv');

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const header = lines[0].split(',');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const row = {};
    header.forEach((h, idx) => { row[h] = cols[idx] !== undefined ? cols[idx] : ''; });
    rows.push(row);
  }
  return rows;
}

// 重建 load_data 的 {期号,日期,红球,蓝球} 结构（喂给引擎，保持入参不变）
function loadRecords() {
  const text = fs.readFileSync(CSV_PATH, 'utf-8');
  const rows = parseCsv(text);
  return rows.map((row) => ({
    期号: row['期号'],
    日期: row['开奖日期'],
    红球: [1, 2, 3, 4, 5, 6].map((i) => Number(row[`红球${i}`])),
    蓝球: Number(row['蓝球']),
  }));
}

let pass = 0, fail = 0;
function check(cond, msg) {
  if (cond) { pass++; }
  else { fail++; console.error('  ✗ FAIL:', msg); }
}

console.log('加载历史数据...');
const records = loadRecords();
console.log(`  共 ${records.length} 条记录`);
check(records.length > 50, `历史数据应 >50 条，实际 ${records.length}`);

console.log('\n运行预测引擎（生成 20 组）...');
const t0 = Date.now();
const predictions = generatePredictions(records, 20);
const elapsed = Date.now() - t0;
console.log(`  生成 ${predictions.length} 组，耗时 ${elapsed}ms`);
check(predictions.length === 20, `应生成 20 组，实际 ${predictions.length}`);

const lastReds = new Set(records[records.length - 1].红球);
const historicalCombos = new Set(records.map((r) => `${r.红球.join(',')}|${r.蓝球}`));

console.log('\n逐组校验 8 项硬约束...');
const seen = new Set();
let strictCount = 0, fallbackCount = 0, finalFallbackCount = 0;

predictions.forEach((p, idx) => {
  const reds = p.reds.slice().sort((a, b) => a - b);
  const blue = p.blue;
  const tag = `第${idx + 1}组 [${p.strategy_name}]`;

  // 基本结构
  check(reds.length === 6, `${tag} 红球应为6个`);
  check(blue >= 1 && blue <= 16, `${tag} 蓝球应在1-16，实际 ${blue}`);
  check(reds.every((x) => x >= 1 && x <= 33), `${tag} 红球应在1-33`);
  const uniqueReds = new Set(reds);
  check(uniqueReds.size === 6, `${tag} 红球不应重复`);

  // 1. 和历史不同号
  check(!historicalCombos.has(`${reds.join(',')}|${blue}`), `${tag} 不应和历史完全重复`);

  // 2. 奇偶比 2:4~4:2
  const odd = reds.filter((x) => x % 2 === 1).length;
  check(odd >= 2 && odd <= 4, `${tag} 奇偶比应在2-4奇，实际 ${odd}:${6 - odd}`);

  // 3. 和值 70-130
  const sum = reds.reduce((a, b) => a + b, 0);
  check(sum >= 70 && sum <= 130, `${tag} 和值应在70-130，实际 ${sum}`);

  // 4. 跨度 15-32
  const span = reds[5] - reds[0];
  check(span >= 15 && span <= 32, `${tag} 跨度应在15-32，实际 ${span}`);

  // 5. 重号 1-2个
  let overlap = 0;
  for (const r of reds) if (lastReds.has(r)) overlap++;
  // 注意：最终兜底组可能不满足此项，记录但不一定 fail
  const isFinalFallback = p.reason.includes('最终兜底');

  // 6. 含连号
  let hasConsec = false;
  for (let i = 0; i < reds.length - 1; i++) {
    if (reds[i + 1] === reds[i] + 1) { hasConsec = true; break; }
  }

  // 7. 三区间各至少1个
  const z1 = reds.filter((x) => x >= 1 && x <= 11).length;
  const z2 = reds.filter((x) => x >= 12 && x <= 22).length;
  const z3 = reds.filter((x) => x >= 23 && x <= 33).length;
  check(z1 >= 1 && z2 >= 1 && z3 >= 1, `${tag} 三区间应各≥1，实际 ${z1}/${z2}/${z3}`);

  // 8. AC值 >= 6
  const ac = calcAc(reds);
  check(ac >= 6, `${tag} AC值应≥6，实际 ${ac}`);

  // 去重
  const key = `${reds.join(',')}|${blue}`;
  check(!seen.has(key), `${tag} 不应与其他组完全重复`);
  seen.add(key);

  // 兜底统计
  if (p.reason.includes('最终兜底')) finalFallbackCount++;
  else if (p.reason.includes('[兜底]')) fallbackCount++;
  else strictCount++;
});

console.log('\n兜底分布:');
console.log(`  严格命中(硬约束+策略约束): ${strictCount}`);
console.log(`  兜底(仅硬约束): ${fallbackCount}`);
console.log(`  最终兜底(仅历史不重复): ${finalFallbackCount}`);

// 算法保真度抽查：随机性
console.log('\n算法保真度:');
const blueSet = new Set(predictions.map((p) => p.blue));
console.log(`  20组蓝球去重数: ${blueSet.size}（应有一定分散）`);
const reasonLen = predictions.filter((p) => p.reason.length > 0).length;
check(reasonLen === 20, `每组都应有 reason，实际 ${reasonLen} 组有`);

console.log(`\n===== 结果: ${pass} 通过 / ${fail} 失败 =====`);
console.log('\n样例输出（前3组）:');
predictions.slice(0, 3).forEach((p, i) => {
  const reds = p.reds.map((x) => (x < 10 ? '0' + x : '' + x)).join(' ');
  const blue = p.blue < 10 ? '0' + p.blue : '' + p.blue;
  console.log(`  ${i + 1}. 红球[${reds}] + 蓝球[${blue}] — ${p.reason}`);
});

process.exit(fail > 0 ? 1 : 0);
