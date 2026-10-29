# 企业 HR 人才盘点工具架构设计

- 版本：v0.1
- 状态：个人项目实现架构基线
- 更新时间：2026-09-23
- 关联文档：`docs/PRD.md`、`docs/TECH_STACK.md`

## 1. 文档定位

本文件回答“如何组织代码、数据和模块来实现 PRD”，是个人开发时的工程设计文档。

三份文档分工如下：

| 文档 | 核心问题 | 主要读者 |
|---|---|---|
| `PRD.md` | 做什么、为谁做、有哪些业务规则和验收标准 | 产品、业务、开发 |
| `TECH_STACK.md` | 用哪些技术和约束实现 | 开发者、维护者 |
| `ARCHITECTURE.md` | 代码如何分层、模块如何协作、数据如何流转 | 实现者、未来接手者 |

三者会有少量必要重叠，例如项目边界、IndexedDB、加密和测试；重叠用于保持上下文一致。原则上不在本文件重新解释完整业务需求，也不在 PRD 中放置具体代码目录和实现细节。

## 2. 个人项目架构原则

1. **先做领域模型，再做页面**：评分、校准、合并和报告逻辑必须可脱离 React 测试。
2. **本地优先**：所有核心操作先写入 IndexedDB，再更新界面。
3. **原始值不可丢失**：评估人回收结果、HR 当前值和 HR 发展计划分层保存。
4. **文件是边界**：评估客户端、回收包、完整备份和 HTML 报告使用明确的格式标识。
5. **可演进**：未来可以替换 IndexedDB 为服务端 API，不改变领域层接口。
6. **个人可维护**：优先选择简单、显式、可搜索的代码结构，避免过早引入复杂框架。

## 3. 推荐项目目录

```text
.
├── docs/
│   ├── PRD.md
│   ├── TECH_STACK.md
│   └── ARCHITECTURE.md
├── public/
│   ├── icons/
│   └── templates/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.tsx
│   │   ├── providers.tsx
│   │   └── app-config.ts
│   ├── components/
│   │   ├── ui/
│   │   ├── layout/
│   │   ├── feedback/
│   │   └── data-display/
│   ├── features/
│   │   ├── owner/
│   │   │   ├── dashboard/
│   │   │   ├── setup/
│   │   │   ├── master-data/
│   │   │   ├── evaluation-progress/
│   │   │   ├── nine-box/
│   │   │   ├── succession/
│   │   │   ├── calibration/
│   │   │   ├── insights/
│   │   │   ├── development-plans/
│   │   │   ├── batches/
│   │   │   └── logs/
│   │   └── evaluator/
│   │       ├── login/
│   │       ├── evaluations/
│   │       └── team-summary/
│   ├── domain/
│   │   ├── project/
│   │   ├── people/
│   │   ├── evaluation/
│   │   ├── performance/
│   │   ├── scoring/
│   │   ├── calibration/
│   │   ├── succession/
│   │   ├── idp/
│   │   ├── progress/
│   │   ├── merge/
│   │   ├── audit/
│   │   └── reports/
│   ├── storage/
│   │   ├── db.ts
│   │   ├── repositories/
│   │   ├── migrations/
│   │   └── persistence.ts
│   ├── crypto/
│   │   ├── key-derivation.ts
│   │   ├── encryption.ts
│   │   ├── integrity.ts
│   │   └── session-keys.ts
│   ├── file-format/
│   │   ├── csv/
│   │   ├── return-package/
│   │   ├── backup-package/
│   │   └── evaluator-bundle/
│   ├── reports/
│   │   ├── templates/
│   │   ├── render-html.ts
│   │   └── export-csv.ts
│   ├── state/
│   │   ├── owner-store.ts
│   │   ├── evaluator-store.ts
│   │   └── selectors.ts
│   ├── styles/
│   └── main.tsx
├── tests/
│   ├── unit/
│   ├── component/
│   ├── integration/
│   ├── e2e/
│   └── fixtures/
├── package.json
├── vite.config.ts
├── tsconfig.json
├── eslint.config.js
├── prettier.config.js
├── README.md
└── LICENSE
```

