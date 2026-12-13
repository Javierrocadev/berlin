import { BackSide, Box3, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Vector3 } from 'three';

/** A flat backing sits behind the painting surface, with no side geometry. */
export function createArtworkOutline(frame: Object3D, painting: Object3D) {
  frame.updateWorldMatrix(true, true);
  painting.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(frame.matrixWorld).invert();
  const localBounds = (object: Object3D) => {
    const bounds = new Box3().makeEmpty();
    object.traverse(child => {
      if (!(child instanceof Mesh)) return;
      child.geometry.computeBoundingBox();
      if (child.geometry.boundingBox) bounds.union(child.geometry.boundingBox.clone().applyMatrix4(new Matrix4().multiplyMatrices(inverse, child.matrixWorld)));
    });
    return bounds;
  };
  const bounds = localBounds(frame);
  const canvasBounds = localBounds(painting);
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const geometry = new PlaneGeometry(size.z, size.y);
  const material = new MeshBasicMaterial({ color: '#ffca58', side: DoubleSide, toneMapped: false });
  const backing = new Mesh(geometry, material);
  backing.name = 'interaction-outline';
  backing.rotation.y = Math.PI / 2;
  backing.position.set(canvasBounds.min.x - .0003, center.y, center.z);
  backing.scale.set((size.z + .016) / size.z, (size.y + .016) / size.y, 1);
  backing.visible = false;
  backing.raycast = () => {};
  frame.add(backing);
  return {
    setVisible(visible: boolean) { backing.visible = visible; },
    dispose() { backing.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}

/** A flat backing follows the plaque surface without duplicating its side faces. */
export function createPlaqueOutline(target: Object3D) {
  target.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(target.matrixWorld).invert();
  const bounds = new Box3().makeEmpty();
  target.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.geometry.computeBoundingBox();
    if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox.clone().applyMatrix4(new Matrix4().multiplyMatrices(inverse, object.matrixWorld)));
  });
  const size = bounds.getSize(new Vector3());
  const center = bounds.getCenter(new Vector3());
  const geometry = new PlaneGeometry(size.x, size.z);
  const material = new MeshBasicMaterial({ color: '#ffca58', side: DoubleSide, toneMapped: false });
  const backing = new Mesh(geometry, material);
  backing.name = 'interaction-outline';
  backing.rotation.x = -Math.PI / 2;
  backing.position.set(center.x, bounds.max.y - .0003, center.z);
  backing.scale.set((size.x + .008) / size.x, (size.z + .008) / size.z, 1);
  backing.visible = false;
  backing.raycast = () => {};
  target.add(backing);
  return {
    setVisible(visible: boolean) { backing.visible = visible; },
    dispose() { backing.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}

/** A single inverted hull keeps the room on the renderer's native antialiasing path. */
export function createOutline(target: Object3D) {
  const material = new MeshBasicMaterial({ color: '#ffca58', side: BackSide, depthWrite: false, toneMapped: false });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * 0.015;');
  };
  const meshes: Mesh[] = [];
  target.traverse(object => { if (object instanceof Mesh && object.geometry.getAttribute('normal')) meshes.push(object); });
  const shells = meshes.map(mesh => {
    const shell = new Mesh(mesh.geometry, material);
    shell.name = 'interaction-outline';
    shell.layers.mask = mesh.layers.mask;
    shell.visible = false;
    shell.renderOrder = 1;
    shell.raycast = () => {};
    mesh.add(shell);
    return shell;
  });
  return {
    setVisible(visible: boolean) { shells.forEach(shell => { shell.visible = visible; }); },
    dispose() { shells.forEach(shell => shell.removeFromParent()); material.dispose(); },
  };
}
