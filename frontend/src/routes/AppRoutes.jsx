import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { NativeShellBridge } from '../components/common/NativeShellBridge'
import { Loader } from '../components/ui'
import { AuthSuspenseLoader } from '../components/ui/AuthSuspenseLoader'
import { ROUTES } from '../constants/routes'
import { AuthenticatedLayout } from '../layouts/AuthenticatedLayout'
import { getStoredToken } from '../services/api'
import { useAuthStore } from '../store/authStore'
import { isNativePlatform } from '../utils/nativeBridge'
import { ProtectedRoute } from './ProtectedRoute'

const LandingPage = lazy(() =>
  import('../pages/public/LandingPage').then((m) => ({ default: m.LandingPage })),
)
const PublicInfoPage = lazy(() =>
  import('../pages/public/PublicInfoPage').then((m) => ({ default: m.PublicInfoPage })),
)
const Login = lazy(() => import('../pages/Login').then((m) => ({ default: m.Login })))
const Register = lazy(() => import('../pages/Register').then((m) => ({ default: m.Register })))
const Home = lazy(() => import('../pages/Home').then((m) => ({ default: m.Home })))
const Library = lazy(() => import('../pages/Library').then((m) => ({ default: m.Library })))
const Browse = lazy(() => import('../pages/Browse').then((m) => ({ default: m.Browse })))
const SongDetails = lazy(() =>
  import('../pages/SongDetails').then((m) => ({ default: m.SongDetails })),
)
const Upload = lazy(() => import('../pages/Upload').then((m) => ({ default: m.Upload })))
const Favorites = lazy(() => import('../pages/Favorites').then((m) => ({ default: m.Favorites })))
const Playlists = lazy(() => import('../pages/Playlists').then((m) => ({ default: m.Playlists })))
const PlaylistDetail = lazy(() =>
  import('../pages/PlaylistDetail').then((m) => ({ default: m.PlaylistDetail })),
)
const YouTube = lazy(() => import('../pages/YouTube').then((m) => ({ default: m.YouTube })))
const Leaderboard = lazy(() =>
  import('../pages/Leaderboard').then((m) => ({ default: m.Leaderboard })),
)
const UploaderProfile = lazy(() =>
  import('../pages/UploaderProfile').then((m) => ({ default: m.UploaderProfile })),
)
const Settings = lazy(() => import('../pages/Settings').then((m) => ({ default: m.Settings })))

function RootEntry() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isInitializing = useAuthStore((state) => state.isInitializing)
  const hasStoredSession = Boolean(getStoredToken())

  if (isInitializing && hasStoredSession) {
    return <Loader fullScreen size="lg" label="Restoring session..." />
  }

  if (!isAuthenticated) {
    if (isNativePlatform()) {
      return <Navigate to={ROUTES.LOGIN} replace />
    }
    return (
      <Suspense fallback={<AuthSuspenseLoader />}>
        <LandingPage />
      </Suspense>
    )
  }

  return <AuthenticatedLayout />
}

export function AppRoutes() {
  return (
    <BrowserRouter>
      <NativeShellBridge />
      <Routes>
        <Route
          path="/welcome"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <LandingPage />
            </Suspense>
          }
        />
        <Route
          path="/about"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="about" />
            </Suspense>
          }
        />
        <Route
          path="/contact"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="contact" />
            </Suspense>
          }
        />
        <Route
          path="/privacy"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="privacy" />
            </Suspense>
          }
        />
        <Route
          path="/terms"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="terms" />
            </Suspense>
          }
        />
        <Route
          path="/cookies"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="cookies" />
            </Suspense>
          }
        />
        <Route
          path="/dmca"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="dmca" />
            </Suspense>
          }
        />
        <Route
          path="/guidelines"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="guidelines" />
            </Suspense>
          }
        />
        <Route
          path="/licenses"
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <PublicInfoPage docKey="licenses" />
            </Suspense>
          }
        />

        <Route
          path={ROUTES.LOGIN}
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <Login />
            </Suspense>
          }
        />
        <Route
          path={ROUTES.REGISTER}
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <Register />
            </Suspense>
          }
        />

        <Route element={<RootEntry />}>
          <Route path={ROUTES.HOME} element={<Home />} />
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route element={<AuthenticatedLayout />}>
            <Route path={ROUTES.LIBRARY} element={<Library />} />
            <Route path={ROUTES.BROWSE} element={<Browse />} />
            <Route path={`${ROUTES.SONG_DETAIL}/:id`} element={<SongDetails />} />
            <Route path={ROUTES.UPLOAD} element={<Upload />} />
            <Route path={ROUTES.FAVORITES} element={<Favorites />} />
            <Route path={ROUTES.PLAYLISTS} element={<Playlists />} />
            <Route path={`${ROUTES.PLAYLISTS}/:id`} element={<PlaylistDetail />} />
            <Route path={ROUTES.YOUTUBE} element={<YouTube />} />
            <Route path={ROUTES.LEADERBOARD} element={<Leaderboard />} />
            <Route path={`${ROUTES.UPLOADERS}/:userId`} element={<UploaderProfile />} />
            <Route path={ROUTES.SETTINGS} element={<Settings />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
      </Routes>
    </BrowserRouter>
  )
}
