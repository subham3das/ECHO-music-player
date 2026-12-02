import { api, setStoredToken } from './api.js'

export async function register(payload) {
  const response = await api.post('/auth/register', payload)
  const { user, token } = response.data.data
  setStoredToken(token)
  return { user, token }
}

export async function login(payload) {
  const response = await api.post('/auth/login', payload)
  const { user, token } = response.data.data
  setStoredToken(token)
  return { user, token }
}

export function logout() {
  setStoredToken(null)
}

export async function getCurrentUser() {
  const response = await api.get('/auth/me')
  return response.data.data.user
}
