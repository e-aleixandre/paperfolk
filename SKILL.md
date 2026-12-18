---
name: paperfolk-rehearse
description: Ensayo general de pre-lanzamiento. Úsalo cuando el equipo pregunte «¿qué pasa si mañana entrego a estos clientes?». Conduce una pasada de código (Brazo A), Clientes ciegos en navegador en dos actos (Brazo B) y el triaje del Regidor, y cierra con un acta de 1 página cuyo veredicto calcula `paperfolk check`.
---

# Paperfolk · ensayo general de pre-lanzamiento

Pregunta que responde: **«¿qué pasa si mañana entrego el producto a estos clientes?»**,
en unos 30 minutos, con los agentes que el equipo ya usa y sin API key extra.

Tú eres el **Regidor**: preparas el ensayo, lanzas a los Clientes ciegos, triangulas
y escribes `acta.json`. **No decides el veredicto**: lo calcula `paperfolk check`.
La CLI `paperfolk` nunca llama a un modelo ni abre un navegador: eso lo haces tú
con tus herramientas. El protocolo sale de dos ensayos reales en productos internos.

## Reglas que no se negocian

1. **Ceguera.** Un Cliente ciego solo ve su encargo en lenguaje de negocio, la URL y
   sus credenciales. Nunca el repo, la base de datos, `ensayo.yaml`, `brazo-a.md`,
   `apuestas.md`, otras fichas ni tus notas.
2. **Sin sondas sopladas.** El encargo dice qué quiere conseguir el cliente, no qué
   probar. Prohibido: «prueba a recargar a mitad», «mira si el botón X…», nombres de
   pantallas, rutas, selectores o el fallo que sospechas.
3. **Vía oficial.** Las cuentas y datos de partida se crean por la interfaz o la API
   oficial del producto. **Cero `INSERT` SQL de negocio**: en BiteRim unas ventas
   metidas por SQL dejaron «El más pedido» sin recalcular y pareció un bug.
4. **La lectura de estado es de solo lectura** (`read_only: true` en `ensayo.yaml`).
5. **Sellar antes de mirar.** Fichas, apuestas y Brazo A se sellan (`paperfolk seal`)
   antes de que ningún Cliente abra el navegador; `snapshot` se niega a correr sin
   sello. Si cambias lo sellado, `check` lo detecta (protege contra descuidos, no
   contra quien falsifique los archivos a propósito).
6. **Toda afirmación lleva evidencia** que exista: captura en disco, snapshot, diff o
   `archivo:línea`. Sin evidencia, no es hallazgo.
7. **Una intervención se rotula.** Si desatascas a un cliente entre actos, el
   snapshot va con `--after-intervention` y la promesa afectada (o, si no afecta a
   ninguna, el hallazgo) queda `tras_intervencion`. Un rescate no borra el fallo
   original, y ese snapshot no sirve para verificar lo que hizo el cliente: cita el
   diff que empieza en él (`S_1b → S_2`), no el que acaba en él.
8. **Lo no ensayado se dice.** `no_ensayada` es un resultado válido; «verde» sin
   alcance no existe.

## Fase 0 · Preparar (≈5 min)

1. `paperfolk init --out paperfolk-rehearsal` y trabaja dentro (`cd paperfolk-rehearsal`).
   Añade la carpeta a `.gitignore` del repo: el expediente es privado.
2. Con el equipo, escribe **una ficha por cliente** en `fichas/` (copia `ficha-1.yaml`):
   quién es, su punto de partida (cuenta vacía, precargada…), roles y dispositivos
   (`escritorio`, `tableta` o `móvil`; una persona con dos aparatos son dos roles y
   un solo Cliente ciego que cambia de viewport; si la ficha dice «móvil u ordenador»,
   elige uno y dilo en `perfil`), **promesas vendidas** con `id` estable y
   `critica: true|false`, y los encargos del **Día 1** y **Día 2** en lenguaje de
   negocio. Marca `muta_estado: true` en cada promesa que escribe datos (alta,
   agotado, borrado…): `check` no la dará por verificada solo con capturas. Incluye
   al menos una cuenta vacía: es la ficha que más rinde. Si no la hay, no la finjas:
   decláralo en `no_ensayado` del acta.