### 目录职责

- `features/`：面向用户操作的页面和局部交互；不直接操作 IndexedDB。
- `domain/`：纯业务规则、类型和用例；不依赖 React。
- `storage/`：IndexedDB 连接、仓库和迁移。
- `crypto/`：密码、密钥和加解密；不混入业务判断。
- `file-format/`：文件编码、解码、校验和版本兼容。
- `reports/`：把当前领域数据渲染为 HTML 或 CSV。
- `state/`：页面会话状态和缓存；持久化仍由 `storage/` 负责。
- `components/`：可复用视觉组件，不包含项目业务规则。

## 4. 核心模块划分

### 4.1 项目与模式模块

职责：创建项目、打开项目、项目密码会话、主理人/评估人模式切换、应用版本检查。

主要用例：

- `createProject`
- `openOwnerProject`
- `openEvaluatorBundle`
- `lockSession`
- `restoreFromBackup`

### 4.2 基础数据模块

职责：管理评估人、员工、关键岗位、分配关系和 CSV 模板导入。

约束：员工使用 `employeeId` 稳定关联；姓名、部门和岗位是可变展示字段。

### 4.3 评估与评分模块

职责：保存评估草稿、完成状态、潜力得分、风险参考、跨区意愿和发展建议。

评分模块只接收配置和答案，返回可解释的结果，不直接决定 UI 文案。

### 4.4 进度模块

职责：统计项目、评估人和员工层级进度。

输入是评估状态，输出是看板所需的总数、已回收、待评估、百分比和状态。

### 4.5 校准模块

职责：维护 `raw` 原始值、`current` 当前值、修改标记、重置和来源信息。

任何校准动作必须通过统一用例执行，不能由九宫格页面或继任页面直接修改数据库字段。

### 4.6 继任模块

职责：管理关键岗位、候选人、准备度、候选人排序和 HR 增删改。

### 4.7 IDP 模块

职责：分离评估人回收字段和 HR 发展计划字段，并提供统一读取视图供校准会议和报告使用。

### 4.8 合并模块

职责：解密回收包、校验项目和评估人身份、计算差异、生成预览、按主理人选择写入。

### 4.9 报告与批次模块

职责：导出校准后 HTML、CSV、完整备份和历史只读批次快照。

### 4.10 审计模块

职责：集中生成追加式操作日志。日志调用应由领域用例触发，而不是由每个按钮自行拼接。

## 5. 核心数据模型

以下 TypeScript 类型是设计基线，实际实现可以拆分到各领域文件。

```ts
type Id = string;
type ISODate = string;
type Role = 'owner' | 'evaluator';
type ReviewStatus = 'not_started' | 'in_progress' | 'completed' | 'returned' | 're_exported';
type Readiness = 'ready_now' | 'one_to_three_years' | 'three_plus_years';
type RiskLevel = 'low' | 'medium' | 'high' | 'unknown';

type Person = {
  employeeId: Id;
  name: string;
  department: string;
  position: string;
  updatedAt: ISODate;
};

type Evaluator = {
  evaluatorId: Id;
  name: string;
  department: string;
  passwordCredential: PasswordCredential;
};

type Assignment = {
  assignmentId: Id;
  projectId: Id;
  evaluatorId: Id;
  employeeId: Id;
};

type EvaluationRecord = {
  projectId: Id;
  employeeId: Id;
  evaluatorId: Id;
  status: ReviewStatus;
  raw: RawEvaluation;
  current: CurrentCalibration;
  lastSavedAt?: ISODate;
  lastExportedAt?: ISODate;
  version: number;
};

type RawEvaluation = {
  performance: PerformanceResult;
  potential: PotentialResult;
  turnoverRisk: RiskResult;
  mobility: MobilityResult;
  successionRecommendations: SuccessionRecommendation[];
  strengths?: string;
  developmentNeeds?: string;
  evaluatorAdvice?: string;
};

type CurrentCalibration = {
  nineBox?: NineBoxPosition;
  turnoverRisk?: RiskResult;
  mobility?: MobilityResult;
  successionRecommendations?: SuccessionRecommendation[];
  idpCalibration?: IdpCalibration;
  changeMarkers: ChangeMarker[];
};

type DevelopmentPlan = {
  employeeId: Id;
  sourceSummary: RawIdpSummary;
  hrPlan: {
    goals?: string;
    actions?: string;
    mentor?: string;
    successMeasures?: string;
    notes?: string;
  };
  updatedAt?: ISODate;
};
```

