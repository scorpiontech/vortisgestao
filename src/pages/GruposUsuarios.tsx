import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UsersRound, Plus, Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserRole, type CompanyRole } from "@/hooks/useUserRole";
import { useAuth } from "@/contexts/AuthContext";
import { COMPANY_ROLES, ROLE_LABELS } from "@/lib/companyPermissions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { GROUP_MENU_SECTIONS } from "@/lib/groupMenuAccess";
import { logAudit } from "@/lib/auditLog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogAction } from "@/components/ui/alert-dialog";
import type { Tables } from "@/integrations/supabase/types";

type Group = Tables<"company_user_groups">;
export default function GruposUsuarios() {
  const { user } = useAuth();
  const { isMaster, effectiveUserId, loading } = useUserRole();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Group | null>(null);
  const [name, setName] = useState("");
  const [baseRole, setBaseRole] = useState<CompanyRole>("vendedor");
  const [paths, setPaths] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Group | null>(null);
  const groups = useQuery({
    queryKey: ["company-groups", effectiveUserId], enabled: !!effectiveUserId && isMaster,
    queryFn: async () => {
      const { data, error } = await supabase.from("company_user_groups").select("*").eq("owner_id", effectiveUserId ?? "").order("name");
      if (error) throw error;
      return data;
    },
  });
  const members = useQuery({
    queryKey: ["group-member-counts", effectiveUserId], enabled: !!effectiveUserId && isMaster,
    queryFn: async () => {
      const { data, error } = await supabase.from("company_members").select("group_id, user_id").eq("owner_id", effectiveUserId ?? "");
      if (error) throw error;
      return data;
    },
  });
  const count = (id: string) => members.data?.filter(m => m.group_id === id).length ?? 0;
  const edit = (group: Group | null) => {
    setEditing(group); setName(group?.name ?? ""); setBaseRole((group?.base_role ?? "vendedor") as CompanyRole); setPaths(group?.menu_paths ?? []); setOpen(true);
  };
  const save = async () => {
    if (!effectiveUserId || name.trim().length < 2 || saving) return;
    setSaving(true);
    const values = { name: name.trim(), menu_paths: paths, base_role: baseRole };
    const result = editing
      ? await supabase.from("company_user_groups").update(values).eq("id", editing.id).select("id").single()
      : await supabase.from("company_user_groups").insert({ ...values, owner_id: effectiveUserId }).select("id").single();
    setSaving(false);
    if (result.error) {
      toast({ title: "Não foi possível salvar o grupo", description: result.error.code === "23505" ? "Já existe um grupo com esse nome." : result.error.message, variant: "destructive" }); return;
    }
    await logAudit({ action: editing ? "editar_grupo" : "criar_grupo", entity: "grupo_usuario", entityId: result.data.id, details: { nome: values.name, menus: paths, menus_anteriores: editing?.menu_paths, funcao: baseRole, funcao_anterior: editing?.base_role, usuarios_afetados: editing ? count(editing.id) : 0 } });
    await Promise.all([queryClient.invalidateQueries({ queryKey: ["company-groups"] }), queryClient.invalidateQueries({ queryKey: ["menu-access"] })]);
    setOpen(false); toast({ title: "Grupo salvo" });
  };
  const remove = async () => {
    if (!deleting || saving) return;
    setSaving(true);
    const { data, error } = await supabase.from("company_user_groups").delete().eq("id", deleting.id).select("id");
    setSaving(false);
    if (error || !data?.length) {
      toast({ title: "Não foi possível excluir", description: error?.code === "23503" ? "Transfira os usuários para outro grupo antes de excluir." : error?.message, variant: "destructive" }); return;
    }
    await logAudit({ action: "excluir_grupo", entity: "grupo_usuario", entityId: deleting.id, details: { nome: deleting.name, menus: deleting.menu_paths } });
    setDeleting(null); queryClient.invalidateQueries({ queryKey: ["company-groups"] });
  };
  if (loading) return <div className="p-6 text-muted-foreground">Carregando...</div>;
  if (!isMaster) return <div className="p-6 text-muted-foreground">Acesso exclusivo do proprietário e dos Masters.</div>;
  return <div className="p-4 md:p-6 space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-2xl font-bold flex items-center gap-2"><UsersRound className="h-6 w-6 text-primary" />Grupos de Usuários</h1>
      <Button onClick={() => edit(null)}><Plus className="mr-2 h-4 w-4" />Novo Grupo</Button>
    </div>
    {(groups.error || members.error) && <p role="alert" className="text-destructive">Não foi possível carregar os grupos. <Button variant="link" onClick={() => { groups.refetch(); members.refetch(); }}>Tentar novamente</Button></p>}
    <div className="border rounded-lg overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Grupo</TableHead><TableHead>Menus</TableHead><TableHead>Usuários</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>
      {groups.isLoading && <TableRow><TableCell colSpan={4}>Carregando...</TableCell></TableRow>}
      {!groups.isLoading && !groups.error && !groups.data?.length && <TableRow><TableCell colSpan={4} className="text-center py-10 text-muted-foreground">Nenhum grupo cadastrado.</TableCell></TableRow>}
      {groups.data?.map(group => <TableRow key={group.id}><TableCell className="font-medium">{group.name}<p className="text-xs text-muted-foreground">{ROLE_LABELS[group.base_role as CompanyRole]}</p></TableCell><TableCell>{group.menu_paths.length}</TableCell><TableCell>{count(group.id)}</TableCell><TableCell><div className="flex justify-end gap-1">
        <Button size="icon" variant="ghost" aria-label={`Editar ${group.name}`} title="Editar grupo" onClick={() => edit(group)}><Pencil className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" aria-label={`Excluir ${group.name}`} title={count(group.id) ? "Grupo vinculado a usuários" : "Excluir grupo"} disabled={members.isLoading || !!members.error || count(group.id) > 0} onClick={() => setDeleting(group)}><Trash2 className="h-4 w-4" /></Button>
      </div></TableCell></TableRow>)}
    </TableBody></Table></div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{editing ? "Editar Grupo" : "Novo Grupo"}</DialogTitle></DialogHeader>
      <div className="space-y-2"><Label htmlFor="group-name">Nome do grupo</Label><Input id="group-name" maxLength={80} value={name} onChange={e => setName(e.target.value)} /></div>
      <div className="space-y-2"><Label>Função base</Label><Select value={baseRole} onValueChange={value => setBaseRole(value as CompanyRole)} disabled={members.isLoading || !!members.error || (!!editing && members.data?.some(member => member.group_id === editing.id && member.user_id === user?.id))}><SelectTrigger aria-label="Função base do grupo"><SelectValue /></SelectTrigger><SelectContent>{COMPANY_ROLES.map(role => <SelectItem key={role} value={role}>{ROLE_LABELS[role]}</SelectItem>)}</SelectContent></Select></div>
      <div className="flex items-center justify-between"><h2 className="font-semibold">Menus liberados</h2><Button variant="outline" size="sm" onClick={() => setPaths(paths.length ? [] : GROUP_MENU_SECTIONS.flatMap(section => section.menus.map(([path]) => path)))}>{paths.length ? "Desmarcar todos" : "Selecionar todos"}</Button></div>
      <div className="space-y-5">{GROUP_MENU_SECTIONS.map(section => <section key={section.title} className="border-t pt-3"><h3 className="text-sm font-semibold mb-3">{section.title}</h3><div className="grid sm:grid-cols-2 gap-3">{section.menus.map(([path, label]) => <label key={path} className="flex items-center gap-2 text-sm cursor-pointer"><Checkbox checked={paths.includes(path)} onCheckedChange={checked => setPaths(previous => checked ? [...previous, path] : previous.filter(p => p !== path))} />{label}</label>)}</div></section>)}</div>
      <Button onClick={save} disabled={saving || name.trim().length < 2}>{saving ? "Salvando..." : "Salvar Grupo"}</Button>
    </DialogContent></Dialog>
    <AlertDialog open={!!deleting} onOpenChange={value => { if (!value && !saving) setDeleting(null); }}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Excluir {deleting?.name}?</AlertDialogTitle><AlertDialogDescription>O grupo será removido. Grupos com usuários vinculados não podem ser excluídos.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={saving}>Voltar</AlertDialogCancel><AlertDialogAction disabled={saving} onClick={e => { e.preventDefault(); remove(); }}>Excluir Grupo</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}