import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { NativeShellBridge } from '../components/common/NativeShellBridge'
import { Loader } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { AuthenticatedLayout } from '../layouts/AuthenticatedLayout'
import { ProtectedRoute } from './ProtectedRoute'

const Login = lazy(() => import('../pages/Login').then((m) => ({ default: m.Login })))
const Register = lazy(() => import('../pages/Register').then((m) => ({ default: m.Register })))
const Home = lazy(() => import('../pages/Home').then((m) => ({ default: m.Home })))
const Library = lazy(() => import('../pages/Library').then((m) => ({ default: m.Library })))
const Upload = lazy(() => import('../pages/Upload').then((m) => ({ default: m.Upload })))
const Favorites = lazy(() => import('../pages/Favorites').then((m) => ({ default: m.Favorites })))
const Playlists = lazy(() => import('../pages/Playlists').then((m) => ({ default: m.Playlists })))
const PlaylistDetail = lazy(() =>
  import('../pages/PlaylistDetail').then((m) => ({ default: m.PlaylistDetail })),
)
const YouTube = lazy(() => import('../pages/YouTube').then((m) => ({ default: m.YouTube })))
const Settings = lazy(() => import('../pages/Settings').then((m) => ({ default: m.Settings })))

export function AppRoutes() {
  return (
    <BrowserRouter>
      <NativeShellBridge />
      <Suspense fallback={<Loader fullScreen size="lg" label="Loading Echo..." />}>
        <Routes>
          <Route path={ROUTES.LOGIN} element={<Login />} />
          <Route path={ROUTES.REGISTER} element={<Register />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AuthenticatedLayout />}>
              <Route path={ROUTES.HOME} element={<Home />} />
              <Route path={ROUTES.LIBRARY} element={<Library />} />
              <Route path={ROUTES.UPLOAD} element={<Upload />} />
              <Route path={ROUTES.FAVORITES} element={<Favorites />} />
              <Route path={ROUTES.PLAYLISTS} element={<Playlists />} />
              <Route path={`${ROUTES.PLAYLISTS}/:id`} element={<PlaylistDetail />} />
              <Route path={ROUTES.YOUTUBE} element={<YouTube />} />
              <Route path={ROUTES.SETTINGS} element={<Settings />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to={ROUTES.HOME} replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
