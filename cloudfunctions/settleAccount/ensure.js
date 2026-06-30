// ensure.js — 集合自动创建
// 云数据库首次使用前若集合未建，查询会报 502005 (collection not exists)。
// 本模块在调用前确保集合存在：不存在则创建，已存在则忽略错误。
// 微信云函数各目录独立部署、无法 require 兄弟目录，故各函数各持一份相同文件。
// 修改时请同步所有副本（getAccount/updateAccount/savePredictions/getPredictionHistory/settleAccount）。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 进程内已确保过的集合，避免暖实例下重复创建
const ensured = new Set();

async function ensureCollection(name) {
  if (ensured.has(name)) return;
  ensured.add(name);
  try {
    await db.createCollection(name);
  } catch (e) {
    // 集合已存在 / 权限等错误一律忽略；后续真实读写会另行暴露真正的问题
  }
}

module.exports = { ensureCollection };
