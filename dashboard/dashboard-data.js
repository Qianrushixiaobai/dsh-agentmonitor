/* AgentMonitor · 示例数据（demo dashboard-data.js）
 *
 * 这份文件是随 npm 包发布的**静态示例数据**，让任何用户安装后立即可看到
 * 监控台面板的界面与数据结构。
 *
 * 如果要接入你自己的实时数据管线：让生产脚本输出同名 `dashboard-data.js`
 * （全局变量 `AM_DATA`），并把插件配置项 `dataDir` 指向该目录即可 —— 面板会
 * 每 3 秒重新拉取一次。数据字段契约见下方 `cards` / `events` / `project_nav`。
 */
window.AM_DATA = {
  gen_time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
  ev_n: 4,
  project_nav:
    '<div class="rail-title">工作区</div>' +
    '<nav>' +
    '<button class="project-item active" data-project="all"><span class="project-name">全部</span><span class="project-count">4</span></button>' +
    '<button class="project-item" data-project="deepseek-harness"><span class="project-name">DeepSeek Harness</span><span class="project-count">2</span><span class="project-state"><span class="project-dot dot-running"></span>运行中</span></button>' +
    '<button class="project-item" data-project="research"><span class="project-name">调研任务</span><span class="project-count">2</span><span class="project-state"><span class="project-dot dot-waiting"></span>等待派发</span></button>' +
    '</nav>',
  cards:
    '<article class="card" data-agent="deepseekharness" data-project="deepseek-harness">' +
      '<div class="head"><span class="agent-name">DeepSeek Harness</span><span class="status st-RUNNING">运行中</span></div>' +
      '<div class="task">收集依赖版本并生成兼容性报告</div>' +
      '<div class="activity">正在读取 package.json…</div>' +
    '</article>' +
    '<article class="card" data-agent="reasonix" data-project="deepseek-harness">' +
      '<div class="head"><span class="agent-name">Reasonix</span><span class="status st-RUNNING">运行中</span></div>' +
      '<div class="task">执行回归测试套件</div>' +
      '<div class="activity">12/48 用例通过</div>' +
    '</article>' +
    '<article class="card" data-agent="hermes" data-project="research">' +
      '<div class="head"><span class="agent-name">Hermes</span><span class="status st-QUEUED">待命</span></div>' +
      '<div class="task">等待任务派发…</div>' +
      '<div class="activity">会话空闲</div>' +
    '</article>' +
    '<article class="card" data-agent="codex" data-project="research">' +
      '<div class="head"><span class="agent-name">Codex</span><span class="status st-WAITUSER">等待用户输入</span></div>' +
      '<div class="task">确认 API 密钥配置</div>' +
      '<div class="activity">等待确认</div>' +
    '</article>',
  events:
    '<div class="event"><span class="t">12:01:02</span><span class="su">DeepSeek Harness 启动新会话 · project=deepseek-harness</span></div>' +
    '<div class="event"><span class="t">12:01:40</span><span class="su">Reasonix 领取任务：「执行回归测试套件」</span></div>' +
    '<div class="event is-anomaly"><span class="t">12:02:15</span><span class="su">Codex 等待用户输入已超时 · project=research</span></div>' +
    '<div class="event"><span class="t">12:03:00</span><span class="su">Hermes 进入空闲 · 等待派发</span></div>',
}
