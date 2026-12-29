# Cambios de este fork

Notas para quien venga del repositorio original o se incorpore al proyecto. Cada sección dice qué cambió y por qué, con el commit correspondiente.

Lo primero, por si solo tienes tiempo de leer una cosa: **hay dos correcciones que afectan a cualquier instalación, no solo a este fork**. Están en la primera sección y conviene llevárselas.

---

## 1. Correcciones que afectan a cualquier instalación

### 1.1 Las políticas de Storage denegaban toda subida (`352cddd`)

Las políticas RLS sobre `storage.objects` comparaban la ruta del objeto contra la tabla dueña con una subconsulta de esta forma:

```sql
create policy card_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cards' and ...
    and exists (select 1 from public.accounts a
      where a.household_id::text = (storage.foldername(name))[1]   -- ⚠️
        and a.id::text          = (storage.foldername(name))[2]));
```

Ese `name` sin calificar está dentro de una subconsulta sobre `public.accounts`, que **también tiene una columna `name`**. Postgres resuelve primero contra la tabla interna, así que `(storage.foldername(name))[1]` troceaba `accounts.name` —por ejemplo `"BAC - EconoMía"`— en lugar de la ruta del objeto. La comparación nunca se cumplía y cada subida moría con `new row violates row-level security policy`.

El síntoma en la interfaz era un escueto «No se pudo subir la imagen», sin pista de la causa.

Afectaba a **las fotos de inventario** (`inventory_items` también tiene `name`) además de las imágenes de tarjeta. Los recibos se salvaban por casualidad: `transactions` no tiene columna `name`, así que ahí el identificador sí resolvía a `storage.objects.name`.

La corrección está en `supabase/migrations/20261228000112_storage_name_scope.sql` y consiste en calificar el identificador en las seis políticas:

```sql
and a.household_id::text = (storage.foldername(storage.objects.name))[1]
```

Hay un test de regresión en `src/features/accounts/card-image-storage.test.ts`: monta las tablas en PGlite con RLS activa, carga las políticas de esa migración y comprueba tanto el caso que debe pasar como el que debe denegarse. Verificado que falla contra las políticas anteriores y pasa con las nuevas.

**Si tienes buckets propios con políticas escritas con este patrón, revísalos**: cualquier tabla con columna `name` reproduce el fallo.

### 1.2 El dominio estaba incrustado en el cliente de Android y en el script de Gmail (`3dd0e83`)

`android/src/Alerts.kt`, `android/src/Main.kt` y `public/quipu-gmail.txt` llevaban la URL de producción escrita a mano, en tres sitios distintos. Al hacer fork, el Companion y el script de Gmail siguieron apuntando al despliegue del repositorio de origen.

El fallo que esto produce es especialmente difícil de diagnosticar, porque todo lo demás parece correcto:

- La clave se genera bien y queda guardada en la base de datos **de quien hizo el fork**.
- El Companion la envía al dominio **del origen**, cuya ruta busca el digest en **su** base de datos.
- No lo encuentra y devuelve `401`.

Visto desde la aplicación, es indistinguible de una clave mal copiada. Diagnosticarlo costó una sesión entera: descartar Play Protect, el portapapeles, la caducidad de la clave, el service worker, Vercel Deployment Protection… hasta comparar el digest `sha256` de la clave contra la fila de `capture_keys` y ver que **sí** coincidía, momento en que la única explicación posible era que la ruta estuviera leyendo otra base.

Ahora el valor vive en una única constante, `DEFAULT_HOST` en `android/src/Alerts.kt`, y `send()` recibe el host como parámetro.

**Recomendación para el repositorio original:** cualquier dato de despliegue incrustado en un binario firmado es una trampa para quien haga fork, porque sobrevive al `git clone` y no se ve en el diff. Si se mantiene así, merece al menos una advertencia en `docs/DEPLOY.md` junto al resto de pasos de publicación.

---

## 2. Cambios en el Companion de Android

### 2.1 Campo para la dirección al vincular (`9f4163b`)

