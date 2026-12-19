import React from 'react'
import { SwarmIcon } from './board.js'

const h = React.createElement

export function SwarmHeaderButton({ t, store, openBoard }) {
  const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const swarm = snapshot.swarm
  const active = swarm?.status === 'active'
  const workers = swarm ? swarm.members.filter(member => member.role !== 'monitor' && member.state !== 'retired') : []
  const running = workers.filter(member => member.state === 'active').length
  return h('button', {
    type: 'button',
    className: 'ssw-header',
    'data-active': active ? '' : undefined,
    title: active && swarm ? t('headerActiveTitle', { title: swarm.title }) : t('openBoard'),
    'aria-label': t('openBoard'),
    onClick: openBoard,
  },
  h('span', { className: `ssw-header-icon ${active ? 'ssw-header-pulse' : ''}` }, h(SwarmIcon, { size: 15 })),
  h('span', { className: 'ssw-header-label' }, t('headerLabel')),
  workers.length > 0
    ? h('span', { className: 'ssw-header-badge', 'data-live': active ? '' : undefined }, active ? `${running}/${workers.length}` : String(workers.length))
    : null)
}

export function SwarmStatusBar({ t, store, openBoard }) {
  const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const swarm = snapshot.swarm
  if (!swarm || swarm.status !== 'active') return null
  const workers = swarm.members.filter(member => member.role !== 'monitor' && member.state !== 'retired')
  const activeCount = workers.filter(member => member.state === 'active').length
  const waitingCount = workers.filter(member => member.state === 'waiting').length
  const last = swarm.posts[swarm.posts.length - 1]
  const summary = last
    ? t('statusLive', { active: activeCount, waiting: waitingCount, seq: last.seq })
    : t('statusNoPosts')
  return h('div', { className: 'ssw-statusbar-wrap' },
    h('button', { type: 'button', className: 'ssw-statusbar', onClick: openBoard, title: t('openBoard') },
      h('span', { className: 'ssw-statusbar-dot', 'aria-hidden': true }),
      h('span', { className: 'ssw-statusbar-title' }, swarm.title),
      h('span', { className: 'ssw-statusbar-text' }, summary),
      last ? h('span', { className: 'ssw-statusbar-last' }, `@${last.from}: ${last.text.replace(/\s+/g, ' ').slice(0, 60)}`) : null,
      h('span', { className: 'ssw-statusbar-open' }, t('statusOpen'))))
}
