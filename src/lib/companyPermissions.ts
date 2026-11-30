import type { CompanyRole } from "@/hooks/useUserRole";

export const COMPANY_ROLES: CompanyRole[] = ["master", "gerente", "vendedor", "caixa"];

export const ROLE_LABELS: Record<CompanyRole, string> = {
  master: "Master",
  gerente: "Gerente",
  vendedor: "Vendedor",
  caixa: "Caixa",
};

/** Proprietário e subusuários Master podem gerenciar os usuários da empresa. */
export function canManageCompanyUsers(role: CompanyRole): boolean {
  return role === "master";
}

/**
 * Quem pode alterar função/status de um membro:
 * - o proprietário pode alterar qualquer membro;
 * - um Master (subusuário) pode alterar qualquer membro, exceto a si mesmo.
 * Ninguém altera o proprietário por esta tela.
 */
export function canEditMember(opts: {
  viewerId: string;
  viewerRole: CompanyRole;
  isViewerOwner: boolean;
  memberUserId: string;
}): boolean {
  if (!canManageCompanyUsers(opts.viewerRole)) return false;
  if (opts.isViewerOwner) return true;
  return opts.memberUserId !== opts.viewerId;
}
