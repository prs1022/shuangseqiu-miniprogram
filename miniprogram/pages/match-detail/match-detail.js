// pages/match-detail/match-detail.js
const api = require('../../utils/api.js');

function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const p = (n) => (n < 10 ? '0' + n : '' + n);
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

Page({
  data: {
    loading: true,
    list: [],          // 已结算且有匹配的存档
    summary: null,     // {totalWon, winCount, totalGroups}
    page: 1,
    pageSize: 10,
    hasMore: false,
    loadingMore: false,
    expanded: {},      // {[_id]: true}
    error: '',
  },

  onLoad() {
    this.loadFirst();
  },

  onPullDownRefresh() {
    this.loadFirst().then(() => wx.stopPullDownRefresh());
  },

  async loadFirst() {
    this.setData({ loading: true, page: 1, error: '' });
    try {
      const res = await api.getPredictionHistory(1, this.data.pageSize);
      if (res && res.ok) {
        const settled = (res.list || []).filter((d) => d.settled && d.detail && d.detail.length > 0);
        const summary = this.calcSummary(settled, res.stats);
        this.setData({
          list: settled,
          summary,
          hasMore: !!res.hasMore,
          loading: false,
          expanded: {},
        });
      } else {
        this.setData({ loading: false, error: (res && res.msg) || '加载失败' });
      }
    } catch (e) {
      this.setData({ loading: false, error: '加载失败，请下拉重试' });
    }
  },

  async loadMore() {
    if (!this.data.hasMore || this.data.loadingMore) return;
    this.setData({ loadingMore: true });
    try {
      const nextPage = this.data.page + 1;
      const res = await api.getPredictionHistory(nextPage, this.data.pageSize);
      if (res && res.ok) {
        const settled = (res.list || []).filter((d) => d.settled && d.detail && d.detail.length > 0);
        this.setData({
          list: this.data.list.concat(settled),
          page: nextPage,
          hasMore: !!res.hasMore,
          loadingMore: false,
        });
      } else {
        this.setData({ loadingMore: false });
      }
    } catch (e) {
      this.setData({ loadingMore: false });
    }
  },

  onReachBottom() {
    this.loadMore();
  },

  // 汇总统计
  calcSummary(settled, stats) {
    let winCount = 0;
    let totalGroups = 0;
    for (const item of settled) {
      const winners = (item.detail || []).filter((d) => d.prize_level);
      winCount += winners.length;
      totalGroups += (item.detail || []).length;
    }
    return {
      totalWon: (stats && stats.totalWon) || 0,
      winCount,
      totalGroups,
      settledCount: settled.length,
    };
  },

  // 展开/收起
  onToggleItem(e) {
    const id = e.currentTarget.dataset.id;
    const expanded = { ...this.data.expanded };
    if (expanded[id]) {
      delete expanded[id];
    } else {
      expanded[id] = true;
    }
    this.setData({ expanded });
  },

  fmtDate,
});
