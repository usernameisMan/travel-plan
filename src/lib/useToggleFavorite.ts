import { useCallback, useRef } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { toast } from "@/components/ui/toaster";
import { http } from "@/lib/http";
import { useAuthStore } from "@/store/authStore";
import { useLanguageStore } from "@/store/languageStore";

interface FavoriteState {
  isFavorited: boolean;
  favoritesCount: number;
}

/** Saves or removes a favorite route and reports the new state, so each page can update its own lists. */
export function useToggleFavorite(onChange: (routeId: number, next: FavoriteState) => void) {
  const { isAuthenticated, getAccessTokenSilently } = useAuth0();
  const { language } = useLanguageStore();
  const isZh = language === "zh";
  // A second tap while the first request runs would flip the favorite back, so it is ignored
  const pending = useRef(new Set<number>());

  return useCallback(
    async (route: FavoriteState & { id: number }) => {
      if (!isAuthenticated) {
        toast.info(isZh ? "请先登录后收藏路线" : "Sign in to save routes");
        return;
      }
      if (pending.current.has(route.id)) return;
      pending.current.add(route.id);
      try {
        if (!useAuthStore.getState().token) {
          useAuthStore.getState().setToken(await getAccessTokenSilently({ cacheMode: "on" }));
        }
        const endpoint = `/api/marketplace/${route.id}/favorite`;
        const res = route.isFavorited
          ? await http.delete<{ data?: Partial<FavoriteState> }>(endpoint)
          : await http.post<{ data?: Partial<FavoriteState> }>(endpoint);
        const isFavorited = Boolean(res?.data?.isFavorited);
        onChange(route.id, { isFavorited, favoritesCount: res?.data?.favoritesCount ?? route.favoritesCount });
        toast.success(
          isFavorited ? (isZh ? "已加入收藏" : "Added to favorites") : isZh ? "已取消收藏" : "Removed from favorites"
        );
      } catch {
        toast.error(isZh ? "操作失败" : "Action failed");
      } finally {
        pending.current.delete(route.id);
      }
    },
    [isAuthenticated, getAccessTokenSilently, isZh, onChange]
  );
}
