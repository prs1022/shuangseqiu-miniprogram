// config.js — 策略档案与匹配等常量

// ── 20 套策略档案（逐条对应 analyzer.STRATEGY_PROFILES）──
const STRATEGY_PROFILES = [
  // 热门号组
  { name: '热门号优先',     red_weight: 'boost_hot',  blue_weight: null,          extra: [] },
  { name: '热门号+连号',    red_weight: 'boost_hot',  blue_weight: null,          extra: ['must_consecutive'] },
  { name: '热门号+重号',    red_weight: 'boost_hot',  blue_weight: null,          extra: ['overlap_1'] },
  // 冷门号组
  { name: '冷门号优先',     red_weight: 'boost_cold', blue_weight: null,          extra: [] },
  { name: '冷门号+连号',    red_weight: 'boost_cold', blue_weight: null,          extra: ['must_consecutive'] },
  { name: '冷门号+重号',    red_weight: 'boost_cold', blue_weight: null,          extra: ['overlap_1'] },
  // 连号组
  { name: '双连号',          red_weight: null,         blue_weight: null,          extra: ['must_consecutive'] },
  { name: '三连号尝试',      red_weight: null,         blue_weight: null,          extra: ['must_triple_consecutive'] },
  { name: '连号+重号',       red_weight: null,         blue_weight: null,          extra: ['must_consecutive', 'overlap_1'] },
  // 重号组
  { name: '重号1个',         red_weight: null,         blue_weight: null,          extra: ['overlap_1'] },
  { name: '重号2个',         red_weight: null,         blue_weight: null,          extra: ['overlap_2'] },
  // AC值组
  { name: '高AC值',          red_weight: null,         blue_weight: null,          extra: ['ac_high'] },
  { name: '中AC值+连号',     red_weight: null,         blue_weight: null,          extra: ['ac_medium', 'must_consecutive'] },
  // 尾数组
  { name: '尾数分散',         red_weight: null,         blue_weight: null,          extra: ['tail_diverse'] },
  { name: '热尾偏重',         red_weight: 'boost_hot_tail', blue_weight: null,     extra: [] },
  // 蓝球侧重
  { name: '热门蓝球',         red_weight: null,         blue_weight: 'boost_hot',   extra: [] },
  { name: '冷门蓝球',         red_weight: null,         blue_weight: 'boost_cold',  extra: [] },
  // 结构组
  { name: '均衡3:3奇偶',     red_weight: null,         blue_weight: null,          extra: ['odd_even_3_3'] },
  { name: '均衡2:2:2区间',   red_weight: null,         blue_weight: null,          extra: ['zone_222'] },
  { name: '经典均衡',         red_weight: null,         blue_weight: null,          extra: [] },
];

// ── 奖等 ──
const PRIZE_NAMES = {
  1: '一等',
  2: '二等',
  3: '三等',
  4: '四等',
  5: '五等',
  6: '六等',
};

// 三至六等为固定点数，一二等为浮动点数（取典型均值用于模拟）
const PRIZE_AMOUNTS = {
  1: 5000000,
  2: 200000,
  3: 3000,
  4: 200,
  5: 10,
  6: 5,
};

module.exports = {
  STRATEGY_PROFILES,
  PRIZE_NAMES,
  PRIZE_AMOUNTS,
};
