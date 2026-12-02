import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'

const storeMap = new Map()
globalThis.localStorage = {
  getItem: (key) => (storeMap.has(key) ? storeMap.get(key) : null),
  setItem: (key, value) => storeMap.set(key, String(value)),
  removeItem: (key) => storeMap.delete(key),
  clear: () => storeMap.clear(),
}

// Vite uses import.meta.env; point api.js to the live E2E backend via dynamic import after polyfill
const { AUTH_TOKEN_KEY, setStoredToken } = await import('../src/services/api.js')
const { useAuthStore } = await import('../src/store/authStore.js')

describe('Frontend Auth Store & API Integration (live backend)', () => {
  after(() => {
    storeMap.clear()
  })

  it('starts unauthenticated when no token is stored', async () => {
    await useAuthStore.getState().initializeAuth()
    const state = useAuthStore.getState()
    assert.equal(state.isInitializing, false)
    assert.equal(state.isAuthenticated, false)
    assert.equal(state.user, null)
  })

  it('registers, persists session across refresh, logs out, and logs back in', async () => {
    const email = `fe-e2e-${Date.now()}@echo.app`
    const user = await useAuthStore.getState().register({
      name: 'Frontend Tester',
      email,
      password: 'password123',
    })

    assert.equal(user.email, email)
    assert.equal(useAuthStore.getState().isAuthenticated, true)
    assert.ok(localStorage.getItem(AUTH_TOKEN_KEY))

    // Simulate page refresh: wipe in-memory user/auth while token remains in localStorage
    useAuthStore.setState({ user: null, isAuthenticated: false, isInitializing: true })
    await useAuthStore.getState().initializeAuth()
    assert.equal(useAuthStore.getState().isInitializing, false)
    assert.equal(useAuthStore.getState().isAuthenticated, true)
    assert.equal(useAuthStore.getState().user.email, email)

    // Logout clears session
    useAuthStore.getState().logout()
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    assert.equal(useAuthStore.getState().user, null)
    assert.equal(localStorage.getItem(AUTH_TOKEN_KEY), null)

    // Login restores session
    const loggedInUser = await useAuthStore.getState().login({
      email,
      password: 'password123',
    })
    assert.equal(loggedInUser.email, email)
    assert.equal(useAuthStore.getState().isAuthenticated, true)

    // Invalid token clears invalid session via 401 interceptor
    setStoredToken('invalid.jwt.token')
    await useAuthStore.getState().initializeAuth()
    assert.equal(useAuthStore.getState().isAuthenticated, false)
    assert.equal(localStorage.getItem(AUTH_TOKEN_KEY), null)
  })
})
