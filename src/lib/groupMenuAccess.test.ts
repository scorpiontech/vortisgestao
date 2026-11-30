import { describe, expect, it } from "vitest";
import { groupAllowsRoute, type MenuAccess } from "./groupMenuAccess";

const member: MenuAccess = { is_owner: false, role: "vendedor", active: true, menu_paths: ["/vendas", "/estoque", "/relatorios"], group_id: "grupo-a" };
describe("Acesso aos menus por grupo", () => {
  it("permite apenas os menus selecionados", () => {
    expect(groupAllowsRoute(member, "/vendas")).toBe(true);
    expect(groupAllowsRoute(member, "/contas-pagar")).toBe(false);
  });
  it("inclui páginas internas sem liberar caminhos com prefixos parecidos", () => {
    expect(groupAllowsRoute(member, "/relatorios/produtos-pdv")).toBe(true);
    expect(groupAllowsRoute(member, "/estoque-outro")).toBe(false);
  });
  it("mantém gestão de usuários exclusiva dos Masters", () => {
    expect(groupAllowsRoute({ ...member, menu_paths: ["/usuarios"] }, "/usuarios")).toBe(false);
    expect(groupAllowsRoute({ ...member, role: "master", menu_paths: [] }, "/grupos-usuarios")).toBe(true);
  });
  it("não restringe o proprietário", () => {
    expect(groupAllowsRoute({ ...member, is_owner: true, menu_paths: [] }, "/contas-pagar")).toBe(true);
  });
  it("não concede acesso antes da consulta nem para usuários inativos", () => {
    expect(groupAllowsRoute(null, "/vendas")).toBe(false);
    expect(groupAllowsRoute({ ...member, active: false }, "/vendas")).toBe(false);
  });
});