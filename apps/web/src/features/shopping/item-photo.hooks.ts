import { useQuery } from "@tanstack/react-query";
import { photoQuery } from "@taskhold/core/features/shopping/shopping.queries.ts";
import { errorCode } from "@taskhold/core/lib/api.ts";

import { useObjectUrl } from "@/lib/use-object-url.ts";

export function useItemPhoto(photoId: string | null): {
  url: string | null;
  missing: boolean;
  gone: boolean;
  retry: () => void;
} {
  const { data, isError, error, refetch } = useQuery({
    ...photoQuery(photoId ?? ""),
    enabled: photoId !== null,
  });
  const url = useObjectUrl(data);
  return {
    url,
    missing: isError,
    gone: errorCode(error) === "PHOTO_NOT_FOUND",
    retry: () => void refetch(),
  };
}
