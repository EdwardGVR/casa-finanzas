"use client";

import { useSyncExternalStore } from "react";
import type { StatementLabelFormat } from "@/features/finance/statement-label";

// Preferencia visual por dispositivo, como el tema: no viaja a la base.
export const STATEMENT_LABEL_KEY = "quipu:statement-label";

const listeners = new Set<() => void>();

function read(): StatementLabelFormat {
  try {
    return window.localStorage.getItem(STATEMENT_LABEL_KEY) === "long" ? "long" : "compact";
  } catch {
    return "compact";
  }
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

export function useStatementLabelFormat() {
  // En el servidor y en la primera pintura se usa el formato compacto.
  const format = useSyncExternalStore(subscribe, read, () => "compact" as StatementLabelFormat);
  function setFormat(next: StatementLabelFormat) {
    try {
      window.localStorage.setItem(STATEMENT_LABEL_KEY, next);
    } catch {
      // Sin almacenamiento el cambio dura lo que la pestaña: no es motivo de error.
    }
    listeners.forEach((listener) => listener());
  }
  return { format, setFormat };
}
