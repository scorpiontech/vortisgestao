export const GROUP_MENU_SECTIONS: readonly { title: string; menus: readonly (readonly [string, string])[] }[] = [
  { title: "Geral", menus: [["/dashboard", "Dashboard"], ["/clientes", "Clientes"], ["/historico-cliente", "Histórico Cliente"], ["/fornecedores", "Fornecedores"], ["/ordens-servico", "Ordens de Serviço"], ["/suporte", "Suporte"]] },
  { title: "Estoque", menus: [["/estoque", "Produtos"], ["/movimentacao-estoque", "Movimentação de Estoque"], ["/categorias", "Categorias"], ["/etiquetas", "Etiquetas"], ["/unidades", "Unidades de Medida"]] },
  { title: "Financeiro", menus: [["/financeiro", "Financeiro"], ["/caixa", "Caixa"], ["/cobrancas-clientes", "Cobranças de Clientes"], ["/contas-pagar", "Contas a Pagar"], ["/contas-receber", "Contas a Receber"], ["/movimentacao", "Movimentação"], ["/orcamentos", "Orçamentos / Pré-venda"], ["/vendas", "PDV"]] },
  { title: "Fiscal e relatórios", menus: [["/notas-fiscais", "Notas Fiscais"], ["/relatorios", "Relatórios"]] },
  { title: "Configurações", menus: [["/auditoria", "Auditoria"], ["/cadastro", "Cadastro da Empresa"], ["/cobrancas", "Minha Assinatura"], ["/configuracoes-asaas", "Cobranças (Asaas)"], ["/configuracoes-fiscais", "Configurações Fiscais"], ["/logs-leituras", "Logs de Leituras"]] },
];

export interface MenuAccess {
  is_owner: boolean;
  role: string;
  active: boolean;
  menu_paths: string[];
  group_id: string | null;
}

export function groupAllowsRoute(access: MenuAccess | null | undefined, path: string): boolean {
  if (!access?.active) return false;
  if (access.is_owner) return true;
  // Preserve access to billing and prevent Masters from being locked out of administration.
  if (path === "/cobrancas") return true;
  if (path === "/usuarios" || path === "/grupos-usuarios") return access.role === "master";
  return access.menu_paths.some(menu => path === menu || path.startsWith(`${menu}/`));
}