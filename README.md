# Paperfolk

**Ensayo general de pre-lanzamiento.** Responde, en unos 30 minutos y con los agentes
que tu equipo ya usa, a una pregunta: **«¿qué pasa si mañana entrego el producto a
estos clientes?»**. El resultado es un **acta de 1 página** con un veredicto por
cliente — `entregar`, `entregar con ayuda`, `no entregar` o `sin base para decidir` —
que separa lo que hay que arreglar en **producto**, **oferta** y **entrega**, y dice
siempre lo que **no se ensayó**.

Paperfolk son dos piezas:

- **`SKILL.md`**: el protocolo que sigue tu agente (Claude Code, Antigravity/moa,
  Codex…). Lee el código contra lo vendido, lanza Clientes ciegos en el navegador en
  dos actos y hace un triaje escéptico de lo que encuentran.
- **La CLI `paperfolk`**: cinco comandos deterministas que ponen las puertas por las
  que el agente tiene que pasar, y un sexto, `coverage`, que suma varios ensayos
  contra un mapa del producto. **Nunca llama a un modelo ni abre un navegador**, y
  calcula el veredicto en vez de dejar que nadie lo redacte.

## Instalar

Requiere Node.js ≥ 22.18. El repositorio es privado por ahora: necesitas acceso de lectura.

```bash
npx --yes github:e-aleixandre/paperfolk#v2 --help      # sin instalar
# o, desde un clon:
pnpm install && pnpm build && pnpm link --global       # deja `paperfolk` en el PATH
paperfolk --version                                    # versión y commit del que se compiló
```

`--version` imprime el commit desde el que se compiló `dist/` (y si `src/` tenía
cambios sin commit): si no coincide con tu clon, vuelve a ejecutar `pnpm build`.

## Empezar

```bash
paperfolk init                      # crea paperfolk-rehearsal/ con SKILL.md y plantillas
cd paperfolk-rehearsal
paperfolk seal --dry-run            # valida ensayo.yaml y fichas/*.yaml sin sellar
```

Todos los comandos trabajan en la carpeta actual; desde fuera, añade `--dir`:
`paperfolk init --out ensayos/lanzamiento` y luego
`paperfolk seal --dir ensayos/lanzamiento`, `paperfolk check --dir ensayos/lanzamiento`…

Y pide a tu agente: **«Lee `SKILL.md` y haz el ensayo de pre-lanzamiento de este
producto»**. El Skill te pedirá las fichas de tus clientes, sellará, levantará el
entorno local y te devolverá `acta.html`. Añade `paperfolk-rehearsal/` a tu
`.gitignore`: el expediente es privado.

## Los comandos

