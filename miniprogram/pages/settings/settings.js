// pages/settings/settings.js
const api = require('../../utils/api.js');

Page({
  data: {
    account: null,      // {balance, initAmount, betCost, totalSpent, totalWon}
    loading: true,
    // 编辑态
    editingInit: '',
    editingBet: '',
    saving: false,
    resetting: false,
  },

  onLoad() {
    this.loadAccount();
  },

  onPullDownRefresh() {
    this.loadAccount().then(() => wx.stopPullDownRefresh());
  },

  async loadAccount() {
    this.setData({ loading: true });
    try {
      const res = await api.getAccount();
      if (res && res.ok && res.account) {
        this.setData({
          account: res.account,
          editingInit: String(res.account.initAmount),
          editingBet: String(res.account.betCost),
          loading: false,
        });
      } else {
        this.setData({ loading: false });
        wx.showToast({ title: (res && res.msg) || '加载失败', icon: 'none' });
      }
    } catch (e) {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败', icon: 'none' });
    }
  },

  onInitInput(e) {
    this.setData({ editingInit: e.detail.value });
  },
  onBetInput(e) {
    this.setData({ editingBet: e.detail.value });
  },

  // 盈亏
  profit() {
    const a = this.data.account;
    if (!a) return 0;
    return (a.totalWon || 0) - (a.totalSpent || 0);
  },

  async onSaveTap() {
    const init = Number(this.data.editingInit);
    const bet = Number(this.data.editingBet);
    if (!Number.isFinite(init) || init < 0) {
      wx.showToast({ title: '初始金额需为非负数', icon: 'none' });
      return;
    }
    if (!Number.isFinite(bet) || bet < 1) {
      wx.showToast({ title: '每期扣费需≥1', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    try {
      const res = await api.updateAccount('update', { initAmount: init, betCost: bet });
      if (res && res.ok && res.account) {
        this.setData({ account: res.account, saving: false });
        wx.showToast({ title: '已保存', icon: 'success' });
      } else {
        this.setData({ saving: false });
        wx.showToast({ title: (res && res.msg) || '保存失败', icon: 'none' });
      }
    } catch (e) {
      this.setData({ saving: false });
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  onResetTap() {
    wx.showModal({
      title: '重置虚拟账户',
      content: '将清零累计投入与匹配，余额回到初始金额。确定？',
      confirmColor: '#e54d42',
      success: (m) => {
        if (m.confirm) this.doReset();
      },
    });
  },

  async doReset() {
    this.setData({ resetting: true });
    try {
      const res = await api.updateAccount('reset');
      if (res && res.ok && res.account) {
        this.setData({
          account: res.account,
          editingInit: String(res.account.initAmount),
          editingBet: String(res.account.betCost),
          resetting: false,
        });
        wx.showToast({ title: '已重置', icon: 'success' });
      } else {
        this.setData({ resetting: false });
        wx.showToast({ title: (res && res.msg) || '重置失败', icon: 'none' });
      }
    } catch (e) {
      this.setData({ resetting: false });
      wx.showToast({ title: '重置失败', icon: 'none' });
    }
  },

  // 跳转匹配明细页
  onMatchDetailTap() {
    wx.navigateTo({ url: '/pages/match-detail/match-detail' });
  },

  onClearCacheTap() {
    wx.showModal({
      title: '清理本地缓存',
      content: '将清除本地缓存的推荐与统计。云端数据不受影响。',
      success: (m) => {
        if (m.confirm) {
          try {
            wx.removeStorageSync('last_predictions');
            wx.showToast({ title: '已清理', icon: 'success' });
          } catch (e) {
            wx.showToast({ title: '清理失败', icon: 'none' });
          }
        }
      },
    });
  },
});
