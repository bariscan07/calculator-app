import { expect, test, vi } from 'vitest'
import { calculate } from './calculatorApi'

function respondWith(status: number, body: string) {
  const fetchMock = vi.fn<typeof fetch>(
    async () => new Response(body, { status }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function add(signal = new AbortController().signal) {
  return calculate('add', ['0.1', '0.2'], signal)
}

test('sends the operation and operands, and reads the result', async () => {
  const fetchMock = respondWith(200, '{"result":"0.30","display":"0.3"}')

  expect(await add()).toEqual({
    ok: true,
    calculation: { value: '0.30', display: '0.3' },
  })

  const [url, init] = fetchMock.mock.calls[0]!
  expect(url).toBe('/api/v1/calculate')
  expect(init).toMatchObject({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"operation":"add","operands":["0.1","0.2"]}',
  })
})

test('reports a refused calculation with the message from the service', async () => {
  respondWith(422, '{"error":{"code":"result_out_of_range","message":"Big."}}')

  expect(await add()).toEqual({
    ok: false,
    failure: { kind: 'rejected', message: 'Big.' },
  })
})

test('treats an internal error as temporary', async () => {
  respondWith(500, '{"error":{"code":"internal_error","message":"Oops."}}')

  expect(await add()).toEqual({
    ok: false,
    failure: { kind: 'unavailable', message: 'Oops.' },
  })
})

test('reports a network failure as unreachable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('failed')))

  expect(await add()).toMatchObject({
    failure: {
      kind: 'unavailable',
      message: expect.stringContaining("Can't reach"),
    },
  })
})

test.each([
  ['an empty 500 from a proxy', 500, ''],
  ['an HTML 502 from a proxy', 502, '<h1>Bad gateway</h1>'],
])('reports %s as unreachable', async (_, status, body) => {
  respondWith(status, body)

  expect(await add()).toMatchObject({
    failure: {
      kind: 'unavailable',
      message: expect.stringContaining("Can't reach"),
    },
  })
})

test.each([
  ['HTML with status 200', 200, '<!doctype html>'],
  ['null', 200, 'null'],
  ['a numeric result', 200, '{"result":3,"display":"3"}'],
  ['a missing display value', 200, '{"result":"3"}'],
  ['an error without a message', 400, '{"error":{"code":"x"}}'],
  ['an error of the wrong type', 400, '{"error":"bad"}'],
])('does not trust %s', async (_, status, body) => {
  respondWith(status, body)

  expect(await add()).toMatchObject({
    failure: {
      kind: 'unavailable',
      message: expect.stringContaining('unexpected answer'),
    },
  })
})

test('stops the request when the caller aborts', async () => {
  const fetchMock = respondWith(200, '{"result":"3","display":"3"}')
  const controller = new AbortController()

  await add(controller.signal)
  const signal = fetchMock.mock.calls[0]![1]!.signal!
  expect(signal.aborted).toBe(false)
  controller.abort()

  expect(signal.aborted).toBe(true)
})
