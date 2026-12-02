"use client";

import React, { Component, Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

interface AvatarStageProps {
  speaking: boolean;
  amplitude?: number;
}

interface MorphTargetBinding {
  mesh: THREE.Mesh;
  indices: number[];
}

class ModelErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function applySpeakingMorphTargets(
  bindings: MorphTargetBinding[],
  target: number,
  lerpFactor: number
) {
  for (const { mesh, indices } of bindings) {
    const influences = mesh.morphTargetInfluences;
    if (!influences) continue;
    for (const idx of indices) {
      influences[idx] = THREE.MathUtils.lerp(influences[idx] ?? 0, target, lerpFactor);
    }
  }
}

function KrishnaGLBModel({
  speaking,
  amplitude = 0,
}: {
  speaking: boolean;
  amplitude?: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const gltf = useGLTF("/models/krishna.glb");
  const morphBindingsRef = useRef<MorphTargetBinding[]>([]);

  useEffect(() => {
    const bindings: MorphTargetBinding[] = [];
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.morphTargetInfluences && obj.morphTargetDictionary) {
        const indices: number[] = [];
        for (const [name, index] of Object.entries(obj.morphTargetDictionary)) {
          if (/mouth|jaw|viseme/i.test(name)) {
            indices.push(index);
          }
        }
        if (indices.length > 0) {
          bindings.push({ mesh: obj, indices });
        }
      }
    });
    morphBindingsRef.current = bindings;
  }, [gltf.scene]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(t * 0.65) * 0.14;
      groupRef.current.position.y = Math.sin(t * 1.1) * 0.05 - 0.15;
    }

    const target = speaking
      ? amplitude > 0.02
        ? Math.min(1, 0.15 + amplitude * 0.85)
        : 0.2 + 0.55 * Math.abs(Math.sin(t * 10.5) * Math.cos(t * 4.2))
      : 0;
    const lerpFactor = Math.min(1, delta * 12);
    applySpeakingMorphTargets(morphBindingsRef.current, target, lerpFactor);
  });

  return (
    <group ref={groupRef}>
      <primitive object={gltf.scene} scale={1.35} />
    </group>
  );
}

function PeacockOrb({
  speaking,
  amplitude = 0,
}: {
  speaking: boolean;
  amplitude?: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const innerHaloRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const lerpFactor = Math.min(1, delta * 8);

    if (groupRef.current) {
      groupRef.current.rotation.y = t * 0.32;
      groupRef.current.rotation.z = Math.sin(t * 0.7) * 0.08;
      groupRef.current.position.y = Math.sin(t * 1.4) * 0.06;

      const ampBoost = speaking ? amplitude * 0.12 : 0;
      const pulse = speaking
        ? 1.04 + ampBoost + Math.sin(t * 9) * 0.03
        : 1 + Math.sin(t * 1.8) * 0.02;
      const nextScale = THREE.MathUtils.lerp(groupRef.current.scale.x, pulse, lerpFactor);
      groupRef.current.scale.setScalar(nextScale);
    }

    if (coreMatRef.current) {
      const targetEmissive = speaking
        ? 1.15 + amplitude * 1.1 + Math.abs(Math.sin(t * 8.5)) * 0.35
        : 0.72 + Math.sin(t * 1.8) * 0.12;
      coreMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        coreMatRef.current.emissiveIntensity,
        targetEmissive,
        lerpFactor
      );
    }

    if (haloRef.current) {
      haloRef.current.rotation.x = Math.PI / 2.6 + Math.sin(t * 0.8) * 0.12;
      haloRef.current.rotation.z = t * (speaking ? 0.9 : 0.35);
    }

    if (innerHaloRef.current) {
      innerHaloRef.current.rotation.x = -Math.PI / 3.2 + Math.cos(t * 0.6) * 0.1;
      innerHaloRef.current.rotation.y = -t * (speaking ? 0.75 : 0.25);
    }
  });

  return (
    <group ref={groupRef}>
      {/* Luminous peacock-teal inner core */}
      <mesh>
        <sphereGeometry args={[0.72, 48, 48]} />
        <meshStandardMaterial
          ref={coreMatRef}
          color="#14B8A6"
          emissive="#14B8A6"
          emissiveIntensity={0.75}
          roughness={0.22}
          metalness={0.55}
        />
      </mesh>

      {/* Translucent antique-gold celestial shell */}
      <mesh>
        <sphereGeometry args={[0.84, 36, 36]} />
        <meshPhysicalMaterial
          color="#D4AF37"
          emissive="#FF9933"
          emissiveIntensity={0.22}
          transparent
          opacity={0.32}
          roughness={0.15}
          metalness={0.7}
          clearcoat={1}
        />
      </mesh>

      {/* Outer antique gold halo */}
      <mesh ref={haloRef}>
        <torusGeometry args={[1.12, 0.024, 16, 80]} />
        <meshStandardMaterial
          color="#F2CA50"
          emissive="#D4AF37"
          emissiveIntensity={0.75}
          metalness={0.85}
          roughness={0.2}
        />
      </mesh>

      {/* Soft peacock-green secondary ring */}
      <mesh ref={innerHaloRef}>
        <torusGeometry args={[0.98, 0.014, 16, 72]} />
        <meshStandardMaterial
          color="#59E3D0"
          emissive="#14B8A6"
          emissiveIntensity={0.55}
          transparent
          opacity={0.7}
        />
      </mesh>
    </group>
  );
}

