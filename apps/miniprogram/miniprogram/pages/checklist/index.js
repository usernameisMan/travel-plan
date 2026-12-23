const { t, texts } = require("../../utils/text");
const { read, write } = require("../../utils/storage");

const KEY = "checklist";
const MAX_NAME = 30;
const DEFAULTS = [
  "身份证 / 护照",
  "车票 / 机票",
  "酒店订单",
  "少量现金",
  "手机充电器",
  "充电宝",
  "换洗衣物",
  "舒服的鞋",
  "洗漱用品",
  "防晒 / 雨具",
  "常用药",
  "纸巾",
];

const defaultItems = () => DEFAULTS.map((name, index) => ({ id: `d${index}`, name, done: false }));

Page({
  data: { t: texts, items: [], progress: "", input: "" },

  onLoad() {
    this.show(read(KEY, null) || defaultItems());
  },

  show(items) {
    this.setData({ items, progress: t.checklistProgress(items.filter((item) => item.done).length, items.length) });
  },

  save(items) {
    write(KEY, items);
    this.show(items);
  },

  toggle(e) {
    const { id } = e.currentTarget.dataset;
    this.save(this.data.items.map((item) => (item.id === id ? { ...item, done: !item.done } : item)));
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  add() {
    const name = this.data.input.trim().slice(0, MAX_NAME);
    if (!name) return;
    this.setData({ input: "" });
    this.save(this.data.items.concat({ id: `o${Date.now()}`, name, done: false }));
  },

  remove(e) {
    const { id } = e.currentTarget.dataset;
    this.save(this.data.items.filter((item) => item.id !== id));
  },

  uncheckAll() {
    this.confirm(t.uncheckConfirm, () => this.save(this.data.items.map((item) => ({ ...item, done: false }))));
  },

  reset() {
    this.confirm(t.resetConfirm, () => this.save(defaultItems()));
  },

  confirm(content, action) {
    wx.showModal({
      content,
      success: ({ confirm }) => {
        if (confirm) action();
      },
    });
  },
});