La pantalla de vinculación tiene ahora un campo **Dirección de Quipu** sobre el de la clave, prerrellenado con `DEFAULT_HOST`. Se valida antes de enviar nada —exige `https://` y un dominio con forma, y normaliza la barra final—, se guarda en las preferencias al vincular con éxito, y el servicio de notificaciones lo usa a través de `Context.host`.

Exigir HTTPS no es decorativo: el manifiesto declara `usesCleartextTraffic="false"`, así que una dirección `http://` fallaría más tarde y con peor mensaje.

Una vez vinculado, la pantalla muestra a dónde está enviando (`Envía a casa-finanzas-sigma.vercel.app`). Esto es deliberado: el campo es justamente el punto por donde alguien podría convencer a un usuario de desviar sus avisos bancarios a otro servidor, y dejarlo visible es lo que permite notarlo. No añade un riesgo nuevo —quien consigue que instales un APK ya puede hacer cualquier cosa— pero conviene que no sea invisible.

Con esto, un fork solo necesita cambiar `DEFAULT_HOST` si quiere un valor por defecto distinto; el usuario puede corregirlo sin recompilar.

### 2.2 El error de vinculación distingue la causa (`3dd0e83`)

Antes, cualquier fallo mostraba la misma frase: _«No se pudo vincular. Revisa la conexión y la clave de Android.»_ Esa frase cubría cuatro situaciones distintas y fue la razón principal de que el diagnóstico del punto 1.2 fuera tan largo.

Ahora se distingue:

| Respuesta        | Mensaje                                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| `401`            | Quipu no reconoce esta clave. Genera una nueva y cópiala.                |
| `403`            | Esa clave no es de Android. Genérala en «Android · SMS y Google Wallet». |
| `503`            | Quipu no pudo consultar su base de datos.                                |
| otra o excepción | Sin respuesta de Quipu (_causa_). Revisa la conexión.                    |

### 2.3 Compilación desde Linux (`be38d7d`)

`android/build.ps1` solo funciona en Windows y da por supuesto que los JAR del compilador de Kotlin se colocan a mano en `%LOCALAPPDATA%`. Se añade `android/build.sh`, equivalente y autocontenido:

```bash
./android/build.sh setup   # JDK Temurin 17, Kotlin 2.1.20 y SDK de Android
./android/build.sh test    # FilterTest.kt en la JVM
./android/build.sh         # compila, firma y deja la APK en public/quipu.apk
```

No necesita root: descarga también el JDK y deja todo el toolchain en `$QUIPU_BUILD` (por defecto `~/.local/share/QuipuBuild`), sin tocar el sistema. El `.ps1` se conserva intacto.

Tres detalles que costaron una pasada y que vale la pena conocer si se toca el script:

- `yes | sdkmanager --licenses` provoca `SIGPIPE` en `yes`, y con `set -o pipefail` eso aborta el script **en silencio**: terminaba con código cero sin haber instalado nada. Se desactiva `pipefail` solo en esa línea y se verifica después que los binarios existan.
- `apksigner` con `--ks-pass file:` lee **una contraseña por línea**; al pedirle también `--key-pass` del mismo fichero se queda sin contenido y falla. Se pasan por variable de entorno, como ya hacía el `.ps1`.
- `d8` emite decenas de avisos sobre metadatos de Kotlin 2.1 que no conoce. Son inofensivos; van a un log y solo se muestran si la conversión falla.

---

## 3. Panel de captura

### 3.1 La clave se muestra en texto al generarla (`20059e6`)

Antes la clave solo iba al portapapeles mediante `navigator.clipboard.writeText`, sin mostrarse nunca. Como el campo del Companion es de tipo contraseña, no había forma de comparar las dos puntas: un fallo del portapapeles en el navegador móvil era indistinguible de una clave caducada.

Ahora aparece en un bloque monoespaciado seleccionable, con el botón de copiar debajo y el aviso de que solo se muestra una vez. El valor sigue sin persistirse en el cliente y desaparece al salir de la página.

---

## 4. Funcionalidad añadida en este fork

Nueve cambios, por si interesan aguas arriba: ocho de funcionalidad y uno de apariencia.

### 4.1 Reservas: apartar dinero sin pagarle al banco (`95c833e`, `3e9d097`)

