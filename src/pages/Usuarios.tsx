import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useUserRole, type CompanyRole } from "@/hooks/useUserRole";
import { canEditMember, COMPANY_ROLES, ROLE_LABELS } from "@/lib/companyPermissions";
import { logAudit } from "@/lib/auditLog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { Plus, Users, Shield, ShoppingCart, Wallet } from "lucide-react";
import { motion } from "framer-motion";

interface CompanyMember {
  id: string;
  owner_id: string;
  user_id: string;
  role: string;
  name: string;
  email: string;
  active: boolean;
  created_at: string;
  group_id: string | null;
}

export default function Usuarios() {
  const { user } = useAuth();
  const { isMaster, role: viewerRole, effectiveUserId } = useUserRole();
  const [owner, setOwner] = useState<{ name: string; email: string } | null>(null);
  const isViewerOwner = !!user && (!effectiveUserId || effectiveUserId === user.id);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const groups = useQuery({
    queryKey: ["company-groups", effectiveUserId], enabled: !!effectiveUserId && isMaster,
    queryFn: async () => {
      const { data, error } = await supabase.from("company_user_groups").select("*").eq("owner_id", effectiveUserId ?? "").order("name");
      if (error) throw error;
      return data;
    },
  });
  const [groupId, setGroupId] = useState("default");
  const [updatingGroup, setUpdatingGroup] = useState<string | null>(null);
  const [members, setMembers] = useState<CompanyMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("vendedor");

  useEffect(() => {
    if (user) fetchMembers();
  }, [user]);

  const fetchMembers = async () => {
    const [{ data }, { data: ownerData }] = await Promise.all([
      supabase.from("company_members").select("*").order("created_at", { ascending: true }),
      supabase.rpc("get_company_owner_info"),
    ]);
    setMembers(data || []);
    const o = Array.isArray(ownerData) ? ownerData[0] : null;
    if (o) setOwner({ name: o.name, email: o.email });
    setLoading(false);
  };

  const changeRole = async (member: CompanyMember, newRole: CompanyRole) => {
    if (newRole === member.role) return;
    const { data, error } = await supabase
      .from("company_members")
      .update({ role: newRole })
      .eq("id", member.id)
      .select("id");
    if (error || !data?.length) {
      toast({ title: "Não foi possível alterar a função", description: error?.message, variant: "destructive" });
      return;
    }
    toast({ title: `Função de ${member.name} alterada para ${ROLE_LABELS[newRole]}` });
    logAudit({
      action: "alterar_funcao",
      entity: "usuario",
      entityId: member.user_id,
      details: { nome: member.name, email: member.email, de: member.role, para: newRole },
    });
    fetchMembers();
  };

  const changeGroup = async (member: CompanyMember, newGroupId: string) => {
    if (updatingGroup || newGroupId === member.group_id) return;
    setUpdatingGroup(member.id);
    const { data, error } = await supabase.from("company_members").update({ group_id: newGroupId }).eq("id", member.id).select("id");
    setUpdatingGroup(null);
    if (error || !data?.length) {
      toast({ title: "Não foi possível alterar o grupo", description: error?.message, variant: "destructive" }); return;
    }
    await logAudit({ action: "alterar_grupo_usuario", entity: "usuario", entityId: member.user_id, details: { nome: member.name, grupo_anterior: member.group_id, grupo: newGroupId } });
    await Promise.all([fetchMembers(), queryClient.invalidateQueries({ queryKey: ["menu-access"] }), queryClient.invalidateQueries({ queryKey: ["group-member-counts"] })]);
    toast({ title: "Grupo do usuário atualizado" });
  };

  const handleCreate = async () => {
    if (!name || !email || !password) {
      toast({ title: "Preencha todos os campos", variant: "destructive" });
      return;
    }
    if (password.length < 6) {
      toast({ title: "A senha deve ter pelo menos 6 caracteres", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke("create-company-user", {
        body: { email, password, name, role, group_id: groupId === "default" ? null : groupId },
      });

      if (error || data?.error) {
        throw new Error(data?.error || error?.message || "Erro ao criar usuário");
      }

      toast({ title: "Usuário criado com sucesso!" });
      setDialogOpen(false);
      setName("");
      setEmail("");
      setPassword("");
      setRole("vendedor");
      setGroupId("default");
      queryClient.invalidateQueries({ queryKey: ["company-groups"] });
      queryClient.invalidateQueries({ queryKey: ["group-member-counts"] });
      fetchMembers();
    } catch (err: any) {
      toast({ title: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (member: CompanyMember) => {
    const { data, error } = await supabase
      .from("company_members")
      .update({ active: !member.active })
      .eq("id", member.id)
      .select("id");
    if (error || !data?.length) {
      toast({ title: "Não foi possível alterar o status", description: error?.message, variant: "destructive" });
      return;
    }
    logAudit({
      action: member.active ? "desativar_usuario" : "ativar_usuario",
      entity: "usuario",
      entityId: member.user_id,
      details: { nome: member.name, email: member.email },
    });
    fetchMembers();
  };

  const roleBadge = (r: string) => {
    const cfg: Record<string, { cls: string; icon: JSX.Element }> = {
      master: { cls: "bg-primary/10 text-primary border-primary/20", icon: <Shield className="h-3 w-3 mr-1" /> },
      gerente: { cls: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20", icon: <Shield className="h-3 w-3 mr-1" /> },
      vendedor: { cls: "bg-orange-500/10 text-orange-600 border-orange-500/20", icon: <ShoppingCart className="h-3 w-3 mr-1" /> },
      caixa: { cls: "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20", icon: <Wallet className="h-3 w-3 mr-1" /> },
    };
    const c = cfg[r] ?? cfg.vendedor;
    return (
      <Badge variant="outline" className={c.cls}>
        {c.icon} {ROLE_LABELS[r as CompanyRole] ?? r}
      </Badge>
    );
  };

  if (!isMaster) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">Você não tem permissão para acessar esta página.</p>
      </div>
    );
  }

  return (
    <motion.div
      className="space-y-6 p-4 md:p-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            Usuários da Empresa
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Gerencie os usuários e suas permissões
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
        <Button variant="outline" asChild><Link to="/grupos-usuarios"><Users className="h-4 w-4 mr-2" />Grupos de Usuários</Link></Button>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-2" /> Novo Usuário
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cadastrar Usuário</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 mt-4">
              <div>
                <Label>Nome</Label>
                <Input value={name} onChange={e => setName(e.target.value)} placeholder="Nome do usuário" />
              </div>
              <div>
                <Label>Email</Label>
                <Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="email@exemplo.com" />
              </div>
              <div>
                <Label>Senha</Label>
                <Input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo 6 caracteres" />
              </div>
              <div>
                <Label>Função</Label>
                <Select value={role} onValueChange={setRole}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="master">Master</SelectItem>
                    <SelectItem value="gerente">Gerente</SelectItem>
                    <SelectItem value="vendedor">Vendedor</SelectItem>
                    <SelectItem value="caixa">Caixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Grupo</Label>
                <Select value={groupId} onValueChange={setGroupId} disabled={groups.isLoading || !!groups.error}>
                  <SelectTrigger aria-label="Grupo do novo usuário"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="default">Padrão da função</SelectItem>{groups.data?.map(group => <SelectItem value={group.id} key={group.id}>{group.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>

              <Button onClick={handleCreate} disabled={saving} className="w-full">
                {saving ? "Criando..." : "Criar Usuário"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      {groups.error && <p role="alert" className="text-destructive">Não foi possível carregar os grupos. <Button variant="link" onClick={() => groups.refetch()}>Tentar novamente</Button></p>}

      {/* Current user as master */}
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Função</TableHead>
              <TableHead>Grupo</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* Owner row */}
            <TableRow>
              <TableCell className="font-medium">
                {isViewerOwner ? (user?.user_metadata?.display_name || user?.email) : (owner?.name || "Proprietário")}
              </TableCell>
              <TableCell>{isViewerOwner ? user?.email : (owner?.email || "—")}</TableCell>
              <TableCell>
                <Badge className="bg-primary/10 text-primary border-primary/20">
                  <Shield className="h-3 w-3 mr-1" /> Master (Proprietário)
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">Acesso completo</TableCell>
              <TableCell>
                <Badge variant="outline" className="bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20">Ativo</Badge>
              </TableCell>
              <TableCell className="text-right text-muted-foreground text-xs">—</TableCell>
            </TableRow>

            {members.map(member => {
              const editable = !!user && canEditMember({
                viewerId: user.id,
                viewerRole,
                isViewerOwner,
                memberUserId: member.user_id,
              });
              return (
              <TableRow key={member.id}>
                <TableCell className="font-medium">{member.name}</TableCell>
                <TableCell>{member.email}</TableCell>
                <TableCell>
                  {editable ? (
                    <Select value={member.role} onValueChange={(v) => changeRole(member, v as CompanyRole)}>
                      <SelectTrigger className="h-8 w-[130px]" aria-label={`Função de ${member.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {COMPANY_ROLES.map(r => (
                          <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {roleBadge(member.role)}
                      {member.user_id === user?.id && <span className="text-[10px] text-muted-foreground">Você</span>}
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  {editable ? <Select value={member.group_id ?? ""} onValueChange={value => changeGroup(member, value)} disabled={!!updatingGroup || groups.isLoading || !!groups.error}>
                    <SelectTrigger className="h-8 w-[180px]" aria-label={`Grupo de ${member.name}`}><SelectValue placeholder="Selecionar grupo" /></SelectTrigger>
                    <SelectContent>{groups.data?.map(group => <SelectItem value={group.id} key={group.id}>{group.name}</SelectItem>)}</SelectContent>
                  </Select> : (groups.data?.find(group => group.id === member.group_id)?.name ?? "—")}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={member.active ? "bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/20" : "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20"}>
                    {member.active ? "Ativo" : "Inativo"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Label className="text-xs text-muted-foreground">{member.active ? "Ativo" : "Inativo"}</Label>
                    <Switch
                      checked={member.active}
                      disabled={!editable}
                      onCheckedChange={() => toggleActive(member)}
                      aria-label={`Ativar ou desativar ${member.name}`}
                    />
                  </div>
                </TableCell>
              </TableRow>
              );
            })}

            {loading && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                  Carregando...
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </motion.div>
  );
}
