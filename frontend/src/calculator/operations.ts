import type { Operation } from '../api/calculatorApi'

/** How each operation is shown and typed. */
export const OPERATIONS: Record<Operation, { symbol: string; name: string }> = {
  add: { symbol: '+', name: 'Add' },
  subtract: { symbol: '−', name: 'Subtract' },
  multiply: { symbol: '×', name: 'Multiply' },
  divide: { symbol: '÷', name: 'Divide' },
}
