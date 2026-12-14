import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { BoxGeometry, CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import {
  creditPlaqueBodyMeshName, creditPlaqueCenter, creditPlaqueFaceCenter, creditPlaqueMeshName,
  creditPlaqueOutlineCenter, creditPlaqueOutlinePadding, creditPlaqueSize,
} from '../domain/creditPlaque';

function createPlasterTexture(anisotropy: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d9d6cd';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = img;
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const grain = ((seed & 0xff) / 255 - 0.5) * 6;
      data[i] = Math.max(0, Math.min(255, data[i] + grain));
      data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + grain));
      data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + grain));
    }
    ctx.putImageData(img, 0, 0);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

export function CreditPlaque({ visibleOutline }: { visibleOutline: boolean }) {
  const { gl, invalidate } = useThree();
  const bodyRef = useRef<Mesh>(null);
  const outlineRef = useRef<Mesh>(null);
  const resources = useMemo(() => {
    const { width, height, thickness } = creditPlaqueSize;
    const plasterTexture = createPlasterTexture(Math.min(16, gl.capabilities.getMaxAnisotropy()));
    return {
      plasterTexture,
      bodyGeometry: new BoxGeometry(thickness, height, width),
      bodyMaterial: new MeshStandardMaterial({ map: plasterTexture, roughness: 0.88, metalness: 0 }),
      faceGeometry: new PlaneGeometry(width, height),
      faceMaterial: new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      outlineGeometry: new PlaneGeometry(width + creditPlaqueOutlinePadding, height + creditPlaqueOutlinePadding),
      outlineMaterial: new MeshBasicMaterial({ color: '#ffca58', side: DoubleSide, toneMapped: false }),
    };
  }, [gl]);
  const { plasterTexture, bodyGeometry, bodyMaterial, faceGeometry, faceMaterial, outlineGeometry, outlineMaterial } = resources;

  useEffect(() => () => {
    plasterTexture.dispose();
    bodyGeometry.dispose();
    bodyMaterial.dispose();
    faceGeometry.dispose();
    faceMaterial.dispose();
    outlineGeometry.dispose();
    outlineMaterial.dispose();
  }, [plasterTexture, bodyGeometry, bodyMaterial, faceGeometry, faceMaterial, outlineGeometry, outlineMaterial]);

  useLayoutEffect(() => {
    bodyRef.current?.layers.set(1);
    if (outlineRef.current) outlineRef.current.raycast = () => {};
  }, []);

  useEffect(() => { invalidate(); }, [visibleOutline, invalidate]);

  return (
    <group dispose={null}>
      <mesh ref={bodyRef} name={creditPlaqueBodyMeshName} position={creditPlaqueCenter}
        geometry={bodyGeometry} material={bodyMaterial} />
      <mesh name={creditPlaqueMeshName} position={creditPlaqueFaceCenter} rotation={[0, -Math.PI / 2, 0]}
        geometry={faceGeometry} material={faceMaterial} />
      <mesh ref={outlineRef} name="interaction-outline" position={creditPlaqueOutlineCenter} rotation={[0, -Math.PI / 2, 0]}
        geometry={outlineGeometry} material={outlineMaterial} visible={visibleOutline} />
    </group>
  );
}