| Comando                                                                               | Qué hace                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paperfolk init [--out <dir>] [--force] [--map]`                                      | Crea la carpeta del ensayo (por defecto `paperfolk-rehearsal/`): `ensayo.yaml`, `fichas/ficha-1.yaml`, `snapshot.example.sh`, `apuestas.md` y `SKILL.md` (con `--map`, también `mapa.yaml`). No escribe en una carpeta con contenido salvo con `--force`, y entonces solo reescribe sus plantillas (sin seguir enlaces simbólicos).                                                                                                 |
| `paperfolk seal [--dir <dir>] [--force] [--dry-run]`                                  | Valida `ensayo.yaml` y todas las `fichas/*.yaml` y guarda en `seal.json` el SHA-256 de esos archivos, de `apuestas.md` y de `brazo-a.md` (los dos son opcionales). Si algo cambió desde el último sello, falla y lo lista; `--force` vuelve a sellar y guarda el sello anterior en `history`. `--dry-run` hace todas las validaciones sin escribir nada. Avisa si `apuestas.md` sigue con marcadores `<…>` de plantilla y si un checkout de `producto.repo(s)` no es git, está sucio o no está en `revision`. |
| `paperfolk snapshot <tag> [--dir <dir>] [--diff <tag-previo>] [--after-intervention]` | Ejecuta el lector de solo lectura de `ensayo.yaml` (`snapshot.command`, sin shell, con la etiqueta como último argumento y tope de tiempo) y guarda `snapshots/<tag>.json` (exige haber sellado antes). Con `--diff`, escribe `snapshots/diff-<previo>-<tag>.json` y `.txt`: altas, bajas y cambios emparejando colecciones por `id` e ignorando `ignore_fields` (si `<tag>` ya existe, solo recalcula el diff). `--after-intervention` marca el corte `TRAS_INTERVENCION`. Las etiquetas no llevan `-`. |
| `paperfolk check [--dir <dir>] [--json]`                                              | El juez. Valida `acta.json`, comprueba que lo sellado no ha cambiado, que cada promesa de cada ficha tiene estado y evidencia, que cada evidencia existe (imagen en `capturas/`, snapshot, diff recalculado desde los snapshots —con su `cambio` presente en él— o `archivo:línea` en `producto.repo`/`repos`), que una promesa `muta_estado` verificada cita un diff cuyo `cambio` cambió de verdad o un snapshot cuyo `campo` difiere del primero, que los snapshots citados los leyó el mismo lector (`reader_sha256`), que los hallazgos bloqueantes cuadran con el estado de su promesa, que ningún snapshot es anterior al sello y que toda intervención queda marcada, y **calcula el veredicto** por cliente. Si `acta.json` trae un `veredicto_redactado` distinto, lo rechaza y explica por qué.                                    |
| `paperfolk report [--dir <dir>] [--out <file>]`                                       | Repite `check` y, solo si pasa, genera `acta.html`: una página autocontenida (sin red, sin JavaScript), legible en escritorio y en móvil. Arriba, «Qué arreglar primero» (hasta 5 puntos, de más a menos grave); las fricciones y lo descartado quedan plegados en `<details>`.                                                                                                                                                                                                                                                        |
| `paperfolk coverage --map <mapa.yaml> --runs <dir1,dir2,…> [--out <file>] [--json]`   | Repite `check` en cada ensayo (rechaza cualquiera que no pase o que cite una `capacidad` que no está en el mapa) y suma sus promesas por capacidad: `verificada`, `fallida`, `parcial`, `tras_intervencion`, `sin_ensayar` o `no_ensayable`. Imprime % cubiertas, % verificadas, % fallidas y los huecos, y escribe `mapa.html` (junto a `mapa.yaml` si no hay `--out`). Un fallo cuenta como cubierto, nunca como aprobado. |

### Códigos de salida

| Código | Significado                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------- |
| `0`    | Todos los clientes se pueden entregar (con o sin ayuda). `report` también sale con `0` cuando genera el acta. |
| `1`    | Al menos un cliente es `no_entregar`.                                                                         |
| `3`    | Ninguno es `no_entregar`, pero al menos uno es `sin_base_para_decidir`.                                       |
| `2`    | Error de configuración, de validación o de integridad: no se ha decidido nada.                                |

### Cómo se calcula el veredicto

Por ficha, sobre sus promesas **críticas**, en este orden:

1. Alguna `fallida` por `producto` u `oferta`, o que solo funcionó tras un `rescate` → **`no_entregar`**.
2. Alguna `no_ensayada`, o `fallida` por `entrega` sin remedio probado → **`sin_base_para_decidir`**.
3. Alguna resuelta con `configuracion_entrega` probada, o `condiciones_entrega` → **`entregar_con_ayuda`**.
4. Todas `verificada` → **`entregar`** (en lo ensayado; el acta muestra siempre el bloque «No ensayado»).

Las promesas no críticas no bloquean ni quitan base, aunque tengan un hallazgo
bloqueante (si eso impediría la entrega, la promesa debía ser crítica en la ficha);
una `configuracion_entrega` en cualquier promesa sí añade su condición. Los artefactos del entorno y los falsos
positivos van en `descartados` y nunca cambian el veredicto. El formato completo de `acta.json` está en `SKILL.md`.

## Esquema de `ensayo.yaml` y de cada ficha

Las claves desconocidas son un error (casi siempre, una errata). Compruébalo con
`paperfolk seal --dry-run`.

**`ensayo.yaml`**

| Clave | Obligatoria | Qué es |
| --- | --- | --- |
| `version` | sí | `1` |
| `producto.nombre`, `producto.revision` | sí | Cómo lo llama el cliente y el commit exacto ensayado (`main@3f2a9c1`; con varios repos, `backend@ab12cd3 web@ef45678`). |
| `producto.url` | no | El entorno desechable (local o demo remota), nunca producción. |
| `producto.repo` | no | Checkout local donde `check` comprueba cada `archivo:línea`. Mejor un árbol limpio en `revision` (`git worktree add`); con una exportación (`git archive`) el acta avisa de que no puede comprobar el commit. |
| `producto.repos` | no | En lugar de `repo`, para varios repositorios: `{ backend: ../api, web: ../web }`. El código se cita con el nombre delante: `backend/src/x.php:12`. |
| `zona_horaria`, `responsable` | sí / no | |
| `snapshot.command` | sí | Programa y argumentos del lector (sin shell); recibe la etiqueta como último argumento. |
| `snapshot.read_only`, `snapshot.read_only_how` | sí | `true` y cómo se garantiza. |
| `snapshot.format`, `snapshot.timeout_seconds` | no | `json` (por defecto) o `text`; 60 s. |
| `snapshot.ignore_fields` | no | Campos volátiles que el diff ignora (`[captured_at]`). |
| `snapshot.label_field` | no | Campo que el diff muestra junto al id: `wines[id=7] (Alcorta Crianza).soldout`. |
| `desmontaje` | no | Lo que el agente retira al terminar. |

**`fichas/*.yaml`**

| Clave | Obligatoria | Qué es |
| --- | --- | --- |
| `version`, `id`, `cliente`, `perfil`, `punto_de_partida` | sí | |
| `roles[]` | sí (≥1) | `rol`, `dispositivo` y `viewport` opcional (`390x844`). `dispositivo` es una lista cerrada: **`escritorio` \| `tableta` \| `móvil`** (un portátil es `escritorio`). Una persona con dos aparatos son dos roles. |
| `promesas[]` | sí (≥1) | `id`, `texto`, `critica`; opcionales `depende_de`, `muta_estado: true` (escribe datos: para verificarla, `check` exige un diff con `cambio` o un snapshot cuyo `campo` difiera del primero, o un `sin_lector` que lo explique) y `capacidad` (id de `mapa.yaml`). |
| `dia_1` | sí (≥1) | Encargos del Día 1 en lenguaje de negocio. |
| `dia_2` | no | Encargos del Día 2; vacío en el modo feature (un solo acto). |

`apuestas.md` y `brazo-a.md` son opcionales; si existen, se sellan.

## Tres escalas con el mismo núcleo

- **Una feature** (1–2 fichas, un acto, ~10 min): promesas sacadas de los criterios
  de aceptación; el Brazo A lee solo el diff de la rama.
- **Un lanzamiento** (3–5 clientes, dos actos, ~30 min): el caso por defecto.
- **El producto entero**: `mapa.yaml` (plantilla con `paperfolk init --map`) lista
  las capacidades del producto; cada ensayo es una carpeta normal cuyas promesas
  citan su `capacidad`, y `paperfolk coverage` los suma en `mapa.html`:

```bash
paperfolk coverage --map mapa.yaml --runs ensayos/alta,ensayos/sala,ensayos/stock
```

## La carpeta de un ensayo

```text
paperfolk-rehearsal/
  ensayo.yaml            producto, commit, repo local, lector de estado, desmontaje
  fichas/*.yaml          un cliente por ficha: promesas vendidas, roles, Día 1 y Día 2
  apuestas.md            lo que el responsable cree que pasará (opcional, sellado)
  brazo-a.md             la pasada de código del agente (opcional, sellada)
  seal.json              huellas SHA-256 y su historial
  snapshot.sh            tu lector de estado (copia de snapshot.example.sh)
  snapshots/             S_0, S_1, S_1b, S_2… y sus diffs
  diarios/               los diarios de los Clientes ciegos (copiados de su caja)
  capturas/              sus capturas (las únicas que check acepta como evidencia)
  acta.json              el cierre del Regidor
  acta.html              el acta de 1 página
```

El sello y los snapshots detectan que algo cambió por descuido; no son una firma y
no impiden que alguien falsifique los archivos a propósito. `snapshot.sh` no se
sella, pero cada snapshot guarda la huella (`reader_sha256`) de los argumentos de
`snapshot.command` que son archivos de la carpeta del ensayo: `check` rechaza un
acta que cite snapshots leídos con lectores distintos. Un lector fuera de la
carpeta, o un módulo que importe, no entra en la huella.

## Qué no hace

No conduce navegadores, no interpreta tu base de datos, no elige modelos, no ejecuta
SQL ni levanta tu entorno, y no predice cómo se comportarán personas reales: muestra
lo que pasó con estos clientes en este entorno, con pruebas.

## Desarrollo

```bash
pnpm install
pnpm check            # biome + tsc --noEmit + vitest (incluye E2E sobre dist/cli.js)
pnpm test:coverage    # 100 % obligatorio en src/core/
```

`src/core/` es puro (esquemas Zod, juez, diff, render del acta) y está cubierto al
100 %; `src/commands/` hace la E/S y se prueba de punta a punta contra el binario
compilado con dos expedientes sintéticos inspirados en ensayos reales
(`test/fixtures/`).
