import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { Calculator } from './Calculator'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status })
}

function result(value: string, display = value): Response {
  return json(200, { result: value, display })
}

/** Makes the next request wait until the returned function is called. */
function holdNextRequest(): (response: Response) => void {
  let respond: (response: Response) => void = () => {}
  fetchMock.mockReturnValueOnce(
    new Promise((resolve) => {
      respond = resolve
    }),
  )
  return (response) => respond(response)
}

function sentBody(call: number): unknown {
  return JSON.parse(String(fetchMock.mock.calls[call]?.[1]?.body))
}

function setup() {
  render(<Calculator />)
  const user = userEvent.setup()
  return {
    user,
    async click(...names: string[]) {
      for (const name of names) {
        await user.click(screen.getByRole('button', { name }))
      }
    },
  }
}

const main = () => screen.getByTestId('main')
const pending = () => screen.getByTestId('pending')

test('adds two numbers with the buttons', async () => {
  fetchMock.mockResolvedValueOnce(result('0.3'))
  const { click } = setup()

  await click('0', 'Decimal point', '1', 'Add')
  await click('0', 'Decimal point', '2', 'Equals')

  expect(await screen.findByText('Result: 0.3')).toHaveRole('status')
  expect(main()).toHaveTextContent('0.3')
  expect(sentBody(0)).toEqual({ operation: 'add', operands: ['0.1', '0.2'] })
})

test('adds two numbers with the keyboard', async () => {
  fetchMock.mockResolvedValueOnce(result('46'))
  const { user } = setup()

  await user.keyboard('123{Backspace}+34{Enter}')

  expect(await screen.findByText('Result: 46')).toBeInTheDocument()
  expect(sentBody(0)).toEqual({ operation: 'add', operands: ['12', '34'] })
})

test.each([
  { name: 'Subtract', key: '-', symbol: '−', operation: 'subtract' },
  { name: 'Multiply', key: '*', symbol: '×', operation: 'multiply' },
  { name: 'Divide', key: '/', symbol: '÷', operation: 'divide' },
])(
  '$name works from the keypad and the keyboard',
  async ({ name, key, symbol, operation }) => {
    fetchMock.mockImplementation(async () => result('2'))
    const { user, click } = setup()

    await click('8', name)
    expect(pending()).toHaveTextContent(`8 ${symbol}`)
    await click('4', 'Equals')
    expect(await screen.findByText('Result: 2')).toBeInTheDocument()

    await user.keyboard(`{Escape}8${key}4=`)
    expect(await screen.findByText('Result: 2')).toBeInTheDocument()

    const expected = { operation, operands: ['8', '4'] }
    expect(sentBody(0)).toEqual(expected)
    expect(sentBody(1)).toEqual(expected)
  },
)

test('sends the full value, not the rounded one, when chaining', async () => {
  fetchMock
    .mockResolvedValueOnce(result('0.99999', '1'))
    .mockResolvedValueOnce(result('2'))
  const { user } = setup()

  await user.keyboard('1+2=')
  expect(await screen.findByText('Result: 1')).toBeInTheDocument()
  await user.keyboard('+1=')

  expect(await screen.findByText('Result: 2')).toBeInTheDocument()
  expect(sentBody(1)).toEqual({ operation: 'add', operands: ['0.99999', '1'] })
})

test('Enter means equals after clicking a key', async () => {
  fetchMock.mockResolvedValueOnce(result('5'))
  const { user, click } = setup()

  await click('2', 'Add', '3')
  await user.keyboard('{Enter}')

  expect(await screen.findByText('Result: 5')).toBeInTheDocument()
})

test('Enter presses a key that was focused with Tab', async () => {
  const { user } = setup()

  await user.tab()
  await user.tab()
  await user.tab()
  await user.tab()
  expect(screen.getByRole('button', { name: '7' })).toHaveFocus()
  await user.keyboard('{Enter}')

  expect(main()).toHaveTextContent('7')
})

test('leaves browser shortcuts alone', async () => {
  const { user } = setup()

  await user.keyboard('{Control>}5{/Control}')

  expect(main()).toHaveTextContent('0')
})

