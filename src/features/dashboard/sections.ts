// Catálogo de las tarjetas de Inicio. Cada una tiene un identificador estable:
// es lo que permite guardar cuáles ver y en qué orden sin depender de su
// posición en el archivo. El título es el que se lee en la pantalla.
//
// `span` es el ancho en columnas de la rejilla de Inicio, que tiene cuatro en
// pantalla grande y dos en el móvil:
//
//   1 → un cuarto en grande, media pantalla en el móvil (las cifras sueltas)
//   2 → media pantalla en grande, entera en el móvil (la mayoría)
//   4 → entera siempre (lo que necesita sitio: gráficos, listas anchas)
//
// Al añadir una tarjeta nueva, añádela también aquí: el test comprueba que la
// página y este catálogo no se separen, ni en los identificadores ni en el
// ancho que cada tarjeta pinta de verdad.
export const DASHBOARD_SECTIONS = [
  { id: "patrimonio", title: "Patrimonio neto disponible", span: 1 },
  { id: "patrimonio-deudas", title: "Patrimonio después de deudas", span: 1 },
  { id: "ingresos-mes", title: "Ingresos del mes", span: 1 },
  { id: "gastos-mes", title: "Gastos del mes", span: 1 },
  { id: "billetera", title: "Tu billetera", span: 4 },
  { id: "staged", title: "Patrimonio y compras staged", span: 4 },
  { id: "prioridades", title: "Lo importante ahora", span: 4 },
  { id: "presupuestos", title: "Presupuestos del mes", span: 4 },
  { id: "prestamos", title: "Préstamos por cobrar", span: 2 },
  { id: "reservas-tarjetas", title: "Reservas de tarjetas", span: 2 },
  { id: "compras-por-reservar", title: "Compras por reservar", span: 2 },
  { id: "metas", title: "Metas y reservas", span: 2 },
  { id: "tendencia", title: "Ingresos y gastos", span: 4 },
  { id: "proximos", title: "Próximos 14 días", span: 2 },
  { id: "flujo", title: "Saldo previsto después de lo programado", span: 2 },
] as const;

export type DashboardSectionId = (typeof DASHBOARD_SECTIONS)[number]["id"];

export const DASHBOARD_SECTION_IDS: readonly DashboardSectionId[] =
  DASHBOARD_SECTIONS.map((section) => section.id);

/** Las clases de ancho que le tocan a cada tarjeta, según su `span`. */
export const spanClasses = (span: 1 | 2 | 4) =>
  span === 1
    ? "col-span-1"
    : span === 2
      ? "col-span-2"
      : "col-span-2 lg:col-span-4";
