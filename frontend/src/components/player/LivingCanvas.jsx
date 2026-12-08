import { Component, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sampleAudioReactive } from '../../utils/audioReactive.js'

const PARTICLE_COUNT = 32
const RIPPLE_COUNT = 4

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
  grad.addColorStop(0.32, 'rgba(255,255,255,0.6)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

const BASE_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const AMBIENT_GLOW_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    float dist = length(vUv - 0.5) * 2.0;
    float glow = exp(-dist * dist * 3.4) * uIntensity;
    gl_FragColor = vec4(uColor, glow);
  }
`

const LIGHT_RAYS_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv - 0.5;
    float dist = length(p) * 2.0;
    float angle = atan(p.y, p.x);
    float rays = 0.5 + 0.5 * sin(angle * 5.0 + uTime * 0.35);
    float softRays = pow(rays, 2.2);
    float radial = smoothstep(0.18, 0.52, dist) * smoothstep(1.0, 0.42, dist);
    gl_FragColor = vec4(uColor, softRays * radial * uIntensity);
  }
`

const RIPPLE_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float dist = length(vUv - 0.5) * 2.0;
    float radius = mix(0.28, 0.94, uProgress);
    float delta = dist - radius;
    float band = exp(-(delta * delta) / 0.0055);
    float innerFade = smoothstep(0.22, 0.36, dist);
    float outerFade = smoothstep(1.0, 0.72, dist);
    gl_FragColor = vec4(uColor, band * innerFade * outerFade * uOpacity);
  }