test('shows that it is calculating, and accepts typing meanwhile', async () => {
  const respond = holdNextRequest()
  fetchMock.mockResolvedValueOnce(result('9'))
  const { user } = setup()

  await user.keyboard('2+3+4')
  expect(await screen.findByText('Calculating…')).toHaveRole('status')
  expect(main()).toHaveTextContent('4')

  respond(result('5'))
  await vi.waitFor(() => expect(pending()).toHaveTextContent('5 +'))
  expect(main()).toHaveTextContent('4')
  expect(screen.queryByText('Calculating…')).not.toBeInTheDocument()

  await user.keyboard('=')
  expect(await screen.findByText('Result: 9')).toBeInTheDocument()
})

test('does not announce that it is calculating when the answer is fast', async () => {
  const respond = holdNextRequest()
  const { user } = setup()

  await user.keyboard('2+3=')
  expect(screen.queryByText('Calculating…')).not.toBeInTheDocument()

  respond(result('5'))
  expect(await screen.findByText('Result: 5')).toBeInTheDocument()
})

test('a late answer does not replace a newer calculation', async () => {
  const respondToOld = holdNextRequest()
  fetchMock.mockResolvedValueOnce(result('11'))
  const { user } = setup()

  await user.keyboard('2+3={Escape}')
  expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  await user.keyboard('5+6=')
  expect(await screen.findByText('Result: 11')).toBeInTheDocument()
  respondToOld(result('5'))
  await new Promise((resolve) => setTimeout(resolve, 0))

  expect(main()).toHaveTextContent('11')
})

test('keeps the calculation when the service is down, and can retry', async () => {
  fetchMock
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(result('5'))
  const { user, click } = setup()

  await user.keyboard('2+3=')
  await vi.waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent(/can't reach/i),
  )
  expect(pending()).toHaveTextContent('2 + 3')

  await click('Try again')
  expect(await screen.findByText('Result: 5')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toBeEmptyDOMElement()
})

test('trying again moves focus to the display, not to nowhere', async () => {
  fetchMock
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(result('5'))
  const { user } = setup()
  const display = screen.getByRole('region', { name: 'Display' })

  await user.keyboard('2+3=')
  await screen.findByRole('button', { name: 'Try again' })
  await user.tab()
  await user.keyboard('{Enter}')
  expect(display).toHaveFocus()

  // It failed again. The button is the next Tab stop.
  const retry = await screen.findByRole('button', { name: 'Try again' })
  await user.tab()
  expect(retry).toHaveFocus()
  await user.keyboard('{Enter}')

  expect(await screen.findByText('Result: 5')).toBeInTheDocument()
  expect(display).toHaveFocus()
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

test('typing while the service is down explains how to go on', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const { user } = setup()

  await user.keyboard('2+3=')
  await screen.findByRole('button', { name: 'Try again' })
  await user.keyboard('7')

  expect(screen.getByText('Try again, or clear to start over.')).toHaveRole(
    'status',
  )
  expect(pending()).toHaveTextContent('2 + 3')
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
})

test('shows why a calculation was refused, without offering a retry', async () => {
  const message = 'The result is too large or too close to zero.'
  fetchMock.mockResolvedValueOnce(
    json(422, { error: { code: 'result_out_of_range', message } }),
  )
  const { user } = setup()

  await user.keyboard('2+3=')

  await vi.waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent(message),
  )
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument()
})

test('a division by zero can be corrected with backspace', async () => {
  const message = "Can't divide by zero."
  fetchMock
    .mockResolvedValueOnce(
      json(422, { error: { code: 'division_by_zero', message } }),
    )
    .mockResolvedValueOnce(result('4'))
  const { user } = setup()

  await user.keyboard('8/0=')
  await vi.waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent(message),
  )
  expect(pending()).toHaveTextContent('8 ÷ 0')

  await user.keyboard('{Backspace}2=')
  expect(await screen.findByText('Result: 4')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toBeEmptyDOMElement()
  expect(sentBody(1)).toEqual({ operation: 'divide', operands: ['8', '2'] })
})

test('explains a missing number without calling the service', async () => {
  const { user } = setup()

  await user.keyboard('2+=')

  expect(screen.getByText('Enter a number after +')).toHaveRole('status')
  expect(fetchMock).not.toHaveBeenCalled()
})
