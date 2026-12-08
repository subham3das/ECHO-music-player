import { useState } from 'react'
import { motion } from 'framer-motion'
import { cn } from '../../utils/cn'
import { triggerHaptic } from '../../utils/haptics.js'

export function MotionPlayerButton({
  onClick,
  ariaLabel,
  title,
  ariaPressed,
  disabled = false,
  className,
  children,
  haptic = 'light',
}) {
  const [rippleKey, setRippleKey] = useState(0)

  const handleClick = (e) => {
    if (disabled) return
    triggerHaptic(haptic)
    setRippleKey((k) => k + 1)
    onClick?.(e)
  }

  return (
    <motion.button
      type="button"
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.86 }}
      whileHover={disabled ? undefined : { scale: 1.06 }}
      transition={{ type: 'spring', stiffness: 460, damping: 24 }}
      onClick={handleClick}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      title={title}
      className={cn(
        'relative flex shrink-0 touch-manipulation cursor-pointer items-center justify-center overflow-hidden rounded-full select-none disabled:cursor-not-allowed disabled:opacity-45',
        className,
      )}
    >
      {rippleKey > 0 && (
        <motion.span
          key={rippleKey}
          aria-hidden="true"
          initial={{ opacity: 0.38, scale: 0.25 }}
          animate={{ opacity: 0, scale: 1.55 }}
          transition={{ duration: 0.42, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 rounded-full bg-white/30"
        />
      )}
      {children}
    </motion.button>
  )
}
