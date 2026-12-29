"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react";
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
import { layoutRows, moveSection, type DashboardLayout } from "../layout";
import { saveDashboardLayout } from "../actions";

const titles = new Map(
  DASHBOARD_SECTIONS.map((section) => [section.id, section.title]),
);

export function DashboardLayoutDialog({ layout }: { layout: DashboardLayout }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(() => layoutRows(layout));
  const [saving, start] = useTransition();

  // Al abrir se descarta lo que se hubiera tocado sin guardar.
  function change(next: boolean) {
    if (next) setRows(layoutRows(layout));
    setOpen(next);
  }

  function toggle(id: DashboardSectionId) {
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, visible: !row.visible } : row,
      ),
    );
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
        <Button type="button" size="sm" variant="outline">
          <SlidersHorizontal aria-hidden /> Personalizar
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="pr-8">Tarjetas de Inicio</DialogTitle>
          <DialogDescription>
            Elige cuáles ver y en qué orden. Solo cambia tu pantalla, no la de
            los demás.
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-border divide-y">
          {rows.map((row, index) => (
            <li key={row.id} className="flex items-center gap-2 py-1.5">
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
                  {titles.get(row.id) ?? row.id}
                </span>
              </label>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={index === 0}
                aria-label={`Subir ${titles.get(row.id) ?? row.id}`}
                onClick={() => setRows((c) => moveSection(c, row.id, -1))}
              >
                <ChevronUp aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={index === rows.length - 1}
                aria-label={`Bajar ${titles.get(row.id) ?? row.id}`}
                onClick={() => setRows((c) => moveSection(c, row.id, 1))}
              >
                <ChevronDown aria-hidden />
              </Button>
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