La pestaña de la tarjeta mezclaba dos operaciones que se parecen en la interfaz pero son opuestas en el efecto: **apartar** dinero propio para un cargo futuro y **abonar** a la tarjeta, que sí saca dinero hacia el banco. Confundirlas provocaba pagos reales sin querer.

Ahora están separadas:

- **Reservar** aparta tu dinero en la cuenta donde juntas lo de esa tarjeta. No le paga al banco ni toca la deuda. El botón de cada cargo dice en qué estado está: _Reservar_, el importe que falta, o _Reservado_.
- **Abonar**, programar _staged_ y ajustar el corte quedan plegados dentro de cada compra, con un aviso explícito de que esas sí mueven dinero hacia la tarjeta.

La pestaña pasó a llamarse **Reservas** (antes _Abonos_); los enlaces con `section=abonos` siguen resolviendo, para no romper lo que ya estuviera guardado.

Detalles del diseño que conviene conocer antes de tocarlo:

- La cuenta se elige en **Configurar tarjeta → Cuenta donde reservas el dinero de esta tarjeta**. Sin ella no se puede reservar.
- Se admite reservar a medias: la cabecera del corte suma **Total**, **Reservado** y **Restante**.
- Al pagar el corte, las reservas de sus compras dejan de ocupar saldo por su cuenta. No hay que liberarlas a mano.
- **Liberar** quita la marca pero **conserva la transferencia** que movió el dinero. Es deliberado: la transferencia ocurrió de verdad y borrarla falsearía el saldo de la cuenta.
- El corte lista también los cargos que todavía no sigues; reservarlos los pasa a seguidos, de modo que los totales cuadren con el estado de cuenta.

**Integración con préstamos.** Si la compra es de alguien a quien se la prestaste, el detalle muestra cuánto es suyo y cuánto ya te devolvió, con un atajo para reservar justo ese importe —el dinero que ya te entró— en vez de anotarlo aparte. Lo calcula `card_purchase_loans(p_card)`, en la migración `20261228000109`.

Una decisión importante de esa función: solo cuenta lo imputado a partidas concretas de la compra. Un abono suelto al préstamo **no** se reparte solo entre las compras, porque repartirlo exigiría inventar un criterio que el usuario no ha expresado.

### 4.2 Fechas de corte ajustables por ciclo (`e280a5f`)

Algunos bancos mueven ligeramente la fecha de corte de un mes a otro, cosa que un día fijo en la tarjeta no puede representar. Se añade `card_cycle_dates` (migración `20261228000110`), que guarda el ajuste de un ciclo concreto conservando el histórico, junto con las funciones `set_card_cycle_dates` y `clear_card_cycle_dates`.

Ajustar un corte no reasigna compras una por una: el reparto se deriva con `statementCycleFor`. Las funciones mueven también el `card_statements` del ciclo y fallan con un error explícito si el cambio chocaría con otro estado del banco.

Editable tanto en la cabecera del corte como en «Estados del banco».

### 4.3 Imagen propia de la tarjeta (`d956439`)

Permite subir una foto de la tarjeta y encuadrarla con zoom y desplazamiento (migración `20261228000111`). El bucket `cards` es **privado** y se sirve con URLs firmadas a una hora, no mediante un bucket público: una foto de una tarjeta real es un dato sensible.

El encuadre se guarda como zoom y desplazamiento en porcentaje del rectángulo, no en píxeles, para que se vea igual en el detalle, en la billetera y en las miniaturas.

### 4.4 Inicio: tarjetas de reservas y una pantalla que cada quien ordena (`60e13e7`, `cd5a631`, `0db5717`, `ce678af`, `5465512`, `1dde10b`, `efd6ef0`)

Dos tarjetas nuevas en Inicio, derivadas de las reservas del punto 4.1:

- **Reservas de tarjetas**: cuánto se sigue en todas las tarjetas, cuánto está ya apartado y cuánto falta, con el desglose por tarjeta ordenado por lo que queda.
- **Compras por reservar**: las compras con saldo pendiente, de corte más próximo a más lejano.

