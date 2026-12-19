import React from 'react'
import { counted } from './locale.js'
import {
  buildGraph, filterPosts, graphMaxSeq, groupMembers, lastPostOf, modelChoices,
  readLastSeen, splitMentions, writeLastSeen,
} from './store.js'

const h = React.createElement
const STATE_LABEL = { active: 'stateActive', waiting: 'stateWaiting', paused: 'statePaused', retired: 'stateRetired' }
const ROLE_LABEL = { coordinator: 'roleCoordinator', worker: 'roleWorker', verifier: 'roleVerifier', researcher: 'roleResearcher', monitor: 'roleMonitor' }
const KIND_LABEL = { brief: 'kindBrief', report: 'kindReport', verdict: 'kindVerdict', question: 'kindQuestion', done: 'kindDone', notice: 'kindNotice', message: 'kindMessage' }
const STATUS_LABEL = { active: 'statusActive', done: 'statusDone', stopped: 'statusStopped' }
const TABS = [['board', 'tabBoard'], ['members', 'tabMembers'], ['graph', 'tabGraph']]
const noopSubscribe = () => () => {}
const noSnapshot = () => null

export function SwarmIcon({ size = 16 }) {
  return h('svg', {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
  },
  h('circle', { cx: 12, cy: 5.4, r: 2.1 }),
  h('circle', { cx: 5.4, cy: 17, r: 2.1 }),
  h('circle', { cx: 18.6, cy: 17, r: 2.1 }),
  h('path', { d: 'M11 7.3 6.6 15 M13 7.3l4.4 7.7 M7.6 17h8.8' }))
}