3. Rellena `ensayo.yaml`: producto, `revision` (commit exacto), `repo` (checkout
   **limpio en `revision`**: `git worktree add` (o `git archive`, y el acta avisará
   de que no se puede comprobar el commit), nunca un checkout
   sucio en otra rama; con varios repositorios usa `repos: { backend: …, web: … }`
   y cita `backend/…`, `web/…`), lector de estado (`label_field: name` para diffs
   legibles) y desmontaje. Valida con `paperfolk seal --dry-run` antes de seguir:
   no escribe nada.
4. Pide al responsable sus **apuestas** en `apuestas.md`: qué cree que fallará, qué
   funcionará y qué no se podrá ensayar. Son opcionales: si no las da antes de
   sellar, **borra** `apuestas.md` y dilo en tu respuesta; no selles la plantilla
   (`seal` y el acta avisarían).

## Fase 1 · Brazo A: solo código (≈5 min, 0 navegadores)

Un subagente lee el repo contra las fichas y escribe `brazo-a.md`: por cada promesa,
qué código la sostiene y qué riesgo ve, con `archivo:línea` completo desde la raíz de
`repo` (o con el prefijo de `repos`). Sin ejecutar nada y sin leer `apuestas.md`.
**Verifica tú** cada afirmación grave abriendo la línea citada (en TableRim y en
Winerim un subagente afirmó algo falso).

Después: `paperfolk seal`. Desde aquí, fichas, `ensayo.yaml`, `apuestas.md` y
`brazo-a.md` quedan congelados (SHA-256 en `seal.json`). Si de verdad hay que
cambiarlos, `paperfolk seal --force` deja el sello anterior en `history`.

## Fase 2 · Entorno (≈5 min)

1. Levanta un entorno **desechable** (nunca producción) con todos sus procesos:
   API, web, _workers_, colas, cron. Anota cada PID, contenedor y puerto que crees.
   Si ya hay una demo remota levantada, sigue «Entorno remoto» en Variantes.
2. Usa un origen por cuenta si comparten cookies (`f1.lvh.me`, `f2.lvh.me`…): en
   `localhost` las sesiones se pisan.
3. Crea las cuentas y su punto de partida **por la vía oficial** (UI o API).
4. Copia `snapshot.example.sh` a `snapshot.sh` y adapta la consulta: un JSON con una
   colección por entidad de negocio y `id` estable en cada elemento. El lector tiene
   que ver **también lo que el comensal no ve** (inactivos, borradores, ocultos): un
   lector de la API pública convierte un alta fallida en «0 altas» y no distingue
   borrado de ocultado. No lo cambies a mitad: `check` rechaza citar snapshots
   leídos con lectores distintos.
5. Humo: una captura de cada cuenta en su dispositivo. Luego `paperfolk snapshot S_0`.

## Fase 3 · Clientes ciegos en dos actos (≈15 min)

Un subagente por ficha y rol, **en paralelo**, cada uno con un navegador propio
(Playwright o el que tenga tu arnés) en el viewport de su ficha. A cada uno le das solo:

```text
Eres <rol> de <cliente>. <punto de partida en una frase>.
Hoy quieres: <encargos del Día N, tal cual la ficha>.
Entra en <URL> con <usuario>/<contraseña>. No tienes acceso al código ni a soporte.
Trabaja como lo haría esa persona. Escribe un diario en <ruta>: qué intentaste,
qué lograste, qué no y por qué, con una captura en cada paso que importe
(guárdalas en <carpeta de capturas>). No inventes lo que no viste.
```

El Cliente trabaja en su caja (p. ej. `/tmp/paperfolk-box-F1`), no en la carpeta del
ensayo; pídele `diario-dia<N>.md` y `capturas/` en la raíz de su caja. Al cerrar cada
acto, **copia tú** su diario a `diarios/<ficha>-dia<N>.md` y sus capturas a
`capturas/<ficha>/` dentro de la carpeta del ensayo: `check` solo acepta capturas que
estén ahí y sean imágenes de verdad.

