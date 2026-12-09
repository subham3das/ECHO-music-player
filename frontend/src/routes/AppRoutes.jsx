import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { NativeShellBridge } from '../components/common/NativeShellBridge'
import { AuthSuspenseLoader } from '../components/ui/AuthSuspenseLoader'
import { ROUTES } from '../constants/routes'
import { AppLayout } from '../layouts/AppLayout'
import { isAppOnlyMode } from '../utils/nativeBridge'
import { ProtectedRoute } from './ProtectedRoute'

const MarketingLayout = lazy(() =>
  import('../layouts/MarketingLayout').then((m) => ({ default: m.MarketingLayout })),
)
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

const APP_PROTECTED_ROUTES = (
  <Route element={<ProtectedRoute />}>
    <Route element={<AppLayout />}>
      <Route path={ROUTES.HOME} element={<Home />} />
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
)

export function AppRoutes() {
  const appOnly = isAppOnlyMode()

  if (appOnly) {
    return (
      <BrowserRouter>
        <NativeShellBridge />
        <Routes>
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

          {APP_PROTECTED_ROUTES}

          <Route path="/" element={<Navigate to={ROUTES.HOME} replace />} />
          <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
        </Routes>
      </BrowserRouter>
    )
  }

  return (
    <BrowserRouter>
      <NativeShellBridge />
      <Routes>
        <Route
          element={
            <Suspense fallback={<AuthSuspenseLoader />}>
              <MarketingLayout />
            </Suspense>
          }
        >
          <Route path={ROUTES.PUBLIC} element={<LandingPage />} />
          <Route path="/about" element={<PublicInfoPage docKey="about" />} />
          <Route path="/contact" element={<PublicInfoPage docKey="contact" />} />
          <Route path="/privacy" element={<PublicInfoPage docKey="privacy" />} />
          <Route path="/terms" element={<PublicInfoPage docKey="terms" />} />
          <Route path="/cookies" element={<PublicInfoPage docKey="cookies" />} />
          <Route path="/dmca" element={<PublicInfoPage docKey="dmca" />} />
          <Route path="/guidelines" element={<PublicInfoPage docKey="guidelines" />} />
          <Route path="/licenses" element={<PublicInfoPage docKey="licenses" />} />
        </Route>

        <Route path="/welcome" element={<Navigate to={ROUTES.PUBLIC} replace />} />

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

        {APP_PROTECTED_ROUTES}

        <Route path="*" element={<Navigate to={ROUTES.PUBLIC} replace />} />
      </Routes>
    </BrowserRouter>
  )
}
