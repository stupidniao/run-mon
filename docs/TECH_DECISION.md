# RunMon — High-level Technical Decision

| Metadata         | Value                                |
| ---------------- | ------------------------------------ |
| Project          | RunMon                               |
| Version          | 0.2                                  |
| Status           | Proposed, pending PoC                |
| Date             | 2026-12-08                           |
| Architecture     | Modular, Local-first, Cross-platform |
| Primary Language | TypeScript                           |
| Initial Platform | Android                              |
| Repository       | GitHub Monorepo                      |
| Deployment       | Local application first              |

当前 V1 为 **GPX Replay**，详见 [V1 replay design](superpowers/specs/2026-12-07-v1-replay-design.md)（草案，待审阅）。本文件同时保留后续探索及 RPG 架构方向。2026-12-08 用户确认备份/恢复在首次回放发布之后；未完成的 PoC 不能视为技术选型已验证。

执行状态：Orca 受监督的 DeepSeek worker 已实现 Task 1 Web 基础工程并创建 PR #2，主控已完成 review、核对成功的 GitHub Web CI 并 Squash merge 到 `main`；证据见 [Task 1 pilot](execution/task-1-pilot.md)。仅完成该任务，不扩大到后续功能或真机 PoC。

Task 2 随后获得用户授权，按「先生成 APK、真机验收待完成」执行 Android 与地图工程阶段，地图需兼顾中国大陆和海外。工程实现已在该任务分支/PR 中完成：Capacitor `9.1.1` Android 工程、打包资源安全检查、MapLibre GL JS `6.21.0` 合成路线预览、本地纯色降级及 CI debug 构建。Web 检查由 CI 复核，Android debug APK 由 CI 的 Gradle 构建生成；本机缺少 JDK/SDK，不声称本地原生编译通过。ADR-006 保持 Proposed，直到补充真机及中国大陆/海外目标网络验证。用户进一步授权 Tasks 3–7 的独立 DeepSeek worker 编排：按纯包、播放控制、Web/native 存储与应用集成边界拆分，前置 PR 经主控验收并合并后放行下游。具体进度、工具链、接口和门槛见 [Task 2 execution](execution/task-2-android-map.md)、[Android/map PoC](poc/android-map.md)、[toolchain](poc/toolchain.md) 与 [并行编排记录](execution/v1-parallel-plan.md)。执行授权不等于技术 PoC 或 V1 验收通过。

## 1. Technical Objectives · 技术目标

尽快完成 Android 真机安装、调试和日常使用；统一技术栈支持 Android、Web、iOS；核心逻辑不依赖客户端；初期无自建服务器；长期保存、迁移活动与游戏状态；支持大量轨迹和网格渲染；支持复杂游戏及自定义内容包；适合开源与 AI Coding Agent 协作；控制早期工程复杂度。

## 2. Key Architectural Decisions · 核心技术决策

| ID      | Decision              | Status      |
| ------- | --------------------- | ----------- |
| ADR-001 | Android First         | Accepted    |
| ADR-002 | React + TypeScript    | Proposed    |
| ADR-003 | Capacitor             | Proposed    |
| ADR-004 | Local-first           | Accepted    |
| ADR-005 | 无自建后端的 MVP      | Accepted    |
| ADR-006 | MapLibre GL JS        | Pending PoC |
| ADR-007 | H3 地理空间索引       | Proposed    |
| ADR-008 | 平台无关核心引擎      | Accepted    |
| ADR-009 | SQLite / IndexedDB    | Pending PoC |
| ADR-010 | Content Pack          | Accepted    |
| ADR-011 | Monorepo              | Proposed    |
| ADR-012 | 确定性规则引擎        | Accepted    |
| ADR-013 | 文件导入优先          | Accepted    |
| ADR-014 | AI 叙事与游戏状态解耦 | Accepted    |

Accepted：当前产品与架构原则；Proposed：推荐但可调整；Pending PoC：需验证后确定。

## 3. Platform Decision · 平台决策

主方案：React + TypeScript + Capacitor。共享 Web UI，通过 Capacitor 打包 Android/iOS，浏览器快速开发调试，支持 Live Reload 及原生插件。TypeScript 适合地理计算、UI、规则引擎及开源协作。

| Alternative           | Decision                           |
| --------------------- | ---------------------------------- |
| Native Android/Kotlin | 不作为主路线，跨端 UI 复用成本高   |
| Flutter               | 主要备选，原生地图性能具有潜在优势 |
| React Native          | Web 地图适配成本需要评估           |
| Kotlin Multiplatform  | 个人项目初期复杂度较高             |
| Unity/Godot           | 无完整实时游戏引擎需求             |
| 微信小程序            | 不作为初期平台                     |

