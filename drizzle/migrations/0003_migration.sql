-- Permite que o proprietário e subusuários Master gerenciem os usuários da empresa
DROP POLICY IF EXISTS "Owners can view their members" ON public.company_members;
DROP POLICY IF EXISTS "Owners can update members" ON public.company_members;

CREATE POLICY "Company can view members" ON public.company_members
FOR SELECT TO authenticated
USING (
  owner_id = (select auth.uid())
  OR user_id = (select auth.uid())
  OR owner_id = (select public.get_effective_user_id((select auth.uid())))
);

CREATE POLICY "Owner and masters can update members" ON public.company_members
FOR UPDATE TO authenticated
USING (
  owner_id = (select auth.uid())
  OR (
    owner_id = (select public.get_effective_user_id((select auth.uid())))
    AND (select public.get_member_role((select auth.uid()))) = 'master'
    AND user_id <> (select auth.uid())
  )
)
WITH CHECK (
  owner_id = (select auth.uid())
  OR (
    owner_id = (select public.get_effective_user_id((select auth.uid())))
    AND (select public.get_member_role((select auth.uid()))) = 'master'
    AND user_id <> (select auth.uid())
  )
);

-- Impede troca de empresa/usuário e funções inválidas
CREATE OR REPLACE FUNCTION public.guard_company_member_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Não é permitido trocar a empresa ou o usuário do membro';
  END IF;
  IF NEW.role NOT IN ('master','gerente','vendedor','caixa') THEN
    RAISE EXCEPTION 'Função inválida';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_company_member_update ON public.company_members;
CREATE TRIGGER guard_company_member_update
BEFORE UPDATE ON public.company_members
FOR EACH ROW EXECUTE FUNCTION public.guard_company_member_update();

-- Dados do proprietário para exibir na tela de usuários
CREATE OR REPLACE FUNCTION public.get_company_owner_info()
RETURNS TABLE(owner_id uuid, name text, email text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT u.id,
         COALESCE(p.display_name, ca.name, u.email)::text,
         u.email::text
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.user_id = u.id
    LEFT JOIN public.client_accounts ca ON ca.user_id = u.id
   WHERE u.id = public.get_effective_user_id(auth.uid())
   LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.get_company_owner_info() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_company_owner_info() TO authenticated, service_role;