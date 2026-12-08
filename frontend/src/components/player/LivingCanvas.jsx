import { Component, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sampleAudioReactive } from '../../utils/audioReactive.js'

const PARTICLE_COUNT = 36

class WebGLBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }
  static getDerivedStateFromError() {
    return { hasError: true }
  }
  render() {
    if (this.state.hasError) return null
    return this.props.children
  }
}

function createSoftDotTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.32, 'rgba(255,255,255,0.65)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

function LivingScene({ isUploadedWebAudio, isPlaying, pointerRef }) {
  const pointsGeoRef = useRef(null)
  const pointsMatRef = useRef(null)
  const particleColor = useMemo(() => new THREE.Color('#f4f4f5'), [])
  const dotTexture = useMemo(() => createSoftDotTexture(), [])

  const { positions, seeds } = useMemo(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3)
    const sd = new Float32Array(PARTICLE_COUNT * 3)
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 5) * 0.4
      const radius = 1.25 + ((i * 73) % 100) / 48
      pos[i * 3] = Math.cos(angle) * radius
      pos[i * 3 + 1] = Math.sin(angle) * radius * 0.9
      pos[i * 3 + 2] = -1.2 + ((i * 37) % 100) / 80
      sd[i * 3] = angle
      sd[i * 3 + 1] = radius
      sd[i * 3 + 2] = 0.22 + ((i * 19) % 100) / 260
    }
    return { positions: pos, seeds: sd }
  }, [])

  useEffect(() => {
    return () => {
      dotTexture.dispose()
    }
  }, [dotTexture])

  useFrame((state) => {
    const t = state.clock.elapsedTime
    const reactive = sampleAudioReactive({
      isUploadedWebAudio,
      isPlaying,
    })

    if (pointsGeoRef.current && pointsMatRef.current) {
      const posAttr = pointsGeoRef.current.attributes.position
      const driftBoost = 1 + reactive.bass * 1.4
      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        const angle = seeds[i * 3] + t * seeds[i * 3 + 2] * 0.24 * driftBoost
        const radius = seeds[i * 3 + 1] + Math.sin(t * 0.7 + i) * 0.1 + reactive.bass * 0.16
        posAttr.array[i * 3] = Math.cos(angle) * radius
        posAttr.array[i * 3 + 1] = Math.sin(angle) * radius + Math.sin(t * 0.5 + i) * 0.08
      }
      posAttr.needsUpdate = true
      pointsMatRef.current.color.copy(particleColor)
      pointsMatRef.current.opacity = isPlaying ? 0.28 + reactive.energy * 0.24 : 0.14
    }

    const px = pointerRef?.current?.x || 0
    const py = pointerRef?.current?.y || 0
    const targetX = -px * 0.22 + Math.sin(t * 0.35) * 0.06
    const targetY = py * 0.18 + Math.cos(t * 0.28) * 0.04
    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetX, 0.06)
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetY, 0.06)
    state.camera.lookAt(0, 0, 0)
  })

  return (
    <points>
      <bufferGeometry ref={pointsGeoRef}>
        <bufferAttribute attach="attributes-position" count={PARTICLE_COUNT} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        ref={pointsMatRef}
        map={dotTexture}
        size={0.12}
        sizeAttenuation
        transparent
        opacity={0.28}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}

export default function LivingCanvas({
  active = true,
  isUploadedWebAudio = false,
  isPlaying = false,
  pointerRef,
}) {
  return (
    <WebGLBoundary>
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 5], fov: 46 }}
          frameloop={active ? 'always' : 'never'}
          style={{ pointerEvents: 'none' }}
          gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
        >
          <LivingScene
            isUploadedWebAudio={isUploadedWebAudio}
            isPlaying={isPlaying}
            pointerRef={pointerRef}
          />
        </Canvas>
      </div>
    </WebGLBoundary>
  )
}
