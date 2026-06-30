// utils/api.js — 云函数调用封装（wx.cloud.callFunction 的 Promise 化）
// 所有云函数调用统一走这里，便于错误处理与日志

/**
 * 调用云函数
 * @param {string} name 云函数名
 * @param {object} data 入参
 * @returns {Promise<object>} 云函数返回的 result
 */
function callFunction(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success(res) {
        resolve(res.result);
      },
      fail(err) {
        console.error(`[callFunction:${name}] 失败`, err);
        reject(err);
      },
    });
  });
}

// 生成推荐
const predict = () => callFunction('predict', {});

// 获取最新出号（默认近 10 期）
const getLatestDraw = (limit = 10) => callFunction('getLatestDraw', { limit });

// 抓取最新出号并写库（手动更新）
const fetchDraws = () => callFunction('fetchDraws', {});

// 核对：单组
const checkPrizeSingle = (prediction, result) =>
  callFunction('checkPrize', { prediction, result });

// 核对：批量（带出号结果）
const checkPrizeBatch = (predictions, result) =>
  callFunction('checkPrize', { predictions, result });

// 核对：按期号（自动取该期出号结果，对批量推荐）
const checkPrizeByIssue = (issue, predictions) =>
  callFunction('checkPrize', { issue, predictions });

// 历史数据统计
const stats = (recentN = 50) => callFunction('stats', { recentN });

// ── 推荐存档 / 虚拟账户 ──
// 保存推荐并扣费
const savePredictions = (predictions, latestIssue) =>
  callFunction('savePredictions', { predictions, latestIssue });

// 出号结算（传 issue 结算该期；不传扫描全部未结算）
const settleAccount = (issue) => callFunction('settleAccount', issue ? { issue } : {});

// 取虚拟账户
const getAccount = () => callFunction('getAccount', {});

// 改虚拟账户设置（update: initAmount/betCost；reset: 重置）
const updateAccount = (action, payload = {}) =>
  callFunction('updateAccount', { action, ...payload });

// 分页取推荐存档 + 累计统计
const getPredictionHistory = (page = 1, pageSize = 10) =>
  callFunction('getPredictionHistory', { page, pageSize });

// 导入历史（一次性）
const importHistory = (mode = 'csv', rows = null) =>
  callFunction('importHistory', mode === 'rows' ? { mode: 'rows', rows } : { mode: 'csv' });

module.exports = {
  callFunction,
  predict,
  getLatestDraw,
  fetchDraws,
  checkPrizeSingle,
  checkPrizeBatch,
  checkPrizeByIssue,
  stats,
  savePredictions,
  settleAccount,
  getAccount,
  updateAccount,
  getPredictionHistory,
  importHistory,
};
