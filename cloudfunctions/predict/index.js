// 预测云函数入口（移植 analyzer.py）
const cloud = require('wx-server-sdk');
const { generatePredictions } = require('./engine');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const count = event.count || 20;

  // 从云数据库取全量历史（按期号升序，保持 analyzer 入参顺序）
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

  if (all.length < 50) {
    return { ok: false, msg: '历史数据不足（少于50期），请先导入历史数据', count: all.length };
  }

  // 转成引擎入参结构 {期号,日期,红球,蓝球}
  const records = all.map((d) => ({
    期号: d.issue,
    日期: d.openTime,
    红球: d.reds,
    蓝球: d.blue,
  }));

  const predictions = generatePredictions(records, count);

  return {
    ok: true,
    count: predictions.length,
    predictions,
    latestIssue: all.length ? all[all.length - 1].issue : '',
  };
};
