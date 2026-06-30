// utils/cache.js — 推荐缓存读写 + 过期校验

const KEY = 'last_predictions';
const MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 天

/**
 * 读取推荐缓存
 * @param {string} [latestIssue] 可选：当前最新出号期号，用于判断缓存对应期是否已出号
 * @returns {{predictions:array, latestIssue:string, ts:number}|null} 缓存内容；无缓存或为空返回 null
 */
function getPredictionCache(latestIssue) {
  let cache = null;
  try {
    cache = wx.getStorageSync(KEY);
  } catch (e) {
    return null;
  }
  if (!cache || !cache.predictions || !cache.predictions.length) return null;
  return cache;
}

/**
 * 判断缓存是否过期
 * 过期条件：1) 缓存 ts 超 7 天；2) 传入 latestIssue 且缓存期号严格小于该期（说明已开出更新的一期，缓存推荐已作废）
 * @param {object} cache getPredictionCache 返回值
 * @param {string} [latestIssue] 当前最新出号期号
 * @returns {boolean}
 */
function isExpired(cache, latestIssue) {
  if (!cache) return true;
  // 时间过期
  if (!cache.ts || Date.now() - cache.ts > MAX_AGE) return true;
  // 期号过期：缓存推荐对应的期 已被更新的期 超过（允许等于，即最新期本身）
  if (latestIssue && cache.latestIssue && String(cache.latestIssue) < String(latestIssue)) {
    return true;
  }
  return false;
}

function savePredictionCache(predictions, latestIssue) {
  try {
    wx.setStorageSync(KEY, {
      predictions: predictions || [],
      latestIssue: latestIssue || '',
      ts: Date.now(),
    });
  } catch (e) {
    console.warn('[cache] 写入推荐缓存失败', e);
  }
}

function clearPredictionCache() {
  try {
    wx.removeStorageSync(KEY);
  } catch (e) {
    /* ignore */
  }
}

module.exports = {
  KEY,
  MAX_AGE,
  getPredictionCache,
  isExpired,
  savePredictionCache,
  clearPredictionCache,
};
