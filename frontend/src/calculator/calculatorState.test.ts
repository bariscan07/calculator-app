import { describe, expect, test } from 'vitest'
import type { Outcome } from '../api/calculatorApi'
import {
  finalResult,
  initialState,
  mainText,
  nextStep,
  pendingText,
  reduce,
  type CalculatorState,
} from './calculatorState'
import { actionForKey } from './keyboard'

/** Presses keys, with < for backspace. */
function press(keys: string, from = initialState): CalculatorState {
  return [...keys].reduce((state, key) => {
    const action = actionForKey(key === '<' ? 'Backspace' : key)
    if (!action) throw new Error(`No action for ${key}`)
    return reduce(state, action)
  }, from)
}

/** Settles the step that is being sent. */
function settle(state: CalculatorState, outcome: Outcome): CalculatorState {
  const step = nextStep(state)
  if (!step) throw new Error('Nothing is being sent')
  return reduce(state, { type: 'settled', step, outcome })
}

function answer(value: string, display = value): Outcome {
  return { ok: true, calculation: { value, display } }
}

const rejected: Outcome = {
  ok: false,
  failure: { kind: 'rejected', message: 'No.' },
}

const unavailable: Outcome = {
  ok: false,
  failure: { kind: 'unavailable', message: 'Down.' },
}

describe('typing a number', () => {
  test.each([
    ['', '0'],
    ['42', '42'],
    ['007', '7'],
    ['000', '0'],
    ['.5', '0.5'],
    ['0.05', '0.05'],
    ['12<', '1'],
    ['1<', '0'],
    ['1.<', '1'],
    ['<', '0'],
  ])('%s shows %s', (keys, shown) => {
    expect(mainText(press(keys))).toBe(shown)
  })

  test('a second decimal point is refused with a hint', () => {
    const state = press('1.5.')
    expect(state.entry).toBe('1.5')
    expect(state.hint).toMatch(/already has a decimal point/)
    expect(press('2', state)).toMatchObject({ entry: '1.52', hint: null })
  })

  test('digits beyond the limit are refused with a hint', () => {
    const state = press('1.2345678901234567')
    expect(state.entry).toBe('1.234567890123456')
    expect(state.hint).toMatch(/up to 16 digits/)
  })
})

describe('calculating', () => {
  test('equals queues the calculation and the answer finishes it', () => {
    const sent = press('2+3=')
    expect(nextStep(sent)).toEqual({ operation: 'add', operand: '3' })
    expect(sent.total?.value).toBe('2')
    expect(pendingText(sent)).toBe('2 + 3')
    expect(finalResult(sent)).toBeNull()

    const done = settle(sent, answer('5'))
    expect(mainText(done)).toBe('5')
    expect(pendingText(done)).toBe('')
    expect(finalResult(done)).toBe('5')
    expect(nextStep(done)).toBeNull()
  })

  test('chaining keeps the full value and shows the rounded one', () => {
    const state = press('+', settle(press('1+2='), answer('2.9999', '3')))
    expect(state.total?.value).toBe('2.9999')
    expect(pendingText(state)).toBe('3 +')
  })

  test('typing ahead keeps every number, in order', () => {
    const state = press('2+3+4=')
    expect(pendingText(state)).toBe('2 + 3 + 4')

    const afterFirst = settle(state, answer('5'))
    expect(pendingText(afterFirst)).toBe('5 + 4')
    expect(finalResult(settle(afterFirst, answer('9')))).toBe('9')
  })

  test('an answer does not disturb the number being typed', () => {
    const state = settle(press('2+3+4'), answer('5'))
    expect(mainText(press('1', state))).toBe('41')
  })

  test('an unfinished decimal is sent without its point', () => {
    const state = press('5.+6.=')
    expect(state.total?.value).toBe('5')
    expect(nextStep(state)?.operand).toBe('6')
  })

  test('an operator with nothing before it starts from zero', () => {
    expect(pendingText(press('+'))).toBe('0 +')
  })

  test('pressing an operator twice counts once', () => {
    expect(pendingText(press('2++'))).toBe('2 +')
  })

  test('a different operator replaces the one before it', () => {
    expect(pendingText(press('2+-'))).toBe('2 −')
  })

  test('each step keeps its own operation', () => {
    const state = press('9-3+4=')
    expect(pendingText(state)).toBe('9 − 3 + 4')
    expect(nextStep(state)).toEqual({ operation: 'subtract', operand: '3' })
    expect(nextStep(settle(state, answer('6')))).toEqual({
      operation: 'add',
      operand: '4',
    })
  })

  test('steps run left to right, whatever the operators', () => {
    const state = press('2+3*4=')
    expect(nextStep(state)).toEqual({ operation: 'add', operand: '3' })
    expect(pendingText(settle(state, answer('5')))).toBe('5 × 4')
  })

  test('equals without a second number gives a hint and sends nothing', () => {
    const state = press('2+=')
    expect(state.hint).toBe('Enter a number after +')
    expect(nextStep(state)).toBeNull()
    expect(pendingText(state)).toBe('2 +')
  })

  test('equals without an operator does nothing', () => {
    expect(press('5=')).toEqual(press('5'))
  })

  test('a number typed after a result starts a new calculation', () => {
    const state = press('7', settle(press('2+3='), answer('5')))
    expect(state).toEqual(press('7'))
  })

  test('backspace leaves a result alone', () => {
    const done = settle(press('2+3='), answer('5'))
    expect(press('<', done)).toEqual(done)
  })
})

