/** The operations the backend supports. */
export type Operation = 'add' | 'subtract' | 'multiply' | 'divide'

export interface Calculation {
  /** Every digit the backend keeps. Send this back when calculating further. */
  value: string
  /** The same number, rounded by the backend for people to read. */
  display: string
}

export interface Failure {
  /**
   * `rejected`: the service answered, and refused this calculation.
   * `unavailable`: the service did not give a usable answer, so trying again
   * may help.
   */
  kind: 'rejected' | 'unavailable'
  message: string
}

export type Outcome =
  { ok: true; calculation: Calculation } | { ok: false; failure: Failure }

const TIMEOUT_MS = 10_000

const UNREACHABLE = unavailable(
  "Can't reach the calculator service. Nothing was lost.",
)
const UNEXPECTED = unavailable(
  'The calculator service sent an unexpected answer.',
)

/**
 * Asks the backend for one calculation. Failures are returned, not thrown.
 * Aborting `signal` also returns a failure, which the caller should ignore.
 */
export async function calculate(
  operation: Operation,
  operands: readonly string[],
  signal: AbortSignal,
): Promise<Outcome> {
  let status: number
  let text: string
  try {
    const response = await fetch('/api/v1/calculate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operation, operands }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    })
    status = response.status
    text = await response.text()
  } catch {
    return UNREACHABLE
  }

  const body = parseJson(text)
  if (status === 200) {
    const calculation = readCalculation(body)
    return calculation ? { ok: true, calculation } : UNEXPECTED
  }

  const message = readErrorMessage(body)
  if (message === null) {
    // A 5xx without the API's error shape comes from a proxy in front of it.
    return status >= 500 ? UNREACHABLE : UNEXPECTED
  }
  return status >= 500
    ? unavailable(message)
    : { ok: false, failure: { kind: 'rejected', message } }
}

function unavailable(message: string): Outcome {
  return { ok: false, failure: { kind: 'unavailable', message } }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function readCalculation(body: unknown): Calculation | null {
  if (!isRecord(body)) return null
  const { result, display } = body
  if (typeof result !== 'string' || typeof display !== 'string') return null
  return { value: result, display }
}

function readErrorMessage(body: unknown): string | null {
  if (!isRecord(body) || !isRecord(body.error)) return null
  const { message } = body.error
  return typeof message === 'string' ? message : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
