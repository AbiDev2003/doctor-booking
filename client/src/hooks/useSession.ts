import { useQuery } from "@tanstack/react-query";
import { apiMe } from "../lib/api";
import type { SessionUser } from "../lib/api";

/**
 * Exposes the current session through React Query for shared page and layout state.
 * A 401 means signed out, not a query error; `apiMe` handles refresh and returns the server's session state.
 */
export function useSession(): {
  user: SessionUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
} {
  const query = useQuery({
    queryKey: ["me"],
    queryFn: () =>
      apiMe()
        .then((result) => result.user)
        .catch(() => null),
    staleTime: 60_000,
    // The query re-runs on mount; a `void queryClient.invalidateQueries({queryKey:["me"]})`
    // after login/logout (see App flows) is what keeps a new sign-in visible to
    // already-mounted shells without a full page bounce.
    refetchOnWindowFocus: false,
  });

  return { user: query.data ?? null, isLoading: query.isLoading, isAuthenticated: query.data !== undefined && query.data !== null };
}