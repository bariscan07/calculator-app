import type { Operation } from '../api/calculatorApi'
import type { Action } from './calculatorState'
import styles from './Keypad.module.css'
import { OPERATIONS } from './operations'

interface Key {
  label: string
  /** The accessible name, where the label alone would be unclear. */
  name?: string
  /** The key's cell in the CSS grid. */
  area: string
  action: Action
  kind?: 'operator' | 'equals'
}

const digits = Array.from({ length: 10 }, (_, digit): Key => {
  const label = String(digit)
  return {
    label,
    area: `digit${label}`,
    action: { type: 'digit', digit: label },
  }
})

function operatorKey(operation: Operation): Key {
  const { symbol, name } = OPERATIONS[operation]
  return {
    label: symbol,
    name,
    area: operation,
    action: { type: 'operator', operation },
    kind: 'operator',
  }
}

/** Listed in reading order, which is also the Tab order. */
const KEYS: readonly Key[] = [
  { label: 'C', name: 'Clear', area: 'clear', action: { type: 'clear' } },
  {
    label: '⌫',
    name: 'Backspace',
    area: 'backspace',
    action: { type: 'backspace' },
  },
  operatorKey('divide'),
  ...digits.slice(7, 10),
  operatorKey('multiply'),
  ...digits.slice(4, 7),
  operatorKey('subtract'),
  ...digits.slice(1, 4),
  operatorKey('add'),
  ...digits.slice(0, 1),
  {
    label: '.',
    name: 'Decimal point',
    area: 'point',
    action: { type: 'point' },
  },
  {
    label: '=',
    name: 'Equals',
    area: 'equals',
    action: { type: 'equals' },
    kind: 'equals',
  },
]

interface KeypadProps {
  onPress: (action: Action) => void
}

export function Keypad({ onPress }: KeypadProps) {
  return (
    <div
      className={styles.keypad}
      role="group"
      aria-label="Keypad"
      // A clicked key does not take focus. Otherwise, pressing Enter for equals
      // after a click would press the clicked key again.
      onMouseDown={(event) => event.preventDefault()}
    >
      {KEYS.map(({ label, name, area, action, kind }) => (
        <button
          key={area}
          type="button"
          className={kind ? `${styles.key} ${styles[kind]}` : styles.key}
          style={{ gridArea: area }}
          aria-label={name}
          onClick={() => onPress(action)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