如果 Android WebView 地图性能不足，先验证原生地图适配，必要时重新评估 Flutter。

## 4. Technology Stack · 技术栈

| Layer       | Component                | Technology                                                 |
| ----------- | ------------------------ | ---------------------------------------------------------- |
| Application | Language / UI            | TypeScript / React                                         |
| Application | Build / Runtime          | Vite / Capacitor                                           |
| Application | Routing / Styling        | React Router / Tailwind CSS（出现实际需求时引入）          |
| Application | UI / State               | shadcn/ui / Zustand（按需，不作为初始化必装项）            |
| Application | Validation / i18n        | Zod / i18next（后续）                                      |
| Geographic  | Renderer                 | MapLibre GL JS                                             |
| Geographic  | Map data                 | 可配置地图服务                                             |
| Geographic  | Spatial index / Geometry | h3-js / Turf.js（后续探索阶段；V1 不提前引入）             |
| Geographic  | Format / Coordinates     | GeoJSON / WGS84                                            |
| Geographic  | Road data                | OpenStreetMap 或其他合法可用数据源，待验证                 |
| Data        | Mobile / Web             | SQLite / IndexedDB (Dexie)                                 |
| Data        | Interface / Exchange     | Repository Interface / versioned JSON 或 ZIP               |
| Data        | Raw files / Migration    | 平台文件存储 / versioned migration                         |
| Game        | Rules / Random           | Pure TypeScript / seeded random generator                  |
| Game        | Quest / Content          | 可配置规则引擎 / JSON Content Pack                         |
| Game        | Species / Story          | Content Provider / LLM Provider（后续）                    |
| Game        | Animation                | CSS / Motion；PixiJS 按需                                  |
| Engineering | Workspace                | pnpm Workspaces                                            |
| Engineering | Git / CI                 | GitHub / GitHub Actions                                    |
| Engineering | Tests                    | Vitest / React Testing Library / Playwright / Android 真机 |
| Engineering | Quality                  | ESLint / Prettier / AGENTS.md                              |

SQLite 插件需验证维护状态、兼容性、许可证及迁移能力。依赖使用 PoC 验证通过的稳定版本及 lockfile，不提前引入未使用的依赖。

## 5. High-level Architecture · 高层架构

采用模块化单体，不在初期拆微服务或引入分布式系统。

```mermaid
flowchart TD
    A[Android / Web / iOS] --> B[React + Capacitor Presentation]
    B --> C[Application Services]
    C --> D[Domain Engines]
    C --> E[Infrastructure Adapters]
    E --> F[SQLite / IndexedDB]
    E --> G[Map / Garmin / Strava / Content / AI]
```

- Presentation：V1 为 Activities 与 Replay；长期扩展 World、Adventure、Pokédex、Companion、Profile。不在 UI 中直接实现轨迹、空间及游戏规则。
- Application：导入、活动处理、探索更新、冒险结算、收藏、任务、导出与恢复。
- Domain：Activity、Geo、Encounter、Quest、Companion、Adventure、Ecology；不直接依赖 React、Capacitor、浏览器 API 或数据库。
- Infrastructure：Storage、Map、Activity、Weather、Content、AI Provider。
- Platform：Android/Web/iOS 的文件、密钥安全存储、通知及原生插件。

依赖从外层指向领域核心，不反向依赖客户端框架。

## 6. Core Modules · 核心模块

| Module           | Responsibility                                                    | Version         |
| ---------------- | ----------------------------------------------------------------- | --------------- |
| Activity Engine  | 解析、标准化、管理活动                                            | V1.0            |
| Geo Engine       | V1 按需承载回放距离/分段/插值；网格、城市、道路及探索统计后续引入 | V1.0 / Later    |
| Map Renderer     | 地图及图层展示                                                    | V1.0            |
| Storage          | V1 本地持久化、原文件保留与迁移；备份恢复在回放发布后             | V1.0 / After V1 |
| Integration      | Garmin/Strava 等接入                                              | Later, after V1 |
| Content Engine   | 精灵及内容包加载                                                  | V2.0            |
| Ecology Engine   | 生态及精灵分布                                                    | V2.0            |
| Encounter Engine | 随机遭遇及捕捉                                                    | V2.0            |
| Companion Engine | 成长、经验、进化                                                  | V2.1            |
| Quest Engine     | 任务、条件、奖励                                                  | V2.1            |
| Adventure Engine | 跑步类型、冒险事件                                                | V3.0            |
| Story Engine     | 剧情模板及 AI 叙事                                                | V3.0–V4.0       |

