import {
  AmbientLight, Color, DirectionalLight, ExtrudeGeometry, Group,
  Mesh, MeshPhongMaterial, Path, PerspectiveCamera, Scene, Shape, WebGLRenderer,
} from 'three';

function roundedSquare(path, radius, corner) {
  path.moveTo(-radius + corner, -radius);
  path.lineTo(radius - corner, -radius);
  path.quadraticCurveTo(radius, -radius, radius, -radius + corner);
  path.lineTo(radius, radius - corner);
  path.quadraticCurveTo(radius, radius, radius - corner, radius);
  path.lineTo(-radius + corner, radius);
  path.quadraticCurveTo(-radius, radius, -radius, radius - corner);
  path.lineTo(-radius, -radius + corner);
  path.quadraticCurveTo(-radius, -radius, -radius + corner, -radius);
  return path;
}

// The softened square profile comes from the existing NexvraPay NP tile.
export function makeOptics(canvas) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(1152, 648, false);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 150);
  scene.add(new AmbientLight(0xb9d3ff, 2.1));
  const light = new DirectionalLight(0x7ab3ff, 3.1);
  light.position.set(-6, 8, 9);
  scene.add(light);
  const rim = new DirectionalLight(0x3578fa, 2.8);
  rim.position.set(8, -6, 2);
  scene.add(rim);

  const geometry = (width) => {
    const frame = roundedSquare(new Shape(), 4.5, 1.12);
    frame.holes.push(roundedSquare(new Path(), 4.5 - width, 1.12 - width * 0.4));
    return new ExtrudeGeometry(frame, {
      depth: 0.18, bevelEnabled: true, bevelSegments: 2, steps: 1,
      bevelThickness: 0.065, bevelSize: 0.055, curveSegments: 11,
    });
  };
  const layer = (width, color) => new Mesh(geometry(width), new MeshPhongMaterial({
    color, emissive: new Color(color).multiplyScalar(0.11), shininess: 115,
    transparent: true, depthWrite: false, opacity: 0,
  }));
  const rig = new Group();
  const front = layer(0.15, 0x3261aa);
  const back = layer(0.085, 0x204e98);
  rig.add(front, back);
  scene.add(rig);

  return (time, state) => {
    camera.position.set(state.look * 0.30, Math.sin(time * 0.21) * 0.13, 20.7);
    camera.lookAt(0, 0, 0);
    rig.position.set(state.x, state.y, -4.3);
    rig.rotation.set(-0.392 + Math.sin(time * 0.43) * 0.09, 0.23 + state.turn, -0.34 + Math.sin(time * 0.17) * 0.21);
    rig.scale.setScalar(state.scale);
    front.position.set(-state.split, 0, 0.3);
    back.position.set(state.split + 0.21, 0.18, -1.35);
    front.rotation.z = state.split * 0.14 - time * 0.015;
    back.rotation.z = -state.split * 0.20 + time * 0.012;
    front.material.opacity = state.weight + state.impact * 0.16;
    back.material.opacity = state.weight * 0.67 + state.impact * 0.10;
    front.material.color.setRGB(0.035, 0.13 + state.impact * 0.19, 0.38);
    back.material.color.setRGB(0.027, 0.10 + state.impact * 0.25, 0.33);
    renderer.render(scene, camera);
  };
}