Las dos viven en `src/features/accounts/reservations.ts`, lógica pura sobre lo que carga `getDashboardReservations()`. Reutiliza `statementFunding`, `fundingRemaining` y `statementCycleFor` en vez de replicar el cálculo en SQL, por dos motivos que no se ven a primera vista: el estado _saldado_ de un corte **no es una columna** —se deriva comparando `card_statement_allocations` contra `bank_cash_due`— y la resolución del cierre depende de `card_cycle_dates` (punto 4.2), que ya estaba resuelta en TypeScript.

El orden de las filas, en las dos tarjetas, sale de **cuánto habría que apartar por día** para llegar al pago: `remaining / días que faltan`. Es la forma de que pesen a la vez los dos factores que importan, y ninguno de los dos criterios simples servía: ordenar solo por fecha deja arriba una compra de $5 que se paga mañana, y solo por monto, una grande que no vence hasta dentro de dos meses. Lo vencido y sin reservar va siempre primero. La tarjeta hereda el pago más cercano de lo que le falta, y una con todo reservado se queda sin fecha y cae al final.

Para añadirlas hizo falta ordenar antes la propia pantalla, que tenía las secciones repartidas a mano en tres rejillas distintas:

- **`src/features/dashboard/sections.ts`** es el catálogo: cada tarjeta tiene un identificador estable y un título. Un test comprueba que la página y el catálogo no se separen, de modo que una tarjeta nueva sin dar de alta falla en CI en vez de desaparecer de los ajustes.
- La página construye un array `{ id, node }` y lo pinta en **una sola rejilla**; el ancho de cada tarjeta es su `lg:col-span-*`.
- **`dashboard_preferences`** (migración `20261229000113`) guarda, **por usuario y no por hogar**, qué tarjetas se esconden y en qué orden van. El diálogo «Personalizar» de la cabecera las ordena arrastrando la fila por su asa.

La decisión de diseño que conviene conservar si se toca: la preferencia se guarda **sobre** el catálogo, no como la lista definitiva. `order` solo dice qué va antes y `hidden` qué se esconde, así que **una tarjeta nueva aparece sola para todos** en lugar de quedar invisible hasta que cada usuario vuelva a entrar en los ajustes, y una tarjeta retirada se descarta al leer la preferencia. Está cubierto en `src/features/dashboard/layout.test.ts`.

Después, la rejilla pasó a **cuatro columnas** (dos en el móvil) y cada tarjeta declara su ancho en el catálogo: `1` para las cifras sueltas, `2` para media pantalla, `4` para la fila entera. Eso permitió partir el antiguo bloque «Resumen financiero» en cuatro tarjetas independientes —patrimonio neto, patrimonio después de deudas, ingresos del mes y gastos del mes—, que ya eran cuatro enlaces cerrados dentro de una sección; ahora se esconden y se ordenan por separado como cualquier otra. El test compara el `span` declarado con las clases `col-span-*` que la página pinta de verdad, para que el diálogo no prometa una rejilla que la página no cumple.

Lo que se pierde al partirlas: las cuatro cifras se alineaban con `grid-rows-subgrid`, de modo que títulos, importes y pies cuadraban entre sí. Una tarjeta suelta no puede alinearse con otra que el usuario quizá haya movido a otro sitio, así que ahora el pie se pega abajo con `mt-auto` y la alineación es la que dé la rejilla. Es el precio de que sean independientes, no un descuido.

El arrastre usa **eventos de puntero**, no arrastre HTML5 como el resto del proyecto (`catalog-settings.tsx`). El arrastre HTML5 no funciona con el dedo, y esta pantalla se usa sobre todo en el móvil. No hay dependencia nueva: son una función pura `moveTo` y tres manejadores. El asa sigue siendo un botón enfocable y las flechas del teclado mueven la fila, así que no se pierde el orden sin ratón.

### 4.5 Bordes menos redondeados (`c68ea91`)

Cambio puramente visual: la curvatura base pasa de `0.875rem` a `0.5rem` en `src/app/globals.css`. Toda la escala sale de ese único token —`--radius-sm` … `--radius-4xl` son múltiplos suyos—, así que la tarjeta típica (`rounded-2xl`) baja de 25 px a 14 px y los controles (`rounded-lg`) de 14 px a 8 px, manteniendo la proporción entre tamaños.

