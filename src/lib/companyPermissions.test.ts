import { describe, it, expect } from "vitest";
import { canEditMember, canManageCompanyUsers } from "./companyPermissions";

describe("permissões de usuários da empresa", () => {
  it("proprietário edita qualquer membro", () => {
    expect(canEditMember({ viewerId: "o", viewerRole: "master", isViewerOwner: true, memberUserId: "m" })).toBe(true);
  });
  it("Master subusuário edita outros membros", () => {
    expect(canEditMember({ viewerId: "p", viewerRole: "master", isViewerOwner: false, memberUserId: "m" })).toBe(true);
  });
  it("Master subusuário não altera a própria permissão", () => {
    expect(canEditMember({ viewerId: "p", viewerRole: "master", isViewerOwner: false, memberUserId: "p" })).toBe(false);
  });
  it("Gerente, Vendedor e Caixa não gerenciam usuários", () => {
    expect(canManageCompanyUsers("gerente")).toBe(false);
    expect(canManageCompanyUsers("vendedor")).toBe(false);
    expect(canManageCompanyUsers("caixa")).toBe(false);
    expect(canEditMember({ viewerId: "g", viewerRole: "gerente", isViewerOwner: false, memberUserId: "m" })).toBe(false);
  });
});
