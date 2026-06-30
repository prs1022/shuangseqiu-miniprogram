// settleAccount 云函数 — 出号结算：对未结算的推荐存档核对并回写账户
// 入参: { issue? }
//   - 传 issue: 仅结算当前 openid 下该期未结算存档
//   - 不传 issue: 扫描当前 openid 所有未结算存档，按各自 issue 取出号结果结算
// 行为:
//   1. 取未结算存档（settled:false）
//   2. 对每条按其 issue 取 lottery_history 出号结果
//      - 找不到出号记录 → 跳过（该期尚未出号）
//      - 找到 → checkAllPredictions + calcTotalWinnings → 写回 detail/prizeTotal/settled=true/settleAt
//   3. 累加奖金到 user_account（balance += ΣprizeTotal, totalWon += ΣprizeTotal）
//   4. 返回 { ok, settled:[{issue,prizeTotal,count}], totalWon, balance, skipped }
//
// 复用本地 prize.js（与 checkPrize 同逻辑，微信云函数独立部署故各持一份）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const {
  checkAllPredictions,
  calcTotalWinnings,
} = require('./prize');
const { ensureCollection } = require('./ensure');

const MAX = 5000;
const PAGE = 100;

// 分页取当前 openid 的未结算存档
async function loadUnsettled(openid, issue) {
  let cmd = db.collection('prediction_history').where({ _openid: openid, settled: false });
  if (issue) cmd = cmd.where({ _openid: openid, settled: false, issue });
  const all = [];
  let skip = 0;
  while (skip < MAX) {
    const res = await cmd.skip(skip).limit(PAGE).get();
    if (!res.data.length) break;
    all.push(...res.data);
    if (res.data.length < PAGE) break;
    skip += PAGE;
  }
  return all;
}

// 取当前用户账户
async function getAccount(openid) {
  const res = await db.collection('user_account').where({ _openid: openid }).limit(1).get();
  return res.data.length ? res.data[0] : null;
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    const issue = event && event.issue;

    await ensureCollection('prediction_history');
    await ensureCollection('user_account');
    await ensureCollection('lottery_history');

    const unsettled = await loadUnsettled(openid, issue);

    // 批量预取所有涉及的出号结果（减少逐条查询）
    const issueSet = [...new Set(unsettled.map((d) => d.issue))];
    const drawMap = {};
    for (let i = 0; i < issueSet.length; i += 20) {
      const batch = issueSet.slice(i, i + 20);
      const res = await db.collection('lottery_history')
        .where({ issue: _.in(batch) })
        .limit(batch.length)
        .get();
      for (const d of res.data) {
        drawMap[d.issue] = { reds: d.reds, blue: d.blue };
      }
    }

    const settledItems = [];
    let skipped = 0;
    let totalWonDelta = 0;

    for (const doc of unsettled) {
      const draw = drawMap[doc.issue] || null;
      if (!draw) {
        // 该期尚未出号，跳过
        skipped += 1;
        continue;
      }
      const detail = checkAllPredictions(doc.predictions, draw);
      const prizeTotal = calcTotalWinnings(detail);
      const now = Date.now();
      await db.collection('prediction_history').doc(doc._id).update({
        data: {
          settled: true,
          prizeTotal,
          detail,
          settleAt: now,
          // 冗余存出号结果，便于前端展示
          result: draw,
        },
      });
      totalWonDelta += prizeTotal;
      settledItems.push({
        docId: doc._id,
        issue: doc.issue,
        prizeTotal,
        count: doc.predictions.length,
      });
    }

    // 回写账户
    let balance = null;
    if (totalWonDelta > 0) {
      const account = await getAccount(openid);
      if (account) {
        balance = (account.balance || 0) + totalWonDelta;
        await db.collection('user_account').doc(account._id).update({
          data: {
            balance,
            totalWon: _.inc(totalWonDelta),
            updatedAt: Date.now(),
          },
        });
      }
    } else {
      const account = await getAccount(openid);
      if (account) balance = account.balance || 0;
    }

    return {
      ok: true,
      settled: settledItems,
      totalWon: totalWonDelta,
      balance,
      skipped,
      scanned: unsettled.length,
    };
  } catch (e) {
    console.error('settleAccount 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
