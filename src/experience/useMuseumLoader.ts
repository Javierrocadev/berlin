import { useEffect, useState } from 'react';
import { LoadingManager } from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function useMuseumLoader(onError: () => void) {
  const [loader, setLoader] = useState<GLTFLoader | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const urls: string[] = [];
    let decoder: DRACOLoader | undefined;
    let cancelled = false;
    const timeout = setTimeout(() => controller.abort(), 30000);
    async function prepare() {
      // Fetch before parsing: decoder preload rejection is not reliably propagated
      // by every GLTF loader. Blob URLs also avoid a second network failure window.
      const buffers = await Promise.all(['draco_wasm_wrapper.js', 'draco_decoder.wasm'].map(async name => {
        const response = await fetch(`${import.meta.env.BASE_URL}draco/${name}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Decoder unavailable: ${name}`);
        return response.arrayBuffer();
      }));
      if (cancelled) return;
      if (typeof WebAssembly !== 'object' || !WebAssembly.validate(buffers[1])) throw new Error('Invalid WebAssembly decoder');
      urls.push(URL.createObjectURL(new Blob([buffers[0]], { type: 'text/javascript' })));
      urls.push(URL.createObjectURL(new Blob([buffers[1]], { type: 'application/wasm' })));
      const manager = new LoadingManager();
      manager.onError = url => { console.error('Museum asset failed:', url); onError(); };
      decoder = new DRACOLoader(manager).setDecoderPath({ js: urls[0], wasm: urls[1] });
      setLoader(new GLTFLoader(manager).setDRACOLoader(decoder));
    }
    void prepare().catch(error => { if (!cancelled) { console.error('Decoder preparation failed:', error); onError(); } }).finally(() => clearTimeout(timeout));
    return () => {
      cancelled = true;
      controller.abort();
      clearTimeout(timeout);
      decoder?.dispose();
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [onError]);
  return loader;
}
