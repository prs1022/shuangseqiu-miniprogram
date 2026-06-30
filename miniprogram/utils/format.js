// utils/format.js — 格式化工具

// 号码补零（个位数前面加 0）
function pad2(n) {
  n = Number(n);
  return n < 10 ? '0' + n : String(n);
}

// 彩球数组 → 补零字符串数组
function formatReds(reds) {
  return (reds || []).map(pad2);
}

// 期号格式化：2026071 → "2026071"（保持原样，仅在展示时加 # 前缀）
function formatIssue(issue) {
  return '#' + issue;
}

// 日期格式化：2026-06-21 → "2026-06-21 周X"（如需周几可在此扩展）
function formatDate(dateStr) {
  if (!dateStr) return '';
  return dateStr;
}

module.exports = {
  pad2,
  formatReds,
  formatIssue,
  formatDate,
};
