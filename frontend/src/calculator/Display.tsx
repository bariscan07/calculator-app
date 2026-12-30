import { useEffect, useRef, useState, type CSSProperties } from 'react'
import {
  finalResult,
  mainText,
  nextStep,
  pendingText,
  type CalculatorState,
} from './calculatorState'
import styles from './Display.module.css'

const SLOW_MS = 500

interface DisplayProps {
  state: CalculatorState
  onRetry: () => void
}

export function Display({ state, onRetry }: DisplayProps) {
  const { failure, hint } = state
  const text = mainText(state)
  const result = finalResult(state)
  const isSlow = useIsSlow(nextStep(state) !== null)
  const displayRef = useRef<HTMLElement>(null)

  function retry() {
    // The button is about to disappear, and would take the focus with it.
    displayRef.current?.focus()
    onRetry()
  }

  return (
    <section
      ref={displayRef}
      className={styles.display}
      aria-label="Display"
      tabIndex={-1}
    >
      <p className={styles.pending} data-testid="pending">
        {pendingText(state)}
      </p>
      <p
        className={styles.main}
        style={{ '--length': text.length } as CSSProperties}
        data-testid="main"
      >
        {text}
      </p>
      <div className={styles.message}>
        <div>
          <p role="status">{hint ?? (isSlow && 'Calculating…')}</p>
          {/* There is room for one message, and a hint is the newer one. */}
          <p
            role="alert"
            className={hint ? styles.visuallyHidden : styles.error}
          >
            {failure?.message}
          </p>
        </div>
        {failure?.kind === 'unavailable' && (
          <button type="button" className={styles.retry} onClick={retry}>
            Try again
          </button>
        )}
      </div>
      <p role="status" className={styles.visuallyHidden}>
        {result !== null && `Result: ${result}`}
      </p>
    </section>
  )
}

/**
 * Whether loading has gone on long enough to mention. Fast answers would
 * otherwise make the text flicker and screen readers announce every request.
 */
function useIsSlow(isLoading: boolean): boolean {
  const [isSlow, setIsSlow] = useState(false)

  useEffect(() => {
    if (!isLoading) return
    const timer = setTimeout(() => setIsSlow(true), SLOW_MS)
    return () => {
      clearTimeout(timer)
      setIsSlow(false)
    }
  }, [isLoading])

  return isLoading && isSlow
}