function timeLabel(ts) {
  const date = new Date(ts)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function roleOf(swarm, name) {
  if (name === 'coordinator') return 'coordinator'
  if (name === 'monitor') return 'monitor'
  return swarm.members.find(member => member.name === name)?.role ?? 'worker'
}

function modelLabel(model) {
  return model && model.provider && model.model ? `${model.provider}/${model.model}` : ''
}

function MentionText({ text }) {
  return h('span', { className: 'ssw-text', dir: 'auto' }, splitMentions(text).map((part, index) => (
    part.mention
      ? h('span', { key: index, className: 'ssw-mention' }, part.text)
      : part.text
  )))
}

function PostCard({ post, swarm, t }) {
  if (post.from === 'system') {
    return h('div', { className: 'ssw-post-system', 'data-seq': post.seq },
      h('span', { className: 'ssw-post-system-text' }, h(MentionText, { text: post.text })),
      h('time', { className: 'ssw-time', dateTime: new Date(post.ts).toISOString() }, `#${post.seq} · ${timeLabel(post.ts)}`))
  }
  const role = roleOf(swarm, post.from)
  const kindLabel = t(KIND_LABEL[post.kind] ?? 'kindMessage')
  return h('article', {
    className: `ssw-post ssw-role-${role} ssw-kind-${post.kind}`,
    'data-seq': post.seq,
  },
  h('header', { className: 'ssw-post-head' },
    h('span', { className: 'ssw-avatar', 'aria-hidden': true }, post.from.slice(0, 1).toUpperCase()),
    h('b', { className: 'ssw-post-author' }, `@${post.from}`),
    h('span', { className: 'ssw-role-chip' }, t(ROLE_LABEL[role] ?? 'roleWorker')),
    post.kind !== 'message' ? h('span', { className: `ssw-kind-badge ssw-kind-badge-${post.kind}` }, kindLabel) : null,
    h('span', { className: 'ssw-spacer' }),
    post.to.length > 0 ? h('span', { className: 'ssw-post-to', title: post.to.map(name => `@${name}`).join(' ') }, `→ ${post.to.map(name => `@${name}`).join(' ')}`) : null,
    h('time', { className: 'ssw-time', dateTime: new Date(post.ts).toISOString() }, `#${post.seq} · ${timeLabel(post.ts)}`)),
  h('div', { className: 'ssw-post-body' }, h(MentionText, { text: post.text })))
}

function BoardFeed({ swarm, t, sessionId }) {
  const [filter, setFilter] = React.useState('all')
  const [follow, setFollow] = React.useState(true)
  const latestSeq = swarm.posts.length > 0 ? swarm.posts[swarm.posts.length - 1].seq : 0
  const [baseline] = React.useState(() => {
    const saved = readLastSeen(sessionId)
    return saved > 0 ? saved : latestSeq
  })
  const listRef = React.useRef(null)
  const posts = React.useMemo(() => filterPosts(swarm.posts, filter), [swarm.posts, filter])

  React.useEffect(() => {
    if (latestSeq > 0) writeLastSeen(sessionId, latestSeq)
  }, [sessionId, latestSeq])

  React.useEffect(() => {
    if (!follow) return
    const element = listRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [follow, posts.length, latestSeq])

  const names = ['coordinator', ...swarm.members.filter(member => member.role !== 'monitor').map(member => member.name)]
  const dividerIndex = posts.findIndex(post => post.seq > baseline)

  return h('div', { className: 'ssw-feed' },
    h('div', { className: 'ssw-feed-tools' },
      h('label', { className: 'ssw-field' },
        h('span', { className: 'ssw-sr' }, t('tabMembers')),
        h('select', { className: 'ssw-select', value: filter, onChange: event => setFilter(event.target.value) },
          h('option', { value: 'all' }, t('filterAll')),
          names.map(name => h('option', { key: name, value: name }, `@${name}`)))),
      h('button', {
        type: 'button', className: 'ssw-toggle', 'aria-pressed': follow,
        onClick: () => setFollow(value => !value),
      },
      h('span', { className: `ssw-dot ${follow ? 'ssw-dot-on' : ''}`, 'aria-hidden': true }),
      t('follow'))),
    h('div', {
      className: 'ssw-post-list', ref: listRef, tabIndex: 0, role: 'log',
      'aria-label': t('tabBoard'), 'aria-live': 'polite', 'aria-relevant': 'additions',
    },
    posts.length === 0 ? h('p', { className: 'ssw-muted' }, t(swarm.posts.length > 0 ? 'noFilteredPosts' : 'noPosts')) : null,
    posts.map((post, index) => h(React.Fragment, { key: post.seq },
      index === dividerIndex ? h('div', { className: 'ssw-new-divider', role: 'separator' }, h('span', null, t('newDivider'))) : null,
      h(PostCard, { post, swarm, t })))))
}

function MonitorRow({ t }) {
  return h('div', { className: 'ssw-member ssw-member-monitor ssw-role-monitor' },
    h('div', { className: 'ssw-member-head' },
      h('span', { className: 'ssw-state-dot ssw-state-waiting', 'aria-hidden': true }),
      h('b', { className: 'ssw-member-name' }, '@monitor'),
      h('span', { className: 'ssw-role-chip' }, t('roleMonitor'))),
    h('p', { className: 'ssw-member-note' }, t('monitorHint')))
}

function MemberCard({ member, swarm, t, viewer, actions, modelCatalog, canManage }) {
  const [dmOpen, setDmOpen] = React.useState(false)
  const [dmText, setDmText] = React.useState('')
  const [modelOpen, setModelOpen] = React.useState(false)
  const [retireOpen, setRetireOpen] = React.useState(false)
  const catalog = modelCatalog ?? null
  const catalogSnapshot = React.useSyncExternalStore(
    catalog?.store?.subscribe ?? noopSubscribe,
    catalog?.store?.getSnapshot ?? noSnapshot,
  )
  const retired = member.state === 'retired'
  const latest = member.lastPostSeq !== null && member.lastPostSeq !== undefined
    ? swarm.posts.find(post => post.seq === member.lastPostSeq) ?? null
    : lastPostOf(swarm, member.name)
  const busyKey = actions.pending
  const dmBusy = busyKey === `dm:${member.name}`
  const modelBusy = busyKey === `model:${member.name}`
  const retireBusy = busyKey === `retire:${member.name}`
  const anyBusy = busyKey !== null

  const choices = catalog && catalogSnapshot ? modelChoices(catalogSnapshot) : []
  const modelStatus = catalogSnapshot?.status
  let modelBody = null
  if (!catalog) modelBody = h('p', { className: 'ssw-muted' }, t('modelUnavailable'))
  else if (modelStatus === 'error' || catalogSnapshot?.error) modelBody = h('p', { className: 'ssw-error', role: 'alert' }, t('modelFailed'))
  else if (!catalogSnapshot || (modelStatus !== 'ready' && choices.length === 0)) modelBody = h('p', { className: 'ssw-muted', role: 'status' }, t('modelLoading'))
  else if (choices.length === 0) modelBody = h('p', { className: 'ssw-muted' }, t('modelEmpty'))
  else {
    const byProvider = new Map()
    for (const choice of choices) {
      const entry = byProvider.get(choice.provider) ?? { name: choice.providerName, items: [] }
      entry.items.push(choice)
      byProvider.set(choice.provider, entry)
    }
    modelBody = [...byProvider.entries()].map(([provider, group]) => h('div', { key: provider, className: 'ssw-model-group' },
      h('div', { className: 'ssw-model-provider' }, group.name),
      group.items.map(choice => h('button', {
        key: `${provider}/${choice.model}`, type: 'button', className: 'ssw-model-item',
        disabled: anyBusy, title: `${choice.providerName} · ${choice.model}`,
        onClick: () => chooseModel(choice),
      },
      h('span', { className: 'ssw-model-name' }, choice.name),
      h('span', { className: 'ssw-model-id' }, choice.model)))))
  }

  async function chooseModel(choice) {
    const result = await actions.run(`model:${member.name}`, {
      action: 'set-model', name: member.name, model: { provider: choice.provider, model: choice.model },
    }, t('modelChanged', { name: member.name, provider: choice.providerName, model: choice.name }))
    if (result) setModelOpen(false)
  }

  function toggleModel() {
    if (!modelOpen && catalog?.load) Promise.resolve(catalog.load()).catch(() => undefined)
    setModelOpen(value => !value)
    setRetireOpen(false)
  }

  async function submitDm(event) {
    event.preventDefault()
    const text = dmText.trim()
    if (!text || dmBusy) return
    const result = await actions.run(`dm:${member.name}`, { action: 'dm', member: member.name, text }, t('dmSent', { name: member.name }))
    if (result) {
      setDmText('')
      setDmOpen(false)
    }
  }

  async function confirmRetire(force) {
    const result = await actions.run(`retire:${member.name}`, { action: 'retire', name: member.name, force }, t('retiredNotice', { name: member.name }))
    if (result) setRetireOpen(false)
  }

  return h('article', {
    className: `ssw-member ssw-role-${member.role}`, 'data-state': member.state,
  },
  h('div', { className: 'ssw-member-head' },
    h('span', { className: `ssw-state-dot ssw-state-${member.state}`, 'aria-hidden': true }),
    h('b', { className: 'ssw-member-name' }, `@${member.name}`),
    h('span', { className: 'ssw-role-chip' }, t(ROLE_LABEL[member.role] ?? 'roleWorker')),
    h('span', { className: `ssw-state-chip ssw-state-chip-${member.state}` }, t(STATE_LABEL[member.state] ?? member.state)),
    member.model && modelLabel(member.model) ? h('span', { className: 'ssw-model', title: modelLabel(member.model) }, modelLabel(member.model)) : null),
  member.brief ? h('details', { className: 'ssw-brief' },
    h('summary', null, t('brief')),
    h('p', null, h(MentionText, { text: member.brief }))) : null,
  h('div', { className: 'ssw-member-meta' },
    member.worktree && !member.worktreeRemoved
      ? h('span', { className: 'ssw-branch', title: member.worktree.path }, t('branchLabel', { branch: member.worktree.branch }))
      : h('span', { className: 'ssw-muted-inline' }, t('workspaceShared')),
    latest
      ? h('span', { className: 'ssw-latest', title: latest.text }, `${t('latestPost', { seq: latest.seq })} · ${latest.text.replace(/\s+/g, ' ').slice(0, 46)}`)
      : h('span', { className: 'ssw-muted-inline' }, t('noPostYet'))),
  h('div', { className: 'ssw-member-actions' },
    member.sessionId && actions.openSession
      ? h('button', { type: 'button', className: 'ssw-btn ssw-btn-plain', onClick: () => actions.openSession(member.sessionId) }, t('openSession'))
      : null,
    !retired && member.sessionId
      ? h('button', {
        type: 'button', className: 'ssw-btn ssw-btn-plain', 'aria-expanded': dmOpen,
        onClick: () => { setDmOpen(value => !value); setModelOpen(false); setRetireOpen(false) },
      }, t('privateMessage'))
      : null,
    !retired && canManage ? h('button', {
      type: 'button', className: 'ssw-btn ssw-btn-plain', 'aria-expanded': modelOpen, disabled: anyBusy && !modelBusy,
      onClick: toggleModel,
    }, modelBusy ? t('working') : t('setModel')) : null,
    !retired && canManage ? h('button', {
      type: 'button', className: 'ssw-btn ssw-btn-plain ssw-danger-text', 'aria-expanded': retireOpen, disabled: anyBusy && !retireBusy,
      onClick: () => { setRetireOpen(value => !value); setDmOpen(false); setModelOpen(false) },
    }, retireBusy ? t('working') : t('retire')) : null),
  dmOpen ? h('form', { className: 'ssw-dm', onSubmit: submitDm },
    h('label', { className: 'ssw-sr', htmlFor: `ssw-dm-${member.name}` }, t('privateMessage')),
    h('input', {
      id: `ssw-dm-${member.name}`, className: 'ssw-input', type: 'text', value: dmText, autoFocus: true,
      placeholder: t('dmPlaceholder', { name: member.name }), maxLength: 4000, disabled: dmBusy,
      onChange: event => setDmText(event.target.value),
      onKeyDown: event => { if (event.key === 'Escape') { event.preventDefault(); setDmOpen(false) } },
    }),
    h('div', { className: 'ssw-dm-actions' },
      h('button', { type: 'submit', className: 'ssw-btn ssw-btn-primary', disabled: dmBusy || !dmText.trim() }, dmBusy ? t('working') : t('dmSend')),
      h('button', { type: 'button', className: 'ssw-btn', onClick: () => { setDmOpen(false); setDmText('') } }, t('dmCancel')))) : null,
  modelOpen ? h('div', {
    className: 'ssw-model-menu', role: 'group', 'aria-label': t('modelTitle', { name: member.name }),
    onKeyDown: event => { if (event.key === 'Escape') { event.preventDefault(); setModelOpen(false) } },
  },
  h('div', { className: 'ssw-model-head' },
    h('span', { className: 'ssw-model-title' }, t('modelTitle', { name: member.name })),
    h('button', { type: 'button', className: 'ssw-icon-btn', 'aria-label': t('modelClose'), onClick: () => setModelOpen(false) }, '×')),
  h('div', { className: 'ssw-model-list' }, modelBody)) : null,
  retireOpen ? h('div', { className: 'ssw-confirm', role: 'group', 'aria-label': t('retireTitle', { name: member.name }) },
    h('b', null, t('retireTitle', { name: member.name })),
    h('p', null, t('retireBody')),
    h('div', { className: 'ssw-dm-actions' },
      h('button', { type: 'button', className: 'ssw-btn ssw-btn-danger', disabled: retireBusy, onClick: () => confirmRetire(false) }, retireBusy ? t('working') : t('retireConfirm')),
      h('button', { type: 'button', className: 'ssw-btn ssw-danger-text', disabled: retireBusy, onClick: () => confirmRetire(true) }, t('retireForce')),
      h('button', { type: 'button', className: 'ssw-btn', onClick: () => setRetireOpen(false) }, t('cancel')))) : null)
}

function CoordinatorCard({ swarm, t, viewer, actions }) {
  const latest = lastPostOf(swarm, 'coordinator')
  return h('div', { className: 'ssw-member ssw-role-coordinator' },
    h('div', { className: 'ssw-member-head' },
      h('span', { className: 'ssw-state-dot ssw-state-active', 'aria-hidden': true }),
      h('b', { className: 'ssw-member-name' }, '@coordinator'),
      h('span', { className: 'ssw-role-chip' }, t('roleCoordinator'))),
    h('div', { className: 'ssw-member-meta' },
      latest
        ? h('span', { className: 'ssw-latest', title: latest.text }, `${t('latestPost', { seq: latest.seq })} · ${latest.text.replace(/\s+/g, ' ').slice(0, 46)}`)
        : h('span', { className: 'ssw-muted-inline' }, t('noPostYet'))),
    viewer.role === 'coordinator'
      ? null
      : h('div', { className: 'ssw-member-actions' },
        h('button', { type: 'button', className: 'ssw-btn ssw-btn-plain', onClick: () => actions.openSession?.(swarm.coordinatorSessionId) }, t('backToCoordinator'))))
}

function MembersView({ swarm, viewer, t, actions, modelCatalog }) {
  const groups = groupMembers(swarm)
  const monitor = swarm.members.find(member => member.role === 'monitor') ?? null
  const canManage = viewer.role === 'coordinator' && swarm.status === 'active'
  const total = groups.active.length + groups.waiting.length + groups.paused.length + groups.retired.length + (monitor ? 1 : 0)

  function section(key, labelKey, members, extra) {
    const count = members.length + (extra ? 1 : 0)
    return h('section', { key, className: 'ssw-member-section', 'data-group': key },
      h('h3', { className: 'ssw-section-title' },
        h('span', null, t(labelKey)),
        h('span', { className: 'ssw-count' }, String(count))),
      members.map(member => h(MemberCard, { key: member.name, member, swarm, t, viewer, actions, modelCatalog, canManage })),
      extra)
  }

  return h('div', { className: 'ssw-members' },
    h('section', { className: 'ssw-member-section' },
      h('h3', { className: 'ssw-section-title' }, t('coordinatorRow')),
      h(CoordinatorCard, { swarm, t, viewer, actions })),
    total === 0 ? h('p', { className: 'ssw-muted' }, t('noMembers')) : null,
    groups.active.length > 0 ? section('active', 'sectionActive', groups.active) : null,
    section('waiting', 'sectionWaiting', groups.waiting, monitor ? h(MonitorRow, { key: 'monitor', t }) : null),
    groups.paused.length > 0 ? section('paused', 'sectionPaused', groups.paused) : null,
    groups.retired.length > 0 ? section('retired', 'sectionRetired', groups.retired) : null)
}

function truncate(value, max) {
  const text = String(value ?? '')
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function layoutNodes(nodes) {
  const center = { x: 160, y: 112 }
  const others = nodes.filter(node => node.name !== 'coordinator')
  const positions = new Map([['coordinator', center]])
  const radiusX = 112
  const radiusY = 82
  others.forEach((node, index) => {
    const angle = others.length === 1
      ? Math.PI / 2
      : -Math.PI / 2 + (index * 2 * Math.PI) / others.length
    positions.set(node.name, {
      x: center.x + Math.cos(angle) * radiusX,
      y: center.y + Math.sin(angle) * radiusY,
    })
  })
  return positions
}

function GraphView({ swarm, t }) {
  const maxSeq = graphMaxSeq(swarm)
  const [live, setLive] = React.useState(true)
  const [cursor, setCursor] = React.useState(maxSeq)

  React.useEffect(() => {
    if (live) setCursor(maxSeq)
  }, [live, maxSeq])

  const at = live ? maxSeq : Math.max(0, Math.min(cursor, maxSeq))
  const graph = React.useMemo(
    () => buildGraph(swarm, live ? Infinity : at),
    [swarm, live, at],
  )
  const positions = layoutNodes(graph.nodes)
  const ordered = graph.nodes.filter(node => node.name !== 'coordinator')

  function seek(value) {
    setLive(false)
    setCursor(Math.max(0, Math.min(maxSeq, Number(value) || 0)))
  }

  if (maxSeq === 0) {
    return h('div', { className: 'ssw-graph-wrap' }, h('p', { className: 'ssw-muted' }, t('graphNoMentions')))
  }

  const hasEdge = (from, to) => graph.edges.some(edge => edge.from === from && edge.to === to)
  const edgeElements = graph.edges.map(edge => {
    const from = positions.get(edge.from)
    const to = positions.get(edge.to)
    if (!from || !to) return null
    const dx = to.x - from.x
    const dy = to.y - from.y
    const length = Math.hypot(dx, dy) || 1
    const ux = dx / length
    const uy = dy / length
    // Opposite mentions between the same pair bow to opposite sides so both
    // arrowheads stay visible instead of collapsing onto one line.
    const bend = hasEdge(edge.to, edge.from) ? (edge.from < edge.to ? 16 : -16) : 0
    const mx = (from.x + to.x) / 2
    const my = (from.y + to.y) / 2
    const cx = mx - uy * bend * 2
    const cy = my + ux * bend * 2
    const sdx = cx - from.x
    const sdy = cy - from.y
    const sl = Math.hypot(sdx, sdy) || 1
    const startX = from.x + (sdx / sl) * 17
    const startY = from.y + (sdy / sl) * 17
    const edx = to.x - cx
    const edy = to.y - cy
    const el = Math.hypot(edx, edy) || 1
    const tx = edx / el
    const ty = edy / el
    const px = -ty
    const py = tx
    const tipX = to.x - tx * 17
    const tipY = to.y - ty * 17
    const baseX = tipX - tx * 8
    const baseY = tipY - ty * 8
    const head = `${tipX},${tipY} ${baseX + px * 4},${baseY + py * 4} ${baseX - px * 4},${baseY - py * 4}`
    const width = Math.min(5, 1 + Math.log2(edge.count + 1))
    const path = bend === 0
      ? `M ${startX} ${startY} L ${baseX} ${baseY}`
      : `M ${startX} ${startY} Q ${cx} ${cy} ${baseX} ${baseY}`
    return h('g', { key: `${edge.from}->${edge.to}`, className: 'ssw-edge' },
      h('title', null, t('graphEdge', { from: edge.from, to: edge.to, count: edge.count })),
      h('path', {
        d: path, strokeWidth: width, fill: 'none',
        className: `ssw-edge-line ssw-role-stroke-${roleOf(swarm, edge.from)}`,
      }),
      h('polygon', { points: head, className: `ssw-edge-head ssw-role-fill-${roleOf(swarm, edge.from)}` }))
  })

  const nodeElements = graph.nodes.map(node => {
    const point = positions.get(node.name)
    const role = node.role
    const label = node.name === 'coordinator'
      ? t('graphLabelCoordinator')
      : node.name === 'monitor'
        ? t('graphLabelMonitor')
        : `@${truncate(node.name, 12)}`
    const glyph = node.name === 'coordinator' ? 'C' : node.name.slice(0, 1).toUpperCase()
    return h('g', {
      key: node.name, className: `ssw-node ssw-role-${role}`, transform: `translate(${point.x} ${point.y})`,
      'data-state': node.state,
    },
    h('circle', { r: 15, className: 'ssw-node-ring' }),
    h('text', { className: 'ssw-node-glyph', textAnchor: 'middle', dy: '0.35em' }, glyph),
    h('text', { className: 'ssw-node-label', textAnchor: 'middle', y: 27 }, label))
  })

  return h('div', { className: 'ssw-graph-wrap' },
    h('p', { className: 'ssw-graph-hint' }, t('graphHint')),
    h('svg', {
      className: 'ssw-graph', viewBox: '0 0 320 230', role: 'img',
      'aria-label': t('tabGraph') + ' · ' + (live ? t('graphLive') : t('graphAt', { seq: at })),
    },
    h('g', { className: 'ssw-edges' }, edgeElements),
    h('g', { className: 'ssw-nodes' }, nodeElements)),
    h('div', { className: 'ssw-replay' },
      h('div', { className: 'ssw-replay-buttons' },
        h('button', { type: 'button', className: 'ssw-icon-btn', 'aria-label': t('graphStart'), title: t('graphStart'), disabled: at <= 0, onClick: () => seek(0) }, '⏮'),
        h('button', { type: 'button', className: 'ssw-icon-btn', 'aria-label': t('graphPrev'), title: t('graphPrev'), disabled: at <= 0, onClick: () => seek(at - 1) }, '◀'),
        h('button', { type: 'button', className: 'ssw-icon-btn', 'aria-label': t('graphNext'), title: t('graphNext'), disabled: at >= maxSeq, onClick: () => seek(at + 1) }, '▶'),
        h('button', { type: 'button', className: 'ssw-icon-btn', 'aria-label': t('graphEnd'), title: t('graphEnd'), disabled: at >= maxSeq, onClick: () => seek(maxSeq) }, '⏭')),
      h('input', {
        type: 'range', className: 'ssw-range', min: 0, max: maxSeq, step: 1, value: at,
        'aria-label': t('graphAt', { seq: at }),
        onChange: event => seek(event.target.value),
      }),
      h('button', {
        type: 'button', className: 'ssw-toggle', 'aria-pressed': live,
        onClick: () => setLive(true),
      }, h('span', { className: `ssw-dot ${live ? 'ssw-dot-on' : ''}`, 'aria-hidden': true }), t('graphLive'))),
    h('p', { className: 'ssw-replay-label', role: 'status' }, live ? t('graphLive') : t('graphAt', { seq: at })),
    graph.edges.length === 0
      ? h('p', { className: 'ssw-muted' }, t('graphNoMentions'))
      : h('ul', { className: 'ssw-edge-list' },
        graph.edges.slice(0, 8).map(edge => h('li', { key: `${edge.from}->${edge.to}` },
          h('span', { className: `ssw-edge-dot ssw-role-bg-${roleOf(swarm, edge.from)}` }),
          h('span', null, `@${edge.from} → @${edge.to}`),
          h('span', { className: 'ssw-edge-count' }, `× ${edge.count}`)))),
    ordered.length === 0 ? null : h('p', { className: 'ssw-sr' }, ordered.map(node => node.name).join(', ')))
}

function EmptyState({ t }) {
  return h('div', { className: 'ssw-empty', role: 'status' },
    h('span', { className: 'ssw-empty-icon' }, h(SwarmIcon, { size: 26 })),
    h('h3', null, t('emptyTitle')),
    h('p', null, t('emptyBody')),
    h('code', { className: 'ssw-example' }, t('emptyExample')))
}

export function SwarmPanel({ sessionId, t, store, openSession, modelCatalog }) {
  const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [tab, setTab] = React.useState('board')
  const [pending, setPending] = React.useState(null)
  const [feedback, setFeedback] = React.useState(null)
  const [stopOpen, setStopOpen] = React.useState(false)
  const tabRefs = React.useRef({})
  const swarm = snapshot.swarm
  const viewer = snapshot.viewer ?? { role: 'none' }

  const run = React.useCallback(async (key, body, noticeText) => {
    setPending(key)
    setFeedback(null)
    try {
      const result = await store.act(body)
      if (noticeText) setFeedback({ kind: 'notice', text: noticeText })
      return result
    } catch (error) {
      setFeedback({ kind: 'error', text: t('actionFailed', { message: error?.message || String(error) }) })
      return null
    } finally {
      setPending(null)
    }
  }, [store, t])

  if (!swarm) {
    if (snapshot.phase === 'loading') {
      return h('section', { className: 'ssw-panel ssw-panel-empty', 'aria-busy': true },
        h('p', { className: 'ssw-muted', role: 'status' }, t('loading')))
    }
    if (snapshot.phase === 'error') {
      return h('section', { className: 'ssw-panel ssw-panel-empty' },
        h('p', { className: 'ssw-error', role: 'alert' }, t('loadFailed', { message: snapshot.error ?? '' })),
        h('button', { type: 'button', className: 'ssw-btn', onClick: () => { store.refresh() } }, t('retry')))
    }
    return h('section', { className: 'ssw-panel ssw-panel-empty' }, h(EmptyState, { t }))
  }

  const activeViewer = viewer.role === 'coordinator'
  const actions = {
    pending,
    run,
    openSession: id => { if (id && openSession) openSession(id) },
  }

  function onTabKeyDown(event, index) {
    let next = null
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = TABS.length - 1
    if (next === null) return
    event.preventDefault()
    setTab(TABS[next][0])
    tabRefs.current[TABS[next][0]]?.focus()
  }

  const workerCount = swarm.members.filter(member => member.role !== 'monitor' && member.state !== 'retired').length

  return h('section', { className: 'ssw-panel', 'aria-label': t('panelTitle') },
    h('header', { className: 'ssw-head' },
      h('div', { className: 'ssw-title-row' },
        h('span', { className: 'ssw-title-icon' }, h(SwarmIcon, { size: 18 })),
        h('h2', { className: 'ssw-title', title: swarm.title }, swarm.title),
        h('span', { className: `ssw-status ssw-status-${swarm.status}` },
          h('span', { className: 'ssw-dot', 'aria-hidden': true }),
          t(STATUS_LABEL[swarm.status] ?? swarm.status))),
      h('div', { className: 'ssw-meta' },
        h('span', null, '@coordinator'),
        h('span', { className: 'ssw-sep', 'aria-hidden': true }, '·'),
        h('span', null, counted(t, 'memberCount', workerCount)),
        h('span', { className: 'ssw-sep', 'aria-hidden': true }, '·'),
        h('span', null, counted(t, 'postCount', swarm.posts.length))),
      viewer.role === 'member'
        ? h('div', { className: 'ssw-banner' },
          h('span', null, t('memberBanner', { name: viewer.member })),
          h('button', { type: 'button', className: 'ssw-link', onClick: () => actions.openSession(swarm.coordinatorSessionId) }, t('backToCoordinator')))
        : null),
    h('div', { className: 'ssw-tabs', role: 'tablist', 'aria-label': t('panelTitle') },
      TABS.map(([id, labelKey], index) => h('button', {
        key: id, ref: element => { tabRefs.current[id] = element }, id: `ssw-tab-${id}`, type: 'button', role: 'tab',
        className: 'ssw-tab', 'aria-selected': tab === id, 'aria-controls': `ssw-panel-${id}`, tabIndex: tab === id ? 0 : -1,
        onClick: () => setTab(id), onKeyDown: event => onTabKeyDown(event, index),
      }, t(labelKey), id === 'members' ? h('span', { className: 'ssw-tab-count' }, String(workerCount)) : null))),
    h('div', {
      className: 'ssw-tabpanel', role: 'tabpanel', id: `ssw-panel-${tab}`, 'aria-labelledby': `ssw-tab-${tab}`,
    },
    tab === 'board' ? h(BoardFeed, { swarm, t, sessionId }) : null,
    tab === 'members' ? h(MembersView, { swarm, viewer, t, actions, modelCatalog }) : null,
    tab === 'graph' ? h(GraphView, { swarm, t }) : null),
    h('footer', { className: 'ssw-footer' },
      feedback ? h('div', {
        className: `ssw-feedback ${feedback.kind === 'error' ? 'ssw-error' : 'ssw-notice'}`,
        role: feedback.kind === 'error' ? 'alert' : 'status',
      },
      h('span', null, feedback.text),
      h('button', { type: 'button', className: 'ssw-icon-btn', 'aria-label': t('dismiss'), onClick: () => setFeedback(null) }, '×')) : null,
      activeViewer && swarm.status === 'active'
        ? (stopOpen
          ? h('div', { className: 'ssw-stop-confirm' },
            h('span', null, t('stopSwarm')),
            h('button', {
              type: 'button', className: 'ssw-btn ssw-btn-danger', disabled: pending !== null,
              onClick: async () => {
                const result = await run('stop', { action: 'stop' }, t('stopNotice'))
                if (result) setStopOpen(false)
              },
            }, pending === 'stop' ? t('working') : t('stopConfirm')),
            h('button', { type: 'button', className: 'ssw-btn', onClick: () => setStopOpen(false) }, t('cancel')))
          : h('button', { type: 'button', className: 'ssw-btn ssw-btn-plain', onClick: () => setStopOpen(true) }, t('stopSwarm')))
        : null))
}