describe('late answers', () => {
  test('an answer that arrives after clear is ignored', () => {
    const sent = press('2+3=')
    const cleared = reduce(sent, { type: 'clear' })
    const late = reduce(cleared, {
      type: 'settled',
      step: nextStep(sent)!,
      outcome: answer('5'),
    })
    expect(late).toEqual(initialState)
  })

  test('an answer to an older, identical calculation is ignored', () => {
    const older = press('2+3=')
    const newer = press('2+3=')
    const late = reduce(newer, {
      type: 'settled',
      step: nextStep(older)!,
      outcome: answer('5'),
    })
    expect(late).toBe(newer)
  })
})

describe('failures', () => {
  test('keep the calculation and stop sending', () => {
    const state = settle(press('2+3+4'), rejected)
    expect(state.failure?.message).toBe('No.')
    expect(nextStep(state)).toBeNull()
    expect(pendingText(state)).toBe('2 + 3 +')
    expect(mainText(state)).toBe('4')
  })

  test.each([
    ['retry', reduce(settle(press('2+3='), rejected), { type: 'retry' })],
    ['equals', press('=', settle(press('2+3='), rejected))],
  ])('%s sends the failed step again', (_, state) => {
    expect(state.failure).toBeNull()
    expect(nextStep(state)).toEqual({ operation: 'add', operand: '3' })
  })

  test('backspace reopens the last number for correction', () => {
    const state = press('<', settle(press('2+34='), rejected))
    expect(state).toEqual(press('2+34'))
  })

  test('typing a number after a refused calculation starts a new one', () => {
    expect(press('7', settle(press('2+3='), rejected))).toEqual(press('7'))
  })

  test.each(['7', '.'])(
    'typing %s while the service is down keeps the calculation',
    (key) => {
      const failed = settle(press('2+3+4='), unavailable)
      const state = press(key, failed)
      expect(state).toEqual({
        ...failed,
        hint: 'Try again, or clear to start over.',
      })

      const retried = reduce(state, { type: 'retry' })
      expect(retried.hint).toBeNull()
      expect(nextStep(retried)).toEqual({ operation: 'add', operand: '3' })
    },
  )

  test('an unfinished calculation can be typed on while the service is down', () => {
    const state = press('5', settle(press('2+3+4'), unavailable))
    expect(state).toMatchObject({ entry: '45', hint: null })
    expect(pendingText(state)).toBe('2 + 3 +')
  })
})
