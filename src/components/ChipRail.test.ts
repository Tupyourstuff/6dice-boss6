import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { addWager, createSession } from '../engine/state'
import { DEFAULT_HOUSE_RULES } from '../models/defaults'
import type { Wager } from '../models/types'
import { ChipRail } from './ChipRail'

function renderRail(family: Wager['family'], destination?: Wager['destination']) {
  const player = { id: 'seat-four', name: 'Player Four', wagers: [] }
  const table = { ...createSession([player]), point: 8 as const }
  const wager: Wager = {
    id: 'wager', playerId: player.id, family, destination, amount: 10, createdAtRoll: 0, working: true,
  }
  const session = addWager(table, wager, DEFAULT_HOUSE_RULES)
  return renderToStaticMarkup(createElement(ChipRail, {
    session, rules: DEFAULT_HOUSE_RULES, selectedPlayerId: player.id, onSelectPlayer: vi.fn(),
    onClose: vi.fn(), onAdd: vi.fn(), onUpdate: vi.fn(), onTakeDown: vi.fn(),
  }))
}

it('offers a $10 Come press in the bar and hides repeat controls for both bar and traveled Come', () => {
  const bar = renderRail('come')
  expect(bar).toContain('PRESS +$10</button>')
  expect(bar).not.toContain('REPEAT')
  const traveled = renderRail('come', 5)
  expect(traveled).not.toContain('REPEAT')
  expect(traveled).not.toContain('PRESS +')
  expect(traveled).toContain('ODDS +</button>')
  expect(renderRail('dontCome')).toContain('REPEAT ON</button>')
})
