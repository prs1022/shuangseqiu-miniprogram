// savePredictions 云函数 — 保存推荐存档并扣减模拟参与金额
// 入参: { predictions:[{reds,blue,reason,strategy_name}], latestIssue }
// 行为:
//   1. 取/建当前 openid 的 user_account（默认 initAmount=1000, betCost=40）
//   2. balance < betCost → 返回 {ok:false, code:'INSUFFICIENT', msg:'余额不足'}
//   3. 写 prediction_history（settled:false）
//   4. user_account: balance -= betCost, totalSpent += betCost
//   5. 返回 {ok, docId, balance, betCost}
//
// 虚拟账户为纯模拟，无真实金钱、无充值。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const { ensureCollection } = require('./ensure');

const DEFAULT_INIT = 1000;
const DEFAULT_BET = 40;

// 取当前用户账户，不存在则创建
async function getOrCreateAccount(openid) {
  const res = await db.collection('user_account').where({ _openid: openid }).limit(1).get();
  if (res.data.length) return res.data[0];
  const now = Date.now();
  const doc = {
    _openid: openid,
    balance: DEFAULT_INIT,
    initAmount: DEFAULT_INIT,
    betCost: DEFAULT_BET,
    totalSpent: 0,
    totalWon: 0,
    updatedAt: now,
  };
  const addRes = await db.collection('user_account').add({ data: doc });
  return { _id: addRes._id, ...doc };
}

exports.main = async (event) => {
  const wxContext = cloud.getWXContext();
  const openid = wxContext.OPENID;

  try {
    const { predictions, latestIssue } = event;
    if (!Array.isArray(predictions) || predictions.length === 0) {
      return { ok: false, msg: '缺少 predictions' };
    }

    await ensureCollection('user_account');
    await ensureCollection('prediction_history');
    const account = await getOrCreateAccount(openid);
    const betCost = account.betCost || DEFAULT_BET;

    if ((account.balance || 0) < betCost) {
      return {
        ok: false,
        code: 'INSUFFICIENT',
        msg: '余额不足，请在设置中调整虚拟账户金额',
        balance: account.balance || 0,
        betCost,
      };
    }

    const now = Date.now();
    const historyDoc = {
      _openid: openid,
      issue: latestIssue || '',
      predictions: predictions.map((p) => ({
        reds: p.reds,
        blue: p.blue,
        reason: p.reason || '',
        strategy_name: p.strategy_name || '',
      })),
      createdAt: now,
      settled: false,
      prizeTotal: 0,
      detail: [],
      settleAt: 0,
    };
    const addRes = await db.collection('prediction_history').add({ data: historyDoc });

    // 扣费
    const newBalance = (account.balance || 0) - betCost;
    await db.collection('user_account').doc(account._id).update({
      data: {
        balance: newBalance,
        totalSpent: _.inc(betCost),
        updatedAt: now,
      },
    });

    return {
      ok: true,
      docId: addRes._id,
      balance: newBalance,
      betCost,
    };
  } catch (e) {
    console.error('savePredictions 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