`

function LivingScene({ accentHex, isUploadedWebAudio, isPlaying, pointerRef, transitionDim }) {
  const glowMatRef = useRef(null)
  const raysMatRef = useRef(null)
  const rippleMeshRefs = useRef([])
  const pointsGeoRef = useRef(null)
  const pointsMatRef = useRef(null)

  const rippleStateRef = useRef(
    Array.from({ length: RIPPLE_COUNT }, (_, i) => ({
      progress: i / RIPPLE_COUNT,
      strength: 0.08,
    })),
  )
  const nextRippleIdxRef = useRef(0)
  const prevBeatRef = useRef(0)
  const dimFactorRef = useRef(1)

  const targetColor = useMemo(() => new THREE.Color(accentHex || '#a78bfa'), [accentHex])
  const warmWhite = useMemo(() => new THREE.Color('#f4f4f5'), [])
  const blendedColor = useMemo(() => new THREE.Color('#a78bfa'), [])
  const dotTexture = useMemo(() => createSoftDotTexture(), [])

  const { positions, seeds } = useMemo(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3)
    const sd = new Float32Array(PARTICLE_COUNT * 3)
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 5) * 0.4
      const radius = 1.2 + ((i * 73) % 100) / 48
      pos[i * 3] = Math.cos(angle) * radius
      pos[i * 3 + 1] = Math.sin(angle) * radius * 0.9
      pos[i * 3 + 2] = -1.15 + ((i * 37) % 100) / 90
      sd[i * 3] = angle
      sd[i * 3 + 1] = radius
      sd[i * 3 + 2] = 0.18 + ((i * 19) % 100) / 280
    }
    return { positions: pos, seeds: sd }
  }, [])

  useEffect(() => {
    return () => {
      dotTexture.dispose()
    }
  }, [dotTexture])

  useFrame((state, rawDelta) => {
    const dt = Math.min(0.05, rawDelta)
    const t = state.clock.elapsedTime
    const reactive = sampleAudioReactive({ isUploadedWebAudio, isPlaying })

    const targetDim = transitionDim ? 0.15 : 1
    dimFactorRef.current += (targetDim - dimFactorRef.current) * 0.12
    const dim = dimFactorRef.current

    blendedColor.lerp(targetColor, 0.05)

    // Layer 4: Subtle ambient glow & volumetric light rays matched to artwork color
    const breath = isPlaying ? 0.5 + 0.5 * Math.sin(t * 1.15) : 0.25
    const beatBoost = isUploadedWebAudio ? reactive.beat * 0.075 + reactive.bass * 0.035 : breath * 0.025

    if (glowMatRef.current?.uniforms) {
      glowMatRef.current.uniforms.uColor.value.copy(blendedColor)
      glowMatRef.current.uniforms.uIntensity.value = (isPlaying ? 0.16 + beatBoost : 0.08) * dim
    }

    if (raysMatRef.current?.uniforms) {
      raysMatRef.current.uniforms.uColor.value.copy(blendedColor)
      raysMatRef.current.uniforms.uTime.value = t
      raysMatRef.current.uniforms.uIntensity.value = (isPlaying ? 0.045 + beatBoost * 0.45 : 0.02) * dim
    }

    // Layer 3: Expanding sound-in-water ripples (bass-triggered on Web Echo, gentle ambient on YouTube)
    if (isUploadedWebAudio && reactive.beat > 0.65 && prevBeatRef.current <= 0.65) {
      const idx = nextRippleIdxRef.current % RIPPLE_COUNT
      nextRippleIdxRef.current += 1
      rippleStateRef.current[idx].progress = 0.02
      rippleStateRef.current[idx].strength = Math.min(0.11, 0.065 + reactive.beat * 0.045)
    }
    prevBeatRef.current = reactive.beat

    const rippleSpeed = isPlaying
      ? isUploadedWebAudio
        ? 0.2 + reactive.energy * 0.16
        : 0.14
      : 0.05

    for (let i = 0; i < RIPPLE_COUNT; i += 1) {
      const r = rippleStateRef.current[i]
      r.progress += dt * rippleSpeed
      if (r.progress >= 1) {
        r.progress -= 1
        r.strength = isPlaying ? (isUploadedWebAudio ? 0.055 : 0.065) : 0.025
      }
      const fade = Math.sin(r.progress * Math.PI) * (1 - r.progress * 0.52)
      const mat = rippleMeshRefs.current[i]?.material
      if (mat?.uniforms) {
        mat.uniforms.uColor.value.copy(blendedColor)
        mat.uniforms.uProgress.value = r.progress
        mat.uniforms.uOpacity.value = Math.max(0, fade * r.strength * dim)
      }
    }

    // Layer 2: Soft orbiting artwork-tinted particles
    if (pointsGeoRef.current && pointsMatRef.current) {
      const posAttr = pointsGeoRef.current.attributes.position
      const driftBoost = 1 + (isUploadedWebAudio ? reactive.bass * 1.15 : breath * 0.25)
      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        const angle = seeds[i * 3] + t * seeds[i * 3 + 2] * 0.22 * driftBoost
        const radius =
          seeds[i * 3 + 1] +
          Math.sin(t * 0.65 + i) * 0.09 +
          (isUploadedWebAudio ? reactive.beat * 0.08 : 0)
        posAttr.array[i * 3] = Math.cos(angle) * radius
        posAttr.array[i * 3 + 1] = Math.sin(angle) * radius + Math.sin(t * 0.45 + i) * 0.07
      }
      posAttr.needsUpdate = true
      pointsMatRef.current.color.copy(blendedColor).lerp(warmWhite, 0.55)
      pointsMatRef.current.opacity =
        (isPlaying ? 0.26 + (isUploadedWebAudio ? reactive.beat * 0.14 : breath * 0.08) : 0.12) * dim
    }

    const px = pointerRef?.current?.x || 0
    const py = pointerRef?.current?.y || 0
    const targetX = -px * 0.24 + Math.sin(t * 0.32) * 0.05
    const targetY = py * 0.2 + Math.cos(t * 0.26) * 0.04
    state.camera.position.x = THREE.MathUtils.lerp(state.camera.position.x, targetX, 0.06)
    state.camera.position.y = THREE.MathUtils.lerp(state.camera.position.y, targetY, 0.06)
    state.camera.lookAt(0, 0, 0)
  })

  return (
    <>
      <mesh position={[0, 0.14, -1.7]} scale={[5.2, 5.2, 1]}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={glowMatRef}
          vertexShader={BASE_VERTEX}
          fragmentShader={AMBIENT_GLOW_FRAGMENT}
          uniforms={{
            uColor: { value: new THREE.Color('#a78bfa') },
            uIntensity: { value: 0.16 },
          }}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <mesh position={[0, 0.14, -1.5]} scale={[4.8, 4.8, 1]}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          ref={raysMatRef}
          vertexShader={BASE_VERTEX}
          fragmentShader={LIGHT_RAYS_FRAGMENT}
          uniforms={{
            uColor: { value: new THREE.Color('#a78bfa') },
            uTime: { value: 0 },
            uIntensity: { value: 0.04 },
          }}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {Array.from({ length: RIPPLE_COUNT }, (_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            rippleMeshRefs.current[idx] = el
          }}
          position={[0, 0.14, -1.2 - idx * 0.04]}
          scale={[3.8, 3.8, 1]}
        >
          <planeGeometry args={[1, 1]} />
          <shaderMaterial
            vertexShader={BASE_VERTEX}
            fragmentShader={RIPPLE_FRAGMENT}
            uniforms={{
              uColor: { value: new THREE.Color('#a78bfa') },
              uProgress: { value: idx / RIPPLE_COUNT },
              uOpacity: { value: 0.04 },
            }}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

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
          opacity={0.26}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  )
}

export default function LivingCanvas({
  active = true,
  accentHex = '#a78bfa',
  isUploadedWebAudio = false,
  isPlaying = false,
  pointerRef,
  transitionDim = false,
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
            accentHex={accentHex}
            isUploadedWebAudio={isUploadedWebAudio}
            isPlaying={isPlaying}
            pointerRef={pointerRef}
            transitionDim={transitionDim}
          />
        </Canvas>
      </div>
    </WebGLBoundary>
  )
}
