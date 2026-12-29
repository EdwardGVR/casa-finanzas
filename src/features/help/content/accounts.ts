import type { Manual } from "../types";

export default {
  title: "Billetera",
  summary:
    "Tus saldos en un solo lugar: efectivo, cuentas bancarias, ahorros, inversiones y tarjetas de crédito, con el control de cortes y pagos de cada tarjeta.",
  sections: [
    {
      title: "Crear una cuenta o tarjeta",
      steps: [
        "Toca **Nueva cuenta**.",
        "Escribe el **Nombre** y elige el **Tipo**: Efectivo, Cuenta corriente, Ahorros, Tarjeta de crédito, Inversión u Otra.",
        "Indica el **Saldo inicial (USD)**. Si es tarjeta, el campo se llama **Deuda inicial (USD)**: lo que debes hoy.",
        "Elige **Color**, **Ícono** y, si no es efectivo, el **Banco o emisor**.",
        "Para una tarjeta completa **Datos de la tarjeta de crédito**: **Límite de crédito (USD)**, **Red de tarjeta**, **Variante**, **Últimos cuatro dígitos** (opcional), **Día de corte** y **Día de pago estimado**.",
        "Toca **Crear cuenta**.",
      ],
      tips: [
        "El tipo no se puede cambiar después de crear la cuenta.",
        "Las tarjetas se muestran primero, en **Tus tarjetas**; el resto aparece en **Tus cuentas**.",
      ],
    },
    {
      title: "Ver, editar o archivar una cuenta",
      text: "Toca cualquier cuenta para ver su **Saldo actual** y sus **Movimientos recientes**. Toca un movimiento para abrir su detalle.",
      steps: [
        "En una cuenta, baja a **Editar cuenta**, cambia lo necesario y toca **Guardar cambios**.",
        "Si ya no la usas, toca **Archivar cuenta**. En una tarjeta, abre el engrane **Configurar tarjeta** y toca **Archivar tarjeta**.",
      ],
      tips: [
        "Las cuentas archivadas pasan a la lista **Archivadas** y conservan su historial.",
      ],
    },
    {
      title: "Entender tu tarjeta de crédito",
      text: "Al abrir una tarjeta verás arriba la **Deuda total** (incluye compras nuevas y cuotas futuras), el **Crédito disponible** con tu límite y la fecha del **Próximo corte**.",
      tips: [
        "El bloque **Este corte** muestra cuánto debes pagar. Antes de confirmar dice **Pago estimado por la App**; después de confirmar, **Pendiente según el banco** con su **Fecha límite**.",
        "La etiqueta indica el estado: **Por confirmar con el banco**, **Pendiente**, **Pago parcial**, **Vencido** o **Corte saldado**.",
        "Abre **Ver comparación Banco / App** para ver la diferencia entre lo que calculó la App y lo que dice el banco. Esa diferencia no es un segundo pago.",
        "Las pestañas **Resumen**, **Cuotas**, **Historial** y **Movimientos** organizan el resto de la información.",
      ],
    },
    {
      title: "Poner la imagen de tu tarjeta",
      text: "Debajo de la tarjeta, en su detalle, usa **Subir imagen** (o **Editar imagen** si ya tiene una) para poner una foto tuya. Arrastra la imagen para moverla y usa el control de **Acercamiento** para el tamaño; al guardar, ese encuadre se usa también en la Billetera y en el panel.",
      tips: [
        "Acepta JPG, PNG o WebP de hasta 20 MB; la App la comprime antes de guardarla.",
        "Las imágenes son privadas de tu hogar: nadie puede verlas sin iniciar sesión.",
        "**Quitar imagen** devuelve la tarjeta al diseño del catálogo según su emisor y producto.",
        "Si tu tarjeta ya aparece bien con el diseño del catálogo, no necesitas subir nada.",
      ],
    },
    {
      title: "Confirmar el estado del banco y pagar la tarjeta",
      steps: [
        "Cuando recibas tu estado de cuenta, toca **Confirmar estado del banco**.",
        "Revisa la **Fecha de corte**, escribe el **Pago de contado según el banco** y la **Fecha límite de pago**. Puedes añadir una **Nota opcional**. Toca **Guardar estado del banco**.",
        "Para pagar, toca **Pagar este corte** (o **Registrar otro pago**).",
        "Indica la **Fecha del pago**, elige la **Cuenta de origen** y el **Aporte (USD)**. Si pagas desde varias cuentas, usa **Añadir otra cuenta**.",
        "Revisa el **Total del pago** y toca **Registrar pago de tarjeta**.",
      ],
      tips: [
        "El monto del banco ya incluye las cuotas del corte; no las sumes otra vez.",
        "El pago se aplica automáticamente del corte más antiguo al más reciente.",
        "Para corregir un pago ve a **Historial**, busca el pago en **Pagos registrados** y toca **Corregir pago**. Para corregir un estado, usa **Corregir estado**.",
      ],
    },
    {
      title: "Compras a plazos",
      steps: [
        "En la pestaña **Cuotas**, toca **Añadir compra a plazos**.",
        "En **Qué vas a registrar** elige **Compra nueva: sumar gasto y deuda** o **Plan ya incluido en mi deuda** (si la compra ya estaba en tu deuda inicial).",
        "Completa **Descripción**, el monto, el número de cuotas y las fechas. En una compra nueva elige la **Categoría del gasto**.",
        "Toca **Registrar compra a plazos**.",
      ],
      tips: [
        "Cada plan muestra cuántas cuotas van pagadas y lo que queda **Por cubrir**. Abre **Ver calendario y cobertura** para ver cada cuota.",
        "Una compra nueva se registra una sola vez como gasto; las cuotas mensuales no generan otro gasto.",
      ],
    },
    {
      title: "Abonarle a una compra",
      text: "En la pestaña **Abonos** de la tarjeta sigues una compra hecha con ella y le vas abonando hasta liquidarla.",
      steps: [
        "Elige la compra en **Compra a la que quieres irle abonando** y toca **Seguir compra**.",
        "En la compra, escribe el monto, la fecha y la cuenta de la que sale, y toca **Abonar**.",
        "Ves cuánto llevas abonado y cuánto falta. Al completar el total queda **Liquidada**.",
      ],
      tips: [
        "Cada abono es un pago real a la tarjeta: baja la deuda y se aplica al corte más antiguo, como cualquier pago.",
        "No puedes abonar más de lo que falta de esa compra.",
        "Si dejas de seguir una compra, los pagos que ya hiciste a la tarjeta se conservan.",
      ],
    },
    {
      title: "Ten en cuenta",
      tips: [
        "El saldo de una tarjeta es deuda: sube con cada compra y baja con cada pago.",
        "Un pago de tarjeta se guarda como transferencia desde tu cuenta: no se cuenta como otro gasto.",
        "Si pagas de más, la App muestra **Saldo a favor en la App** en lugar de deuda.",
        "Solo puedes crear o editar cuentas si tienes permiso de edición en Billetera.",
        "Con **Descargar CSV** o **Descargar Excel** exportas tus cuentas.",
      ],
    },
    {
      title: "Reservar el dinero de una compra",
      text: "En **Reservas** de la tarjeta, cada cargo del corte trae un botón que dice cómo va: *Reservar*, el importe que falta, o *Reservado*. Reservar aparta tu dinero en la cuenta donde juntas lo de esa tarjeta; no le paga al banco ni cambia la deuda.",
      tips: [
        "Elige la cuenta en **Configurar tarjeta → Cuenta donde reservas el dinero de esta tarjeta**. Sin ella no puedes reservar.",
        "En el diálogo, la primera opción del desplegable usa el saldo que ya tienes en esa cuenta; las demás crean la transferencia en el momento.",
        "La cabecera de cada corte suma **Total**, **Reservado** y **Restante**. Puedes reservar a medias y completar después.",
        "Al pagar el corte, las reservas de sus compras dejan de ocupar saldo solas: no hay que liberarlas.",
        "Si la compra es de alguien a quien se la prestaste, el diálogo ofrece reservar justo lo que ya te devolvió.",
      ],
    },
    {
      title: "Ajustar las fechas de un corte",
      text: "El día de corte de la tarjeta es la regla general, pero los bancos la mueven de un mes a otro. En la cabecera de cada corte de **Reservas**, y en cada estado de **Estados del banco**, usa **Ajustar fechas** para poner el corte y el pago reales de ese ciclo.",
      tips: [
        "Solo cambia ese ciclo: los demás siguen con el día configurado en la tarjeta.",
        "Las compras se reparten solas según la fecha nueva; no hay que reasignarlas una por una.",
        "Un corte ajustado se marca con la etiqueta *ajustado* y guarda tu nota. **Volver a la fecha habitual** lo deshace.",
        "Si ya registraste el estado del banco de ese ciclo, se mueve con el corte.",
      ],
    },
    {
      title: "Mover una compra de corte",
      text: "A veces el banco cobra una compra en el corte siguiente al que le tocaba por fecha. Para cuadrarlo, abre el botón del calendario (⟳) que aparece junto a la compra, en **Movimientos** agrupados por **Corte** y en cada cargo de **Reservas**, y elige el corte en que el banco la puso.",
      tips: [
        "La fecha de la compra no cambia. Sigue siendo un gasto de su día y de su mes: lo único que cambia es a qué corte pertenece.",
        "La compra movida se marca con *movida de corte*, y vuelve a lo normal eligiendo **El que toca por fecha**.",
        "Solo se ofrecen cortes posteriores: un banco puede retrasar un cobro, no cobrarlo antes de que compraras.",
        "No cambia lo que debes. El monto del corte sale del estado que registras del banco; moverla cambia dónde aparece la compra y cuánto hay que reservar para cada corte.",
        "Si el banco movió el cierre de todo un ciclo, no muevas las compras una por una: usa **Ajustar fechas** en la cabecera del corte.",
      ],
    },
    {
      title: "Programar abonos staged",
      text: "Elige **Dejar compra staged** al registrarla o desde su detalle. Dentro de cada compra, en **Pagos a la tarjeta y abonos programados**, puedes programar cada pago con fecha, monto y cuenta. Proyecciones adelanta el importe del pago de tarjeta que cubre. Ojo: eso sí le paga al banco, a diferencia de reservar.",
      tips: [
        "Una compra de $150 con dos abonos de $75 sigue siendo un solo gasto. Al confirmar cada pago se reduce el pendiente de la compra.",
        "Usa **Aplicar un pago ya registrado** si el dinero ya salió. Para un pago programado que sí realizaste, usa **Confirmar pago real** con la fecha correcta.",
        "Si el cargo entró en otro estado de cuenta, muévelo con el botón del calendario de la compra (ver **Mover una compra de corte**). Si el corte se salda, los importes explícitamente asignados se conservan y la compra deja de generar avisos de ese corte.",
        "Para una compra en cuotas que el banco procesó después del cierre, entra a **Cuotas → Corregir primer corte**. Elige el corte que realmente incluyó la primera cuota pendiente. La compra y los pagos registrados se conservan.",
        "En la **campana → Ver toda la bandeja** puedes elegir avisos al corte y 7 días, 2 días o el mismo día del vencimiento. Activa tu dispositivo ahí para recibirlos en el teléfono.",
      ],
    },
    {
      title: "Botón central en móvil",
      text: "En Billetera crea una cuenta o tarjeta. En la pantalla de una tarjeta con permiso de pago, abre **Registrar pago**. En otros detalles, abre **Buscar**.",
    },
  ],
} satisfies Manual;
