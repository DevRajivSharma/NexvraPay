import {
  AmbientLight, BufferAttribute, CatmullRomCurve3, Color, DirectionalLight, Group,
  Mesh, MeshPhongMaterial, PerspectiveCamera, Scene, TubeGeometry, Vector3, WebGLRenderer,
} from 'three';

function lightTrail(points, width, from, to) {
  const path = new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
  const lengthSegments = 64;
  const radialSegments = 8;
  const geometry = new TubeGeometry(path, lengthSegments, width, radialSegments);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  const start = new Color(from);
  const finish = new Color(to);
  const shade = new Color();
  for (let index = 0; index < geometry.attributes.position.count; index++) {
    const advance = Math.floor(index / (radialSegments + 1)) / lengthSegments;
    shade.copy(start).lerp(finish, advance);
    shade.toArray(colors, index * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return new Mesh(geometry, new MeshPhongMaterial({
    vertexColors: true, shininess: 96, transparent: true, depthWrite: false, opacity: 0,
  }));
}

// Two crossing light trails echo the ribbon's motion. The actual logo stays in the DOM.
export function makeOptics(canvas) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(1152, 648, false);
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 16 / 9, 0.1, 150);
  scene.add(new AmbientLight(0xcde6ff, 1.6));
  const light = new DirectionalLight(0x69dfff, 2.4);
  light.position.set(-6, 8, 9);
  scene.add(light);
  const rim = new DirectionalLight(0x9282ff, 2.2);
  rim.position.set(8, -6, 2);
  scene.add(rim);

  const rig = new Group();
  const front = lightTrail(
    [[-18, -5.8, -4], [-8, -3.7, -0.3], [-3.4, 2.9, 0.3], [0.7, 3.4, 0.5],
      [5.2, -1.4, 0.1], [11.8, 2.8, -1.4], [18, 6.4, -5]],
    0.095, 0x0052ff, 0x00c8ff,
  );
  const back = lightTrail(
    [[-18, 4.4, -5], [-9.7, 3, -2.1], [-4.8, -0.9, -1.1], [-0.3, -3.6, 0.1],
      [4.3, -0.15, -0.1], [9.5, 2.1, -1.5], [18, -1.3, -3.8]],
    0.072, 0x0052ff, 0x5b46f6,
  );
  rig.add(front, back);
  scene.add(rig);

  return (time, state) => {
    camera.position.set(state.look * 0.30, Math.sin(time * 0.21) * 0.13, 20.7);
    camera.lookAt(0, 0, 0);
    rig.position.set(state.x, state.y, -4.3);
    rig.rotation.set(-0.29 + Math.sin(time * 0.43) * 0.07, 0.17 + state.turn, -0.10 + Math.sin(time * 0.17) * 0.12);
    rig.scale.setScalar(state.scale);
    front.position.set(-state.split, 0, 0.3);
    back.position.set(state.split + 0.21, 0.18, -1.35);
    front.rotation.z = state.split * 0.10 - time * 0.008;
    back.rotation.z = -state.split * 0.15 + time * 0.006;
    front.material.opacity = state.weight * 0.69 + state.impact * 0.14;
    back.material.opacity = state.weight * 0.63 + state.impact * 0.13;
    renderer.render(scene, camera);
  };
}
