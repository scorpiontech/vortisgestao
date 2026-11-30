import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { groupAllowsRoute, type MenuAccess } from "@/lib/groupMenuAccess";

export function useMenuAccess() {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["menu-access", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_menu_access");
      if (error) throw error;
      return data as unknown as MenuAccess | null;
    },
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
    staleTime: 0,
  });
  return { ...query, canAccess: (path: string) => groupAllowsRoute(query.data, path) };
}