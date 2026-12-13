import { Mesh, Object3D, Triangle, Vector3 } from 'three';
import { interactionDistance } from '../configuration/scene';

export { interactionDistance } from '../configuration/scene';
export const artworkInteractionDistance = interactionDistance;
export const artworkTargetNames = ['DieWelle_Canvas', 'DieWelle_Mitered_Acanthus_Frame'] as const;
export const plaqueTargetNames = ['DieWelle_Museum_Title_Plaque'] as const;

export function findTargetObjects(root: Object3D, names: readonly string[]) {
  return names.flatMap(name => {
    const object = root.getObjectByName(name);
    return object ? [object] : [];
  });
}

/** Measures the nearest point on the static model, not its potentially distant centre. */
export function createSurfaceProximity(targets: Object3D[], maxDistance = interactionDistance) {
  const triangles: Triangle[] = [];
  for (const target of targets) {
    target.updateWorldMatrix(true, true);
    target.traverse(object => {
      if (!(object instanceof Mesh) || object.name === 'interaction-outline') return;
      const positions = object.geometry.getAttribute('position');
      if (!positions) return;
      const index = object.geometry.index;
      const count = index?.count ?? positions.count;
      for (let i = 0; i + 2 < count; i += 3) {
        const vertex = (offset: number) => new Vector3().fromBufferAttribute(positions, index ? index.getX(i + offset) : i + offset).applyMatrix4(object.matrixWorld);
        triangles.push(new Triangle(vertex(0), vertex(1), vertex(2)));
      }
    });
  }
  const closest = new Vector3();
  const limit = maxDistance ** 2;
  return (position: Vector3) => triangles.some(triangle => triangle.closestPointToPoint(position, closest).distanceToSquared(position) <= limit);
}