function PeacockFeatherBadge({ speaking }: { speaking: boolean }) {
  return (
    <div
      className={`pointer-events-none absolute -bottom-0.5 right-2 flex h-9 w-9 items-center justify-center rounded-full border border-[#D4AF37]/45 bg-[#0D142B]/85 shadow-[0_0_16px_rgba(20,184,166,0.35)] backdrop-blur-sm transition-transform duration-300 ${
        speaking ? "scale-110 border-[#F2CA50]/75" : "scale-100"
      }`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 36 36"
        className="h-5 w-5"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M18 32C18 24 18.5 16 20.5 7.5"
          stroke="#D4AF37"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M18 27C12.5 24 9.5 18.5 11.5 12C13.2 6.5 19.5 4.2 23.5 7.2C27.5 10.2 26.8 18.5 22 23.5C20.5 25.1 19 26.3 18 27Z"
          fill="#14B8A6"
          fillOpacity="0.28"
          stroke="#59E3D0"
          strokeWidth="1.25"
        />
        <ellipse
          cx="19.2"
          cy="13.8"
          rx="4.1"
          ry="5.5"
          transform="rotate(14 19.2 13.8)"
          fill="#0D142B"
          stroke="#F2CA50"
          strokeWidth="1.3"
        />
        <ellipse
          cx="19.3"
          cy="13.7"
          rx="2.1"
          ry="3"
          transform="rotate(14 19.3 13.7)"
          fill="#14B8A6"
        />
        <circle cx="19.5" cy="13.5" r="1" fill="#F2CA50" />
      </svg>
    </div>
  );
}

export default function AvatarStage({ speaking, amplitude = 0 }: AvatarStageProps) {
  const [hasModel, setHasModel] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/models/krishna.glb", { method: "HEAD" })
      .then((res) => {
        if (active && res.ok) {
          setHasModel(true);
        }
      })
      .catch(() => {
        // Default to procedural golden-peacock orb when GLB is absent
      });
    return () => {
      active = false;
    };
  }, []);

  useGSAP(
    () => {
      if (!glowRef.current) return;
      gsap.killTweensOf(glowRef.current);
      gsap.to(glowRef.current, {
        scale: speaking ? 1.18 : 1.06,
        opacity: speaking ? 0.85 : 0.48,
        duration: speaking ? 0.65 : 2.6,
        repeat: -1,
        yoyo: true,
        ease: "sine.inOut",
      });
    },
    { scope: stageRef, dependencies: [speaking] }
  );

  return (
    <div
      ref={stageRef}
      className="relative mx-auto flex h-32 w-32 items-center justify-center sm:h-36 sm:w-36"
      aria-label={speaking ? "Krishna is speaking" : "Krishna avatar"}
    >
      {/* GSAP-animated soft radial glow */}
      <div
        ref={glowRef}
        className="pointer-events-none absolute inset-1 rounded-full opacity-50 blur-xl"
        style={{
          background:
            "radial-gradient(circle, rgba(20,184,166,0.45) 0%, rgba(212,175,55,0.28) 48%, rgba(7,11,26,0) 76%)",
        }}
      />

      <div className="relative h-full w-full">
        <Canvas
          camera={{ position: [0, 0, 3.1], fov: 40 }}
          gl={{ alpha: true, antialias: true }}
          dpr={[1, 2]}
        >
          <ambientLight intensity={0.8} />
          <pointLight position={[2.5, 2.5, 3]} intensity={1.8} color="#F2CA50" />
          <pointLight position={[-2.5, -1.5, 2]} intensity={1.2} color="#59E3D0" />
          {hasModel ? (
            <ModelErrorBoundary
              fallback={<PeacockOrb speaking={speaking} amplitude={amplitude} />}
            >
              <Suspense
                fallback={<PeacockOrb speaking={speaking} amplitude={amplitude} />}
              >
                <KrishnaGLBModel speaking={speaking} amplitude={amplitude} />
              </Suspense>
            </ModelErrorBoundary>
          ) : (
            <PeacockOrb speaking={speaking} amplitude={amplitude} />
          )}
        </Canvas>
      </div>

      {!hasModel && <PeacockFeatherBadge speaking={speaking} />}
      {speaking && (
        <div
          className="pointer-events-none absolute -top-1 right-0 flex items-center gap-1 rounded-full border border-[#59E3D0]/40 bg-[#0D142B]/90 px-2 py-0.5 text-[10px] font-medium text-[#59E3D0] shadow-sm"
          aria-hidden="true"
        >
          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-[#59E3D0]" />
          <span>Speaking</span>
        </div>
      )}
    </div>
  );
}
