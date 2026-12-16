// Projection adapted from the supplied ojo-3d.html.
export function eyeGraphic(horizontal: number, vertical: number) {
const F = 1500;                         // distancia de la cámara
const yaw = horizontal;
const pitch = Math.max(-1, Math.min(1, -vertical));

function proyectar([x, y, z]: number[]) {
  const x1 = x * Math.cos(yaw) + z * Math.sin(yaw);
  const z1 = -x * Math.sin(yaw) + z * Math.cos(yaw);
  const y1 = y * Math.cos(pitch) - z1 * Math.sin(pitch);
  const z2 = y * Math.sin(pitch) + z1 * Math.cos(pitch);
  const s = F / (F - z2);
  return [x1 * s, y1 * s, z2];
}

// inclinación del ojo, como en el dibujo original
const incl = 0;
const P = (x: number, y: number, z: number) => [x * Math.cos(incl) - y * Math.sin(incl),
                        x * Math.sin(incl) + y * Math.cos(incl), z];

const bezier = (a: number, b: number, c: number, t: number) => (1 - t) ** 2 * a + 2 * (1 - t) * t * b + t ** 2 * c;
const parpado = (ctrl: number) => Array.from({ length: 41 }, (_, i) =>
  [bezier(-370, 0, 370, i / 40), bezier(0, ctrl, 0, i / 40)]);
const arriba = parpado(-370);
const abajo = parpado(330);

const d = (pts: number[][], cerrar = false) => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + (cerrar ? 'Z' : '');
const linea = (pts: number[][], color: string, ancho: number, extra = '') =>
  `<path d="${d(pts)}" fill="none" stroke="${color}" stroke-width="${ancho}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;

// barra maciza: capas negras de atrás a delante + cara visible con filo gris
function barra(puntos: number[][], ancho: number) {
  const capa = (z: number) => puntos.map(([x, y, dz = 0]) => proyectar(P(x, y, z + dz)));
  const orden = proyectar([0, 0, 1])[2] > 0 ? 1 : -1;
  let svg = '';
  for (let i = 0; i <= 14; i++) svg += linea(capa(orden * (i * 5 - 35)), '#000', ancho);
  const cara = capa(orden * 35);
  svg += linea(cara, '#171717', ancho - 8);
  svg += linea(cara.map(([x, y]) => [x + 3, y - 8]), '#8a8a8a', 4);
  return svg;
}

const circulo = (r: number, z: number) => Array.from({ length: 48 }, (_, i) => {
  const a = i / 48 * Math.PI * 2;
  return proyectar(P(r * Math.cos(a), r * Math.sin(a), z));
});

// iris: cilindro que va desde el ojo hacia donde mira (+z)
function iris() {
  const LARGO = 210, N = 60;
  const capas = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N;
    return circulo(118 - 34 * t, t * LARGO);
  });
  if (proyectar([0, 0, 1])[2] < 0) capas.reverse();   // pintar primero lo lejano
  let svg = capas.map(c => `<path d="${d(c, true)}" fill="#000"/>`).join('');
  const cara = capas[N];
  svg += `<path d="${d(cara, true)}" fill="#171717"/>`;
  svg += linea(cara.slice(22, 46), '#8a8a8a', 6);
  return svg;
}

function pintar() {
  let svg = iris();

  // pestañas: se curvan hacia delante, en la dirección de la mirada
  [[6, -95, -95], [13, -60, -130], [20, 0, -145], [27, 60, -130], [34, 90, -95]]
    .forEach(([i, dx, dy]) => {
      const [x, y] = arriba[i];
      svg += barra([[x, y], [x + dx * .5, y + dy * .5, 30], [x + dx, y + dy, 90]], 30);
    });

  svg += barra(arriba, 34) + barra(abajo, 34);
  return svg;
}


return pintar();
}
