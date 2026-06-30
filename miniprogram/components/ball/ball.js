// components/ball/ball.js
Component({
  properties: {
    number: { type: Number, value: 0 },   // 球号
    type: { type: String, value: 'red' },  // red | blue
    hit: { type: Boolean, value: false },  // 是否命中（描边高亮）
    size: { type: String, value: 'normal' }, // small | normal | large
  },
  data: {
    text: '',
  },
  observers: {
    number(n) {
      this.setData({ text: n < 10 ? '0' + n : String(n) });
    },
  },
  lifetimes: {
    attached() {
      const n = this.properties.number;
      this.setData({ text: n < 10 ? '0' + n : String(n) });
    },
  },
});
