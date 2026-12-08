# Orca 和 DeepSeek 任务执行流程

更新时间：2026-12-08。适用 RunMon。Task 1 已实际验证「主控分发 → DeepSeek 实现 → 主控 review → DeepSeek 修正 → 本地整合 → 整合检查」完整闭环。后续任务沿用此流程，不需要重新设计协作方式。

用户随后确认：已授权任务默认由 DeepSeek 提交 PR，主控 review 最新提交；任务验证、必需 CI、冲突检查及仓库规则均满足后，由主控 Squash merge 到 `main`，无需逐次确认。Task 1 已完成这条远端闭环：原 worker 创建 PR #2，主控核对最新 head 和成功的 GitHub CI 后合并，merge commit 为 `73ecf37459c4754c2cd48ea65d39fe16c7acdcc5`。本地试运行证据保留为历史，不再作为跳过 PR 的例外。

## 你怎样启动下一个任务

在主控 session 直接说：

> 按项目 Orca 流程执行 Task N，由 DeepSeek 实现并提交 PR，你负责 review，满足验收和 CI 后 Squash merge 到 main；先不要开始下一任务。

若设计还有未定项，可以先说「先审阅 Task N 的设计和前置条件，暂不派发」。若一次授权多个任务，明确范围，主控按依赖和验收结果推进，不逐个重复询问已授权步骤。

新开主控 session 时，可以说：

> 先读取 AGENTS.md、docs/ORCA_WORKFLOW.md、V1 执行计划和最新执行记录，再按 Orca 流程继续 Task N。DeepSeek 实现，你负责主控和 review。

Task 1 已验收并合并。用户已授权 Task 2，并明确「先生成 APK，暂时无真机，真机验收保持待完成」；地图需要中国大陆和海外。Task 2 工程实现、工具链、降级/错误行为与 CI debug APK 证据见 [Android/map PoC](poc/android-map.md) 和 [Task 2 report](execution/task-2-report.md)；任务进度与真机/地区待验收项见 [执行记录](execution/task-2-android-map.md)，工具链更新见 [记录](poc/toolchain.md)。工程合并不等于真机验收或 MapLibre 选型通过。

随后用户授权将剩余 Tasks 3–7 下发不同 worker 并继续执行。主控按 [并行编排记录](execution/v1-parallel-plan.md) 推进：首波 Task 2、3、5A，其他阶段等待前置 PR review/merge；上限三个实现任务并行。完整手机 PoC 和 MapLibre/存储选型验收仍待补证据。

并行任务必须使用独立 Orca child worktree/新分支，并有精确接口与文件归属。每个下游任务登记 deps 和主控 review/merge gate；worker_done 仅表示 worker 交付报告，不直接放行下游。主控确认前置 PR 已合并、验收通过后，更新任务单到实际接口并提交包含全部前置 merge 的基线，再自行 resolve gate、派发。共享 manifest/lockfile/文档冲突由 PR worker 合并最新 main 后解决，主控串行合并。成功下发后结束当前 turn，等 Orca 消息唤醒；不轮询 worker。

## 主控怎样执行

1. **确认范围与基线。** 读取 `AGENTS.md`、相关设计/计划、最新执行与 review 记录，检查 Git 状态。识别需要的前置任务和环境；有实质产品取舍才向你确认。为本次改动创建新分支，保留现有未提交内容。
2. **准备可交接任务单。** 写明目标、文件范围、接口、禁止扩展的功能、验收命令、文档同步要求和报告位置。提交设计、任务单及必要状态记录，使子 worktree 能继承。起点必须包含上一个已验收任务的代码。
3. **建立 Orca 任务。** 同一目标可使用已绑定的 Run；新目标建立新 Run。通过 `task-create` 注册任务，通过 `worker-start` 启动 `dsh`，由 Orca 创建新分支与子 worktree，显式指定正确的基准分支。记录 Run、Task、Dispatch、worker 工作区及起始 SHA。
4. **DeepSeek 执行并提交 PR。** Worker 自行实现、测试、同步相关文档、提交代码，推送任务分支并创建指向 `main` 的 PR，报告 URL、head SHA 和验证证据。主控处理它的问题，保持执行范围。派发后结束当前回合，等待 Orca 的回传唤醒；不持续轮询，也不另外启动重复 worker。
5. **主控 review。** 核对 PR 的目标分支、当前 head SHA、完整 diff、需求、代码、验证证据、文档和范围。不要仅看最后一个提交，也不要把 `worker_done` 当作验收通过。确认 PR 没有夹带未审阅的前置改动。
6. **原 worker 修正。** 把具体问题发回原 Dispatch；Orca 可为已完成 worker 创建 follow-up Task/Dispatch，并复用原 session/worktree。记录新的 ID。Worker 修正、验证并推送后，主控检查新增 diff 和当前完整结果；新 head 必须重新建立 review 和检查证据。
7. **主控合并并交付。** 最新 head 通过 review、任务规定的验证和仓库必需 CI 全部通过、无冲突且满足分支/审批规则后，由主控 Squash merge 到 `main`，不再逐次询问。把合并动作绑定到已审阅的 head SHA，防止检查后提交又改变。合并后核验远端 PR 状态和 merge commit，更新文档记录并同步后续任务基线。发布、部署、未授权的后续任务仍单独授权。

## PR 合并门槛

