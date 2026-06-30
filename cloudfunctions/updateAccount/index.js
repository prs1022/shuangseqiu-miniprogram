// updateAccount 云函数 — 修改虚拟账户设置
// 入参: { action, initAmount?, betCost? }
//   action='update': 改 initAmount 和/或 betCost（betCost 为正数，initAmount>=0）
//                    initAmount 变化时同步调整 balance（delta = newInit - oldInit）
//   action='reset':  重置账户为初始状态（balance=initAmount, totalSpent/totalWon=0），保留 initAmount/betCost
//
// 约束：无充值入口。initAmount 由用户在设置页自定，模拟形式。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const { ensureCollection } = require('./ensure');

const DEFAULT_INIT = 1000;
const DEFAULT_BET = 40;
const MIN_BET = 1;
const MAX_BET = 10000;
const MIN_INIT = 0;
const MAX_INIT = 100000000;

async function getAccount(openid) {
  const res = await db.collection('user_account').where({ _openid: openid }).limit(1).get();
  return res.data.length ? res.data[0] : null;
}

async function getOrCreateAccount(openid) {
  let a = await getAccount(openid);
  if (a) return a;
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
  const openid = cloud.getWXContext().OPENID;
  try {
    const action = event && event.action;
    await ensureCollection('user_account');
    const account = await getOrCreateAccount(openid);
    const now = Date.now();

    if (action === 'reset') {
      // 重置：余额回到 initAmount，清零累计
      await db.collection('user_account').doc(account._id).update({
        data: {
          balance: account.initAmount || DEFAULT_INIT,
          totalSpent: 0,
          totalWon: 0,
          updatedAt: now,
        },
      });
      return {
        ok: true,
        account: {
          balance: account.initAmount || DEFAULT_INIT,
          initAmount: account.initAmount || DEFAULT_INIT,
          betCost: account.betCost || DEFAULT_BET,
          totalSpent: 0,
          totalWon: 0,
        },
      };
    }

    if (action === 'update') {
      const data = { updatedAt: now };
      let newBalance = account.balance || 0;

      if (event.initAmount !== undefined) {
        const init = Number(event.initAmount);
        if (!Number.isFinite(init) || init < MIN_INIT || init > MAX_INIT) {
          return { ok: false, msg: `初始金额需在 ${MIN_INIT} ~ ${MAX_INIT} 之间` };
        }
        const oldInit = account.initAmount || DEFAULT_INIT;
        // balance 随 initAmount 同步增减
        newBalance = newBalance + (init - oldInit);
        data.initAmount = init;
        data.balance = newBalance;
      }

      if (event.betCost !== undefined) {
        const bet = Number(event.betCost);
        if (!Number.isFinite(bet) || bet < MIN_BET || bet > MAX_BET) {
          return { ok: false, msg: `每期扣费需在 ${MIN_BET} ~ ${MAX_BET} 之间` };
        }
        data.betCost = bet;
      }

      await db.collection('user_account').doc(account._id).update({ data });

      return {
        ok: true,
        account: {
          balance: data.balance !== undefined ? data.balance : (account.balance || 0),
          initAmount: data.initAmount !== undefined ? data.initAmount : (account.initAmount || DEFAULT_INIT),
          betCost: data.betCost !== undefined ? data.betCost : (account.betCost || DEFAULT_BET),
          totalSpent: account.totalSpent || 0,
          totalWon: account.totalWon || 0,
        },
      };
    }

    return { ok: false, msg: '未知 action，支持 update / reset' };
  } catch (e) {
    console.error('updateAccount 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
