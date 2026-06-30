// pages/draw/draw.js
const api = require('../../utils/api.js');
const { pad2 } = require('../../utils/format.js');

Page({
  data: {
    loading: false,
    updating: false,
    latest: null,        // 最新一期
    list: [],            // 近 10 期
    error: '',
  },

  onLoad() {
    this.loadDraws();
  },

  onPullDownRefresh() {
    this.loadDraws().then(() => wx.stopPullDownRefresh());
  },

  async loadDraws() {
    this.setData({ loading: true, error: '' });
    try {
      const res = await api.getLatestDraw(10);
      if (res && res.ok) {
        const list = (res.list || []).map((d) => ({
          ...d,
          redsText: (d.reds || []).map(pad2),
        }));
        this.setData({
          latest: res.latest,
          list,
          loading: false,
        });
      } else {
        this.setData({ loading: false, error: (res && res.msg) || '查询失败' });
      }
    } catch (e) {
      this.setData({ loading: false, error: (e && e.errMsg) || '云函数调用失败' });
    }
  },

  // 手动更新：抓取最新出号
  async onUpdateTap() {
    this.setData({ updating: true });
    wx.showLoading({ title: '更新中...', mask: true });
    try {
      const res = await api.fetchDraws();
      if (res && res.ok) {
        const msg = res.added > 0
          ? `新增 ${res.added} 期：${(res.newIssues || []).join(', ')}`
          : '已是最新，暂无新出号';
        wx.showToast({ title: msg, icon: 'none' });
        await this.loadDraws();
      } else {
        wx.showToast({ title: (res && res.msg) || '更新失败', icon: 'none' });
      }
    } catch (e) {
      wx.showToast({ title: (e && e.errMsg) || '更新失败', icon: 'none' });
    } finally {
      this.setData({ updating: false });
      wx.hideLoading();
    }
  },
});