模块随版本引入，不创建大量空抽象层。

## 7. Repository Structure · 仓库结构

```text
runmon/
├── apps/client/
│   ├── src/{pages,features,components,platform}/
│   ├── android/
│   ├── ios/                 # 后续
│   └── capacitor.config.ts
├── packages/
│   ├── core/
│   ├── activity-engine/
│   ├── geo-engine/
│   ├── storage/
│   ├── integrations/
│   ├── game-engine/
│   └── content-schema/
├── content/default/
├── fixtures/
├── docs/
│   ├── PRD.md
│   ├── TECH_DECISION.md
│   ├── ARCHITECTURE.md
│   ├── GAME_DESIGN.md
│   ├── ROADMAP.md
│   └── adr/
├── .github/
├── AGENTS.md
├── README.md
├── CONTRIBUTING.md
├── LICENSE
└── pnpm-workspace.yaml
```

以上是长期布局，不是初始化时一次生成的目录。V0.1 从可运行 client 开始，随 GPX 导入与存储 PoC 建立 core、activity-engine、storage；geo-engine 仅在承载实际回放几何逻辑时建立。不创建空的未来模块。

## 8. Data Strategy · 数据架构

Local-first：移动端 SQLite、Web IndexedDB，统一 Repository Interface。V1 保留原文件并验证事务、去重及迁移；回放发布之后通过版本化备份文件实现设备间迁移，不自动跨设备同步。V1 没有备份/恢复界面。

- Source Data：原始文件、轨迹、日期、距离、配速、海拔、训练数据和来源；外部 API 数据须遵守授权、保留及删除要求。
- Derived Data：探索网格、面积、城市归属、道路匹配、热力图、类型推断；可由原始数据重算。
- Game State：精灵、捕捉、伙伴、任务、事件、奖励、剧情；独立持久化，规则升级不自动重抽。

| Entity                             | Purpose            |
| ---------------------------------- | ------------------ |
| Activity / TrackPoint              | 标准活动及轨迹点   |
| ExplorationCell / ActivityCell     | 网格及活动关联     |
| Region                             | 国家、城市等区域   |
| RoadSegment / ActivityRoad         | 道路分段及关联     |
| CreatureSpecies / CreatureInstance | 物种与用户精灵实例 |
| Encounter / Settlement             | 遭遇与结算         |
| Companion                          | 伙伴状态           |
| Quest / QuestProgress              | 任务定义与进度     |
| AdventureEvent                     | 冒险事件           |
| ContentPack                        | 内容包元数据       |

以上是领域实体规划，不是最终数据库表结构。

## 9. Activity Processing · 跑步数据处理

```text
V1: GPX File → Parse → Normalize → Validate → Detect Exact-file Duplicate
→ Persist Activity and Raw File Atomically → Open Replay

Later:
Source File / External Provider → Parse → Normalize → Validate
→ Detect Duplicate → Persist Activity → Compute Exploration
→ Update Statistics → Game Settlement → Update UI
```

V1.0 只手动导入单个 GPX，不计算探索或游戏结算。FIT、Garmin 官方接口、Strava 官方接口及其他平台是后续数据源；实际 API 顺序依据权限调整。

统一 Activity 模型，保留原始字节、文件名、SHA-256、轨迹分段及可确认的时间。V1 通过数据库唯一哈希约束保证同字节文件（含改名、并发）不重复导入，不承诺识别不同导出文件中的同一次运动。来源 ID 与活动特征去重在后续集成阶段引入；探索/游戏上线后同一活动不能重复增加统计或奖励。

探索功能上线后，历史活动默认重建探索；游戏上线后建议只对启用日期之后的新活动发放奖励，历史补偿待 GDD 决定。

## 10. Geographic Strategy · 地理技术方案

