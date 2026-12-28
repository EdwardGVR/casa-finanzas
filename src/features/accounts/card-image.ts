import "server-only";

type Storage = {
  storage: {
    from: (bucket: string) => {
      createSignedUrls: (
        paths: string[],
        expiresIn: number,
      ) => Promise<{
        data: { path: string | null; signedUrl: string | null }[] | null;
      }>;
    };
  };
};

/** Las fotos de tarjeta viven en un bucket privado: se firman al leerlas. */
export async function signCardImages(supabase: Storage, paths: (string | null)[]) {
  const wanted = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (!wanted.length) return new Map<string, string>();
  const signed = await supabase.storage.from("cards").createSignedUrls(wanted, 3600);
  return new Map(
    (signed.data ?? []).flatMap((item) =>
      item.path && item.signedUrl ? [[item.path, item.signedUrl] as const] : [],
    ),
  );
}
