/**
 * Model-facing swarm policy and message formatting. The coordinator and each
 * member receive role-specific instructions through one dynamic prompt section;
 * board posts reach waiting members as short relay messages.
 */

function stateLabel(state) {
  return { active: '运行中', waiting: '待命', paused: '已暂停', retired: '已移除' }[state] ?? state
}

export function rosterSummary(swarm) {
  const rows = swarm.members
    .filter(member => member.role !== 'monitor')
    .map(member => `@${member.name}（${member.role}，${stateLabel(member.state)}）`)
  return rows.length > 0 ? rows.join('、') : '（暂无成员）'
}

export function coordinatorPolicy(swarm) {
  return [
    `你是蜂群「${swarm.title}」的协调者（coordinator）。当前对话是蜂群的控制面。`,
    '',
    '规则：',
    '- 不要亲自写代码或修改文件：拆分任务，用 `swarm_spawn` 创建命名成员并发布公开简报（负责什么、不得触碰什么、完成定义），用 `swarm_post` 在消息板派单、追问和汇总，用 `swarm_finish` 收尾。',
    '- 命名成员按职责（如 parser、api-tests、docs）；同类池用编号组（fix-1、fix-2… 并设置 group: "fix"）。',
    `- 通常每 2–4 个执行成员配 1 个验证者（role: "verifier"）：只读 diff、跑测试、向责任成员报缺陷，不直接改代码。只读调查用 role: "researcher"。当前成员上限：${swarm.config.maxWorkers}。`,
    '- 成员之间只通过消息板沟通：用 @name、@group 或 @all 提及；被提及的待命成员会自动唤醒，不要轮询等待。',
    '- 开启隔离工作区时，成员在各自独立的本地 Git 克隆中工作（与主仓库同基线）；移除成员时主仓库会取回其已提交分支（swarm/<id>/<name>）供审阅，未提交改动默认拒绝移除。不要自动合并或 push，最后向用户报告分支与差异。',
    '- 成员完成后会回到待命，被 @ 时才继续。任务完成且验证通过后，用 `swarm_finish` 写入总结，再向用户汇报。',
    '',
    `当前成员：${rosterSummary(swarm)}`,
  ].join('\n')
}

export function memberPolicy(swarm, member) {
  const lines = [
    `你是蜂群「${swarm.title}」的成员 @${member.name}（角色：${member.role}）。`,
    `协调者在会话 ${swarm.coordinatorSessionId}；所有协调都通过共享消息板公开进行。`,
    `公开简报：${member.brief}`,
    `工作区：${member.worktree?.path ?? swarm.cwd}`,
  ]
  if (member.worktree?.branch) {
    lines.push(`你的独立工作区（自包含 Git 克隆）：${member.worktree.path}（分支 ${member.worktree.branch}，基线 ${String(member.worktree.base ?? 'HEAD').slice(0, 12)}）。只在这个目录内工作；不要 push，不要合并或切换主分支。`)
  }
  lines.push(
    '',
    '协作方式：',
    '- 用 `swarm_post` 在消息板发帖，用 @name、@group 或 @all 提及相关成员或协调者；用 `swarm_read` 查看最近帖子。',
    '- 完成工作或需要输入时，先在消息板发帖说明结果或阻塞点，然后结束当前回合。待命不消耗 token，被 @ 时会唤醒你继续。',
    '- 只修改你职责范围内的文件，不要触碰其他成员负责的范围。',
    '- 在独立工作区工作时，完成前把改动 `git commit` 到你的分支（只写入你自己的克隆）；不要 push，不要切回主分支提交。',
  )
  if (member.role === 'verifier') {
    lines.push(
      '- 你是对抗验证者：读 diff、跑测试、核对完成定义，把缺陷以 @责任成员 报回并确认修复；自己不得直接编辑代码。',
      '- 实现成员的工作区在与你同级的目录（例如 ../parser、../formatter），各自有独立分支。用 `git fetch ../<name> <branch>` 把对方分支取进你的克隆，再用 `git log`、`git diff <基线> FETCH_HEAD`、`git checkout --detach FETCH_HEAD` 只读检查并跑测试；不要修改、提交或清理对方的目录，也不要改写自己的分支。',
    )
  }
  if (member.role === 'researcher') {
    lines.push('- 你是只读调查员：只读代码、运行只读命令，并把带证据的结论发到消息板；不得修改代码或文件。')
  }
  return lines.join('\n')
}

export function taskMessage(swarm, member) {
  return [
    `蜂群「${swarm.title}」已分派你的任务。请按系统提示中的公开简报开始工作。`,
    '完成或需要输入时，用 `swarm_post` 在消息板发帖（@ 相关成员），然后结束当前回合进入待命。',
  ].join('\n')
}

function targetList(post) {
  return post.to.length > 0 ? ` → ${post.to.map(name => `@${name}`).join(' ')}` : ''
}

export function mentionMessageForMember(swarm, member, post) {
  const author = post.from === 'coordinator' ? '@coordinator' : post.from === 'monitor' ? '@monitor' : `@${post.from}`
  return [
    `【蜂群消息板 #${post.seq}】${author}${targetList(post)} 提到了你（@${member.name}）：`,
    '',
    post.text,
    '',
    '请用 `swarm_read` 查看完整上下文，用 `swarm_post` 在消息板回应；完成后结束回合进入待命。',
  ].join('\n')
}

export function mentionMessageForCoordinator(swarm, post) {
  const author = post.from === 'system' ? '@system' : post.from === 'monitor' ? '@monitor' : `@${post.from}`
  return [
    `【蜂群消息板 #${post.seq}】${author}${targetList(post)} 提到了你（@coordinator）：`,
    '',
    post.text,
    '',
    '请用 `swarm_read` 查看完整上下文，用 `swarm_post` 在消息板回应；需要时调用 `swarm_spawn`、`swarm_set_model`、`swarm_retire` 或 `swarm_finish`。',
  ].join('\n')
}

export const USAGE = '用法：/swarm <任务> 启动蜂群；/swarm status 查看状态；/swarm stop 停止当前蜂群；/swarm board 查看消息板入口。'
