import { useEffect, useRef, useState } from 'react'
import { usePlayerStore } from '../../store/playerStore.js'
import { getEchoMediaPlugin, isNativeAndroid } from '../../utils/nativeBridge.js'
import { Button, Modal } from '../ui'

const BATTERY_PROMPTED_KEY = 'echo-battery-optimization-prompted'

export function BackgroundPermissionPrompt() {
  const currentTrack = usePlayerStore((state) => state.currentTrack)
  const isPlaying = usePlayerStore((state) => state.isPlaying)

  const checkedThisSessionRef = useRef(false)
  const mountedRef = useRef(true)
  const [showBatteryModal, setShowBatteryModal] = useState(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!isNativeAndroid()) return
    if (!currentTrack || currentTrack.type !== 'audio' || !isPlaying) return
    if (checkedThisSessionRef.current) return
    checkedThisSessionRef.current = true

    const plugin = getEchoMediaPlugin()
    if (!plugin) return

    const checkPermissions = async () => {
      try {
        await plugin.ensureNotificationPermission()
      } catch {
        // Continue cleanly if user dismisses notification prompt
      }

      if (!mountedRef.current) return
      try {
        if (localStorage.getItem(BATTERY_PROMPTED_KEY) === '1') return
      } catch {
        return
      }

      try {
        const battery = await plugin.isBatteryOptimizationIgnored()
        if (mountedRef.current && battery?.supported && !battery?.ignoring) {
          setShowBatteryModal(true)
        }
      } catch {
        // Ignore on devices without battery optimization settings
      }
    }

    checkPermissions()
  }, [currentTrack, isPlaying])

  const dismissPrompt = () => {
    try {
      localStorage.setItem(BATTERY_PROMPTED_KEY, '1')
    } catch {
      // Ignore storage error
    }
    setShowBatteryModal(false)
  }

  const handleAllow = async () => {
    dismissPrompt()
    try {
      await getEchoMediaPlugin()?.openBatteryOptimizationSettings()
    } catch {
      // Ignore if OEM settings unavailable
    }
  }

  return (
    <Modal
      isOpen={showBatteryModal}
      onClose={dismissPrompt}
      title="Background playback"
      footer={
        <>
          <Button variant="ghost" onClick={dismissPrompt}>
            Not now
          </Button>
          <Button onClick={handleAllow}>Allow</Button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-echo-text">
        Allow Echo to run in background for uninterrupted music playback.
      </p>
    </Modal>
  )
}