1. **Acto 1 (Día 1).** Al terminar: `paperfolk snapshot S_1 --diff S_0`.
2. **Noche del Regidor.** Lee diarios y diff. Si un cliente quedó bloqueado y el
   Día 2 no tendría sentido, **desatáscalo por la vía oficial** como lo haría
   soporte, anótalo y toma `paperfolk snapshot S_1b --diff S_1 --after-intervention`.
   Si hace falta tiempo de negocio (ventas, reservas de mañana), créalo por la vía
   oficial y dilo. Cualquier snapshot `--after-intervention` obliga a marcar en el
   acta al menos una promesa o un hallazgo `tras_intervencion`.
3. **Acto 2 (Día 2).** El mismo Cliente, con su sesión y sus notas del Día 1, recibe
   los encargos del Día 2. Al terminar: `paperfolk snapshot S_2 --diff S_1b` (o
   `--diff S_1` si no hubo intervención). Si te falta un diff entre dos snapshots que
   ya existen, `paperfolk snapshot <tag> --diff <previo>` solo lo recalcula.

## Fase 4 · Triaje escéptico, acta y desmontaje (≈5 min)

1. **Triaje.** Cada queja de un Cliente es un _candidato_. Se confirma solo con
   navegador **y** estado (snapshot/diff) **o** código. **Contrasta el diario con sus
   propias capturas** antes de creerlo: en Winerim un diario decía «Sí por defecto»
   y su captura (y el código) decían «No». Si diario y captura discrepan, manda la
   captura; si no hay captura del paso, es un candidato sin confirmar. Busca activamente la
   explicación inocente: artefacto del entorno (worker sin arrancar, datos por SQL,
   cookie compartida, hora fuera de servicio) o falso positivo (dos mesas pegadas no
   son mesas solapadas). Lo que no se confirma va a `descartados`, nunca arriba.
   Cada hallazgo confirmado lleva `gravedad`: `bloqueante` (impide la promesa que
   nombra en `promesa`, que entonces tiene que estar `fallida` o `tras_intervencion`
   con el mismo bloqueo que el `area` del hallazgo) o `friccion` (cuesta, pero la
   promesa se cumple). Un cliente con hallazgos de `area: entrega` no puede salir
   `entregar` a secas: escribe la guía o configuración en `condiciones_entrega`.
   `promesa` es opcional en una `friccion` que no toca ninguna promesa vendida.
2. **Estado de cada promesa** de cada ficha:
   - `verificada`: el cliente lo consiguió y la evidencia lo respalda.
   - `fallida` + `bloqueo`: `producto` (hay que cambiar el código), `oferta` (lo
     vendido no existe así) o `entrega` (se arreglaría con guía o configuración, pero
     el remedio no se probó en el ensayo).
   - `tras_intervencion` + `intervencion.tipo`:
     - `configuracion_entrega`: el remedio es configuración normal de entrega y **se
       probó** (p. ej. rellenar el teléfono de la página pública desbloqueó a los
       grupos de 9+). Se convierte en condición de entrega.
     - `rescate` + `bloqueo_original` (`producto`/`oferta`): soporte hizo lo que el
       cliente no podía. Arrastra el bloqueo.
   - `no_ensayada` + `motivo`: no hubo forma de probarlo (reloj, canal de
     mensajería, offline, otro aparato…). Sale sola en «No ensayado» del acta: no
     la repitas en `no_ensayado[]`, que es para lo que **no** está en las fichas.
   - Una `verificada` (o `tras_intervencion` por `configuracion_entrega`) con
     `muta_estado: true` cita un `diff` con `cambio` (lo más exacto posible:
     `wines[id=324144].vintage`, no `wines`, que con varios clientes cambia casi
     siempre) o un `snapshot` cuyo `campo` tenga otro valor que en `S_0`. Si el lector de verdad no puede verlo, escribe por qué en
     `sin_lector`: queda como aviso en el acta.
3. Escribe `acta.json` (ver abajo) y ejecuta `paperfolk check`. Solo la salida `2`
   es un error que corregir; `1` (algún `no_entregar`) y `3` (algún
   `sin_base_para_decidir`) son veredictos válidos. **No maquilles estados para
   cambiar el veredicto.**
