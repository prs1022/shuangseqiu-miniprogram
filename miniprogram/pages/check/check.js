// pages/check/check.js
const api = require('../../utils/api.js');
const { pad2 } = require('../../utils/format.js');
const cacheUtil = require('../../utils/cache.js');

const PRIZE_AMOUNTS = {
  1: '500万(模拟)', 2: '20万(模拟)', 3: '3000点', 4: '200点', 5: '10点', 6: '5点',
};

Page({
  data: {
    // 选号盘
    redBalls: [],        // [{num, selected}]
    blueBalls: [],       // [{num, selected}]
    selectedReds: [],    // 已选彩球（升序）
    selectedBlue: null,  // 已选特球

    // 出号结果（核对依据）
    latest: null,        // 最新一期完整文档
    drawResult: null,    // {reds, blue, issue} 用于核对

    // 核对结果
    checking: false,
    checkResult: null,   // 单注核对结果
    batchResult: null,   // 批量核对结果
    lastPredictions: [], // 缓存的上期推荐
    cacheStale: false,   // 缓存已过期（超7天或对应期已出号）

    // 按期号核对
    recentIssues: [],    // 近期出号期号列表（picker 用）
    issueIndex: 0,
    issueChecking: false,
    issueBatchResult: null,

    error: '',
  },

  onLoad() {
    // 初始化选号盘
    const redBalls = [];
    for (let i = 1; i <= 33; i++) redBalls.push({ num: i, selected: false });
    const blueBalls = [];
    for (let i = 1; i <= 16; i++) blueBalls.push({ num: i, selected: false });
    this.setData({ redBalls, blueBalls });

    // 读取缓存的上期推荐（批量核对用）
    const cache = cacheUtil.getPredictionCache();
    if (cache && cache.predictions) {
      this.setData({ lastPredictions: cache.predictions });
    }

    this.loadLatest();
    this.loadRecentIssues();
  },

  // 缓存过期校验：在拿到最新出号期号后判断缓存推荐是否已作废
  checkCacheExpiry(latestIssue) {
    const cache = cacheUtil.getPredictionCache();
    if (cache && cache.predictions && cache.predictions.length) {
      const stale = cacheUtil.isExpired(cache, latestIssue);
      this.setData({ cacheStale: stale });
      if (stale) {
        wx.showModal({
          title: '推荐已过期',
          content: '缓存的推荐已超 7 天或对应期已出号，建议重新生成。',
          confirmText: '去推荐',
          cancelText: '仍用旧推荐',
          success: (m) => {
            if (m.confirm) wx.switchTab({ url: '/pages/predict/predict' });
          },
        });
      }
    }
  },

  async loadLatest() {
    try {
      const res = await api.getLatestDraw(1);
      if (res && res.ok && res.latest) {
        const latest = res.latest;
        this.setData({
          latest,
          drawResult: { reds: latest.reds, blue: latest.blue, issue: latest.issue },
        });
        // 拿到期号后做缓存过期校验
        this.checkCacheExpiry(latest.issue);
      }
    } catch (e) {
      console.warn('加载最新出号失败', e);
    }
  },

  // 加载近期期号，供按期号核对 picker
  async loadRecentIssues() {
    try {
      const res = await api.getLatestDraw(20);
      if (res && res.ok && res.list) {
        // list 按期号倒序（最新在前）
        this.setData({ recentIssues: res.list });
      }
    } catch (e) {
      console.warn('加载近期期号失败', e);
    }
  },

  onIssueChange(e) {
    this.setData({ issueIndex: Number(e.detail.value) });
  },

  // 按选定期的出号结果，对缓存的推荐批量核对
  async onCheckByIssueTap() {
    const { recentIssues, issueIndex, lastPredictions } = this.data;
    if (!recentIssues.length) {
      wx.showToast({ title: '期号加载中，请稍后', icon: 'none' });
      return;
    }
    if (!lastPredictions.length) {
      wx.showToast({ title: '请先在推荐页生成推荐', icon: 'none' });
      return;
    }
    const picked = recentIssues[issueIndex];
    this.setData({ issueChecking: true });
    try {
      const res = await api.checkPrizeByIssue(picked.issue, lastPredictions);
      if (res && res.ok) {
        const results = (res.results || []).map((r) => ({
          ...r,
          amount: r.prize_level ? PRIZE_AMOUNTS[r.prize_level] : null,
        }));
        this.setData({
          issueBatchResult: {
            results,
            total: res.total,
            winning_count: res.winning_count,
            has_winning: res.has_winning,
            issue: res.issue || picked.issue,
            drawReds: res.result ? res.result.reds : [],
            drawBlue: res.result ? res.result.blue : null,
          },
          issueChecking: false,
        });
      } else {
        wx.showToast({ title: (res && res.msg) || '核对失败', icon: 'none' });
        this.setData({ issueChecking: false });
      }
    } catch (e) {
      wx.showToast({ title: (e && e.errMsg) || '核对失败', icon: 'none' });
      this.setData({ issueChecking: false });
    }
  },

  onClearIssueBatch() {
    this.setData({ issueBatchResult: null });
  },

  // 跳转历史存档页
  onHistoryTap() {
    wx.navigateTo({ url: '/pages/history/history' });
  },

  onRedTap(e) {
    const num = e.currentTarget.dataset.num;
    let { selectedReds, redBalls } = this.data;
    const idx = selectedReds.indexOf(num);
    if (idx >= 0) {
      selectedReds.splice(idx, 1);
    } else {
      if (selectedReds.length >= 6) {
        wx.showToast({ title: '彩球最多选6个', icon: 'none' });
        return;
      }
      selectedReds.push(num);
    }
    selectedReds.sort((a, b) => a - b);
    redBalls = redBalls.map((b) => ({ ...b, selected: selectedReds.includes(b.num) }));
    this.setData({ selectedReds, redBalls, checkResult: null });
  },

  onBlueTap(e) {
    const num = e.currentTarget.dataset.num;
    let { selectedBlue, blueBalls } = this.data;
    selectedBlue = selectedBlue === num ? null : num;
    blueBalls = blueBalls.map((b) => ({ ...b, selected: b.num === selectedBlue }));
    this.setData({ selectedBlue, blueBalls, checkResult: null });
  },

  // 清空选号
  onClearTap() {
    const { redBalls, blueBalls } = this.data;
    this.setData({
      redBalls: redBalls.map((b) => ({ ...b, selected: false })),
      blueBalls: blueBalls.map((b) => ({ ...b, selected: false })),
      selectedReds: [],
      selectedBlue: null,
      checkResult: null,
    });
  },

  // 机选一注
  onRandomTap() {
    const reds = [];
    while (reds.length < 6) {
      const n = Math.floor(Math.random() * 33) + 1;
      if (!reds.includes(n)) reds.push(n);
    }
    reds.sort((a, b) => a - b);
    const blue = Math.floor(Math.random() * 16) + 1;
    const { redBalls, blueBalls } = this.data;
    this.setData({
      selectedReds: reds,
      selectedBlue: blue,
      redBalls: redBalls.map((b) => ({ ...b, selected: reds.includes(b.num) })),
      blueBalls: blueBalls.map((b) => ({ ...b, selected: b.num === blue })),
      checkResult: null,
    });
  },

  // 单注核对
  async onCheckTap() {
    const { selectedReds, selectedBlue, latest } = this.data;
    if (selectedReds.length !== 6) {
      wx.showToast({ title: '请选满6个彩球', icon: 'none' });
      return;
    }
    if (!selectedBlue) {
      wx.showToast({ title: '请选1个特球', icon: 'none' });
      return;
    }
    if (!latest) {
      wx.showToast({ title: '出号数据加载中，请稍后', icon: 'none' });
      return;
    }

    this.setData({ checking: true });
    try {
      const prediction = { reds: selectedReds, blue: selectedBlue };
      const result = { reds: latest.reds, blue: latest.blue };
      const res = await api.checkPrizeSingle(prediction, result);
      if (res && res.ok) {
        this.setData({
          checkResult: {
            issue: latest.issue,
            red_hits: res.red_hits,
            blue_hit: res.blue_hit,
            prize_level: res.prize_level,
            prize_name: res.prize_name,
            hit_reds: res.hit_reds || [],
            amount: res.prize_level ? PRIZE_AMOUNTS[res.prize_level] : null,
          },
          checking: false,
        });
      } else {
        wx.showToast({ title: (res && res.msg) || '核对失败', icon: 'none' });
        this.setData({ checking: false });
      }
    } catch (e) {
      wx.showToast({ title: (e && e.errMsg) || '核对失败', icon: 'none' });
      this.setData({ checking: false });
    }
  },

  // 批量核对：用上期推荐对最新出号
  async onBatchCheckTap() {
    const { lastPredictions, latest } = this.data;
    if (!lastPredictions.length) {
      wx.showToast({ title: '请先在推荐页生成推荐', icon: 'none' });
      return;
    }
    if (!latest) {
      wx.showToast({ title: '出号数据加载中，请稍后', icon: 'none' });
      return;
    }
    this.setData({ checking: true });
    try {
      const result = { reds: latest.reds, blue: latest.blue };
      const res = await api.checkPrizeBatch(lastPredictions, result);
      if (res && res.ok) {
        const results = (res.results || []).map((r) => ({
          ...r,
          amount: r.prize_level ? PRIZE_AMOUNTS[r.prize_level] : null,
          hitSet: (r.hit_reds || []),
        }));
        this.setData({
          batchResult: {
            results,
            total: res.total,
            winning_count: res.winning_count,
            has_winning: res.has_winning,
            issue: latest.issue,
            drawReds: latest.reds,
            drawBlue: latest.blue,
          },
          checking: false,
        });
      } else {
        wx.showToast({ title: (res && res.msg) || '核对失败', icon: 'none' });
        this.setData({ checking: false });
      }
    } catch (e) {
      wx.showToast({ title: (e && e.errMsg) || '核对失败', icon: 'none' });
      this.setData({ checking: false });
    }
  },

  onClearBatch() {
    this.setData({ batchResult: null });
  },
});
