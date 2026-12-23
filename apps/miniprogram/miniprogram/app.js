const { t } = require("./utils/i18n");

App({
  onLaunch() {
    wx.setTabBarItem({ index: 0, text: t.tabSearch });
    wx.setTabBarItem({ index: 1, text: t.tabMine });
  },
});
