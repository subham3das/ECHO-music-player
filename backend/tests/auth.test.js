import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { createApp } from '../src/app.js'
import { connectDatabase, disconnectDatabase } from '../src/config/database.js'
import { validateEnv } from '../src/config/env.js'

describe('Echo Backend Auth & Foundation', () => {
  let mongoServer
  let httpServer
  let baseUrl

  before(async () => {
    mongoServer = await MongoMemoryServer.create()
    process.env.MONGODB_URI = mongoServer.getUri()
    process.env.JWT_SECRET = 'test-echo-jwt-secret'
    process.env.JWT_EXPIRE = '1h'
    process.env.NODE_ENV = 'test'

    const env = validateEnv()
    await connectDatabase(env.mongoUri)

    const app = createApp()
    await new Promise((resolve) => {
      httpServer = app.listen(0, () => {
        const { port } = httpServer.address()
        baseUrl = `http://127.0.0.1:${port}/api`
        resolve()
      })
    })
  })

  after(async () => {
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve))
    }
    await disconnectDatabase()
    if (mongoServer) {
      await mongoServer.stop()
    }
  })

  it('fails environment validation when required vars are missing', () => {
    assert.throws(() => validateEnv({}), /Missing required environment variables/)
  })

  it('responds to GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/health`)
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.success, true)
    assert.equal(body.status, 'ok')
  })

  it('registers, logs in, and accesses protected GET /api/auth/me', async () => {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Echo Tester',
        email: 'tester@echo.app',
        password: 'password123',
      }),
    })
    const regBody = await regRes.json()
    assert.equal(regRes.status, 201)
    assert.equal(regBody.success, true)
    assert.ok(regBody.data.token)
    assert.equal(regBody.data.user.email, 'tester@echo.app')
    assert.equal(regBody.data.user.password, undefined)

    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'tester@echo.app',
        password: 'password123',
      }),
    })
    const loginBody = await loginRes.json()
    assert.equal(loginRes.status, 200)
    assert.equal(loginBody.success, true)
    assert.ok(loginBody.data.token)

    const unauthRes = await fetch(`${baseUrl}/auth/me`)
    const unauthBody = await unauthRes.json()
    assert.equal(unauthRes.status, 401)
    assert.equal(unauthBody.success, false)

    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.data.token}` },
    })
    const meBody = await meRes.json()
    assert.equal(meRes.status, 200)
    assert.equal(meBody.success, true)
    assert.equal(meBody.data.user.email, 'tester@echo.app')
  })

  it('rejects invalid login/register payloads via Joi validator', async () => {
    const badRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A', email: 'not-an-email', password: '123' }),
    })
    const badBody = await badRes.json()
    assert.equal(badRes.status, 400)
    assert.equal(badBody.success, false)
  })
})
