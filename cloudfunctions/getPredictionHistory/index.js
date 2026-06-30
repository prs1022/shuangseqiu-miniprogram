// getPredictionHistory 云函数 — 分页取当前用户推荐存档 + 累计统计
// 入参: { page?, pageSize? }  page 从 1 开始
// 返回: { ok, list:[存档], page, pageSize, total, stats:{count, settledCount, totalSpent, totalWon, prizeTotal} }
//
// list 按创建时间倒序，每条含 issue/createdAt/settled/prizeTotal/detail/predictions。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const { ensureCollection } = require('./ensure');

const MAX_PAGE = 50;
const DEFAULT_PAGE_SIZE = 10;

// 取当前 openid 存档总数
async function countDocs(openid) {
  const res = await db.collection('prediction_history')
    .where({ _openid: openid })
    .count();
  return res.total || 0;
}

// 累计统计（全量，不限页）
async function cumulativeStats(openid) {
  const cmd = db.collection('prediction_history').where({ _openid: openid });
  const totalRes = await cmd.count();
  const total = totalRes.total || 0;

  let settledCount = 0;
  let prizeTotal = 0;
  let skip = 0;
  while (skip < 5000) {
    const res = await cmd.orderBy('createdAt', 'desc').skip(skip).limit(100)
      .field({ settled: true, prizeTotal: true, predictions: true })
      .get();
    if (!res.data.length) break;
    for (const d of res.data) {
      if (d.settled) {
        settledCount += 1;
        prizeTotal += d.prizeTotal || 0;
      }
    }
    if (res.data.length < 100) break;
    skip += 100;
  }

  // 账户累计
  let totalSpent = 0;
  let totalWon = 0;
  const accRes = await db.collection('user_account').where({ _openid: openid }).limit(1).get();
  if (accRes.data.length) {
    totalSpent = accRes.data[0].totalSpent || 0;
    totalWon = accRes.data[0].totalWon || 0;
  }

  return {
    count: total,
    settledCount,
    totalSpent,
    totalWon,
    prizeTotal,
  };
}

exports.main = async (event) => {
  const openid = cloud.getWXContext().OPENID;
  try {
    const page = Math.max(1, parseInt(event && event.page, 10) || 1);
    const pageSize = Math.min(MAX_PAGE, parseInt(event && event.pageSize, 10) || DEFAULT_PAGE_SIZE);
    const skip = (page - 1) * pageSize;

    await ensureCollection('prediction_history');
    await ensureCollection('user_account');

    const [total, listRes, stats] = await Promise.all([
      countDocs(openid),
      db.collection('prediction_history')
        .where({ _openid: openid })
        .orderBy('createdAt', 'desc')
        .skip(skip)
        .limit(pageSize)
        .get(),
      cumulativeStats(openid),
    ]);

    const list = listRes.data.map((d) => ({
      _id: d._id,
      issue: d.issue,
      createdAt: d.createdAt,
      settled: !!d.settled,
      prizeTotal: d.prizeTotal || 0,
      count: (d.predictions || []).length,
      detail: d.detail || [],
      result: d.result || null,
      predictions: d.predictions || [],
    }));

    return {
      ok: true,
      list,
      page,
      pageSize,
      total,
      hasMore: skip + list.length < total,
      stats,
    };
  } catch (e) {
    console.error('getPredictionHistory 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