### 数据层级关系

```text
Project
├── Evaluators
├── Employees
├── Assignments
├── PerformanceMapping
├── PotentialModel
├── RiskModel
├── Evaluations
│   ├── raw
│   └── current
├── SuccessionPlans
├── DevelopmentPlans
├── AuditLogs
└── BatchSnapshots
```

### 关键身份规则

- `projectId` 区分不同盘点项目。
- `employeeId` 是员工稳定主键。
- `evaluatorId` 是评估人稳定主键。
- `assignmentId` 表示某项目内的评估关系。
- 不使用姓名作为合并主键。
- 组织、岗位和部门变更写入当前人员信息；历史快照保存当时展示值。

## 6. 状态与数据流

### 6.1 评估数据流

```text
CSV 导入
  → 基础数据校验
  → Assignment 分配
  → 评估人本地草稿
  → 原始评估结果 raw
  → 加密回收包
  → 主理人预览差异
  → 合并到项目
  → current 初始值
```

### 6.2 校准数据流

```text
current 初始值
  → 九宫格/继任/校准会议用例
  → 写入 current 新值
  → 创建 ChangeMarker
  → 写入 AuditLog
  → 更新仪表盘、IDP 汇总和报告
```

### 6.3 批次数据流

```text
当前项目状态
  → 完整性检查
  → 深拷贝并生成 snapshot
  → 渲染独立 HTML
  → 写入 batches
```

快照不应保存对当前 IndexedDB 记录的引用，避免后续修改污染历史数据。

## 7. 页面与用例映射

| 页面 | 主要用例 | 读取数据 | 写入数据 |
|---|---|---|---|
| 配置向导 | 保存配置 | Project | Project、AuditLog |
| 数据导入 | 导入并校验 | 模板定义 | People、Assignments、AuditLog |
| 人才评估看板 | 计算进度 | Assignments、Evaluations | 无 |
| 九宫格 | 读取和校准位置 | Evaluations、People | Evaluations、AuditLog |
| 继任计划 | 管理候选人 | Succession、People | Succession、AuditLog |
| 校准会议 | 五类统一校准 | Evaluations、Succession、IDP | 多领域记录、AuditLog |
| 人才仪表盘 | 生成聚合数据 | 全部当前值 | 无 |
| 发展计划 | 编辑 HR 字段 | DevelopmentPlans | DevelopmentPlans、AuditLog |
| 批次记录 | 生成和查看快照 | 当前项目 | Batches、AuditLog |
| 评估人页面 | 保存评估 | Assignments、模型配置 | 本地草稿、回收文件 |

## 8. 存储设计

建议使用 Dexie 封装 IndexedDB。Repository 只提供领域需要的操作，不让组件直接调用 `db.table()`。

示例接口：

```ts
interface EvaluationRepository {
  findByEmployee(projectId: Id, employeeId: Id): Promise<EvaluationRecord | undefined>;
  saveDraft(record: EvaluationRecord): Promise<void>;
  applyCalibration(command: CalibrationCommand): Promise<void>;
  listByEvaluator(projectId: Id, evaluatorId: Id): Promise<EvaluationRecord[]>;
}
```

所有跨表写入使用事务，例如“校准当前值 + 变更标记 + 日志”必须成功或一起失败。

数据库迁移通过递增版本号实现；禁止直接删除已有字段，优先新增字段并提供迁移函数。

