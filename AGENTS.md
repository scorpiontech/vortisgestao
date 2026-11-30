# Architecture rules
- Store menu groups per tenant with tenant-validated member links; use groups for navigation and route access while preserving action and plan restrictions, owner access, and Master user administration to prevent lockouts.
- Store optional bill suppliers as tenant-validated foreign keys so accounts retain their selected supplier safely.
- Capture the authenticated attendant and original cash session at sale or PDV charge creation; carry charge attribution through payment settlement so delayed payments retain their original operator.
- Build the daily PDV product report from sale items grouped by local day, cash session and attendant IDs; leave historical missing attribution explicit rather than infer an operator from the tenant owner.
- Share subscription calendar calculations between manual and recurring billing; use São Paulo business dates and clamp configured days only to the actual month end to prevent early invoices.- Resolve company-user management through the tenant owner (get_effective_user_id) and member role on both RLS and the create-company-user function, so sub-Masters act for the owner's company without editing themselves.
