"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { compressImage } from "@/features/attachments/image";
import {
  cardFrame,
  cardFrameTransform,
  coverZoom,
  OFFSET_RANGE,
  ZOOM_RANGE,
  type CardFrame,
} from "../card-frame";
import {
  prepareCardImage,
  removeCardImage,
  saveCardImage,
  saveCardImageFrame,
} from "../actions";

const button =
  "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50";
const primary =
  "inline-flex min-h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50";

const clampOffset = (value: number) =>
  Math.min(OFFSET_RANGE[1], Math.max(OFFSET_RANGE[0], value));

/**
 * Foto propia de la tarjeta. Se sube comprimida al bucket privado y el encuadre
 * (acercamiento y posición) se guarda en la cuenta, no en la imagen.
 */
export function CardImageEditor({
  cardId,
  imageUrl,
  frame,
}: {
  cardId: string;
  imageUrl: string | null;
  frame: CardFrame;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Mientras no guardas, la vista previa usa el archivo local.
  const [preview, setPreview] = useState<{ url: string; blob: Blob } | null>(null);
  const [values, setValues] = useState(() => cardFrame(frame));
  const drag = useRef<{ x: number; y: number; from: CardFrame } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const shown = preview?.url ?? imageUrl;

  function close() {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
    setValues(cardFrame(frame));
    setError("");
    setOpen(false);
  }

  async function pick(file: File) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 20 * 1024 * 1024
    ) {
      setError("Elige una imagen JPG, PNG o WebP de hasta 20 MB.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const blob = await compressImage(file);
      if (!blob || blob.size > 10 * 1024 * 1024)
        throw new Error("No se pudo preparar la imagen.");
      if (preview) URL.revokeObjectURL(preview.url);
      const url = URL.createObjectURL(blob);
      // Arranca cubriendo el rectángulo de la tarjeta; desde ahí se ajusta.
      const size = await new Promise<{ width: number; height: number }>((resolve) => {
        const probe = new window.Image();
        probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight });
        probe.onerror = () => resolve({ width: 0, height: 0 });
        probe.src = url;
      });
      setPreview({ url, blob });
      setValues({ zoom: coverZoom(size.width, size.height), x: 0, y: 0 });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo preparar la imagen.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      if (!preview) {
        await saveCardImageFrame(cardId, values);
      } else {
        const path = await prepareCardImage(cardId);
        const supabase = createClient();
        const upload = await supabase.storage
          .from("cards")
          .upload(path, preview.blob, { contentType: "image/jpeg", upsert: false });
        // El motivo lo da Storage: sin él no se puede distinguir un permiso de
        // un archivo rechazado.
        if (upload.error)
          throw new Error(`No se pudo subir la imagen: ${upload.error.message}`);
        try {
          await saveCardImage(cardId, path, preview.blob.size, values);
        } catch (cause) {
          await supabase.storage.from("cards").remove([path]);
          throw cause;
        }
      }
      toast.success("Imagen de la tarjeta guardada.");
      if (preview) URL.revokeObjectURL(preview.url);
      setPreview(null);
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar la imagen.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await removeCardImage(cardId);
      toast.success("Imagen quitada.");
      close();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo quitar la imagen.");
    } finally {
      setBusy(false);
    }
  }

  // Arrastrar mueve la imagen en porcentaje del rectángulo, no en píxeles: así
  // el encuadre se ve igual en la Billetera, el panel y el detalle.
  function startDrag(event: React.PointerEvent) {
    if (!shown) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, from: values };
  }
  function onDrag(event: React.PointerEvent) {
    const start = drag.current;
    const rect = box.current?.getBoundingClientRect();
    if (!start || !rect?.width || !rect.height) return;
    setValues({
      zoom: start.from.zoom,
      x: clampOffset(start.from.x + ((event.clientX - start.x) / rect.width) * 100),
      y: clampOffset(start.from.y + ((event.clientY - start.y) / rect.height) * 100),
    });
  }
  function endDrag() {
    drag.current = null;
  }

  if (!open)
    return (
      <button type="button" className={button} onClick={() => setOpen(true)}>
        {imageUrl ? <Pencil aria-hidden className="size-4" /> : <ImagePlus aria-hidden className="size-4" />}
        {imageUrl ? "Editar imagen" : "Subir imagen"}
      </button>
    );

  return (
    <div className="bg-card grid gap-3 rounded-2xl border p-4">
      <p className="text-sm font-medium">Imagen de la tarjeta</p>
      <div
        ref={box}
        onPointerDown={startDrag}
        onPointerMove={onDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={`bg-muted relative isolate aspect-[1.586/1] w-full max-w-sm touch-none overflow-hidden rounded-2xl ring-1 ring-black/10 ${shown ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada o local: no pasa por el optimizador.
          <img
            src={shown}
            alt="Vista previa de la tarjeta"
            draggable={false}
            className="absolute top-1/2 left-1/2 size-full max-w-none object-contain"
            style={{ transform: cardFrameTransform(values) }}
          />
        ) : (
          <p className="text-muted-foreground absolute inset-0 grid place-items-center p-4 text-center text-xs">
            Sube una foto de la tarjeta para verla aquí.
          </p>
        )}
      </div>

      <label className="grid gap-1 text-sm">
        Acercamiento
        <input
          type="range"
          min={ZOOM_RANGE[0]}
          max={ZOOM_RANGE[1]}
          step={0.01}
          value={values.zoom}
          disabled={!shown}
          onChange={(event) =>
            setValues((current) => ({ ...current, zoom: Number(event.target.value) }))
          }
          aria-label="Acercamiento de la imagen"
        />
      </label>
      <p className="text-muted-foreground text-xs">
        Arrastra la imagen para moverla. Se verá con este encuadre en la Billetera y en el panel.
      </p>

      <label className="text-sm">
        <span className="sr-only">Archivo de imagen</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          className="block w-full text-xs"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void pick(file);
            event.currentTarget.value = "";
          }}
        />
      </label>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={primary}
          disabled={busy || (!preview && !imageUrl)}
          onClick={() => void save()}
        >
          {busy ? "Guardando…" : "Guardar"}
        </button>
        <button type="button" className={button} disabled={busy} onClick={close}>
          Cancelar
        </button>
        {imageUrl && (
          <button
            type="button"
            className={`${button} text-destructive`}
            disabled={busy}
            onClick={() => void remove()}
          >
            Quitar imagen
          </button>
        )}
      </div>
    </div>
  );
}