## 9. 文件边界与适配器

文件格式层应提供稳定接口：

```ts
interface ReturnPackageCodec {
  encode(input: ReturnPackageInput, password: string): Promise<Uint8Array>;
  decode(file: Uint8Array, password: string): Promise<ReturnPackagePayload>;
}

interface BackupCodec {
  encode(snapshot: ProjectExport, password: string): Promise<Uint8Array>;
  decode(file: Uint8Array, password: string): Promise<ProjectExport>;
}
```

UI 只处理“选择文件、显示结果、确认导入”；解析、解密、格式版本和校验放在适配器内。

## 10. 代码规范

### TypeScript

- 开启 `strict`。
- 禁止业务代码使用 `any`；外部输入先用 `unknown`，再经 schema 校验。
- ID、状态和枚举使用联合类型，不使用散落字符串。
- 日期统一使用 ISO 8601 字符串。
- 导出类型和公共函数写短注释，解释业务含义而非语法。
- 函数优先保持单一职责；复杂计算拆成纯函数。

### React

- 页面组件负责布局和事件编排，业务计算放到 `domain/`。
- 自定义 Hook 负责读取状态和调用用例，不直接实现评分算法。
- 表单字段使用统一 schema 校验。
- 列表必须使用稳定的 `employeeId` 或业务 ID 作为 key。
- 组件名称使用 PascalCase，Hook 使用 `useXxx`。

### 命名

- 文件：kebab-case，例如 `merge-preview.tsx`。
- 类型：PascalCase。
- 函数和变量：camelCase。
- 常量：UPPER_SNAKE_CASE，仅用于真正的常量。
- 领域动作使用动词，例如 `applyCalibration`、`importReturnPackage`。

### 提交与分支

个人项目也建议按功能提交：

```text
feat: add evaluator progress dashboard
fix: preserve raw evaluation during calibration
refactor: extract return package codec
chore: update dependencies
```

一次提交尽量只解决一个可描述的问题，避免把格式化、业务修改和依赖升级混在一起。

## 11. 错误处理规范

将错误分为三类：

1. 用户可修复：CSV 字段缺失、密码错误、重复导入。
2. 系统可恢复：IndexedDB 暂时失败、浏览器存储异常。
3. 不可继续：文件损坏、项目格式不兼容、数据解密失败。

领域层返回结构化错误，例如：

```ts
type AppError = {
  code: string;
  message: string;
  details?: Record<string, unknown>;
  recoverable: boolean;
};
```

界面显示面向用户的中文提示；开发调试信息写入控制台或测试报告，不把堆栈直接展示给用户。

## 12. 开发顺序

建议个人项目按以下垂直切片推进：

1. 初始化 Vite、TypeScript、React、Tailwind、测试和 ESLint。
2. 建立领域类型、IndexedDB、迁移和项目密码会话。
3. 完成三类 CSV 模板、校验和基础数据导入。
4. 完成评估人端：登录、草稿、团队汇总和回收包。
5. 完成主理人进度看板和回收包合并预览。
6. 完成潜力评分、绩效映射和九宫格。
7. 完成继任计划和校准会议。
8. 完成 IDP、仪表盘、日志和高亮状态。
9. 完成 HTML 报告、批次快照和完整备份。
10. 做 100–1000 人数据、错误文件和真实双击场景验证。

## 13. 个人项目的取舍建议

- 第一阶段不做通用表单设计器，先用配置驱动的题库模型。
- 第一阶段不做复杂权限系统，只实现 owner/evaluator 两种模式。
- 第一阶段不做全局事件总线，使用明确的领域用例和状态刷新。
- 第一阶段不做服务端抽象层，先保证 Repository 接口足够清晰。
- 只有在出现真实性能问题时再引入虚拟列表或更复杂缓存。
- 加密、备份、恢复和日志应早于视觉优化完成。

评估人端草稿以“同一设备、同一浏览器完成一次盘点”为首版假设，不为跨设备迁移设计额外文件格式或合并逻辑。界面应在首次进入和填写页面提示该限制，并在完成页面提供正式回收文件导出。

