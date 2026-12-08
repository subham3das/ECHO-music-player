import { useEffect } from 'react'
import { App as CapApp } from '@capacitor/app'
import { useLocation, useNavigate } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { usePlayerStore } from '../../store/playerStore.js'
import {
  getEchoMediaPlugin,
  hideNativeSplash,
  isNativeAndroid,
  subscribeAppUrlOpen,
  subscribeNativeBackButton,
} from '../../utils/nativeBridge.js'
import { pushShareIntent } from '../../utils/shareIntent.js'

function isYoutubeLink(url) {
  return typeof url === 'string' && /(?:youtube\.com|youtu\.be)/i.test(url)
}

export function NativeShellBridge() {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    hideNativeSplash()
  }, [])

  useEffect(() => {
    let cleanupBack = () => {}
    subscribeNativeBackButton(({ canGoBack }) => {
      const playerState = usePlayerStore.getState()
      if (playerState.isQueueOpen) {
        playerState.setQueueOpen(false)
        return
      }
      if (playerState.isExpanded) {
        playerState.setExpanded(false)
        return
      }
      if (
        canGoBack &&
        location.pathname !== ROUTES.PUBLIC &&
        location.pathname !== ROUTES.HOME &&
        location.pathname !== ROUTES.LOGIN
      ) {
        navigate(-1)
        return
      }
      CapApp.minimizeApp().catch(() => {})
    }).then((unsub) => {
      cleanupBack = unsub
    })

    return () => {
      cleanupBack()
    }
  }, [navigate, location.pathname])

  useEffect(() => {
    if (!isNativeAndroid()) return undefined

    const handleSharePayload = (payload) => {
      if (!payload) return
      if (payload.type === 'youtube' && payload.url) {
        pushShareIntent({ type: 'youtube', url: payload.url })
        navigate(ROUTES.YOUTUBE)
      } else if (payload.type === 'audio' && payload.fileUri) {
        pushShareIntent(payload)
        navigate(ROUTES.UPLOAD)
      }
    }

    const plugin = getEchoMediaPlugin()
    let shareSubPromise = null
    if (plugin) {
      shareSubPromise = plugin.addListener('shareIntentReceived', handleSharePayload)
      plugin
        .getPendingShareIntent()
        .then((res) => {
          if (res?.share) handleSharePayload(res.share)
        })
        .catch(() => {})
    }

    let cleanupUrlOpen = () => {}
    subscribeAppUrlOpen(({ url }) => {
      if (!url) return
      if (isYoutubeLink(url)) {
        handleSharePayload({ type: 'youtube', url })
        return
      }
      if (url.startsWith('echo://')) {
        const path = url.replace(/^echo:\/\//, '/')
        navigate(path || ROUTES.HOME)
      }
    }).then((unsub) => {
      cleanupUrlOpen = unsub
    })

    return () => {
      shareSubPromise?.then((h) => h?.remove?.()).catch(() => {})
      cleanupUrlOpen()
    }
  }, [navigate])

  return null
}