4. `paperfolk report` → `acta.html`. Ábrelo y revísalo en escritorio y en móvil.
5. **Desmontaje.** Ejecuta la lista `desmontaje` de `ensayo.yaml`, mata por PID lo que
   arrancaste, baja contenedores y comprueba que no queda nada (puertos, procesos,
   cuentas de prueba). Dilo en tu respuesta final.

### Cómo calcula `check` el veredicto (por ficha)

| Si…                                                                                        | Veredicto                   |
| ------------------------------------------------------------------------------------------ | --------------------------- |
| una promesa crítica `fallida` por `producto`/`oferta`, o `tras_intervencion` con `rescate` | `no_entregar`               |
| si no: una crítica `no_ensayada`, o `fallida` por `entrega` sin remedio probado            | `sin_base_para_decidir`     |
| si no: alguna `configuracion_entrega` o `condiciones_entrega`                              | `entregar_con_ayuda`        |
| si no: todas las críticas `verificada`                                                     | `entregar` (en lo ensayado) |

Las promesas no críticas no bloquean ni quitan base, aunque tengan un hallazgo
bloqueante: salen en el acta y en «Qué arreglar». Si un bloqueo de una promesa no
crítica impediría la entrega, esa promesa debía ser crítica, y eso se decide en la
ficha antes de sellar. Una `configuracion_entrega` en cualquier promesa sí añade su
condición. Si escribes
`veredicto_redactado` y no coincide con el calculado, `check` falla y te dice por qué.
Salida: `0` entregar (con o sin ayuda), `1` algún `no_entregar`, `3` algún
`sin_base_para_decidir`, `2` acta inválida, lo sellado cambió, algún snapshot es
anterior al primer sello o un diff va hacia atrás.

### `acta.json`

```json
{
  "version": 1,
  "fichas": [
    {
      "id": "F1",
      "resumen": "Reserva, alergias y borrado funcionan; los grupos de 9+ necesitan el teléfono.",
      "promesas": [
        {
          "id": "F1.reserva-grupo",
          "estado": "tras_intervencion",
          "intervencion": {
            "tipo": "configuracion_entrega",
            "descripcion": "Rellenar el teléfono del local en la página pública."
          },
          "evidencias": [
            { "tipo": "captura", "ruta": "capturas/F1/14-grupo-9.png" },
            { "tipo": "diff", "de": "S_1b", "a": "S_2", "cambio": "cuentas" }
          ]
        },
        {
          "id": "F1.alergias",
          "estado": "verificada",
          "evidencias": [{ "tipo": "snapshot", "tag": "S_2", "campo": "cuentas" }]
        },
        {
          "id": "F1.sentar-movil",
          "estado": "fallida",
          "bloqueo": "producto",
          "evidencias": [{ "tipo": "codigo", "ref": "web/src/sync/store.ts:372" }]
        },
        {
          "id": "F1.avisos",
          "estado": "no_ensayada",
          "motivo": "No hay canal de mensajería en local."
        }
      ],
      "condiciones_entrega": [],
      "arreglar": {
        "producto": ["Dejar operar al camarero con sesión desde el móvil."],
        "oferta": [],
        "entrega": ["Exigir el teléfono del local al dar de alta."]
      }
    }
  ],
  "hallazgos": [
    {
      "id": "H1",
      "titulo": "El camarero queda bloqueado en el móvil",
      "ficha": "F1",
      "promesa": "F1.sentar-movil",
      "area": "producto",
      "gravedad": "bloqueante",
      "evidencias": [
        { "tipo": "captura", "ruta": "capturas/F1/08-movil.png" },
        { "tipo": "codigo", "ref": "web/src/sync/store.ts:372-380" }
      ]
    }
  ],
  "descartados": [
    {
      "titulo": "Avisos 222 min antes",
      "tipo": "artefacto_entorno",
      "motivo": "El ensayo se jugó fuera de horario de servicio."
    }
  ],
  "no_ensayado": [{ "ficha": "F1", "texto": "Modo sin conexión", "motivo": "No se cortó la red." }]
}
```