- 范围仅限已授权任务；有未落到 `main` 的本地前置工作时，先明确其单独的基线 PR 或在 PR 中清楚列出并完整审阅，不直接沿用过时的远端基线。
- Review、CI 与任务验证证据对应当前 PR head。修正后的新提交会使此前结论需要复查；没有运行结果不能当作通过。
- 保留所有必需的测试和真机验收条件；仅 Web CI 通过不能替代某任务要求的 Android 验证。
- 遵守 required reviews、branch protection 和 merge queue。主控的本地 review 不能冒充 GitHub 要求的另一位审批人；同一 GitHub 账号不能给自己的 PR 提供独立审批。遇到规则阻塞时记录原因，不使用管理员绕过。
- 命令行合并时使用与本机 CLI 匹配的 head 校验参数，例如 `gh pr merge <PR> --squash --match-head-commit <已审阅SHA>`；仓库若要求 merge queue，遵守其流程，排队或启用自动合并不等于已实际合并。
- Review/执行记录保存 PR URL、base/head SHA、检查结果、审阅结论、最终 merge commit；只有观察到合并完成才标记交付。分支和 worktree 的删除不属于默认合并动作。
- 本地整合、worker 报告完成、PR 已创建或进入合并队列，都只是中间状态。需要 PR 交付的任务，只有核验远端 `MERGED` 和 merge commit 后才向用户报告完成；若未合并，明确报告尚未完成的门槛。

Task 1 采用「一个实现 worker + 主控 review」；不需要额外 reviewer worker。后续只有互不冲突的任务才考虑并行，并分别使用 worktree、明确共同接口和整合顺序。

## 每个任务留下哪些文件

| 文件                                       | 负责人                                | 内容                                                |
| ------------------------------------------ | ------------------------------------- | --------------------------------------------------- |
| `AGENTS.md`                                | 主控维护规则，worker 同步相关项目现状 | 分支、文档一致性、角色与执行约束                    |
| `docs/superpowers/specs/…`                 | 主控                                  | 设计、范围、审批状态                                |
| `docs/superpowers/plans/…`                 | 主控；worker 更新获派任务进度         | 执行顺序、接口、验收步骤                            |
| `docs/tasks/task-N-<topic>.md`             | 主控                                  | 自包含任务单，提交后再派发                          |
| `docs/execution/task-N-<topic>.md`         | 主控                                  | Run/Task/Dispatch、基线、进展、阻塞、PR/合并结果    |
| `docs/execution/task-N-report.md`          | DeepSeek                              | 实现、测试与结果、提交、限制                        |
| `docs/reviews/YYYY-MM-DD-task-N-review.md` | 主控                                  | PR head/diff review、返工问题、复查、验收及合并结论 |

文件名沿用已有命名即可；不要为了匹配示例重命名 Task 1 历史记录。任何步骤改变行为、范围或架构时，同步受影响的 README、PRD、技术决策、设计和计划。

## 启动和恢复时的检查

- **基准分支：** Task 1 已通过 PR #2 合到远端 `main`。先 fetch 并核对远端 head，后续任务从包含 `73ecf37459c4754c2cd48ea65d39fe16c7acdcc5` 及最新文档记录的基线开始。合并前本地集成分支的历史仍保留，但不要再把旧的 `58e2c2d` 当作最新 `main`。
- **DeepSeek 路由：** 本次成功使用 `dsh` 的账号模型 `DeepSeek-V4.1-Flash`，High effort。发现模型列表不等于认证成功；确认 worker 实际选中了可用账号/凭证对应的 provider。Task 1 的旧 session 固定在 `deepseek-official` API-key 路由，改选已登录账号模型后才恢复。不要把 API Key 放进聊天、任务单、仓库或日志。
- **运行状态：** 用 `worker-show`、`worker-read` 检查原 Dispatch。没有输出或超时不能证明进程已退出；不要盲目重试、取消或创建替代 worker。原因未改变时不要重复相同启动。
- **主控记账：** 验收状态写入版本化执行/review 记录。`task-update --note` 仅供 active worker 使用，主控不能用它给已完成任务补验收注释。Orca 的任务完成状态和项目 review 验收状态分别记录。
- **验证：** Worker 报告需给命令、结果和限制。主控针对证据缺口做补充检查，并在整合后的代码上运行最终质量门槛。Web 检查不能代替 Android 真机或 GitHub CI；未运行就标为未验证。
- **工具版本：** 每次派发前读取当前 Orca 随包指南 `orca skills get orchestration`；参数随版本变化，按本机 schema 核对，不把旧聊天命令当作永久接口。

## Task 1 的实测依据

- [执行与整合记录](execution/task-1-pilot.md)：完整 ID、分支/提交、认证路由恢复、检查证据和整合结果。
- [任务单](tasks/task-01-web-foundation.md)：实际交给 DeepSeek 的范围和验收要求。
- [DeepSeek 报告](execution/task-1-report.md)：实现、先失败后通过的测试证据、干净源码安装和浏览器观察。
- [主控 review](reviews/2026-12-08-task-1-review.md)：发现的问题、原 worker 修正及最终接受。

Task 1 已验证本地协作闭环、Web 基础和远端 PR/CI/主控合并流程；以执行记录保存的实际状态和证据为准。后续 Android、地图、存储、回放任务仍未验证，不能把规则确认视为功能或平台验证。

参考：[Orca orchestration 文档](https://orca.dev/docs/cli/orchestration)。运行时以本机随包指南及命令回执为准。
