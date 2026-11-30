CREATE TABLE public.company_user_groups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id uuid NOT NULL,
 name text NOT NULL,
 menu_paths text[] NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (owner_id, name),
 UNIQUE (owner_id, id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_user_groups TO authenticated;
GRANT ALL ON public.company_user_groups TO service_role;
ALTER TABLE public.company_user_groups ENABLE ROW LEVEL SECURITY;
CREATE INDEX company_user_groups_owner_idx ON public.company_user_groups(owner_id);

CREATE FUNCTION public.can_manage_company_groups(_owner_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT (select auth.uid()) IS NOT NULL AND (
  (_owner_id = (select auth.uid()) AND NOT EXISTS(SELECT 1 FROM public.company_members WHERE user_id = (select auth.uid())))
  OR EXISTS(SELECT 1 FROM public.company_members WHERE user_id = (select auth.uid()) AND owner_id = _owner_id AND active AND role = 'master')
 );
$$;
REVOKE ALL ON FUNCTION public.can_manage_company_groups(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_company_groups(uuid) TO authenticated, service_role;

ALTER TABLE public.company_members ADD COLUMN group_id uuid;
ALTER TABLE public.company_members ADD CONSTRAINT company_members_group_tenant_fk FOREIGN KEY (owner_id, group_id) REFERENCES public.company_user_groups(owner_id, id) ON DELETE RESTRICT;
CREATE INDEX company_members_group_idx ON public.company_members(group_id);
CREATE POLICY groups_select ON public.company_user_groups FOR SELECT TO authenticated USING (
 public.can_manage_company_groups(owner_id) OR id IN (SELECT group_id FROM public.company_members WHERE user_id = (select auth.uid()) AND active)
);
CREATE POLICY groups_insert ON public.company_user_groups FOR INSERT TO authenticated WITH CHECK (public.can_manage_company_groups(owner_id));
CREATE POLICY groups_update ON public.company_user_groups FOR UPDATE TO authenticated USING (public.can_manage_company_groups(owner_id)) WITH CHECK (public.can_manage_company_groups(owner_id));
CREATE POLICY groups_delete ON public.company_user_groups FOR DELETE TO authenticated USING (public.can_manage_company_groups(owner_id));

CREATE FUNCTION public.default_company_menu_paths(_role text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE WHEN _role = 'master' THEN ARRAY['/dashboard','/clientes','/historico-cliente','/estoque','/movimentacao-estoque','/categorias','/etiquetas','/unidades','/financeiro','/caixa','/cobrancas-clientes','/contas-pagar','/contas-receber','/movimentacao','/orcamentos','/vendas','/fornecedores','/notas-fiscais','/ordens-servico','/relatorios','/auditoria','/cadastro','/cobrancas','/configuracoes-asaas','/configuracoes-fiscais','/logs-leituras','/usuarios','/grupos-usuarios','/suporte']
 ELSE ARRAY['/clientes','/historico-cliente','/estoque','/movimentacao-estoque','/etiquetas','/financeiro','/caixa','/orcamentos','/vendas','/fornecedores','/suporte'] || CASE WHEN _role = 'gerente' THEN ARRAY['/cobrancas-clientes'] ELSE ARRAY[]::text[] END END;
$$;

INSERT INTO public.company_user_groups(owner_id, name, menu_paths)
 SELECT DISTINCT owner_id, 'Padrão — ' || CASE role WHEN 'master' THEN 'Master' WHEN 'gerente' THEN 'Gerente' WHEN 'caixa' THEN 'Caixa' ELSE 'Vendedor' END, public.default_company_menu_paths(role) FROM public.company_members;
UPDATE public.company_members m SET group_id = g.id FROM public.company_user_groups g WHERE g.owner_id = m.owner_id AND g.name = 'Padrão — ' || CASE m.role WHEN 'master' THEN 'Master' WHEN 'gerente' THEN 'Gerente' WHEN 'caixa' THEN 'Caixa' ELSE 'Vendedor' END;

CREATE FUNCTION public.validate_company_user_group() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF TG_OP = 'UPDATE' AND NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN RAISE EXCEPTION 'Não é permitido trocar a empresa do grupo'; END IF;
 NEW.name := btrim(NEW.name);
 IF length(NEW.name) < 2 OR length(NEW.name) > 80 THEN RAISE EXCEPTION 'O nome do grupo deve ter entre 2 e 80 caracteres'; END IF;
 IF NOT NEW.menu_paths <@ public.default_company_menu_paths('master') THEN RAISE EXCEPTION 'Menu inválido'; END IF;
 NEW.updated_at := now();
 RETURN NEW;
END;
$$;
CREATE TRIGGER validate_company_user_group BEFORE INSERT OR UPDATE ON public.company_user_groups FOR EACH ROW EXECUTE FUNCTION public.validate_company_user_group();
CREATE FUNCTION public.assign_default_company_group() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE default_id uuid;
BEGIN
 IF NEW.group_id IS NULL THEN
  INSERT INTO public.company_user_groups(owner_id, name, menu_paths) VALUES(NEW.owner_id, 'Padrão — ' || CASE NEW.role WHEN 'master' THEN 'Master' WHEN 'gerente' THEN 'Gerente' WHEN 'caixa' THEN 'Caixa' ELSE 'Vendedor' END, public.default_company_menu_paths(NEW.role)) ON CONFLICT (owner_id, name) DO NOTHING;
  SELECT id INTO default_id FROM public.company_user_groups WHERE owner_id = NEW.owner_id AND name = 'Padrão — ' || CASE NEW.role WHEN 'master' THEN 'Master' WHEN 'gerente' THEN 'Gerente' WHEN 'caixa' THEN 'Caixa' ELSE 'Vendedor' END;
  NEW.group_id := default_id;
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_default_company_group() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER assign_default_company_group BEFORE INSERT OR UPDATE OF group_id ON public.company_members FOR EACH ROW EXECUTE FUNCTION public.assign_default_company_group();

CREATE FUNCTION public.get_my_menu_access() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
 SELECT CASE WHEN (select auth.uid()) IS NULL THEN NULL
 WHEN EXISTS(SELECT 1 FROM public.company_members WHERE user_id = (select auth.uid())) THEN
 (SELECT jsonb_build_object('is_owner',false,'role',m.role,'active',m.active,'menu_paths',coalesce(g.menu_paths, ARRAY[]::text[]),'group_id',m.group_id) FROM public.company_members m LEFT JOIN public.company_user_groups g ON g.id = m.group_id AND g.owner_id = m.owner_id WHERE m.user_id = (select auth.uid()) LIMIT 1)
 ELSE jsonb_build_object('is_owner',true,'role','master','active',true,'menu_paths',public.default_company_menu_paths('master'),'group_id',null) END;
$$;
REVOKE ALL ON FUNCTION public.get_my_menu_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_menu_access() TO authenticated, service_role;