Rutas de evidencia: las capturas, dentro de `capturas/` de la carpeta del ensayo; el
código, relativo a `producto.repo` o con el nombre de `producto.repos` delante (que no
pueden ser la carpeta del ensayo). Nunca `..`. El `cambio` de una evidencia `diff`
tiene que ser una ruta (o prefijo) que de verdad cambia en ese diff; si no, `check`
lo rechaza y te dice qué rutas cambian.
Los diffs que citas se recalculan desde los dos snapshots (el previo antes que el
siguiente); el `diff-*.txt` que genera `snapshot --diff` tiene que existir porque el
acta lo enlaza. Cada hallazgo es una frase de negocio, no un volcado técnico.

## Variantes

**Entorno remoto ya levantado** (demo del cliente, staging). No lo levantas ni lo
apagas: anota en `ensayo.yaml` la URL y quién lo mantiene, y en `desmontaje` lo que
tú creas (cuentas, datos de prueba, sesiones), nunca PIDs ajenos. Pide permiso
antes de escribir en él. Aísla cada ficha con un perfil de navegador propio (otro
contexto de Playwright): en un mismo origen remoto no puedes usar `f1.lvh.me`. El
lector de estado va por una vía de solo lectura que te den (usuario de solo lectura,
endpoint de administración de lectura); si solo tienes la API pública, dilo en
`read_only_how` y ten en cuenta que no ve inactivos.

**Una sola cuenta compartida, en secuencia.** Si no hay una cuenta por ficha, las
fichas dejan de ser independientes: el estado de F1 es el punto de partida de F2.
Dilo en `punto_de_partida` de cada ficha («tras F1»). Corre los Clientes **uno tras
otro**, nunca en paralelo, y toma un snapshot entre cada uno para poder atribuir los
cambios: `S_0`, `S_1F1`, `S_1F2`, `S_1F3` (las etiquetas no llevan `-`), y cita en
cada promesa el diff de su tramo (`S_1F1 → S_1F2` para F2). No acredites como
independientes dos altas hechas sobre la misma cuenta, y una promesa que «ya hizo
otra ficha» es `no_ensayada` con ese motivo.

**Modo feature** («¿está sólida esta función antes de mergear?», ~10 min). Una o dos
fichas con las promesas sacadas de los **criterios de aceptación** de la feature
(flujo feliz, móvil, rol sin permiso, recarga o doble envío), un solo acto (`dia_2`
vacío) y `S_0 → S_1`. El Brazo A lee **solo el diff de la rama** y el código que toca.
`apuestas.md` es opcional. Al presentar el acta, di que es el resultado de esa
función, nunca «el producto está listo».

**Producto entero** (varias tandas). Escribe `mapa.yaml` (`paperfolk init --map`) con
las capacidades del producto y corrígelo con el responsable antes de empezar; cada
tanda es una carpeta de ensayo normal cuyas promesas citan su `capacidad`. Tras cada
tanda, `paperfolk coverage --map mapa.yaml --runs <tandas>` dice qué falta: propón
la siguiente tanda con los huecos críticos.

## Adaptación por arnés

**Claude Code.** Instala el Skill en `.claude/skills/paperfolk-rehearse/SKILL.md` del
repo (o `~/.claude/skills/`). Lanza Brazo A y cada Cliente ciego con la herramienta
_Task_ (subagentes), cada uno con su propio navegador (servidor MCP de Playwright)
y **sin** herramientas de lectura del repo ni terminal: la ceguera la impone la
lista de herramientas, no la instrucción.

**Antigravity / moa.** Pon este archivo en la carpeta de skills del proyecto o enlázalo
desde `AGENTS.md`. Los Clientes ciegos son subagentes asíncronos con navegador y un
directorio de trabajo vacío fuera del repo (p. ej. `/tmp/paperfolk-box-F1`), con solo
su encargo. Un modelo rápido basta para el Cliente; usa el más capaz para el Regidor
y el triaje.

**Codex.** Añade a `AGENTS.md` del repo: «Para un ensayo de pre-lanzamiento, sigue
`paperfolk-rehearsal/SKILL.md`». Cada Cliente ciego es una sesión separada lanzada en
un directorio vacío fuera del repo, con navegador (Playwright) y sin acceso al
checkout. El intercambio con el Regidor es solo por archivos: diario y capturas.

En cualquier arnés: si no puedes aislar de verdad al Cliente, dilo en el acta
(`no_ensayado` o `descartados`) en vez de afirmar que fue ciego.
