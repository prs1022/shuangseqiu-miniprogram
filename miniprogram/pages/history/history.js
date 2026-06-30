// pages/history/history.js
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
    settling: false,
    list: [],          // 当前页存档列表
    stats: null,       // {count, settledCount, totalSpent, totalWon, prizeTotal}
    page: 1,
    pageSize: 10,
    total: 0,
    hasMore: false,
    loadingMore: false,
    expanded: {},      // {[_id]: true} 展开的存档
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
        this.setData({
          list: res.list || [],
          stats: res.stats || null,
          total: res.total || 0,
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
        this.setData({
          list: this.data.list.concat(res.list || []),
          page: nextPage,
          hasMore: !!res.hasMore,
          loadingMore: false,
        });
      } else {
        this.setData({ loadingMore: false });
        wx.showToast({ title: (res && res.msg) || '加载失败', icon: 'none' });
      }
    } catch (e) {
      this.setData({ loadingMore: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  onReachBottom() {
    this.loadMore();
  },

  // 展开/收起某条存档明细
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

  // 手动触发结算（针对未结算存档）
  async onSettleTap() {
    if (this.data.settling) return;
    this.setData({ settling: true });
    try {
      const res = await api.settleAccount();
      if (res && res.ok) {
        const settled = res.settled || [];
        if (settled.length) {
          wx.showToast({ title: `已结算 ${settled.length} 期`, icon: 'success' });
        } else {
          wx.showToast({ title: '暂无可结算的新出号', icon: 'none' });
        }
        // 重新拉取
        this.loadFirst();
      } else {
        wx.showToast({ title: (res && res.msg) || '结算失败', icon: 'none' });
      }
    } catch (e) {
      wx.showToast({ title: '结算失败', icon: 'none' });
    } finally {
      this.setData({ settling: false });
    }
  },

  fmtDate,
});
