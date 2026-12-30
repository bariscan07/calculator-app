import type {
  Calculation,
  Failure,
  Operation,
  Outcome,
} from '../api/calculatorApi'
import { OPERATIONS } from './operations'

export const MAX_DIGITS = 16

/** An operation and right-hand number that the backend has not applied yet. */
export interface Step {
  operation: Operation
  operand: string
}

/**
 * Input is a running total plus a queue of steps to apply to it. Typing never
 * waits for the backend: `2 + 3 + 4 =` queues two steps, which are sent one at a
 * time. A step leaves the queue only when its result arrives, so a failed
 * request loses nothing.
 */
export interface CalculatorState {
  /** The left-hand number, or null until the first operator is pressed. */
  total: Calculation | null
  steps: readonly Step[]
  /** The operator waiting for its right-hand number. */
  operation: Operation | null
  /** The number being typed, or '' when there is none. */
  entry: string
  /** Why the last key press did nothing. */
  hint: string | null
  /** Why the first step failed. Steps are not sent while this is set. */
  failure: Failure | null
}

export type Action =
  | { type: 'digit'; digit: string }
  | { type: 'point' }
  | { type: 'operator'; operation: Operation }
  | { type: 'equals' }
  | { type: 'backspace' }
  | { type: 'clear' }
  | { type: 'retry' }
  | { type: 'settled'; step: Step; outcome: Outcome }

export const initialState: CalculatorState = {
  total: null,
  steps: [],
  operation: null,
  entry: '',
  hint: null,
  failure: null,
}

export function reduce(
  state: CalculatorState,
  action: Action,
): CalculatorState {
  switch (action.type) {
    case 'digit':
      return typeNumber(state, (ready) => typeDigit(ready, action.digit))
    case 'point':
      return typeNumber(state, typePoint)
    case 'operator':
      return pressOperator(state, action.operation)
    case 'equals':
      return pressEquals(state)
    case 'backspace':
      return pressBackspace(state)
    case 'clear':
      return initialState
    case 'retry':
      return { ...state, hint: null, failure: null }
    case 'settled':
      return settle(state, action.step, action.outcome)
  }
}

/** The step to send to the backend now, if any. */
export function nextStep(state: CalculatorState): Step | null {
  return state.failure ? null : (state.steps[0] ?? null)
}

/** The large number on the display. */
export function mainText(state: CalculatorState): string {
  return (
    state.entry || state.steps.at(-1)?.operand || state.total?.display || '0'
  )
}

/** The part of the calculation that is not finished, such as `2 + 3 +`. */
export function pendingText(state: CalculatorState): string {
  if (!state.total || (state.steps.length === 0 && !state.operation)) return ''
  const parts = [state.total.display]
  for (const { operation, operand } of state.steps) {
    parts.push(OPERATIONS[operation].symbol, operand)
  }
  if (state.operation) parts.push(OPERATIONS[state.operation].symbol)
  return parts.join(' ')
}

/** The final result, once there is nothing left to calculate. */
export function finalResult(state: CalculatorState): string | null {
  return isFinished(state) && state.steps.length === 0
    ? (state.total?.display ?? null)
    : null
}

/** Whether equals was the last thing pressed, so a new number starts afresh. */
function isFinished(state: CalculatorState): boolean {
  return state.total !== null && state.operation === null
}

/** Types into the current number or, after equals, starts a new calculation. */
function typeNumber(
  state: CalculatorState,
  type: (ready: CalculatorState) => CalculatorState,
): CalculatorState {
  if (!isFinished(state)) return type({ ...state, hint: null })
  if (state.failure?.kind === 'unavailable') {
    // Starting afresh would lose a calculation that only needs another try.
    return { ...state, hint: 'Try again, or clear to start over.' }
  }
  return type(initialState)
}

function typeDigit(state: CalculatorState, digit: string): CalculatorState {
  if (state.entry === '0') return { ...state, entry: digit }
  if (state.entry.replace('.', '').length >= MAX_DIGITS) {
    return { ...state, hint: `Numbers can have up to ${MAX_DIGITS} digits.` }
  }
  return { ...state, entry: state.entry + digit }
}

function typePoint(state: CalculatorState): CalculatorState {
  if (state.entry.includes('.')) {
    return { ...state, hint: 'This number already has a decimal point.' }
  }
  return { ...state, entry: (state.entry || '0') + '.' }
}

function pressOperator(
  state: CalculatorState,
  operation: Operation,
): CalculatorState {
  return { ...commitEntry(state), operation, hint: null, failure: null }
}

function pressEquals(state: CalculatorState): CalculatorState {
  if (state.operation && !state.entry) {
    const { symbol } = OPERATIONS[state.operation]
    return { ...state, hint: `Enter a number after ${symbol}` }
  }
  // Without an operator there is nothing to calculate, only maybe to retry.
  const next = state.operation ? commitEntry(state) : state
  return { ...next, operation: null, hint: null, failure: null }
}

/** Moves the typed number into the total or, after an operator, the queue. */
function commitEntry(state: CalculatorState): CalculatorState {
  const operand = state.entry.replace(/\.$/, '')
  if (!state.total) {
    const value = operand || '0'
    return { ...state, total: { value, display: value }, entry: '' }
  }
  if (!state.operation || !operand) return state
  const step = { operation: state.operation, operand }
  return { ...state, steps: [...state.steps, step], entry: '' }
}

function pressBackspace(state: CalculatorState): CalculatorState {
  if (state.entry) {
    return { ...state, entry: state.entry.slice(0, -1), hint: null }
  }
  const lastStep = state.steps.at(-1)
  if (state.failure && lastStep) {
    // Reopen the last number, so that a rejected calculation can be corrected.
    return {
      ...state,
      steps: state.steps.slice(0, -1),
      operation: lastStep.operation,
      entry: lastStep.operand,
      hint: null,
      failure: null,
    }
  }
  return { ...state, hint: null }
}

function settle(
  state: CalculatorState,
  step: Step,
  outcome: Outcome,
): CalculatorState {
  // Ignore an answer to a step that was cleared or already settled.
  if (nextStep(state) !== step) return state
  if (!outcome.ok) return { ...state, failure: outcome.failure }
  return { ...state, total: outcome.calculation, steps: state.steps.slice(1) }
}
