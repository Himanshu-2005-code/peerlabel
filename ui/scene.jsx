// A stack of printed labels, drawn as edges: every version of an agent is one more sheet.
// Bundled into vendor/ui/scene.js by `npm run build:ui`. It draws a frame only when something changed.
import { useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Edges } from "@react-three/drei";

const BLUE = "#2f5bff";
const LINES = [[0.95, 1.5, 0.2], [0.55, 1.9, 0.05], [0.3, 1.6, 0.05], [0.05, 1.9, 0.05], [-0.62, 1.7, 0.05], [-0.86, 1.3, 0.05]];

function Sheet({ index, ink, panel, changed }) {
  return (
    <group userData={{ index }}>
      <mesh>
        <boxGeometry args={[2.4, 3, 0.05]} />
        <meshBasicMaterial color={panel} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        <Edges linewidth={2} color={ink} />
      </mesh>
      {LINES.map(([y, width, height]) => (
        <mesh key={y} position={[(width - 1.9) / 2, y + 0.1, 0.04]}>
          <planeGeometry args={[width, height]} />
          <meshBasicMaterial color={ink} />
        </mesh>
      ))}
      <mesh position={[0, -0.24, 0.04]}>
        <planeGeometry args={[1.9, 0.26]} />
        <meshBasicMaterial color={changed ? BLUE : ink} />
      </mesh>
    </group>
  );
}

function Stack({ control, ink, panel }) {
  const stack = useRef();
  const invalidate = useThree((state) => state.invalidate);
  const now = useRef({ spread: 0, x: 0, y: 0 });
  useEffect(() => { control.changed = invalidate; invalidate(); return () => { control.changed = () => {}; }; }, [control, invalidate, ink, panel]);
  useFrame((_, delta) => {
    const step = Math.min(1, delta * 9);
    let moving = false;
    for (const key of ["spread", "x", "y"]) {
      const gap = control[key] - now.current[key];
      if (Math.abs(gap) > 0.0008) { now.current[key] += gap * step; moving = true; }
    }
    const { spread, x, y } = now.current;
    stack.current.rotation.set(-0.72 + y * 0.14, 0.12 + x * 0.2, 0.62);
    for (const sheet of stack.current.children) sheet.position.z = (sheet.userData.index - 1.5) * (0.22 + spread * 0.85);
    if (moving) invalidate();
  });
  return (
    <group ref={stack}>
      {[0, 1, 2, 3].map((index) => <Sheet key={index} index={index} ink={ink} panel={panel} changed={index === 3} />)}
    </group>
  );
}

function Scene({ control, colours, ready }) {
  const camera = useMemo(() => ({ position: [0, 0, 20], zoom: 62 }), []);
  return (
    <Canvas orthographic flat frameloop="demand" dpr={[1, 2]} camera={camera} gl={{ alpha: true, antialias: true, powerPreference: "low-power" }} onCreated={ready}>
      <Stack control={control} {...colours} />
    </Canvas>
  );
}

/** Returns { set(values), paint(colours), end() }. `ready` runs after the first picture is possible. */
export function start(host, colours, ready) {
  const control = { spread: 0, x: 0, y: 0, changed() {} };
  const root = createRoot(host);
  const paint = (next) => root.render(<Scene control={control} colours={next} ready={ready} />);
  paint(colours);
  return {
    set(values) { Object.assign(control, values); control.changed(); },
    paint,
    end() { root.unmount(); },
  };
}
