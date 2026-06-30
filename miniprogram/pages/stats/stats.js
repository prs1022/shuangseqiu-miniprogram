// pages/stats/stats.js
const api = require('../../utils/api.js');

Page({
  data: {
    loading: false,
    error: '',
    recentN: 50,
    stat: null,
  },

  onLoad() {
    this.loadStats();
  },

  onPullDownRefresh() {
    this.loadStats().then(() => wx.stopPullDownRefresh());
  },

  async loadStats() {
    this.setData({ loading: true, error: '' });
    wx.showLoading({ title: '统计中...', mask: true });
    try {
      const res = await api.stats(this.data.recentN);
      if (res && res.ok) {
        this.setData({ stat: res, loading: false });
      } else {
        this.setData({ loading: false, error: (res && res.msg) || '统计失败' });
      }
    } catch (e) {
      this.setData({ loading: false, error: (e && e.errMsg) || '云函数调用失败' });
    } finally {
      wx.hideLoading();
    }
  },

  // 进入设置页（虚拟账户等）
  onSettingsTap() {
    wx.navigateTo({ url: '/pages/settings/settings' });
  },
});
