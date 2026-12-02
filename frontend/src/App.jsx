import { useEffect } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { ErrorBoundary } from './components/common/ErrorBoundary'
import { ThemeSync } from './components/common/ThemeSync'
import { ToastContainer } from './components/common/ToastContainer'
import { AppRoutes } from './routes/AppRoutes'
import { queryClient } from './services/queryClient'
import { useAuthStore } from './store/authStore'

export function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth)

  useEffect(() => {
    initializeAuth()
  }, [initializeAuth])

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeSync />
        <AppRoutes />
        <ToastContainer />
      </QueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
