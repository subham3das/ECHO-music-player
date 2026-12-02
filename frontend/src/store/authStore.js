import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { getStoredToken, setStoredToken, setUnauthorizedHandler } from '../services/api.js'
import * as authService from '../services/authService.js'
import { useFavoriteStore } from './favoriteStore.js'
import { useLibraryStore } from './libraryStore.js'
import { usePlayerStore } from './playerStore.js'
import { usePlaylistStore } from './playlistStore.js'
import { useSongStore } from './songStore.js'
import { useYoutubeStore } from './youtubeStore.js'
import { getErrorMessage } from '../utils/errors.js'

const INITIAL_STATE = {
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: false,
  isInitializing: true,
  error: null,
}

export const useAuthStore = create()(
  persist(
    (set, get) => ({
      ...INITIAL_STATE,

      clearError: () => set({ error: null }),

      register: async (payload) => {
        set({ isLoading: true, error: null })
        try {
          const { user, token } = await authService.register(payload)
          set({
            user,
            token,
            isAuthenticated: true,
            isLoading: false,
            error: null,
          })
          return user
        } catch (error) {
          const message = getErrorMessage(error, 'Registration failed.')
          set({ isLoading: false, error: message })
          throw error
        }
      },

      login: async (payload) => {
        set({ isLoading: true, error: null })
        try {
          const { user, token } = await authService.login(payload)
          set({
            user,
            token,
            isAuthenticated: true,
            isLoading: false,
            error: null,
          })
          return user
        } catch (error) {
          const message = getErrorMessage(error, 'Login failed.')
          set({ isLoading: false, error: message })
          throw error
        }
      },

      logout: () => {
        authService.logout()
        usePlayerStore.getState().resetPlayer()
        useLibraryStore.getState().clearLibrary()
        useSongStore.getState().clearSongs()
        usePlaylistStore.getState().clearPlaylists()
        useFavoriteStore.getState().clearFavorites()
        useYoutubeStore.getState().clearTracks()
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          isLoading: false,
          error: null,
        })
      },

      fetchUser: async () => {
        set({ isLoading: true, error: null })
        try {
          const user = await authService.getCurrentUser()
          set({ user, isAuthenticated: true, isLoading: false })
          return user
        } catch (error) {
          authService.logout()
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            isLoading: false,
            error: getErrorMessage(error, 'Session validation failed.'),
          })
          throw error
        }
      },

      initializeAuth: async () => {
        const storedToken = getStoredToken() || get().token
        if (!storedToken) {
          authService.logout()
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            isInitializing: false,
          })
          return
        }

        setStoredToken(storedToken)
        const cachedUser = get().user
        // Render cached session immediately so slow networks never freeze on splash
        if (cachedUser) {
          set({
            token: storedToken,
            isAuthenticated: true,
            isInitializing: false,
            error: null,
          })
        } else {
          set({ isInitializing: true })
        }

        try {
          const user = await authService.getCurrentUser()
          set({
            user,
            token: storedToken,
            isAuthenticated: true,
            isInitializing: false,
            error: null,
          })
        } catch (error) {
          const isAuthRejection = error?.status === 401 || error?.status === 403
          if (!isAuthRejection && (cachedUser || get().user)) {
            set({
              token: storedToken,
              isAuthenticated: true,
              isInitializing: false,
            })
            return
          }
          authService.logout()
          set({
            user: null,
            token: null,
            isAuthenticated: false,
            isInitializing: false,
          })
        }
      },
    }),
    {
      name: 'echo-auth-storage',
      partialize: (state) => ({
        user: state.user,
        token: state.token,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
)

setUnauthorizedHandler(() => {
  useAuthStore.getState().logout()
})
