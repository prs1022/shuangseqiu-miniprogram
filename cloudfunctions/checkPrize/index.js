// checkPrize 云函数 — 移植自 prize_checker.py
// 中奖判定：双色球 6 个奖等规则 + 奖金计算
//
// 纯函数逻辑（PRIZE_NAMES/PRIZE_AMOUNTS/determinePrize/checkPrize/
// checkAllPredictions/calcTotalWinnings）已抽到同目录 prize.js，
// settleAccount 云函数复用同一份逻辑。本文件仅保留云函数入口与数据库交互。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const {
  PRIZE_NAMES,
  PRIZE_AMOUNTS,
  determinePrize,
  checkPrize,
  checkAllPredictions,
  calcTotalWinnings,
} = require('./prize');

exports.main = async (event) => {
  try {
    const { result, prediction, predictions } = event;

    // 模式 A：单组对奖 —— 前端传入一组预测 + 开奖结果
    if (prediction && result) {
      const r = checkPrize(prediction, result);
      return { ok: true, mode: 'single', ...r };
    }

    // 模式 B：批量对奖 —— 前端传入多组预测 + 开奖结果
    if (predictions && result) {
      const results = checkAllPredictions(predictions, result);
      const total = calcTotalWinnings(results);
      const hasWinning = results.some((r) => r.prize_level !== null);
      const winningResults = results.filter((r) => r.prize_level !== null);
      return {
        ok: true,
        mode: 'batch',
        results,
        total,
        has_winning: hasWinning,
        winning_results: winningResults,
        winning_count: winningResults.length,
      };
    }

    // 模式 C：只传开奖期号 —— 自动取该期开奖结果，对前端缓存的预测批量对奖
    // event: { issue, predictions }
    if (event.issue && predictions) {
      const res = await db.collection('lottery_history')
        .where({ issue: event.issue })
        .limit(1)
        .get();
      if (!res.data.length) {
        return { ok: false, msg: `未找到期号 ${event.issue} 的开奖记录` };
      }
      const doc = res.data[0];
      const resultDoc = { reds: doc.reds, blue: doc.blue };
      const results = checkAllPredictions(predictions, resultDoc);
      const total = calcTotalWinnings(results);
      const winningResults = results.filter((r) => r.prize_level !== null);
      return {
        ok: true,
        mode: 'batch_by_issue',
        issue: event.issue,
        result: resultDoc,
        results,
        total,
        has_winning: winningResults.length > 0,
        winning_results: winningResults,
        winning_count: winningResults.length,
      };
    }

    return { ok: false, msg: '参数不足：需提供 prediction/predictions + result，或 issue + predictions' };
  } catch (e) {
    console.error('checkPrize 失败:', e);
    return { ok: false, msg: String(e) };
  }
};

// 导出供其他云函数复用（settleAccount 已直接 require ./prize，此处保留兼容）
exports.checkPrize = checkPrize;
exports.determinePrize = determinePrize;
exports.checkAllPredictions = checkAllPredictions;
exports.calcTotalWinnings = calcTotalWinnings;
exports.PRIZE_NAMES = PRIZE_NAMES;
exports.PRIZE_AMOUNTS = PRIZE_AMOUNTS;
