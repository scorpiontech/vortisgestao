import { COMPANY_ROLES, ROLE_LABELS } from "./companyPermissions";
import type { CompanyRole } from "@/hooks/useUserRole";

export interface CompanyGroupOption {
  id: string;
  name: string;
  base_role: CompanyRole;
}

export function companyGroupOptions(groups: { id: string; name: string; base_role: string }[]): CompanyGroupOption[] {
  const existing = groups.filter((group): group is CompanyGroupOption => COMPANY_ROLES.includes(group.base_role as CompanyRole));
  return [...existing, ...COMPANY_ROLES.filter(role => !existing.some(group => group.name === `Padrão — ${ROLE_LABELS[role]}`)).map(role => ({ id: `default:${role}`, name: `Padrão — ${ROLE_LABELS[role]}`, base_role: role }))];
}

export function groupSelectionPayload(option: CompanyGroupOption) {
  return { group_id: option.id.startsWith("default:") ? null : option.id, role: option.base_role };
}