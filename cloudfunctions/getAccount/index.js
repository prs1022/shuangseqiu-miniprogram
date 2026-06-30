// getAccount 云函数 — 取当前用户虚拟账户（不存在则创建默认）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureCollection } = require('./ensure');

const DEFAULT_INIT = 1000;
const DEFAULT_BET = 40;

exports.main = async () => {
  const openid = cloud.getWXContext().OPENID;
  try {
    await ensureCollection('user_account')
    const res = await db.collection('user_account').where({ _openid: openid }).limit(1).get();
    if (res.data.length) {
      const a = res.data[0];
      return {
        ok: true,
        account: {
          balance: a.balance || 0,
          initAmount: a.initAmount || DEFAULT_INIT,
          betCost: a.betCost || DEFAULT_BET,
          totalSpent: a.totalSpent || 0,
          totalWon: a.totalWon || 0,
        },
      };
    }
    // 创建默认账户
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
    await db.collection('user_account').add({ data: doc });
    return {
      ok: true,
      account: {
        balance: DEFAULT_INIT,
        initAmount: DEFAULT_INIT,
        betCost: DEFAULT_BET,
        totalSpent: 0,
        totalWon: 0,
      },
    };
  } catch (e) {
    console.error('getAccount 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
