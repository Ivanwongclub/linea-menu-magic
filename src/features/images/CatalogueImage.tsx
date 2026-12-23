import { useEffect, useState, type ComponentPropsWithoutRef } from "react";
import { supabase } from "@/integrations/supabase/client";

const photoPrefix = "catalogue-photo:";

export function CatalogueImage({ src, ...props }: ComponentPropsWithoutRef<"img">) {
  const photo = src?.startsWith(photoPrefix);
  const card = src && /^\/artwork-cards\/[\w-]+\.webp(?:\?v=\w+)?$/.test(src);
  const [image, setImage] = useState<{ key: string; url: string }>();
  useEffect(() => {
    if (!src || !(photo || card)) return;
    let url = "";
    let revision = 0;
    const { data } = supabase.auth.onAuthStateChange((_, session) => {
      const current = ++revision;
      URL.revokeObjectURL(url);
      setImage(undefined);
      setTimeout(async () => {
        if (current !== revision) return;
        try {
          const blob = photo
            ? (await supabase.storage.from("catalogue-photos").download(src.slice(photoPrefix.length))).data
            : await fetch(src, {
                redirect: "error", cache: "no-store",
                headers: session ? { Authorization: "Bearer " + session.access_token } : {},
              }).then(res => res.ok ? res.blob() : null);
          if (!blob || revision !== current) return;
          url = URL.createObjectURL(blob);
          setImage({ key: src, url });
        } catch { /* Leave the alt text visible on access or network failure. */ }
      }, 0);
    });
    return () => {
      revision++;
      data.subscription.unsubscribe();
      URL.revokeObjectURL(url);
    };
  }, [src, photo, card]);
  return <img {...props} src={photo || card ? (image?.key === src ? image?.url : undefined) : src} />;
}
