// importHistory 云函数 — 一次性导入：读 CSV → 批量写云数据库
//
// 用途：首次部署后，把现有 data/ssq_history.csv 的 ~3,467 条历史开奖
//       导入云数据库 lottery_history 集合。
//
// 两种数据来源：
//   1. 内置 CSV 文件：把 ssq_history.csv 复制到本云函数目录下，
//      event = { mode: 'csv' }（默认）→ 读取并解析。
//   2. 前端分批传入：event = { rows: [{issue,openTime,reds,blue,...}, ...] }
//      （CSV 过大不便内置时可分批调用）。
//
// 幂等：导入前按 issue 查重，跳过已存在的期号（防止重复导入）。
const cloud = require('wx-server-sdk');
const fs = require('fs');
const path = require('path');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const CSV_PATH = path.join(__dirname, 'ssq_history.csv');
const BATCH = 100; // 每批 100 条，避免单次请求数量/体积超限

// 简易 CSV 解析（移植 csv.DictReader 行为：首行表头，逗号分隔，无引号转义需求）
// CSV 表头：期号,开奖日期,红球1..红球6,蓝球,销售金额,奖池金额,一等奖注数,...
function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  if (!lines.length) return [];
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

// CSV 行 → 云数据库文档（与 fetchDraws.apiDrawToDoc 结构一致）
function csvRowToDoc(row) {
  const reds = [];
  for (let i = 1; i <= 6; i++) {
    reds.push(Number(row[`红球${i}`]));
  }
  return {
    issue: String(row['期号'] || ''),
    openTime: String(row['开奖日期'] || ''),
    reds,
    blue: Number(row['蓝球']),
    saleMoney: String(row['销售金额'] || '0'),
    prizePoolMoney: String(row['奖池金额'] || '0'),
    winners: [], // CSV 未含 winnerDetails，留空；后续 fetchDraws 抓新数据时会带
  };
}

// 查询已存在的期号集合（用于幂等去重）
async function getExistingIssues(issues) {
  if (!issues.length) return new Set();
  const existing = new Set();
  // 分片查询，每次 100 个 issue（in 操作符上限 500，留余量）
  for (let i = 0; i < issues.length; i += 100) {
    const slice = issues.slice(i, i + 100);
    const res = await db.collection('lottery_history')
      .where({ issue: _.in(slice) })
      .field({ issue: true })
      .get();
    (res.data || []).forEach((d) => existing.add(d.issue));
  }
  return existing;
}

exports.main = async (event) => {
  event = event || {};
  const mode = event.mode || 'csv';
  try {
    let docs = [];
    if (mode === 'rows' && Array.isArray(event.rows)) {
      // 前端分批传入已归一化文档
      docs = event.rows;
    } else {
      // 读取内置 CSV
      if (!fs.existsSync(CSV_PATH)) {
        return {
          ok: false,
          msg: '未找到 ssq_history.csv，请将 CSV 复制到 cloudfunctions/importHistory/ 目录后重试，或改用 mode=rows 前端分批传入',
        };
      }
      const text = fs.readFileSync(CSV_PATH, 'utf-8');
      const rows = parseCsv(text);
      docs = rows.map(csvRowToDoc);
    }

    if (!docs.length) {
      return { ok: false, msg: '无可导入数据' };
    }

    // 幂等去重
    const allIssues = docs.map((d) => d.issue);
    const existing = await getExistingIssues(allIssues);
    const toAdd = docs.filter((d) => !existing.has(d.issue));
    const skipped = docs.length - toAdd.length;

    if (!toAdd.length) {
      return { ok: true, added: 0, skipped, msg: '全部期号已存在，跳过导入' };
    }

    // 分批写入（每批 BATCH 条）
    let added = 0;
    for (let i = 0; i < toAdd.length; i += BATCH) {
      const slice = toAdd.slice(i, i + BATCH);
      const tasks = slice.map((d) => db.collection('lottery_history').add({ data: d }));
      const results = await Promise.all(tasks);
      added += results.length;
      console.log(`已导入 ${added}/${toAdd.length}`);
    }

    return {
      ok: true,
      added,
      skipped,
      total: docs.length,
      first: toAdd[0] ? toAdd[0].issue : '',
      last: toAdd[toAdd.length - 1] ? toAdd[toAdd.length - 1].issue : '',
      msg: `成功导入 ${added} 条${skipped ? `，跳过已存在 ${skipped} 条` : ''}`,
    };
  } catch (e) {
    console.error('importHistory 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
