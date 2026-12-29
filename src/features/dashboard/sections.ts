// Catálogo de las tarjetas de Inicio. Cada una tiene un identificador estable:
// es lo que permitirá guardar cuáles ver y en qué orden sin depender de su
// posición en el archivo. El título es el que se lee en la pantalla.
//
// Al añadir una tarjeta nueva, añádela también aquí: el test comprueba que la
// página y este catálogo no se separen.
export const DASHBOARD_SECTIONS = [
  { id: "resumen", title: "Resumen financiero" },
  { id: "billetera", title: "Tu billetera" },
  { id: "staged", title: "Patrimonio y compras staged" },
  { id: "prioridades", title: "Lo importante ahora" },
  { id: "presupuestos", title: "Presupuestos del mes" },
  { id: "prestamos", title: "Préstamos por cobrar" },
  { id: "reservas-tarjetas", title: "Reservas de tarjetas" },
  { id: "compras-por-reservar", title: "Compras por reservar" },
  { id: "metas", title: "Metas y reservas" },
  { id: "tendencia", title: "Ingresos y gastos" },
  { id: "proximos", title: "Próximos 14 días" },
  { id: "flujo", title: "Saldo previsto después de lo programado" },
] as const;

export type DashboardSectionId = (typeof DASHBOARD_SECTIONS)[number]["id"];

export const DASHBOARD_SECTION_IDS: readonly DashboardSectionId[] =
  DASHBOARD_SECTIONS.map((section) => section.id);
