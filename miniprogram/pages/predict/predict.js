// pages/predict/predict.js
const api = require('../../utils/api.js');

Page({
  data: {
    loading: false,
    predictions: [],
    count: 0,
    latestIssue: '',
    error: '',
    balance: null, // 虚拟账户余额（模拟，可空）
  },

  onLoad() {
    // 进入即自动生成一次
    this.generate();
  },

  onPullDownRefresh() {
    this.generate().then(() => wx.stopPullDownRefresh());
  },

  async generate() {
    this.setData({ loading: true, error: '' });
    wx.showLoading({ title: '生成推荐中...', mask: true });
    try {
      const res = await api.predict();
      if (res && res.ok) {
        this.setData({
          predictions: res.predictions || [],
          count: res.count || 0,
          latestIssue: res.latestIssue || '',
          loading: false,
        });
        // 缓存到本地，供核对页取用
        wx.setStorageSync('last_predictions', {
          predictions: res.predictions || [],
          latestIssue: res.latestIssue || '',
          ts: Date.now(),
        });
        // 存档并扣费（非阻断：失败仅 toast，本地缓存仍为主路径）
        this.saveArchive(res.predictions || [], res.latestIssue || '');
      } else {
        this.setData({
          loading: false,
          error: (res && res.msg) || '生成失败',
        });
        wx.showToast({ title: this.data.error, icon: 'none' });
      }
    } catch (e) {
      const msg = (e && e.errMsg) || '云函数调用失败';
      this.setData({ loading: false, error: msg });
      wx.showToast({ title: msg, icon: 'none' });
    } finally {
      wx.hideLoading();
    }
  },

  onGenerateTap() {
    this.generate();
  },

  // 存档推荐并扣减虚拟账户（模拟）。失败仅提示，不阻断主流程。
  async saveArchive(predictions, latestIssue) {
    try {
      const save = await api.savePredictions(predictions, latestIssue);
      if (save && save.ok) {
        this.setData({ balance: save.balance });
        wx.showToast({
          title: `已存档·扣${save.betCost}·余额${save.balance}`,
          icon: 'none',
          duration: 2000,
        });
      } else if (save && save.code === 'INSUFFICIENT') {
        this.setData({ balance: save.balance });
        wx.showModal({
          title: '余额不足',
          content: '虚拟账户余额不足，推荐已生成但未存档。可在设置中调整模拟金额。',
          confirmText: '去设置',
          success: (m) => {
            if (m.confirm) wx.navigateTo({ url: '/pages/settings/settings' });
          },
        });
      }
      // 其他非 ok 情况静默（存档为附加功能，不影响推荐本身）
    } catch (e) {
      console.warn('[saveArchive] 存档失败（不影响推荐）', e);
    }
  },

  // 复制单组号码
  onCopy(e) {
    const { reds, blue } = e.currentTarget.dataset;
    const text = reds.map((x) => (x < 10 ? '0' + x : '' + x)).join(' ') + ' + ' + (blue < 10 ? '0' + blue : '' + blue);
    wx.setClipboardData({ data: text });
  },
});