Para volver atrás o ajustarlo basta esa línea. Los pocos radios fijos que hay en el proyecto —la casilla, la flecha del tooltip, las muestras de color de los gráficos— son de 2 a 4 px y no dependen del token, deliberadamente: a ese tamaño un radio proporcional se vería como un error de renderizado.

### 4.6 Compartir un préstamo como imagen (`6c82317`)

Un botón en la tarjeta del préstamo arma un PNG con su detalle —pendiente, prestado y recuperado, fechas, notas y, si hay compras vinculadas, cada ítem con sus abonos— y lo pasa al menú de compartir del sistema (`navigator.share` con `files`), o lo descarga donde eso no exista.

Se dibuja a mano sobre un canvas, como ya hacía la cuenta repartida (`src/features/splits/statement.ts`), en lugar de rasterizar el DOM con una dependencia tipo `html2canvas`. Dos razones: la imagen no depende del tema ni del ancho de pantalla de quien la comparte, y el proyecto no suma ~40 KB de JavaScript para algo que se usa de vez en cuando. El módulo que dibuja se carga con `import()` al pulsar el botón, no antes.

El reparto de responsabilidades es lo que hace esto mantenible: `share-card.ts` decide **qué dice** la imagen y es una función pura con tests —ahí están los textos, las cifras y el estado, que es lo que hay que acertar—, y `share-image.ts` solo **la pinta**. El alto se calcula midiendo el texto ya partido en líneas, así que una nota larga o un nombre de ítem que no cabe no se salen de la tarjeta.

### 4.7 Movimientos y reservas se cargan por corte, no por número de filas (`0e50343`, `2588f25`)

La lista de movimientos de una cuenta cargaba **las 50 transacciones más recientes** y las agrupaba por día, mes o corte. En una tarjeta con mucho movimiento esas 50 filas no llegan a cubrir dos meses, así que los cortes anteriores sencillamente no existían para la pantalla —los cortes no se guardan, se derivan de las transacciones cargadas— y el más antiguo que se veía estaba **a medias, sin avisar**.

Ahora el tramo se mide en períodos completos: al abrir se cargan los tres últimos cortes de la tarjeta (o los tres últimos meses en el resto de cuentas) y un botón trae el anterior cuando hace falta. La pantalla dice desde qué fecha está cargada, que es lo que faltaba para notar el recorte.

`movement-window.ts` resuelve los tramos y es pura: `initialFrom` da el principio del enésimo período hacia atrás y `earlierWindow` encadena el siguiente sin huecos ni solapes, respetando los meses cortos (un corte el 31 cae el 28 en febrero). Las columnas que se leen viven en `movement-columns.ts`, compartidas por la carga inicial y la acción que trae cada tramo, para que no se separen.

La pestaña **Reservas** de una tarjeta tenía el mismo recorte por otro lado: ofrecía para seguir las 60 compras más recientes, así que las compras viejas sin seguir no aparecían en ningún corte. Ahora carga los mismos tres cortes y su selector trae un botón para pedir el anterior; las compras ya seguidas se siguen cargando todas, por eso un corte viejo con compras seguidas nunca desapareció.

El mapeo de una compra a su corte salió a `purchase-options.ts`, compartido por la consulta inicial y la acción que trae cada corte: ahí se resuelven los ciclos que el banco movió y la fecha de pago del estado, que es donde dos copias se habrían separado.

### 4.8 Un corte vencido ya no pide reservas (`4d037c5`)

Reservar sirve para juntar el dinero **antes** de pagarle al banco. Pasada la fecha de pago del corte ya no hay nada que reservar: pagaste o no, pero apartar dejó de tener sentido. Aun así, la pestaña de reservas anunciaba un **Restante** en cada corte viejo, idéntico al de un corte abierto, de modo que un año de historia se leía como una lista de tareas pendientes.

Ahora un corte cuya fecha de pago ya pasó se marca como **cerrado** —en el selector y en su cabecera, con la fecha en que venció— y deja de mostrar el restante. Total y Reservado siguen ahí, que es la historia. El botón de reservar de cada compra se conserva: sirve para corregir el pasado si hace falta.

