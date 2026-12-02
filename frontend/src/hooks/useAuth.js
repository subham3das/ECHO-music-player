import { useAuthStore } from '../store/authStore'
import { classifyError, getErrorMessage } from '../utils/errors'
import { useToast } from './useToast'

export function useAuth() {
  const user = useAuthStore((state) => state.user)
  const token = useAuthStore((state) => state.token)
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isLoading = useAuthStore((state) => state.isLoading)
  const isInitializing = useAuthStore((state) => state.isInitializing)
  const error = useAuthStore((state) => state.error)
  const registerAction = useAuthStore((state) => state.register)
  const loginAction = useAuthStore((state) => state.login)
  const logoutAction = useAuthStore((state) => state.logout)
  const fetchUser = useAuthStore((state) => state.fetchUser)
  const clearError = useAuthStore((state) => state.clearError)
  const toast = useToast()

  const handleAuthError = (err, fallback) => {
    const type = classifyError(err)
    const message = getErrorMessage(err, fallback)
    if (type === 'network') {
      toast.error('Connection issue', message)
    }
    return message
  }

  const register = async (payload) => {
    try {
      const registeredUser = await registerAction(payload)
      toast.success('Account created', `Welcome to Echo, ${registeredUser.name}.`)
      return registeredUser
    } catch (err) {
      handleAuthError(err, 'Unable to create account.')
      throw err
    }
  }

  const login = async (payload) => {
    try {
      const signedInUser = await loginAction(payload)
      toast.success('Welcome back', `Signed in as ${signedInUser.name}.`)
      return signedInUser
    } catch (err) {
      handleAuthError(err, 'Unable to sign in.')
      throw err
    }
  }

  const logout = () => {
    logoutAction()
    toast.info('Signed out', 'Your session has been cleared.')
  }

  return {
    user,
    token,
    isAuthenticated,
    isLoading,
    isInitializing,
    error,
    register,
    login,
    logout,
    fetchUser,
    clearError,
  }
}
