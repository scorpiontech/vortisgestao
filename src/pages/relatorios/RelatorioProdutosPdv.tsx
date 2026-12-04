import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useReportData } from "@/hooks/reports/useReportData";
import { usePdvDailyData } from "@/hooks/reports/usePdvDailyData";
import { groupPdvProducts, pdvDay } from "@/lib/pdvDailyReport";
import { type ReportDefinition } from "@/lib/reportExport";
import { periodLabel } from "@/lib/reportPeriod";
import { ChartEmpty, PeriodFilter, ReportActions, ReportPageShell, fmt, commonMeta } from "./shared";

const RelatorioProdutosPdv = () => {
  const { company, sellerName, memberName, effectiveUserId } = useReportData([]);
  const { sales, cashRegisters, loading, error, retry } = usePdvDailyData(effectiveUserId);
  const [period, setPeriod] = useState(() => ({ from: pdvDay(new Date().toISOString()), to: pdvDay(new Date().toISOString()) }));
  const [searchParams, setSearchParams] = useSearchParams();
  const cash = searchParams.get("caixa") || "";
  const setCash = (id: string) => setSearchParams(id ? { caixa: id } : {});
  const [view, setView] = useState("consolidated");
  const [attendant, setAttendant] = useState("");
  const [product, setProduct] = useState("");
  const session = cashRegisters.find(c => c.id === cash);
  const wholeSession = Boolean(cash && cash !== "unassigned");
  const consolidated = wholeSession && view === "consolidated";
  const dailyRows = useMemo(() => groupPdvProducts(sales, { ...period, cash, attendant, product, wholeSession }), [sales, period, cash, attendant, product, wholeSession]);
  const rows = useMemo(() => consolidated ? groupPdvProducts(sales, { ...period, cash, attendant, product, wholeSession, consolidated: true }) : dailyRows, [sales, period, cash, attendant, product, wholeSession, consolidated, dailyRows]);
  const dateTime = (value: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(value));
  const reportPeriod = wholeSession ? session ? `${dateTime(session.opened_at)} até ${session.closed_at ? dateTime(session.closed_at) : "o momento"}` : "Ciclo completo do caixa" : periodLabel(period.from, period.to);
  const cashLabel = (id: string) => {
    const register = cashRegisters.find(c => c.id === id);
    return register ? `#${id.slice(0, 8)} · ${dateTime(register.opened_at)} até ${register.closed_at ? dateTime(register.closed_at) : "o momento"} · ${register.status === "open" ? "Aberto" : "Fechado"} · ${memberName(register.user_id)}` : id === "unassigned" ? "Sem caixa identificado" : `#${id.slice(0, 8)}`;
  };
  const attendantLabel = (id: string) => id === "unassigned" ? "Não identificado" : memberName(id) === "—" ? `Vendedor #${id.slice(0, 8)}` : memberName(id);
  const options = (label: string, value: string, onChange: (v: string) => void, items: { id: string; name: string }[]) => <div className="min-w-0 w-full sm:w-64">
    <Label className="text-xs">{label}</Label>
    <Select value={value || "all"} onValueChange={v => onChange(v === "all" ? "" : v)}>
      <SelectTrigger aria-label={label} className="h-auto min-h-8 text-xs text-left [&>span]:line-clamp-none [&>span]:whitespace-normal [&>span]:break-words"><SelectValue /></SelectTrigger>
      <SelectContent className="max-w-[calc(100vw-2rem)]"><SelectItem value="all">Todos</SelectItem>{items.map(i => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
    </Select>
  </div>;
  const quantity = rows.reduce((sum, r) => sum + r.quantity, 0);
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  const saleCount = new Set(rows.flatMap(r => [...r.saleIds])).size;
  const daily = useMemo(() => {
    const days = new Map<string, number>();
    dailyRows.forEach(r => days.set(r.day, (days.get(r.day) || 0) + r.quantity));
    return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, quantity]) => ({ day: day.split("-").reverse().join("/"), quantity }));
  }, [dailyRows]);
  const def = (): ReportDefinition<(typeof rows)[number]> => ({
    ...commonMeta(company, sellerName, "Produtos vendidos no PDV", "produtos_pdv_diario", reportPeriod, [
      `Período: ${reportPeriod}`, `Caixa: ${cash ? cashLabel(cash) : "Todos"}`, `Vendedor: ${attendant ? attendantLabel(attendant) : "Todos"}`, ...(product ? [`Produto: ${product}`] : []),
    ]),
    columns: [
      ...(!consolidated ? [{ header: "Dia", value: (r: (typeof rows)[number]) => r.day.split("-").reverse().join("/") }] : []),
      { header: "Caixa", value: r => cashLabel(r.cashId), width: 45 },
      ...(!consolidated ? [{ header: "Vendedor", value: (r: (typeof rows)[number]) => attendantLabel(r.attendantId), width: 24 }] : []),
      { header: "Produto", value: r => r.product, width: 30 },
      { header: "Quantidade", value: r => r.quantity },
      { header: "Vendas", value: r => r.saleIds.size },
      { header: "Valor dos itens", value: r => r.total, currency: true },
    ], rows,
    summary: [["Quantidade vendida", String(quantity)], ["Vendas", String(saleCount)], ["Valor dos itens (antes do desconto da venda)", total]],
  });
  const extraFilters = <>
    {options("Caixa", cash, setCash, [...new Set([...cashRegisters.slice().sort((a, b) => b.opened_at.localeCompare(a.opened_at)).map(c => c.id), ...sales.map(s => s.cash_register_id || "unassigned")])].map(id => ({ id, name: cashLabel(id) })))}
    {options("Vendedor", attendant, setAttendant, [...new Set(sales.map(s => s.attendant_id || "unassigned"))].map(id => ({ id, name: attendantLabel(id) })))}
    <div><Label htmlFor="pdv-report-product" className="text-xs">Produto</Label><Input id="pdv-report-product" className="h-8 text-xs" placeholder="Buscar produto" value={product} onChange={e => setProduct(e.target.value)} /></div>
    {wholeSession && <div><Label className="text-xs">Visualização</Label><Select value={view} onValueChange={setView}><SelectTrigger aria-label="Visualização"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="consolidated">Total por produto</SelectItem><SelectItem value="daily">Por dia e vendedor</SelectItem></SelectContent></Select></div>}
  </>;
  return <ReportPageShell title="Produtos vendidos no PDV" loading={loading}
    actions={!error && <ReportActions def={def} company={company} sellerName={sellerName} orientation="landscape" />}
    filters={wholeSession ? <div className="space-y-3"><div className="flex flex-wrap items-center gap-3"><div><Label>Ciclo completo do caixa</Label><p className="text-sm">{reportPeriod}</p></div><Button variant="ghost" size="icon" aria-label="Limpar filtros" title="Limpar filtros" onClick={() => { setCash(""); setAttendant(""); setProduct(""); }}><X className="h-4 w-4" /></Button></div><div className="flex flex-wrap items-end gap-3">{extraFilters}</div></div> : <PeriodFilter period={period} setPeriod={setPeriod} onClearExtra={() => { setCash(""); setAttendant(""); setProduct(""); }} extra={extraFilters} />}
    kpis={error ? [] : [{ label: "Vendas", value: String(saleCount) }, { label: "Quantidade vendida", value: String(quantity) }, { label: "Produtos", value: String(new Set(rows.map(r => r.product)).size) }, { label: "Valor dos itens", value: fmt(total), tone: "success" }]}
  >
    {error ? <div role="alert" className="space-y-3 text-destructive"><p>Não foi possível carregar o relatório: {error}</p><Button variant="outline" onClick={retry}>Tentar novamente</Button></div> : <>
      <section className="space-y-3"><h2 className="font-semibold">Quantidade vendida por dia</h2>{daily.length ? <ResponsiveContainer width="100%" height={260}>
        <BarChart data={daily}><CartesianGrid strokeDasharray="3 3" className="stroke-muted" /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="quantity" name="Quantidade" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} /></BarChart>
      </ResponsiveContainer> : <ChartEmpty />}</section>
      <section className="space-y-3"><h2 className="font-semibold">{consolidated ? "Total por produto no caixa" : "Produtos por dia, caixa e vendedor"}</h2>
        <div className="overflow-x-auto"><Table><TableHeader><TableRow>{[...(!consolidated ? ["Dia"] : []), "Caixa", ...(!consolidated ? ["Vendedor"] : []), "Produto", "Quantidade", "Vendas", "Valor dos itens"].map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{rows.length ? rows.map((r, i) => <TableRow key={i}>{!consolidated && <TableCell className="whitespace-nowrap">{r.day.split("-").reverse().join("/")}</TableCell>}<TableCell className="min-w-48">{cashLabel(r.cashId)}</TableCell>{!consolidated && <TableCell>{attendantLabel(r.attendantId)}</TableCell>}<TableCell className="font-medium">{r.product}</TableCell><TableCell>{r.quantity}</TableCell><TableCell>{r.saleIds.size}</TableCell><TableCell className="whitespace-nowrap">{fmt(r.total)}</TableCell></TableRow>) : <TableRow><TableCell colSpan={consolidated ? 5 : 7} className="text-center py-8 text-muted-foreground">Nenhum produto vendido no período selecionado</TableCell></TableRow>}</TableBody>
        </Table></div>
      </section>
    </>}
  </ReportPageShell>;
};
export default RelatorioProdutosPdv;