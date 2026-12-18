// Integrity notices that do not invalidate a record but must be visible in
// it: bets left as the template, and code cited from a checkout that may not
// be the revision rehearsed. The shell gathers the facts (file text, git
// state); the wording lives here so seal and check say the same thing.

// «<nombre>», never an autolink (<https://…>) or an HTML comment.
const MARCADOR = /<(?![!/]|https?:|mailto:)[^<>\n]{1,60}>/g;

/** Template markers still present in apuestas.md («<nombre>», «<AAAA-MM-DD HH:MM>»…). */
export function marcadoresPendientes(text: string): string[] {
  return [...new Set(text.match(MARCADOR) ?? [])];
}

/** apuestas.md is optional; when present it must not be the bare template. */
export function avisoApuestas(text: string | null): string | null {
  if (text === null) return null;
  const marcas = marcadoresPendientes(text);
  if (marcas.length === 0) return null;
  const some = marcas.slice(0, 3).join(", ");
  return `apuestas.md conserva ${marcas.length} ${marcas.length === 1 ? "marcador" : "marcadores"} de plantilla (${some}): rellénalo o bórralo antes de sellar; sin apuestas el acta no puede contrastarlas`;
}

export type EstadoRepo =
  | { readonly git: false; readonly sinBinario?: boolean }
  | { readonly git: true; readonly head: string; readonly sucios: number };

/** Commit ids named in producto.revision («main@3f2a9c1», «backend@ab12cd3 web@ef45678»). */
export function commitsDe(revision: string): string[] {
  return (revision.match(/\b[0-9a-f]{7,40}\b/gi) ?? []).map((sha) => sha.toLowerCase());
}

/** What makes a checkout's code lines doubtful as evidence of `revision`. */
export function avisosRepo(nombre: string, revision: string, estado: EstadoRepo): string[] {
  if (!estado.git) {
    const why =
      estado.sinBinario === true
        ? "git no está instalado"
        : "no es un checkout git (¿una exportación con git archive?)";
    return [`${nombre}: ${why}; no se puede comprobar que su código es el de ${revision}`];
  }
  const out: string[] = [];
  const commits = commitsDe(revision);
  const head = estado.head.toLowerCase();
  if (commits.length === 0) {
    out.push(
      `producto.revision («${revision}») no nombra ningún commit: no se puede comprobar que ${nombre} (en ${head.slice(0, 7)}) es lo ensayado`,
    );
  } else if (!commits.some((sha) => head.startsWith(sha))) {
    out.push(
      `${nombre} está en ${head.slice(0, 7)}, no en la revisión ensayada (${revision}): las líneas citadas pueden no ser las que corren`,
    );
  }
  if (estado.sucios > 0) {
    out.push(
      `${nombre} tiene ${estado.sucios} ${estado.sucios === 1 ? "archivo" : "archivos"} con cambios sin commit: las líneas citadas pueden no ser las de ${revision}`,
    );
  }
  return out;
}
