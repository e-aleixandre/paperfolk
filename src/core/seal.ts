import type { Manifest } from "./schemas.js";

export type Desvio = {
  readonly cambiados: ReadonlyArray<string>;
  readonly nuevos: ReadonlyArray<string>;
  readonly quitados: ReadonlyArray<string>;
};

/** What changed between the sealed hashes and the files on disk now. */
export function desvioDe(sellado: Manifest, actual: Manifest): Desvio {
  const names = [...new Set([...Object.keys(sellado), ...Object.keys(actual)])].sort();
  const cambiados: string[] = [];
  const nuevos: string[] = [];
  const quitados: string[] = [];
  for (const name of names) {
    const before = sellado[name];
    const now = actual[name];
    if (before === undefined) nuevos.push(name);
    else if (now === undefined) quitados.push(name);
    else if (before !== now) cambiados.push(name);
  }
  return { cambiados, nuevos, quitados };
}

export const hayDesvio = (desvio: Desvio): boolean =>
  desvio.cambiados.length + desvio.nuevos.length + desvio.quitados.length > 0;

export function describirDesvio(desvio: Desvio): string[] {
  return [
    ...desvio.cambiados.map((name) => `${name} cambió después de sellar`),
    ...desvio.nuevos.map((name) => `${name} apareció después de sellar`),
    ...desvio.quitados.map((name) => `${name} desapareció después de sellar`),
  ];
}
