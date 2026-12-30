import type { Action } from './calculatorState'

/** Returns what a keyboard key does, or null if the calculator does not use it. */
export function actionForKey(key: string): Action | null {
  if (/^[0-9]$/.test(key)) return { type: 'digit', digit: key }
  switch (key) {
    case '.':
    case ',':
      return { type: 'point' }
    case '+':
      return { type: 'operator', operation: 'add' }
    case '-':
      return { type: 'operator', operation: 'subtract' }
    case '*':
      return { type: 'operator', operation: 'multiply' }
    case '/':
      return { type: 'operator', operation: 'divide' }
    case '=':
    case 'Enter':
      return { type: 'equals' }
    case 'Backspace':
      return { type: 'backspace' }
    case 'Escape':
      return { type: 'clear' }
    default:
      return null
  }
}
