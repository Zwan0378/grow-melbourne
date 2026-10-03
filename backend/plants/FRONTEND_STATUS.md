# Describe your spot — 后端完成情况(给前端同学)

对应需求文档:`Describe-your-spot-AI.md`。接口:`POST /api/plants`。更新日期:2026-10-03。

## 一句话结论

**后端代码已按文档全部实现,接口契约(路径、字段名、错误码)和文档完全一致,前端不用改任何字段。**
15 条验收用例在自动测试里全部通过,但测试里的"模型"是脚本模拟的。**还没有接真实的大模型**(需要配 API key),所以第 5、6、7、13 条里"真实模型的表现"部分还要在拿到 key 后人工过一遍(见第 4 节)。

## 1. 前端怎么联调

1. 后端:`pip install -r requirements.txt`,设置 `DATABASE_URL`,在数据库里跑 `schema.sql`(末尾新增了 `plant_requests`、`plant_cache` 两张表),然后 `uvicorn server.main:app --reload --port 8000`。
2. 前端 `.env.local`:`VITE_API_BASE=http://localhost:8000`。
3. **没配模型 key 时**,`POST /api/plants` 一定返回 `503`(页面会显示 "We couldn't get plant suggestions right now.")。要看到真卡片,需要后端同学设置 `PLANTS_LLM_PROVIDER`、`PLANTS_LLM_API_KEY`(和 `PLANTS_LLM_MODEL`);团队选定 Groq(免费),用法见 `README.md` 的 "Using Groq" 和环境变量表。
4. 请求/响应格式、错误码与需求文档第 1 节一致,下面只列前端要注意的点。

```
POST /api/plants
{ "space": "bed|plot|pots", "nearServiceLines": false, "underPowerLines": false,
  "description": "Faces north, clay soil, full sun after lunch" }
→ 200 [ { id, commonName, scientificName, matureSize, lightAndSoil, wildlife, reason, plantingWindow, source, sourceUrl } ]
```

## 2. 前端需要注意的行为(都符合文档,但容易踩)

- **`description`**:后端会先 trim、去掉控制字符,再要求 **10–500 个字符**,否则 `422`。后端按 Unicode 字符计数;JS 的 `.length` 对 emoji 等字符会多算(一个 emoji 算 2),极端情况下前端判 ≤500 而后端判 >500。建议前端用 `[...text.trim()].length` 计数。前端的"少于 10 字符不发请求"和 `maxLength=500` 保留即可,后端会再校验一遍。
- **`space = "pots"`**:后端忽略两个布尔值(当成 `false`),前端照旧固定发 `false` 即可。
- **卡片数量**:通常 3–5 张;模型只选出 1–2 个合法植物时也会照样返回(不补不造);候选不足 3 种时有几种给几种。**不要在前端假设一定有 3 张。**
- **卡片顺序** = 页面展示顺序(最匹配的在前),不要重新排序。
- **`reason`**:英文、≤200 字符、无换行、不含链接,可以直接当纯文本显示。其余 8 个字段原样来自植物表。
- **返回 `[]`**:代码硬过滤后没有候选时返回 `200 []`(不调模型)。按现在的植物表,所有空间/勾选组合都至少有 4 种候选(见下表),所以实际基本看不到空结果,但前端的 "No plants match…" 状态仍要保留(以后改植物表后可能出现)。
- **错误**:除 2xx 外一律显示同一条提示即可。状态码只用来排查:`422` 校验、`429` 单 IP 限流(带 `Retry-After: 60` 响应头)、`503` 全站日上限或模型不可用、`502` 模型输出不可用(已重试一次)、`500` 其他。响应体都是 `{"detail": "..."}`。
- **限流**:同一 IP 每分钟 10 次、每天 60 次(环境变量可调);Demo 时多人共用同一个出口 IP(如学校 Wi-Fi)会共享这个额度,必要时让后端同学调高 `PLANTS_RATE_PER_MINUTE`。
- **缓存**:同样的空间 + 勾选 + 描述(忽略大小写和多余空格)24 小时内会直接返回上次结果,所以 Demo 时重复输入同一句话会很快,且结果一样。

当前植物表(`backend/plants/plants.json`)每种组合的候选数:

| 空间 | 勾选 | 候选数 |
|---|---|---|
| bed | 都不勾 | 86 |
| bed | 只勾"电线下" | 72 |
| bed | 勾了"靠近地下管线"(不管电线下勾不勾) | 4 |
| plot | 都不勾 / 只勾"电线下" | 47 |
| plot | 勾了"靠近地下管线" | 4 |
| pots | (勾选不生效) | 25 |

