import { App as CapApp } from '@capacitor/app'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Network } from '@capacitor/network'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { isAppSubdomain } from '../constants/routes.js'

const EchoMedia = typeof window !== 'undefined' ? registerPlugin('EchoMedia') : null

export function isNativePlatform() {
  return typeof window !== 'undefined' && Capacitor.isNativePlatform()
}

export function isNativeAndroid() {
  return isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export function isAppOnlyMode() {
  return isNativePlatform() || isAppSubdomain()
}

export function convertNativeFileSrc(fileUri) {
  if (!fileUri) return ''
  return isNativePlatform() ? Capacitor.convertFileSrc(fileUri) : fileUri
}

export function getEchoMediaPlugin() {
  return isNativeAndroid() ? EchoMedia : null
}

export async function hideNativeSplash() {
  if (!isNativePlatform()) return
  try {
    await SplashScreen.hide()
  } catch {
    // Ignore when splash screen already dismissed
  }
}

export async function syncNativeStatusBar(mode) {
  if (!isNativePlatform()) return
  const color = mode === 'light' ? '#F8F8FA' : '#09090B'
  try {
    const isLight = mode === 'light'
    await StatusBar.setOverlaysWebView({ overlay: false })
    await StatusBar.setStyle({ style: isLight ? Style.Light : Style.Dark })
    await StatusBar.setBackgroundColor({ color })
  } catch {
    // Ignore status bar unsupported error
  }
  try {
    await getEchoMediaPlugin()?.setSystemBarBackground?.({ color })
  } catch {
    // Ignore unsupported inset container styling
  }
}

export async function subscribeNativeBackButton(handler) {
  if (!isNativeAndroid()) return () => {}
  const listener = await CapApp.addListener('backButton', handler)
  return () => listener.remove()
}

export async function subscribeAppUrlOpen(handler) {
  if (!isNativePlatform()) return () => {}
  const listener = await CapApp.addListener('appUrlOpen', handler)
  return () => listener.remove()
}

export async function subscribeNetworkChanges(onChange) {
  if (typeof window === 'undefined') return () => {}

  const handleBrowserOnline = () => onChange(true)
  const handleBrowserOffline = () => onChange(false)
  window.addEventListener('online', handleBrowserOnline)
  window.addEventListener('offline', handleBrowserOffline)

  let capListener = null
  if (isNativePlatform()) {
    try {
      const initial = await Network.getStatus()
      onChange(Boolean(initial.connected))
      capListener = await Network.addListener('networkStatusChange', (status) => {
        onChange(Boolean(status.connected))
      })
    } catch {
      onChange(window.navigator?.onLine !== false)
    }
  } else {
    onChange(window.navigator?.onLine !== false)
  }

  return () => {
    window.removeEventListener('online', handleBrowserOnline)
    window.removeEventListener('offline', handleBrowserOffline)
    capListener?.remove?.()
  }
}
