# 双色球预测小程序（微信云开发）

把原 Python 守护进程项目（`shuangseqiu/`）的核心能力 —— **预测生成 + 开奖查询 + 对奖** —— 改造为微信小程序。后端采用**微信云开发**（云函数 Node.js + 云数据库），无需自建服务器与域名。

> 原 Python 项目的核心资产 `analyzer.py`（20 套策略 × 8 项硬约束 × 加权采样 × 三级兜底）已**逐行移植**为 JS，算法零改动；`prize_checker.py` 的 6 奖等规则同样逐分支移植。

## 目录结构

```
shuangseqiu-miniprogram/
├── project.config.json          # 小程序工程配置
├── README.md
├── miniprogram/                 # 前端
│   ├── app.js / app.json / app.wxss / sitemap.json
│   ├── pages/
│   │   ├── predict/             # 首页：生成 20 组预测
│   │   ├── draw/                # 开奖：最新 + 近 10 期
│   │   └── check/               # 对奖：选号 / 批量对奖
│   ├── utils/
│   │   ├── api.js               # 云函数调用封装
│   │   └── format.js            # 号码补零等格式化
│   └── components/ball/         # 可复用红/蓝球组件（含命中高亮）
└── cloudfunctions/              # 后端（Node.js + wx-server-sdk）
    ├── predict/                 # 移植 analyzer.py（核心算法）
    │   ├── index.js             # 云函数入口：取库 → 跑引擎 → 返回 20 组
    │   ├── engine.js            # generatePredictions（移植 generate_predictions）
    │   ├── config.js            # 20 套策略档案 STRATEGY_PROFILES
    │   ├── helpers.js           # calcAc / 连号 / 权重重写 / reason 生成
    │   └── engine_sanity_test.js# 离线自测脚本（见下）
    ├── fetchDraws/              # 移植 data_manager：抓 zhcw.com → 增量写库
    │   ├── index.js
    │   └── config.json          # 定时触发器（周二/四/日 21:30）
    ├── getLatestDraw/           # 查最新 + 近 10 期
    ├── checkPrize/              # 移植 prize_checker.py（单注/批量/按期号）
    └── importHistory/           # 一次性导入 CSV → 云数据库（幂等去重）
        ├── index.js
        └── ssq_history.csv      # 内置 3,467 条历史（415KB）
```

## 云数据库

集合 `lottery_history`，文档结构：

```jsonc
{
  "issue": "2026071",                  // 期号（字符串，排序/比较/去重键）
  "openTime": "2026-06-21",
  "reds": [10, 11, 12, 13, 26, 28],    // 6 红球 int
  "blue": 11,                          // 蓝球 int
  "saleMoney": "10307806",
  "prizePoolMoney": "0",
  "week": "日",
  "winners": [{ "level": 1, "count": 0, "money": 0 }, ...]  // fetchDraws 抓新数据时带
}
```

- 以 `issue` 升序作为排序/比较键。
- 查询：`.orderBy('issue', 'desc').limit(N)`。

## 部署步骤

### 1. 创建云开发环境
1. 用**微信开发者工具**打开本目录（`shuangseqiu-miniprogram/`）。
2. 顶部「云开发」→ 创建一个环境，记下**环境 ID**。
3. 在云开发控制台 → 数据库 → 新建集合 `lottery_history`。

### 2. 替换云环境 ID（部署前必做）
全局两处占位符 `your-env-id`，替换为你的环境 ID：
- `miniprogram/app.js` → `wx.cloud.init({ env: 'your-env-id' })`
- `project.config.json`（若需固定环境，按工具提示填写）

### 3. 安装云函数依赖并上传
对每个云函数目录，在本地执行一次（安装 `wx-server-sdk`）：

```bash
cd cloudfunctions/predict       && npm install
cd ../fetchDraws                && npm install
cd ../getLatestDraw             && npm install
cd ../checkPrize                && npm install
cd ../importHistory             && npm install
```

然后在开发者工具中，右键每个云函数文件夹 → **上传并部署：云端安装依赖**（或本地已 install 则选「上传并部署：所有文件」）。

### 4. 导入历史数据（一次性）
`importHistory` 内置了 `ssq_history.csv`（3,467 条）。触发方式任选其一：

- **云控制台**：云函数 → `importHistory` → 测试，入参 `{ "mode": "csv" }`。
- **小程序临时入口**：在任一页面 `onLoad` 里临时调用 `wx.cloud.callFunction({ name: 'importHistory', data: { mode: 'csv' } })`。