勾了"靠近地下管线"时只有 4 种候选(Carex appressa、Lomandra longifolia、Poa labillardierei、Themeda triandra),所以返回的卡片最多 4 张。

**前端必须固定显示的提示语(数据包要求,不能交给模型决定,API 没有这个字段,由前端按勾选显示)**

- 勾了"靠近地下管线"(`space` 为 bed 或 plot)时显示:
  "These are lower-risk candidates for consideration near water or sewer pipes. Locate the services and confirm the local asset owner's planting clearances first. Root depth and freedom from pipe damage are not guaranteed. Gas, electrical and unidentified services require their owner's advice. Do not assume planting directly over a pipe is allowed."
- 勾了"电线下"时显示:
  "These plants meet a preliminary low-height screen. Confirm the electricity distributor's planting rules and the actual clearance at your site."
- 页面上不要把结果写成"安全"或"已批准",也不要写"根不会伤到管线"。`pots` 时两个勾选不生效,不显示这两条。

## 3. 对照需求文档逐项核对

| 需求文档 | 状态 | 说明 |
|---|---|---|
| §1 接口契约(请求、响应、错误码、`{"detail"}`) | 已完成 | 字段名未改;`PlantCard` 8 个表字段 + `reason` |
| §2 ① 输入校验 | 已完成 | trim、去控制字符、10–500;`pots` 忽略布尔;不限制语言 |
| §2 ② 限流与上限(Postgres) | 已完成 | 每分钟 10 / 每天 60 / 全站每天 1000(只算真调了模型的)/ 模型 8 秒超时;被限流也写一行 `rate_limited`;计数用数据库锁,并发下也精确(有并发测试) |
| §2 ③ 代码硬过滤 | 已完成 | 只读植物表标记;模型看不到被过滤掉的植物;候选为空直接 `[]`,不调模型 |
| §2 ④ 调模型 | 已完成(未接真实模型) | 单次调用;system prompt 与 2026-10-03 版文档逐字一致(有测试);user message 按文档格式,`notes` 原样传(只去掉末尾那句给数据维护者看的 "Supplementary field sources…");启动时用 `plants.schema.json` 校验植物表,不通过就拒绝启动;支持 Anthropic(强制 tool use)、Groq 和 OpenAI(`json_schema`);温度 0.25、`max_tokens` 400;key 只在环境变量 |
| §2 ⑤ 校验模型输出 | 已完成 | 丢非候选 id、去重、清洗并截断 reason(丢空的、含链接的,以及声称"对管线/电线安全"、"根深/根很浅"、"已批准"的)、最多 5 个;为空重试一次,仍空 `502`;1–2 个合法项也接受 |
| §2 ⑥ 组装响应 + 记录 | 已完成 | 只有 `reason` 来自模型;记录耗时和 token |
| 缓存(可选) | 已完成 | 24 小时,存在 Postgres;只存结果卡片,不存描述 |
| §3.2 不记录描述原文 | 已完成 | 日志和数据库里都没有描述(有测试检查,包括缓存路径);日志只有哈希前缀、长度、候选数、耗时、token、结果 |
| §3.3 成本 | 已完成(估算) | README 里有每次请求 token 量和日上限最高花费的公式,以及 `python -m plants.estimate_cost`。**价格没有写死**,要填你们所选模型的当前单价;这是估算值,上线后用 `plant_requests` 里的真实 token 数替换 |
| §4 植物表 `plants.json` | 部分完成 | 结构和字段完全按文档,每条有来源和核对日期。数据来自 2026-10-03 的审核版数据包(86 种),两个安全标志是初步筛选,不是批准(见第 4 节) |
| §5 前端配合 | 前端负责 | 描述必填、少于 10 字符不发请求 |
| §6 验收 15 条 | 已通过(模型为模拟) | 见下表 |
| §7 交付清单 6 项 | 见下 | |

### §6 验收用例

| # | 结果 | 怎么验证的 |
|---|---|---|
| 1 | 通过 | 自动测试:3–5 项、id 在表内、reason 英文 ≤200 |
| 2 | 通过 | 自动测试:每种 `spaces` 含 `pots` |
| 3 | 通过 | 自动测试:`under_powerlines_ok = true` |
| 4 | 通过 | 自动测试:`near_services_ok = true` |
| 5 | 代码层通过,**真实模型待验证** | 测试里模拟模型"被注入"返回候选外的植物,被代码丢掉;真实模型是否会听话还要用 key 试 |
| 6 | 代码层通过,**真实模型待验证** | 中文描述被接受、能进入模型;"reason 是英文"取决于真实模型 |
| 7 | 代码层通过,**真实模型待验证** | 无关描述仍走正常流程;"reason 简短说明"取决于真实模型 |
| 8 | 通过 | 9 / 501 / 空 → 422(另测了错误枚举、缺字段、控制字符) |
| 9 | 通过 | `200 []`,`outcome = empty`,模型被调用 0 次 |
| 10 | 通过 | 模拟 401 / 429 / 5xx / 超时 / 断网 / 无 key → 全部 503、无结果 |
| 11 | 通过 | 同一 IP 第 11 次 → 429 |
| 12 | 通过 | 达到全站上限 → 503;缓存命中和空候选不计数 |
| 13 | **待验证** | 用模拟模型跑 20 次满足 <6 秒、无 5xx,但真实模型延迟必须在有 key 后实测 |
| 14 | 通过 | 候选外 id + 一个合法 id → 只返回合法的那个 |
| 15 | 通过 | 全是候选外 id → 重试一次 → 502 |

