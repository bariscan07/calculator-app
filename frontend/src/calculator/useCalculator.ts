import { useEffect, useReducer, type Dispatch } from 'react'
import { calculate } from '../api/calculatorApi'
import {
  initialState,
  nextStep,
  reduce,
  type Action,
  type CalculatorState,
} from './calculatorState'

/** Holds the calculator state and sends queued steps to the backend in order. */
export function useCalculator(): [CalculatorState, Dispatch<Action>] {
  const [state, dispatch] = useReducer(reduce, initialState)
  const step = nextStep(state)
  const left = state.total?.value

  useEffect(() => {
    if (!step || left === undefined) return
    const controller = new AbortController()
    void calculate(
      step.operation,
      [left, step.operand],
      controller.signal,
    ).then((outcome) => {
      if (!controller.signal.aborted) {
        dispatch({ type: 'settled', step, outcome })
      }
    })
    return () => controller.abort()
  }, [step, left])

  return [state, dispatch]
}