- V1 回放：保留轨迹分段，不跨断口连线；缺失时间采用确定性距离节奏。具体交互、30 秒默认时长与 300 秒断点阈值建议见 V1 设计，随设计审阅。
- H3（V1 后）：统一空间索引，支持迷雾、区域探索、刷新、生态、任务、事件。对比 Resolution 10/11 后确定精度，保持稳定并支持迁移重算。合理补全相邻轨迹，不跨长时间 GPS 断点直接连线。
- 地图图层：Base Map、Activity Tracks、Explored Cells、Fog、Road Coverage、Heatmap、Regions、Creature Spawns、Quest Markers；按版本、视野和缩放加载。
- 坐标：内部 WGS84；供应商特有坐标转换限制在适配层，遵守部署地区地图、测绘和数据要求。
- 国家城市（V1 后）：优先合法可用的行政边界数据，逆地理编码补充；明确跨城、未知区域处理。
- 道路匹配（后续 Road Collector）：通过独立接口引入；算法与数据源待验证；完成度分母应基于明确可跑道路集合，排除高速公路等不可跑道路。

## 11. Map Performance Strategy · 地图性能

不一次渲染所有原始点。采用轨迹简化、视野加载、按缩放分级、网格聚合、空间索引、异步处理、Web Worker、可重算缓存、避免 Source 全量刷新。

V1 回放的建议基线为单条 10,000 点、30 秒回放及地图交互，100,000 点为导入/保存/重开压力场景；帧间隔、进度响应与生命周期验收详见 V1 设计。所有指标仍待真机验证。

后续探索阶段测试目标：至少 1,000 条活动、300 万 GPS 点、数万探索网格；手机地图可顺畅缩放拖动；批量导入不阻塞 UI。这个长期目标不作为 V1 回放验收。

## 12. Game Engine Decision · 游戏引擎

采用确定性规则引擎，不提前引入 Unity/Godot。

- Rule-based Settlement：由活动及地理分析决定遭遇次数、生态池、稀有度、隐藏条件、任务、概率加成、道具、伙伴成长。
- Seeded Randomness：种子关联用户档案、Activity ID、Encounter Index、Rule Version；已生成结果持久化，同活动不能重抽。
- Rule Versioning：刷新、稀有度、进化、经验、任务均配置及版本化，保护历史收藏。
- Settlement Transaction：遭遇、任务、奖励尽可能原子提交，失败安全重试且不重复奖励。
- Running Type：支持 Easy、Tempo、LSD、Interval、Recovery、Hill、Race 手动选择，自动推断为辅助。Adventure Strategy 提供实质不同的事件而非简单倍率。

## 13. Content Pack Architecture · 内容包

内容包可定义物种、多语言名称、属性、稀有度、进化、栖息环境、遭遇、任务、图片动画、道具、剧情模板和授权声明。

每包具有 ID、版本、Schema Version；物种 ID 使用命名空间。只加载声明式数据，不执行任意未经审核代码。

公开项目只内置原创或合法授权素材；个人包不提交公开仓库或发行包。用户需自行确认素材授权，内容包解耦不等于取得宝可梦授权。

## 14. AI Strategy · AI 架构

Rule Engine 决定捕捉、道具、任务和成长；Story Engine 仅将结构化结果转为故事，不能修改实际奖励及状态。AI Provider 可插拔，支持本地模型或用户自带 Key；无 AI 可通过模板运行；默认不上传完整 GPS 或私人运动数据，调用前明确授权。V4.0 主要引入动态 AI。

## 15. Backend Strategy · 后端策略

MVP 无自建后端、账号系统、云数据库、微服务、消息队列或服务端游戏引擎；核心本地功能不强制联网。地图、地理查询及外部同步仍可能需网络。

仅在跨设备同步、云备份、服务端秘密凭证、OAuth 回调、自动同步、大规模空间计算、在线内容或 AI 服务确有需求时引入可选后端。候选 TypeScript 服务、PostgreSQL/PostGIS，框架暂不锁定。

## 16. Privacy & Security · 隐私与安全

- GPS 默认留在本地；外部服务明确数据范围，地图请求也需评估隐私。
- Token/Key 安全存储，不在客户端内置服务端 Secret。
- 不提交真实轨迹、个人账号或密钥；合成或脱敏测试数据。
- V1 支持删除活动、原始文件及派生数据；完整备份恢复在回放发布后补充，分享及敏感起终点隐藏在分享功能引入时设计。
- 保留来源标识，遵守外部数据使用及删除条款。
- 依赖和内容包许可证检查；调试配置不进入发行包。

## 17. Testing Strategy · 测试策略

V1 测试：GPX、文件限制、原始哈希去重、事务回滚、分段与异常时间、回放控制、生命周期、离线底图降级、活动删除、数据库迁移、重启及正常覆盖升级持久化。

后续测试：FIT、跨区、H3、面积、删除重算、备份恢复、概率分布、随机复现、奖励幂等、任务状态、内容包兼容。

浏览器 E2E 验证主要流程，Android 真机验证平台行为。按版本实现相应测试。