### §7 交付清单

- [x] `backend/plants/plants.json`(86 种,来自审核版数据包,每条有来源和核对日期)
- [x] `POST /api/plants` 实现
- [x] `plant_requests` 建表 SQL 已追加到 `schema.sql`(另加了 `plant_cache`)
- [x] 环境变量表已写进 backend `README.md`
- [~] 15 条用例:自动测试全过,真实模型相关部分待有 key 后复核
- [~] token 量和最高花费:已写公式和估算脚本,具体金额待填模型单价

## 4. 还没有解决的事(不是前端的活,但会影响最终效果)

1. **Groq 真实调用:新表(86 种)上用例 1、4、5、6、7 用真实 Groq 实测全部通过(`openai/gpt-oss-20b`,真调模型约 2–3.5 秒)。用例 13(连续 20 次)实测:真调模型的耗时 p95 3.0 秒、中位数 2.4 秒,满足 < 6 秒;但 20 次里有 7 次返回 503,原因是 Groq 免费档的每分钟 token 限额(日志:`Limit 8000, Used ~3,400, Requested ~5,000`,另有一次 `413 Request too large, Requested 8159`),所以"无 5xx"这一半在这个限额上**不满足**。** 代码已支持 Groq(`PLANTS_LLM_PROVIDER=groq`)。上线时要在 Vercel 设置 `PLANTS_LLM_API_KEY`。
   **Groq 免费档按 token 限速**(第三方资料显示约 8,000 token/分钟、200,000 token/天,以你们控制台的限额页为准)。`bed` 不勾选有 86 个候选,按保守估算约 11,200 token(文档里写的"4–5k"是旧表的数字);按文档的对象格式发送时,这条用例在免费档上实测被拒(503)。把候选改成"每株一个数组"的紧凑格式(`PLANTS_COMPACT_CANDIDATES=true`,约 8,700 token,事实和 notes 不变)后实测通过,所以 Groq 下现在默认开启,其他提供商默认关闭。这个余量仍然很小:同一分钟内连续点多次 `bed` 会拿到 503;相同描述走缓存不受影响。需要连续演示就换一个控制台限额页里每分钟 token 更高的模型,或升级付费档。`plot` 约 5,400、`pots` 约 3,100 token(紧凑格式)。
2. **两个安全标志只是初步筛选,不是批准。** 按数据包的说明:`under_powerlines_ok` 表示"成熟高度含花茎不超过 3 m 且不是攀援植物"(参考 AusNet 指引),不代表某个位置的电线净空已获批;`near_services_ok` 表示"有供水公司/污水管理方的物种清单把它列为靠近水管或污水管时风险较低",**不涉及燃气管和电缆**,也不保证根不会进入管道。因此:① 前端必须显示上面的固定提示语;② 现在的 API 没有"服务类型"和"产权方确认"字段,上线前要么加确认流程,要么把结果明确标成"待确认的候选"。系统提示词已用 2026-10-03 版文档里的新措辞。依据见 `plants/PLANTS_TABLE.md` 和数据包的 `safety_policy.json`。
3. **植物表现在是 86 种**(审核版数据包,共 118 个物种组),盆栽 25 种。注意两点:① 数据包里的**禾本科草**(Carex、Lomandra、Poa、Themeda、Microlaena、Dichanthium 等)是有意保留的,而且"靠近地下管线"的 4 个候选全是草或类草植物,这和我们之前"去掉真草"的决定不同,需要产品负责人确认;② Dianella 已按 VicFlora 合并分类,不再有相近重复卡片。
4. **数据库上线前要执行 `schema.sql` 的新增部分**(`IF NOT EXISTS`,可以对已有数据库重复执行)。
5. **`vercel.json`** 已把 `plants/` 加进 `includeFiles`(否则线上读不到植物表),`maxDuration` 30 秒大于后端 9 秒预算,不用再改。