Deliberadamente **no dice «pagado»**: eso solo lo sabe el estado del banco, y la mayoría de los cortes históricos no lo tienen registrado. Dice lo único que consta, que venció.

La misma regla rige en Inicio: `summarizeReservations` descarta las compras de un corte vencido igual que ya descartaba las de un corte saldado, y las quita también de los totales, porque un resumen que no cuadre con su propia lista es peor que no tenerlo. El criterio es uno solo, en la función pura, y por eso las dos pantallas no pueden separarse.

### 4.9 Una compra se puede mover al corte en que el banco la cobró (`PENDIENTE`)

A qué corte pertenece una compra se deducía siempre de su fecha, y casi siempre acierta. Pero los bancos no siempre respetan su propio día de corte: un cargo del 5 de noviembre con cierre el 6 puede aparecer en el estado del mes siguiente. La única salida era **cambiarle la fecha a la compra**, que falsea el gasto del mes, el saldo de ese día y cualquier informe para arreglar una columna.

Ahora el corte es un dato propio del movimiento. `transactions.statement_closes_on` guarda el corte elegido a mano —el cierre esperado, el del día fijo— y manda sobre el calculado; vacío, se calcula como siempre. La fecha de la compra no se toca.

Se mueve desde dos sitios, con el mismo botón: la lista de **Movimientos** agrupada por **Corte**, que es donde se detecta el desfase comparando con el banco, y cada cargo de **Reservas**, que es donde importa el monto. La compra movida se marca con *movida de corte*.

Tres decisiones que vale la pena explicar:

- **Solo hacia adelante.** `set_purchase_cut` rechaza un corte anterior a la compra y uno que no sea cierre real de esa tarjeta. Un banco puede retrasar un cobro, no cobrarlo antes de que la compra existiera.
- **No cambia lo que debes.** El monto de un corte sale de `bank_cash_due`, el estado que registras del banco. Mover una compra cambia dónde se agrupa y cuánto hay que reservar, nada más.
- **Un solo criterio.** El corte se resolvía por separado en cuatro sitios —la lista de movimientos, las compras por reservar, las que ya sigues e Inicio— y uno de ellos, el agrupado de movimientos, ni siquiera miraba los ajustes que ya existían. Ahora los cuatro pasan por `purchaseCycle` en `src/features/finance/purchase-cut.ts`.

El mecanismo anterior, `card_purchase_tracks.assigned_closes_on`, existía pero estaba encerrado: solo compras *staged* y solo las que ya seguías. Esa columna sigue ahí como espejo —la escribe un trigger desde `transactions`— para que las funciones SQL que ya la leían (abonos programados, reservas, avisos de corte) no tuvieran que reescribirse. La fuente de verdad es una sola. `set_staged_purchase_cut` desaparece en favor de `set_purchase_cut`, que recibe la transacción en vez del seguimiento.

---

## 5. Si vas a hacer fork de este repositorio

1. Cambia `DEFAULT_HOST` en `android/src/Alerts.kt` y la URL de `public/quipu-gmail.txt`, o avisa a los usuarios de que corrijan la dirección en la pantalla de vinculación.
2. Recompila y republica `public/quipu.apk` con `./android/build.sh`. Conserva `quipu.jks` y su contraseña con respaldo: sin ellos, cada actualización obliga a desinstalar, porque Android rechaza una APK firmada con otra clave.
3. Incrementa `versionCode` en `android/AndroidManifest.xml` y el parámetro `?v=` de los enlaces de descarga en `src/features/captures/inbox.tsx`.
4. Genera claves de captura nuevas en tu propia instalación. Las del origen no sirven: `capture_keys` guarda el `sha256` de la clave y vive en cada base de datos por separado.

## 6. Nota para el repositorio de origen

Mientras el Companion de este fork apuntó al dominio equivocado, sus peticiones llegaron al despliegue de origen. Todas se rechazaron con `401` antes de interpretar el cuerpo, porque la clave no existía en esa base, así que no debería haberse almacenado nada. Aun así, si quieres descartarlo del todo, basta revisar `bank_captures` por filas cuyo `owner_id` no corresponda a nadie conocido.
