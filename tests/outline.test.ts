import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, Vector3 } from 'three';
import { createArtworkOutline, createOutline, createPlaqueOutline } from '../src/experience/outline';
import { interactionDistance } from '../src/configuration/scene';
import { createSurfaceProximity, artworkInteractionDistance } from '../src/experience/interactionDistance';

describe('geometric interaction outline', () => {
  it('creates a removable back-face shell without changing or intercepting the target', () => {
    const root = new Group();
    const target = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    root.add(target);
    const outline = createOutline(root);
    expect(target.children).toHaveLength(1);
    expect(target.children[0].visible).toBe(false);
    outline.setVisible(true);
    expect(target.children[0].visible).toBe(true);
    root.updateMatrixWorld(true);
    const hits = new Raycaster(new Vector3(0, 0, 3), new Vector3(0, 0, -1)).intersectObject(root, true);
    expect(hits.every(hit => hit.object === target)).toBe(true);
    outline.dispose();
    expect(target.children).toHaveLength(0);
  });
});

it('places a single enlarged flat backing behind the painting without intercepting clicks', () => {
  const frame = new Mesh(new BoxGeometry(.1, 1.4, 1.8), new MeshBasicMaterial());
  const painting = new Mesh(new PlaneGeometry(1.4, 1.1), new MeshBasicMaterial());
  painting.rotation.y = Math.PI / 2;
  painting.position.x = .04;
  const scene = new Group(); scene.add(frame, painting);
  const outline = createArtworkOutline(frame, painting);
  const backing = frame.children[0] as Mesh;
  expect(frame.children).toHaveLength(1);
  expect(backing.geometry.getAttribute('position').count).toBe(4);
  expect(backing.position.x).toBeLessThan(painting.position.x);
  expect(backing.scale.x).toBeGreaterThan(1);
  expect(backing.scale.y).toBeGreaterThan(1);
  outline.setVisible(true);
  scene.updateMatrixWorld(true);
  const hits = new Raycaster(new Vector3(3, 0, 0), new Vector3(-1, 0, 0)).intersectObject(scene, true);
  expect(hits.every(hit => hit.object !== backing)).toBe(true);
  outline.dispose();
  expect(frame.children).toHaveLength(0);
});

it('uses the nearest point of the actual surface for the click distance', () => {
  expect(interactionDistance).toBe(4);
  expect(artworkInteractionDistance).toBe(interactionDistance);
  const plane = new Mesh(new PlaneGeometry(4, 2), new MeshBasicMaterial());
  const within = createSurfaceProximity([plane]);
  expect(within(new Vector3(1.9, 0, artworkInteractionDistance))).toBe(true);
  expect(within(new Vector3(1.9, 0, artworkInteractionDistance + .01))).toBe(false);
});

it('places one larger flat plaque outline behind its face without intercepting clicks', () => {
  const plaque = new Group();
  const face = new Mesh(new PlaneGeometry(.116, .175), new MeshBasicMaterial());
  face.rotation.x = -Math.PI / 2;
  face.position.y = .0015;
  plaque.add(face);
  const outline = createPlaqueOutline(plaque);
  expect(plaque.children).toHaveLength(2);
  const backing = plaque.children[1] as Mesh;
  expect(backing.geometry.getAttribute('position').count).toBe(4);
  expect(backing.position.y).toBeLessThan(face.position.y);
  expect(backing.scale.x).toBeGreaterThan(1);
  expect(backing.scale.y).toBeGreaterThan(1);
  outline.setVisible(true);
  plaque.updateMatrixWorld(true);
  const hits = new Raycaster(new Vector3(0, 1, 0), new Vector3(0, -1, 0)).intersectObject(plaque, true);
  expect(hits.every(hit => hit.object === face)).toBe(true);
  outline.dispose();
  expect(plaque.children).toHaveLength(1);
});
