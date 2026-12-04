import { Component, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { sampleAudioReactive } from '../../utils/audioReactive.js'

const PARTICLE_COUNT = 42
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
  grad.addColorStop(0.32, 'rgba(255,255,255,0.65)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

const HALO_VERTEX = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const HALO_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  void main() {
    float dist = length(vUv - 0.5) * 2.0;
    float glow = exp(-dist * dist * 3.1) * uIntensity;
    gl_FragColor = vec4(uColor, glow);
  }
`

const RIPPLE_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float dist = length(vUv - 0.5) * 2.0;
    float radius = mix(0.24, 0.94, uProgress);
    float delta = dist - radius;
    float band = exp(-(delta * delta) / 0.0085);
    float edgeFade = smoothstep(1.0, 0.72, dist);
    gl_FragColor = vec4(uColor, band * edgeFade * uOpacity);
  }
`

function LivingScene({ accentHex, isUploadedWebAudio, isPlaying, pointerRef }) {
  const { camera } = useThree()
  const reactiveRef = useRef({ bass: 0, energy: 0, beat: 0 })

  const colorObj = useMemo(() => new THREE.Color(accentHex || '#7C3AED'), [accentHex])
  const dotTexture = useMemo(() => createSoftDotTexture(), [])

  const haloUniforms = useMemo(
    () => ({
      uColor: { value: colorObj.clone() },
      uIntensity: { value: 0.24 },
    }),
    // ponytail: mutated inside useFrame without recreating ShaderMaterial
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const rippleMaterials = useMemo(
    () =>
      Array.from({ length: RIPPLE_COUNT }, () =>
        new THREE.ShaderMaterial({
          vertexShader: HALO_VERTEX,
          fragmentShader: RIPPLE_FRAGMENT,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uColor: { value: colorObj.clone() },
            uProgress: { value: 0 },
            uOpacity: { value: 0 },
          },
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const rippleStateRef = useRef(
    Array.from({ length: RIPPLE_COUNT }, (_, i) => ({
      progress: i / RIPPLE_COUNT,
      strength: 0.14,
    })),
  )
  const nextRippleIdxRef = useRef(0)
  const prevBeatRef = useRef(0)

  const { positions, seeds } = useMemo(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3)
    const sd = new Float32Array(PARTICLE_COUNT * 3)
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (i % 5) * 0.4
      const radius = 1.15 + ((i * 73) % 100) / 48
      pos[i * 3] = Math.cos(angle) * radius
      pos[i * 3 + 1] = Math.sin(angle) * radius * 0.9
      pos[i * 3 + 2] = -1.2 + ((i * 37) % 100) / 80
      sd[i * 3] = angle
      sd[i * 3 + 1] = radius
      sd[i * 3 + 2] = 0.22 + ((i * 19) % 100) / 260
    }
    return { positions: pos, seeds: sd }
  }, [])

  const pointsGeoRef = useRef(null)
  const pointsMatRef = useRef(null)

  useEffect(() => {
    return () => {
      dotTexture.dispose()
      rippleMaterials.forEach((mat) => mat.dispose())
    }
  }, [dotTexture, rippleMaterials])

  useFrame((state, rawDelta) => {
    const dt = Math.min(0.05, rawDelta)
    const t = state.clock.elapsedTime
    const reactive = sampleAudioReactive({
      isUploadedWebAudio,
      isPlaying,
      elapsedSec: t,
    })
    reactiveRef.current = reactive

    haloUniforms.uColor.value.lerp(colorObj, 0.08)
    haloUniforms.uIntensity.value = isPlaying ? 0.22 + reactive.bass * 0.24 : 0.12

    // Trigger ripple ring boost on beat spike
    if (reactive.beat > 0.72 && prevBeatRef.current <= 0.72) {
      const idx = nextRippleIdxRef.current % RIPPLE_COUNT
      nextRippleIdxRef.current += 1
      rippleStateRef.current[idx].progress = 0.02
      rippleStateRef.current[idx].strength = Math.min(0.24, 0.14 + reactive.bass * 0.14)
    }
    prevBeatRef.current = reactive.beat

    const rippleSpeed = isPlaying ? 0.24 + reactive.energy * 0.22 : 0.06
    for (let i = 0; i < RIPPLE_COUNT; i += 1) {
      const r = rippleStateRef.current[i]
      r.progress += dt * rippleSpeed
      if (r.progress >= 1) {
        r.progress -= 1
        r.strength = isPlaying ? 0.12 + reactive.bass * 0.12 : 0.05
      }
      const fade = Math.sin(r.progress * Math.PI) * (1 - r.progress * 0.45)
      const mat = rippleMaterials[i]
      mat.uniforms.uColor.value.lerp(colorObj, 0.08)
      mat.uniforms.uProgress.value = r.progress
      mat.uniforms.uOpacity.value = Math.max(0, fade * r.strength)
    }

    if (pointsGeoRef.current && pointsMatRef.current) {
      const posAttr = pointsGeoRef.current.attributes.position
      const driftBoost = 1 + reactive.bass * 1.4
      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        const angle = seeds[i * 3] + t * seeds[i * 3 + 2] * 0.28 * driftBoost
        const radius = seeds[i * 3 + 1] + Math.sin(t * 0.7 + i) * 0.12 + reactive.bass * 0.18
        posAttr.array[i * 3] = Math.cos(angle) * radius
        posAttr.array[i * 3 + 1] = Math.sin(angle) * radius + Math.sin(t * 0.5 + i) * 0.08
      }
      posAttr.needsUpdate = true
      pointsMatRef.current.color.lerp(colorObj, 0.06).lerp(new THREE.Color('#ffffff'), 0.35)
      pointsMatRef.current.opacity = isPlaying ? 0.36 + reactive.energy * 0.25 : 0.18
    }

    // Gentle camera drift + mouse/touch parallax
    const px = pointerRef?.current?.x || 0
    const py = pointerRef?.current?.y || 0
    const targetX = -px * 0.25 + Math.sin(t * 0.35) * 0.07
    const targetY = py * 0.2 + Math.cos(t * 0.28) * 0.05
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, 0.06)
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 0.06)
    camera.lookAt(0, 0, 0)
  })

  return (
    <>
      <mesh position={[0, 0.12, -1.6]} scale={[5.6, 5.6, 1]}>
        <planeGeometry args={[1, 1]} />
        <shaderMaterial
          vertexShader={HALO_VERTEX}
          fragmentShader={HALO_FRAGMENT}
          uniforms={haloUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {rippleMaterials.map((mat, idx) => (
        <mesh key={idx} position={[0, 0.15, -1.1 - idx * 0.04]} scale={[4.4, 4.4, 1]} material={mat}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}

      <points>
        <bufferGeometry ref={pointsGeoRef}>
          <bufferAttribute attach="attributes-position" count={PARTICLE_COUNT} array={positions} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial
          ref={pointsMatRef}
          map={dotTexture}
          size={0.14}
          sizeAttenuation
          transparent
          opacity={0.42}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  )
}

export default function LivingCanvas({
  active = true,
  accentHex = '#7C3AED',
  isUploadedWebAudio = false,
  isPlaying = false,
  pointerRef,
}) {
  return (
    <WebGLBoundary>
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [0, 0, 5], fov: 46 }}
          frameloop={active ? 'always' : 'never'}
          gl={{ alpha: true, antialias: false, powerPreference: 'low-power' }}
        >
          <LivingScene
            accentHex={accentHex}
            isUploadedWebAudio={isUploadedWebAudio}
            isPlaying={isPlaying}
            pointerRef={pointerRef}
          />
        </Canvas>
      </div>
    </WebGLBoundary>
  )
}
