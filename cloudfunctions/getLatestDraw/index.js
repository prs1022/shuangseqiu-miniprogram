// getLatestDraw 云函数 — 查询云数据库最新 + 近 N 期开奖
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const limit = Math.min(50, Math.max(1, parseInt(event && event.limit, 10) || 10));
  try {
    const res = await db.collection('lottery_history')
      .orderBy('issue', 'desc')
      .limit(limit)
      .get();

    const data = res.data || [];
    return {
      ok: true,
      latest: data[0] || null,
      list: data,
      count: data.length,
    };
  } catch (e) {
    console.error('getLatestDraw 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
