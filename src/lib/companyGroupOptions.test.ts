import { describe, it, expect } from "vitest";
import { companyGroupOptions, groupSelectionPayload } from "./companyGroupOptions";

describe("Função integrada ao grupo", () => {
  it("usa a função do grupo, não seu nome", () => {
    const [option] = companyGroupOptions([{ id: "g1", name: "Equipe de vendas", base_role: "master" }]);
    expect(groupSelectionPayload(option)).toEqual({ group_id: "g1", role: "master" });
  });
  it("oferece as quatro funções padrão para uma empresa sem grupos", () => {
    expect(companyGroupOptions([]).map(group => group.base_role)).toEqual(["master", "gerente", "vendedor", "caixa"]);
  });
  it("envia o grupo padrão vendedor sem inventar um vínculo", () => {
    const option = companyGroupOptions([]).find(group => group.base_role === "vendedor");
    if (!option) throw new Error("Grupo vendedor ausente");
    expect(groupSelectionPayload(option)).toEqual({ group_id: null, role: "vendedor" });
  });
  it("não duplica grupos padrão cadastrados", () => {
    expect(companyGroupOptions([{ id: "g2", name: "Padrão — Caixa", base_role: "caixa" }]).filter(group => group.name === "Padrão — Caixa").map(group => group.id)).toEqual(["g2"]);
  });
});