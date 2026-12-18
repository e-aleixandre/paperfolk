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
  que el agente tiene que pasar. **Nunca llama a un modelo ni abre un navegador**, y
  calcula el veredicto en vez de dejar que nadie lo redacte.

## Instalar

Requiere Node.js ≥ 22.18. El repositorio es privado por ahora: necesitas acceso de lectura.

```bash
npx --yes github:e-aleixandre/paperfolk#v2 --help      # sin instalar
# o, desde un clon:
pnpm install && pnpm build && pnpm link --global       # deja `paperfolk` en el PATH
```

## Empezar

```bash
paperfolk init                      # crea paperfolk-rehearsal/ con SKILL.md y plantillas
cd paperfolk-rehearsal
```

Y pide a tu agente: **«Lee `SKILL.md` y haz el ensayo de pre-lanzamiento de este
producto»**. El Skill te pedirá las fichas de tus clientes, sellará, levantará el
entorno local y te devolverá `acta.html`. Añade `paperfolk-rehearsal/` a tu
`.gitignore`: el expediente es privado.

## Los cinco comandos

| Comando                                                                               | Qué hace                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `paperfolk init [--out <dir>] [--force]`                                              | Crea la carpeta del ensayo (por defecto `paperfolk-rehearsal/`): `ensayo.yaml`, `fichas/ficha-1.yaml`, `snapshot.example.sh`, `apuestas.md` y `SKILL.md`. No escribe en una carpeta con contenido salvo con `--force`, y entonces solo reescribe sus plantillas (sin seguir enlaces simbólicos).                                                                                                 |
| `paperfolk seal [--dir <dir>] [--force]`                                              | Valida `ensayo.yaml` y todas las `fichas/*.yaml` y guarda en `seal.json` el SHA-256 de esos archivos, de `apuestas.md` y de `brazo-a.md`. Si algo cambió desde el último sello, falla y lo lista; `--force` vuelve a sellar y guarda el sello anterior en `history`.                                                                                                                             |
| `paperfolk snapshot <tag> [--dir <dir>] [--diff <tag-previo>] [--after-intervention]` | Ejecuta el lector de solo lectura de `ensayo.yaml` (`snapshot.command`, sin shell, con la etiqueta como último argumento y tope de tiempo) y guarda `snapshots/<tag>.json` (exige haber sellado antes). Con `--diff`, escribe `snapshots/diff-<previo>-<tag>.json` y `.txt`: altas, bajas y cambios emparejando colecciones por `id` e ignorando `ignore_fields` (si `<tag>` ya existe, solo recalcula el diff). `--after-intervention` marca el corte `TRAS_INTERVENCION`. Las etiquetas no llevan `-`. |
| `paperfolk check [--dir <dir>] [--json]`                                              | El juez. Valida `acta.json`, comprueba que lo sellado no ha cambiado, que cada promesa de cada ficha tiene estado y evidencia, que cada evidencia existe (imagen en `capturas/`, snapshot, diff recalculado desde los snapshots o `archivo:línea` en `producto.repo`), que los hallazgos bloqueantes cuadran con el estado de su promesa, que ningún snapshot es anterior al sello y que toda intervención queda marcada, y **calcula el veredicto** por cliente. Si `acta.json` trae un `veredicto_redactado` distinto, lo rechaza y explica por qué.                                    |
| `paperfolk report [--dir <dir>] [--out <file>]`                                       | Repite `check` y, solo si pasa, genera `acta.html`: una página autocontenida (sin red, sin JavaScript), legible en escritorio y en móvil.                                                                                                                                                                                                                                                        |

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

## La carpeta de un ensayo

```text
paperfolk-rehearsal/
  ensayo.yaml            producto, commit, repo local, lector de estado, desmontaje
  fichas/*.yaml          un cliente por ficha: promesas vendidas, roles, Día 1 y Día 2
  apuestas.md            lo que el responsable cree que pasará (sellado)
  brazo-a.md             la pasada de código del agente (sellada)
  seal.json              huellas SHA-256 y su historial
  snapshot.sh            tu lector de estado (copia de snapshot.example.sh)
  snapshots/             S_0, S_1, S_1b, S_2… y sus diffs
  diarios/               los diarios de los Clientes ciegos (copiados de su caja)
  capturas/              sus capturas (las únicas que check acepta como evidencia)
  acta.json              el cierre del Regidor
  acta.html              el acta de 1 página
```

El sello y los snapshots detectan que algo cambió por descuido; no son una firma y
no impiden que alguien falsifique los archivos a propósito.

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
