// Security regression: /api/ai/filter calls a paid vision model per
// request and must never be an open proxy. Anonymous and cross-origin
// callers are rejected before any model invocation; authenticated
// callers are rate-limited per user.
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {NextRequest} from 'next/server'

const mocks = vi.hoisted(() => ({
  getNativeUser: vi.fn(),
  rateLimit: vi.fn(),
  generateText: vi.fn(),
}))

vi.mock('@/lib/native/auth', () => ({
  getNativeUser: mocks.getNativeUser,
  rateLimit: mocks.rateLimit,
}))
vi.mock('ai', () => ({
  generateText: mocks.generateText,
  Output: {object: (schema: unknown) => schema},
}))

import {POST} from './route'

const BODY = JSON.stringify({image: 'data:image/jpeg;base64,/9j/abc'})

function req(origin?: string) {
  return new NextRequest('https://spaktok.example/api/ai/filter', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(origin ? {origin} : {}),
    },
    body: BODY,
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getNativeUser.mockResolvedValue(null)
  mocks.rateLimit.mockResolvedValue(true)
  mocks.generateText.mockResolvedValue({output: {presetId: 'original'}})
})

describe('POST /api/ai/filter guards', () => {
  it('rejects cross-origin callers before auth or model access', async () => {
    const res = await POST(req('https://evil.example'))
    expect(res.status).toBe(403)
    expect(mocks.getNativeUser).not.toHaveBeenCalled()
    expect(mocks.generateText).not.toHaveBeenCalled()
  })

  it('rejects anonymous callers without a session', async () => {
    const res = await POST(req('https://spaktok.example'))
    expect(res.status).toBe(401)
    expect(mocks.rateLimit).not.toHaveBeenCalled()
    expect(mocks.generateText).not.toHaveBeenCalled()
  })

  it('enforces the per-user rate limit for authenticated callers', async () => {
    mocks.getNativeUser.mockResolvedValue({id: 'user-1', email: 'a@b.c', username: 'a'})
    mocks.rateLimit.mockResolvedValue(false)
    const res = await POST(req('https://spaktok.example'))
    expect(res.status).toBe(429)
    expect(mocks.rateLimit).toHaveBeenCalledWith('ai-filter:user-1', 30)
    expect(mocks.generateText).not.toHaveBeenCalled()
  })

  it('allows an authenticated same-origin caller within budget', async () => {
    mocks.getNativeUser.mockResolvedValue({id: 'user-1', email: 'a@b.c', username: 'a'})
    const res = await POST(req('https://spaktok.example'))
    expect(res.status).toBe(200)
    expect(mocks.generateText).toHaveBeenCalledOnce()
  })
})
