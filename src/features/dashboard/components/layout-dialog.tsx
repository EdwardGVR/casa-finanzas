"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { GripVertical, SlidersHorizontal } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { DASHBOARD_SECTIONS, type DashboardSectionId } from "../sections";
import { layoutRows, moveTo, type DashboardLayout } from "../layout";
import { saveDashboardLayout } from "../actions";

const titles = new Map(
  DASHBOARD_SECTIONS.map((section) => [section.id, section.title]),
);

const title = (id: DashboardSectionId) => titles.get(id) ?? id;

export function DashboardLayoutDialog({ layout }: { layout: DashboardLayout }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(() => layoutRows(layout));
  const [dragging, setDragging] = useState<DashboardSectionId | null>(null);
  const [saving, start] = useTransition();
  const list = useRef<HTMLUListElement>(null);

  // Al abrir se descarta lo que se hubiera tocado sin guardar.
  function change(next: boolean) {
    if (next) setRows(layoutRows(layout));
    setDragging(null);
    setOpen(next);
  }

  function toggle(id: DashboardSectionId) {
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, visible: !row.visible } : row,
      ),
    );
  }

  /** Qué fila hay a esa altura de la pantalla. */
  function rowAt(y: number): DashboardSectionId | null {
    const items = list.current?.querySelectorAll<HTMLLIElement>("li[data-id]");
    for (const item of items ?? []) {
      const box = item.getBoundingClientRect();
      if (y >= box.top && y <= box.bottom)
        return item.dataset.id as DashboardSectionId;
    }
    return null;
  }

  // Punteros y no arrastre HTML5: así también funciona con el dedo.
  function grab(
    event: React.PointerEvent<HTMLButtonElement>,
    id: DashboardSectionId,
  ) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(id);
  }

  function drag(event: React.PointerEvent<HTMLButtonElement>) {
    if (!dragging) return;
    const over = rowAt(event.clientY);
    if (over && over !== dragging)
      setRows((current) => moveTo(current, dragging, over));
  }

  /** Las flechas del teclado mueven igual, pasando la fila vecina. */
  function keys(event: React.KeyboardEvent, id: DashboardSectionId) {
    const step =
      event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    setRows((current) => {
      const neighbour =
        current[current.findIndex((row) => row.id === id) + step];
      return neighbour ? moveTo(current, id, neighbour.id) : current;
    });
  }

  function save() {
    start(async () => {
      const ok = await saveDashboardLayout({
        order: rows.map((row) => row.id),
        hidden: rows.filter((row) => !row.visible).map((row) => row.id),
      });
      if (!ok) {
        toast.error("No se pudo guardar.");
        return;
      }
      toast.success("Inicio actualizado.");
      setOpen(false);
    });
  }

  const visibles = rows.filter((row) => row.visible).length;

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="outline"
          title="Personalizar Inicio"
          aria-label="Personalizar Inicio"
        >
          <SlidersHorizontal aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8">Tarjetas de Inicio</DialogTitle>
          <DialogDescription>
            Elige cuáles ver y arrastra para ordenarlas. Solo cambia tu
            pantalla, no la de los demás.
          </DialogDescription>
        </DialogHeader>
        <ul ref={list} className="divide-border divide-y">
          {rows.map((row) => (
            <li
              key={row.id}
              data-id={row.id}
              className={`flex items-center gap-2 py-1.5 ${
                dragging === row.id ? "bg-accent rounded-lg" : ""
              }`}
            >
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="text-muted-foreground cursor-grab touch-none"
                aria-label={`Mover ${title(row.id)}`}
                onPointerDown={(event) => grab(event, row.id)}
                onPointerMove={drag}
                onPointerUp={() => setDragging(null)}
                onPointerCancel={() => setDragging(null)}
                onKeyDown={(event) => keys(event, row.id)}
              >
                <GripVertical aria-hidden />
              </Button>
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-4 shrink-0"
                  checked={row.visible}
                  onChange={() => toggle(row.id)}
                />
                <span
                  className={`min-w-0 flex-1 truncate text-sm ${row.visible ? "" : "text-muted-foreground"}`}
                >
                  {title(row.id)}
                </span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3">
          <p className="text-muted-foreground text-xs">
            {visibles} de {rows.length} visibles
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setRows(layoutRows({ order: [], hidden: [] }))}
            >
              Restablecer
            </Button>
            <Button type="button" disabled={saving} onClick={save}>
              Guardar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
