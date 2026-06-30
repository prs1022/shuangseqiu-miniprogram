// app.js
App({
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上基础库以使用云能力');
    } else {
      wx.cloud.init({
        // 部署前替换为你的云环境 ID（开发者工具 → 云开发 → 设置 → 环境 ID）
        env: 'cloud1-d6gby7x2t69dd1520',
        traceUser: true,
      });
    }
  },
});
