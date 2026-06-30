// fetchDraws 云函数 — 移植自 data_manager.fetch_new_draws
// 从 zhcw.com 抓取最新开奖，增量写入云数据库 lottery_history
const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 移植自 config.py — API 配置（params / headers 原样保留）
const API_URL = 'https://jc.zhcw.com/port/client_json.php';
const API_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
  'Referer': 'https://www.zhcw.com/kjxx/ssq/',
};

function buildParams() {
  return {
    callback: 'jQuery',
    transactionType: '10001001',
    lotteryId: '1',
    issueCount: '10',
    startIssue: '',
    endIssue: '',
    type: '0',
    pageNum: '1',
    pageSize: '10',
    systemType: '1',
  };
}

// 发起 HTTPS GET（返回原始文本），带 8s 超时保护
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: API_HEADERS }, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => resolve(data));
      res.on('error', reject);
    });
    req.on('error', reject);
    // 8s 超时：外站不可达时及时放弃，避免云函数长时间挂起
    req.setTimeout(8000, () => {
      req.destroy(new Error('请求超时(8s)'));
    });
  });
}

function buildUrl(params) {
  const qs = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${API_URL}?${qs}`;
}

// 查询库内最新期号
async function getLatestIssue() {
  const res = await db.collection('lottery_history')
    .orderBy('issue', 'desc')
    .limit(1)
    .get();
  if (!res.data.length) return '';
  return res.data[0].issue;
}

// 调 API 获取最新数据，返回新增的归一化期
async function fetchNewDraws() {
  const latest = await getLatestIssue();
  console.log('当前最新期号:', latest || '无');

  const text = await httpGet(buildUrl(buildParams()));
  // JSONP 剥壳（移植 data_manager 正则，s 标志 → [\s\S]）
  const match = /jQuery\(([\s\S]*)\)/.exec(text);
  if (!match) {
    console.warn('API 返回格式异常:', text.slice(0, 200));
    return [];
  }
  const data = JSON.parse(match[1]);
  if (data.resCode && data.resCode !== '000000') {
    console.warn('API 返回错误:', data.message || '未知错误');
    return [];
  }
  const draws = data.data || [];
  if (!draws.length) {
    console.log('API 未返回数据');
    return [];
  }

  // 按 issue 排序（从早到晚）并筛选新期号
  draws.sort((a, b) => (a.issue < b.issue ? -1 : a.issue > b.issue ? 1 : 0));
  const newDraws = draws.filter((d) => !latest || d.issue > latest);

  if (newDraws.length) {
    console.log(`发现 ${newDraws.length} 期新数据: ${newDraws[0].issue} ~ ${newDraws[newDraws.length - 1].issue}`);
  } else {
    console.log('暂无新开奖数据');
  }
  return newDraws;
}

// API 单条 → 数据库文档（归一化）
function apiDrawToDoc(draw) {
  const reds = (draw.frontWinningNum || '').split(/\s+/).filter(Boolean).map(Number);
  const blue = Number(draw.backWinningNum);
  const wd = draw.winnerDetails || [];
  const winners = [];
  for (let level = 1; level <= 6; level++) {
    const w = wd.find((x) => String(x.awardEtc) === String(level));
    const base = w && w.baseBetWinner ? w.baseBetWinner : {};
    winners.push({ level, count: Number(base.awardNum || 0), money: Number(base.awardMoney || 0) });
  }
  return {
    issue: draw.issue || '',
    openTime: draw.openTime || '',
    reds,
    blue,
    saleMoney: draw.saleMoney || '0',
    prizePoolMoney: draw.prizePoolMoney || '0',
    week: draw.week || '',
    winners,
  };
}

exports.main = async (event) => {
  try {
    const newDraws = await fetchNewDraws();
    if (!newDraws.length) {
      return { ok: true, added: 0, msg: '暂无新开奖数据' };
    }

    const docs = newDraws.map(apiDrawToDoc);
    const tasks = docs.map((d) => db.collection('lottery_history').add({ data: d }));
    const results = await Promise.all(tasks);

    // 对每个新开奖期号，非阻塞触发结算（让用户的未结算预测自动对奖记账）
    // 失败只 log，不影响 fetchDraws 主流程
    const newIssues = docs.map((d) => d.issue);
    Promise.all(newIssues.map((issue) =>
      cloud.callFunction({ name: 'settleAccount', data: { issue } })
        .then((r) => console.log(`[settle ${issue}]`, r && r.result && r.result.settled))
        .catch((err) => console.warn(`[settle ${issue}] 失败`, err))
    )).catch(() => {});

    return {
      ok: true,
      added: results.length,
      newIssues,
      latest: docs[docs.length - 1] ? docs[docs.length - 1].issue : '',
    };
  } catch (e) {
    console.error('fetchDraws 失败:', e);
    return { ok: false, msg: String(e) };
  }
};