## 18. Development Workflow · 开发流程

Vite 浏览器开发；Capacitor Live Reload 真机验证；修改原生插件或配置时重新构建。

任务交付采用已确认的 [Orca/DeepSeek 流程](ORCA_WORKFLOW.md)：DeepSeek 实现、验证并提交 PR；主控 review 最新 head，任务验收、必需 CI、冲突检查和仓库分支/审批规则全部满足后，直接 Squash merge 到 `main`，不重复询问合并许可。新提交需复查，不绕过保护；发布、部署和未分配任务仍单独授权。Task 1 已通过 PR #2 验证本地与远端闭环。

```text
Code → Lint → Type Check → Unit Test → Web Build → E2E
→ Android Build → Real Device Test → Release APK
```

初期 USB/ADB 安装；后续签名 APK 与 GitHub Releases。妥善保存签名密钥，iOS 发布及签名后续设计。

## 19. Technical PoC · 技术验证

| PoC                     | 验证范围                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------- |
| 01 Android Deployment   | React + Capacitor 创建、编译 APK、真机安装、Live Reload、覆盖升级                       |
| 02 Map Rendering        | MapLibre GL JS、WebGL 支持、国内外地图加载、坐标对齐、许可与署名；关键决策门槛          |
| 03 Activity & Replay    | V1 GPX、文件选择、轨迹分段、哈希去重、压缩回放；H3 精度另在探索阶段验证                 |
| 04 Local Persistence    | V1 SQLite 插件、事务、重启升级、迁移及 Dexie 契约一致；Android/Web 备份恢复在 V1 后验证 |
| 05 Performance          | V1 单活动回放、地图交互、轨迹简化与 Worker；大量历史网格在探索阶段验证                  |
| 06 External Integration | V1 后验证 Garmin 接口、历史轨迹与分段、Strava 授权及数据保留限制                        |

外部 API 验证失败不阻塞 V1.0。React + Capacitor 的关键风险是 Android WebView 地图渲染性能，必须通过真机 PoC 再锁定。

## 20. Open Source Engineering · 开源工程

GitHub 初期私人仓库，V1.0 稳定后考虑公开。代码许可证候选 Apache-2.0 或 MIT，公开前确定；地图、素材及依赖分别遵守许可证。

公开仓库提供 README、CONTRIBUTING、LICENSE、CODE_OF_CONDUCT、AGENTS.md、Issue/PR 模板、ADR、构建测试说明、合成或脱敏 fixtures。

AGENTS.md 明确模块边界、依赖方向、存储原则、测试、TypeScript 规范、隐私安全、迭代范围；不提前实现未来版本，重大架构变更记录 ADR，未经授权内容不进入公开仓库。

## 21. Deferred Decisions · 暂缓决策

地图瓦片供应商、H3 最终精度、SQLite 插件、Garmin/Strava 同步、道路匹配算法、逆地理编码服务、详细数据库 Schema、云同步协议、服务端框架、游戏数值、AI 模型、iOS 发布及最终许可证。对应 PoC 或详细设计阶段再确定。

## 22. Definition of Technical Success

V1：Android 真机独立运行；无自建服务器；GPX 稳定导入、原文件与活动持久化、地图动画回放正确；重启及正常升级不丢活动；核心跨平台复用。

长期：网格与探索统计正确；备份恢复与迁移完整；游戏功能可增量建设；不限制未来开源与多端扩展。

**Android First · Cross-platform by Design · Local First · Modular Architecture · Content Pack Driven · Open Source Ready · Incremental Delivery**

## Appendix · 后续文档及开发顺序

- `superpowers/specs/2026-12-07-v1-replay-design.md`：当前 V1 详细功能及验收草案；审批状态以该文件为准。
- `ARCHITECTURE.md`：模块接口和架构。
- `DATA_MODEL.md`：领域模型和数据库。
- `DESIGN_SYSTEM.md`：UI 及交互。
- `GAME_DESIGN.md`：游戏机制、概率及世界观。
- `ROADMAP.md`：版本和任务管理。
- `AGENTS.md`（仓库根目录，已建立）：分支规范、文档同步规则与项目上下文。

先审阅 V1 回放设计 → 形成执行计划 → 可运行 Web/Android 基础 → 地图/文件/存储 Technical PoC → 完成 GPX 回放与真机验收。初始化不等待所有长期文档齐备，也不跳过关键 PoC。首个产品里程碑：在自己的 Android 手机上导入、保存并回放一条跑步轨迹。