返回 `{ ok: true, added: 3467, skipped: 0, ... }` 即成功。该函数**幂等**：按 `issue` 去重，重复调用只会跳过已存在期号。导入后到云数据库确认 `lottery_history` 文档数 ≈ 3,467。

### 5. 验证
| 功能 | 操作 | 预期 |
|------|------|------|
| 预测 | 首页「生成预测」 | 返回 20 组，每组 6 红 + 1 蓝 + 策略名 + reason |
| 开奖 | 开奖页「手动更新」→ 调 `fetchDraws` | 显示最新期号红蓝球；二次调用不重复插入 |
| 对奖 | 对奖页选号 → 「对奖」 | 返回命中数、奖等、奖金 |

## 算法移植自测（可选，部署前推荐）

`cloudfunctions/predict/engine_sanity_test.js` 是一个**不依赖 wx-server-sdk 的离线脚本**：直接读 CSV → 跑引擎 → 逐组校验 8 项硬约束 + 去重 + 兜底分布。

```bash
cd shuangseqiu-miniprogram/cloudfunctions/predict
node engine_sanity_test.js
```

预期输出：`20 组`预测，`===== 结果: N 通过 / 0 失败 =====`，并打印样例。**0 失败**即说明 JS 移植与原 Python 算法行为一致。

校验的 8 项硬约束（与 `analyzer.py` 完全一致）：
1. 与历史不完全重复
2. 奇偶比 2:4 ~ 4:2
3. 和值 70 ~ 130
4. 跨度 15 ~ 32
5. 与上期重号 1 ~ 2 个
6. 含连号
7. 三区间（1-11 / 12-22 / 23-33）各 ≥1
8. AC 值 ≥ 6

> 注：引擎第三级「最终兜底」会放宽第 5 项（重号），仅保留「与历史不重复」。测试脚本对最终兜底组不计入第 5 项失败，符合设计。

## 云函数说明

| 函数 | 入参 | 返回要点 |
|------|------|----------|
| `predict` | `{ count?: 20 }` | `{ ok, predictions:[{reds,blue,reason,strategy_name}], latestIssue }` |
| `getLatestDraw` | `{ limit?: 10 }` | `{ ok, latest, list }` |
| `fetchDraws` | `{}` | `{ ok, added, newIssues, latest }`（按 issue 增量去重写库）|
| `checkPrize` | 单注 `{prediction, result}` / 批量 `{predictions, result}` / 按期号 `{issue, predictions}` | 单注返回奖等命中详情；批量返回 `{results, total, winning_count, has_winning}` |
| `importHistory` | `{ mode:'csv' }` 或 `{ mode:'rows', rows }` | `{ ok, added, skipped, total }`（幂等）|

## 定时触发器

`fetchDraws/config.json` 配置了定时器 `0 30 21 * * 2,4,0`（每周二/四/日 21:30 自动抓取新开奖）。双色球开奖日为周二/四/日。

- 开发期可先在云控制台禁用该触发器，仅用小程序「开奖页」的「手动更新」按钮触发。
- 微信云函数 cron 为标准 5 字段（分 时 日 月 周）。

## 与原 Python 项目的关系

| 原 Python 组件 | 小程序中的对应 |
|----------------|----------------|
| `analyzer.py`（20 策略 + 8 约束 + 加权采样 + 三级兜底） | `cloudfunctions/predict/`（逐行移植，零算法改动）|
| `data_manager.fetch_new_draws`（zhcw.com JSONP） | `cloudfunctions/fetchDraws/`（params/headers/剥壳正则原样保留）|
| `prize_checker.py`（6 奖等） | `cloudfunctions/checkPrize/`（逐分支移植）|
| `data/ssq_history.csv` 数据源 | 云数据库 `lottery_history`（由 `importHistory` 导入）|
| 邮件报告 `email_sender.py` | ❌ 不含（MVP 不做）|
| `main.py` 状态机 / `schedule` 轮询 / `start.sh` 守护进程 | ❌ 改用云函数定时触发器 + 手动调用 |

## 安全提示
- 原 Python 项目的 `.env`（含 SMTP 凭据）**未纳入**小程序，且小程序内无任何密钥。
- 小程序密钥/环境由微信云开发托管，不落本地代码。

## 已知限制（MVP）
- 无虚拟账户、余额追踪、历史回测统计（原 `main.py` 状态机相关，未做）。
- 预测结果缓存在小程序本地 `wx.setStorageSync`，用于对奖页「用上期预测批量对奖」。
- `fetchDraws` 依赖 zhcw.com API 可用性；若接口变更需同步更新 `fetchDraws/index.js` 的 params/字段映射。
