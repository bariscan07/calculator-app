import { useEffect } from 'react'
import styles from './Calculator.module.css'
import { Display } from './Display'
import { Keypad } from './Keypad'
import { actionForKey } from './keyboard'
import { useCalculator } from './useCalculator'

export function Calculator() {
  const [state, dispatch] = useCalculator()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // Enter on a focused button presses that button.
      if (event.key === 'Enter' && event.target instanceof HTMLButtonElement)
        return
      const action = actionForKey(event.key)
      if (!action) return
      event.preventDefault()
      dispatch(action)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [dispatch])

  return (
    <main className={styles.page}>
      <div className={styles.calculator}>
        <h1 className={styles.title}>Calculator</h1>
        <Display state={state} onRetry={() => dispatch({ type: 'retry' })} />
        <Keypad onPress={dispatch} />
      </div>
    </main>
  )
}