后续版本的项目管理能力作为独立领域模块加入：`domain/project-registry`、`features/owner/project-management` 和 `storage/project-registry-repository`。它负责项目元数据、创建、打开、切换、备份导入和删除；具体项目业务数据仍由各业务领域模块负责。

## 14. 架构验收标准

- React 组件不直接读写 IndexedDB。
- 评分、绩效映射、进度、冲突合并可在无浏览器环境下单元测试。
- 原始值、当前值、发展计划和快照在类型上可区分。
- 回收包与完整备份有不同格式标识，不能互相误导入。
- 九宫格、继任和校准会议共用同一校准用例。
- 任一重要修改能同时产生数据变更、修改标记和操作日志。
- 批次快照与当前项目解耦，后续编辑不会改变历史报告。

## 15. 与其他文档的维护规则

当业务规则变化时，先修改 `PRD.md`；当选型或运行约束变化时，修改 `TECH_STACK.md`；当代码目录、模块边界或数据流变化时，修改本文件。

如果同一内容出现在多份文档中，应保留一句简短摘要，并以职责所属文档为事实来源：

- 业务行为以 PRD 为准。
- 技术选型以 TECH_STACK 为准。
- 实现结构以 ARCHITECTURE 为准。

## 配置向导与评分模型 v2（2026-09-24）

- ConfigurationWizard 负责三标签、首次弹层、受控草稿、可视化题库编辑与保存反馈；不直接访问数据库。
- domain/configuration 统一完成配置及分发校验；domain/default-questions 保存用户审核的通用默认题库；model 中集中进行三年绩效及维度评分，selectors 复用同一口径。
- App 在保存边界调用加密仓库并记录日志。draft 与项目持久化数据分离，配置未完成禁止分发。已分发项目只允许修改基本信息。
- 新模型采用可选版本字段隔离兼容；旧项目、旧评估文件及历史批次不自动重新计分。当前存储与加密容器版本不变。
- 新增字段及产品默认值以 PRD 的 v2 修订为准；技术实现约束以 TECH_STACK 修订为准。

## 交互和人员字段修订（2026-09-25）

- 首次向导显示状态由 `Project.firstWizardShown` 控制并在首次进入时持久化。
- `ConfigurationWizard` 使用维度框、紧凑题目输入和动态统计；新版评分不读取权重和反向字段。
- CSV 层通过 `templatesFor` 生成动态列，并在两类人员导入之间校验数量关系。

## 2026-09-25 修订

- `ConfigurationWizard` 仅依据 `Project.firstWizardShown` 决定首次弹层；保存、稍后配置和完成配置会将状态写回项目。
- 人员 CSV 动态职级列统一由 `Project.levelColumn` 提供。
- 配置向导将分数线集中渲染在评分规则区，维度、题目和意愿题使用同一行删除控件。

## 基础信息管理结构修订（2026-09-25）

- domain/master-data 集中处理实体校验、按编号合并、关联删除、模板列定义和绩效结果；无跨项目可变缓存。
- features/MasterData 为三个管理页和导入导出页共用组件，负责搜索、表单、转交及二次确认、CSV 预览。所有写入通过 App 的 persist 完成加密保存和一次操作日志。
- file-format/files 负责 CSV 解析与动态字段规范化，复用领域校验；编号为唯一身份，评估人姓名按关联读取。
- 本次覆盖旧文档中“整表替换”“导入人数目标校验”的规则；最终以 PRD 本次修订为准。

## 评估人工作区结构修订（2026-09-26，已确认）

