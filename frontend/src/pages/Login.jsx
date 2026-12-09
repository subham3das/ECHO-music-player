import { useEffect } from 'react'
import { motion } from 'framer-motion'
import { Lock, Mail } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, Card, EchoLogo, ErrorMessage, Input } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuth } from '../hooks/useAuth'
import { isAppOnlyMode } from '../utils/nativeBridge'

export function Login() {
  const { login, isAuthenticated, isLoading, error, clearError } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const redirectTo = location.state?.from?.pathname || ROUTES.HOME

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: {
      email: '',
      password: '',
    },
  })

  useEffect(() => {
    clearError()
  }, [clearError])

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />
  }

  const onSubmit = async (values) => {
    try {
      await login(values)
      navigate(redirectTo, { replace: true })
    } catch {
      // Error surfaced via authStore
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-echo-bg echo-glow px-4 py-10">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="w-full max-w-md"
      >
        <div className="mb-8 flex flex-col items-center text-center">
          <EchoLogo to={isAppOnlyMode() ? null : ROUTES.PUBLIC} className="mb-3" />
          <h1 className="text-2xl font-bold tracking-tight text-echo-text">
            Sign in to Echo
          </h1>
          <p className="mt-1.5 text-sm text-echo-muted">
            Access your private music space
          </p>
        </div>

        <Card variant="glass" className="p-6 sm:p-7">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <ErrorMessage message={error} />

            <Input
              label="Email"
              type="email"
              placeholder="you@example.com"
              autoComplete="email"
              leftIcon={<Mail className="h-4 w-4" />}
              error={errors.email?.message}
              {...register('email', {
                required: 'Email is required',
                pattern: {
                  value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                  message: 'Enter a valid email address',
                },
              })}
            />

            <Input
              label="Password"
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              leftIcon={<Lock className="h-4 w-4" />}
              error={errors.password?.message}
              {...register('password', {
                required: 'Password is required',
              })}
            />

            <Button type="submit" isLoading={isLoading} className="w-full" size="lg">
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-echo-muted">
            Don&apos;t have an account?{' '}
            <Link
              to={ROUTES.REGISTER}
              className="font-medium text-echo-secondary hover:underline"
            >
              Create one
            </Link>
          </p>
        </Card>
      </motion.div>
    </div>
  )
}
