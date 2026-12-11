import { copyFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const source = new URL('node_modules/three/examples/jsm/libs/draco/gltf/', root);
const destination = new URL('public/draco/', root);
await mkdir(destination, { recursive: true });
for (const name of ['draco_decoder.js', 'draco_wasm_wrapper.js', 'draco_decoder.wasm']) {
  await copyFile(new URL(name, source), new URL(name, destination));
}
await copyFile(new URL('node_modules/three/LICENSE', root), new URL('THREE-LICENSE.txt', destination));
await copyFile(new URL('docs/licenses/DRACO-LICENSE.txt', root), new URL('DRACO-LICENSE.txt', destination));
console.log(`Prepared local Draco decoder in ${fileURLToPath(destination)}`);