- features/EvaluatorWorkspace 承担独立评估会话、统一异步保存边界、身份切换、响应式双栏、个人导出和团队汇总；App 仅承担登录和入口切换。保存返回最新数据，后续操作使用返回值，避免闭包旧草稿覆盖。
- features/AssessmentForm 为受控题本组件，包含潜力/风险/意愿矩阵、条件说明、发展信息和多岗位准备度，不直接持久化。
- domain/scoring 提供纯函数 questionResult；model 与 evaluation 均依赖此模块，避免评分和完成状态之间形成运行时循环依赖。
- domain/evaluation 管理 savedAssessment 内容比较和完成时间、teamRows 共享导出视图；评分均分与等级统一复用 questionResult，保留旧模型规则。Assessment.completedAt 为可选字段，不重写历史快照。
- file-format/files 为登录目录增加可选展示元数据，密码和业务资料仍通过原有加密载荷传递；storage/vault-store 保持按项目、批次和评估人隔离。
- 宽窄布局仅通过 CSS 改变排列，不复制操作区或题本状态；未选人和保存中禁用操作。评估人切换失败时保留会话，成功后卸载工作区清理内存状态。

## 主理人校准结构修订（2026-09-27，已确认）

- domain/calibration 集中维护九格映射、修改标记兼容、继任覆盖、重置/确认、回收合并和意愿题目映射；domain/selectors 统一 IDP 第9/7/8格加继任人员范围。
- features/Calibration 提供 NineBox、Succession、Development、RiskList、MobilityList、MobilityDistribution，独立页面和校准会议复用同一组件；App 负责加密保存边界与回收调用，不再内嵌重复校准 UI。
- Project.calibration 仅为待确认显示状态；successionOverrides 保存 HR 继任决定，包括空数组表示明确清空。recommendations 选择器统一优先级：覆盖、当前评估、原始评估；未回收人员不伪造 current。
- mobilityColumns 保存三个稳定题目 ID，不根据自定义文本猜测；缺少字段兼容内置及初代题库。
- 发展行动一次保存当前 assessment 发展字段和 plans；校准会议只读 raw，报告使用 current.assessment 回退 raw，原始记录及历史快照不变。
- 分发载荷剔除本次新增主理人元数据；备份保留它们，项目之间无共享可变状态。

## 发展计划 / IDP 修订（2026-10-13，已确认）

- 实际字段共八项：优势、待提升、发展建议、目标、行动、导师、成功标准、备注。状态实时派生：前三项与原始内容比较、后五项检查有效填写；无HR修改为待填写，有修改但内容未全为待完善，八项全非空为已填写，无需强制改写原文。
- 展开表单删除单独原始信息区，默认当前发展信息；优势绿色、待提升红色，其他标题带图标，后五项使用灰色示例，宽屏分组双列、窄屏单列。
- 导出仅当前IDP范围，先保存展开表单，使用成功返回的最新项目生成HTML；保存失败阻止下载。校准会议只读IDP不增加此管理功能。
- 独立发展报告采用30%个人信息及缩略九宫格、70%发展内容的16:9卡片；动态组织职级与绩效复用已有口径，全部文本转义。长文本可在屏幕卡片内滚动；打印每人一页，保留背景色。原始数据、综合报告和历史快照保持既有边界。
- domain/development提供内容、状态、人员范围与独立HTML报告；计划状态不持久化，旧项目自动兼容。构建与本地测试产物不进入Git，验收后才提交推送。

## 盘点批次记录修订（2026-10-27，已确认）

domain/batches提供defaultBatchName和createBatch，原子生成名称、时间、HTML及统计值；Project.batches的summary为可选兼容字段。App通过既有change加密保存边界写入，保存失败不更新列表；取消和空名称无写入。

## 校准后报告修订（2026-10-29，已确认）

reports/report负责六章数据和静态模板，report-layout负责样式与独立HTML内运行的分页逻辑；复用calibration、development、scoring与master-data选择器。不新增业务字段，不改回收协议。报告和快照仍共用report入口，分页只修改导出文件DOM。
### 人才分布与报告第七章

仪表盘通过 `dashboardGroups` 和 `dashboardInsights` 计算当前校准分布，`DashboardDistribution` 负责三种图表呈现和偏好保存。校准后报告将相同统计生成第七章表格并交由现有 16:9 分页器续页。
