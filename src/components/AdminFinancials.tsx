import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, RefreshCw, Wallet, Search, DollarSign, ShieldCheck, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import snapshot from "@/data/balances-snapshot.json";

interface BalanceRow {
  id: string;
  account_no: string | null;
  surname: string | null;
  first_name: string | null;
  grade: string | null;
  class_name: string | null;
  id_number: string | null;
  total_owing: number | null;
  total_paid: number | null;
  balance: number | null;
  as_of_date: string | null;
  source_file: string | null;
  enrolled_learner_id: string | null;
  override_fee_block: boolean | null;
}

const money = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(Number(n));

const AdminFinancials = () => {
  const [rows, setRows] = useState<BalanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [grade, setGrade] = useState("all");

  const [paymentRow, setPaymentRow] = useState<BalanceRow | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [paymentLoading, setPaymentLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("learner_fees_current" as any)
      .select("*")
      .order("grade", { ascending: true })
      .order("surname", { ascending: true });
    if (error) toast.error("Failed to load fee balances.");
    else setRows((data || []) as BalanceRow[]);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  // Re-applies the bundled fee-ledger snapshot directly via the DB RPC,
  // then reloads the latest per-account balances. Captured payments are
  // preserved by the RPC's GREATEST merge.
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const rows = (snapshot as any).rows as any[];
      const asOf: string = (snapshot as any).as_of_date || new Date().toISOString().slice(0, 10);
      const { data, error } = await supabase.rpc("refresh_learner_balances" as any, {
        p_rows: rows,
        p_snapshot_date: asOf,
      } as any);
      if (error) throw error;
      const res = data as any;
      toast.success(`Balances refreshed (${res?.rows ?? "??"} accounts, as of ${asOf}).`);
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "Refresh failed.");
    } finally {
      setRefreshing(false);
      load();
    }
  }, [load]);

  const grades = useMemo(() => {
    const s = new Set<string>();
    for (const r of rows) if (r.grade) s.add(r.grade);
    return Array.from(s).sort((a, b) => Number(a) - Number(b));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return rows.filter((r) => {
      if (grade !== "all" && r.grade !== grade) return false;
      if (!q) return true;
      return (
        (r.surname || "").toLowerCase().includes(q) ||
        (r.first_name || "").toLowerCase().includes(q) ||
        (r.account_no || "").toLowerCase().includes(q) ||
        (r.id_number || "").toLowerCase().includes(q)
      );
    });
  }, [rows, search, grade]);

  const totals = useMemo(() => {
    let owing = 0, paid = 0, balance = 0, count = 0, blocked = 0;
    for (const r of rows) {
      owing += Number(r.total_owing || 0);
      paid += Number(r.total_paid || 0);
      balance += Number(r.balance || 0);
      if (Number(r.balance || 0) > 0) count++;
      if (r.override_fee_block) blocked++;
    }
    return { owing, paid, balance, count, blocked };
  }, [rows]);

  const perGrade = useMemo(() => {
    const map = new Map<string, { grade: string; learners: number; owing: number; paid: number; balance: number; outstandingCount: number; overrides: number }>();
    for (const r of rows) {
      const g = r.grade || "—";
      if (!map.has(g)) map.set(g, { grade: g, learners: 0, owing: 0, paid: 0, balance: 0, outstandingCount: 0, overrides: 0 });
      const s = map.get(g)!;
      s.learners++;
      s.owing += Number(r.total_owing || 0);
      s.paid += Number(r.total_paid || 0);
      const bal = Number(r.balance || 0);
      s.balance += bal;
      if (bal > 0) s.outstandingCount++;
      if (r.override_fee_block) s.overrides++;
    }
    return Array.from(map.values()).sort((a, b) => {
      const na = Number(a.grade), nb = Number(b.grade);
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
      return a.grade.localeCompare(b.grade);
    });
  }, [rows]);

  const latestAsOf = useMemo(() => {
    let latest: string | null = null;
    for (const r of rows) {
      if (r.as_of_date && (!latest || r.as_of_date > latest)) latest = r.as_of_date;
    }
    return latest;
  }, [rows]);

  const handleCapturePayment = async () => {
    if (!paymentRow || !paymentAmount) return;
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("Please enter a valid positive amount.");
      return;
    }
    setPaymentLoading(true);
    try {
      const { data, error } = await supabase.rpc("capture_fee_payment" as any, {
        p_account_no: paymentRow.account_no,
        p_amount: amount,
        p_notes: paymentNotes || null,
      });
      if (error) throw error;
      toast.success(`Payment of ${money(amount)} recorded for ${paymentRow.account_no}.`);
      setPaymentRow(null);
      setPaymentAmount("");
      setPaymentNotes("");
      load();
    } catch (e: any) {
      toast.error(e?.message || "Failed to record payment.");
    } finally {
      setPaymentLoading(false);
    }
  };

  const handleToggleOverride = async (row: BalanceRow) => {
    if (!row.enrolled_learner_id) {
      toast.error("No enrolled learner record linked to this balance.");
      return;
    }
    const newValue = !row.override_fee_block;
    try {
      const { error } = await supabase.rpc("toggle_fee_block_override" as any, {
        p_enrolled_learner_id: row.enrolled_learner_id,
        p_override: newValue,
      });
      if (error) throw error;
      toast.success(newValue ? "Override enabled — learner can reapply." : "Override removed — fee gate active.");
      setRows(prev => prev.map(r => r.id === row.id ? { ...r, override_fee_block: newValue } : r));
    } catch (e: any) {
      toast.error(e?.message || "Failed to toggle override.");
    }
  };

  const BalanceCard = ({ r }: { r: BalanceRow }) => {
    const bal = Number(r.balance || 0);
    return (
      <div className="border border-border rounded-lg p-3 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium text-sm truncate">{r.surname}, {r.first_name}</p>
            <p className="text-xs text-muted-foreground">
              Grade {r.grade || "—"} · {r.account_no || "—"}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className={`text-sm font-bold ${bal > 0 ? "text-amber-600" : bal < 0 ? "text-emerald-600" : ""}`}>
              {money(r.balance)}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {r.enrolled_learner_id ? (
            <div className="flex items-center gap-1.5">
              {r.override_fee_block ? (
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              ) : (
                <ShieldOff className="w-3.5 h-3.5 text-muted-foreground" />
              )}
              <Switch
                checked={!!r.override_fee_block}
                onCheckedChange={() => handleToggleOverride(r)}
                aria-label="Toggle fee block override"
                className="h-5 w-9 [&>span]:h-4 [&>span]:w-4"
              />
            </div>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="gap-1 ml-auto h-8 text-xs"
            onClick={() => { setPaymentRow(r); setPaymentAmount(""); setPaymentNotes(""); }}
          >
            <DollarSign className="w-3 h-3" /> Pay
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 flex-wrap">
        <Wallet className="w-5 h-5 text-primary" />
        <h2 className="text-xl font-bold">School Fee Balances</h2>
        <Badge variant="secondary">{rows.length}</Badge>
        <Button variant="ghost" size="sm" className="ml-auto gap-1" onClick={handleRefresh} disabled={loading || refreshing}>
          {(loading || refreshing) ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {refreshing ? "Refreshing…" : "Refresh"}
        </Button>
      </div>

      <p className="text-sm text-muted-foreground">
        Parents with outstanding balances (or no fee record) are blocked from reapplying.
        {latestAsOf && <span className="ml-1 text-xs">Latest: <span className="font-mono">{latestAsOf}</span></span>}
      </p>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">School-wide</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Card>
            <CardContent className="p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Owing</p>
              <p className="text-base font-bold">{money(totals.owing)}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Paid</p>
              <p className="text-base font-bold text-emerald-600">{money(totals.paid)}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Outstanding</p>
              <p className={`text-base font-bold ${totals.balance > 0 ? "text-amber-600" : ""}`}>{money(totals.balance)}</p>
              <p className="text-[11px] text-muted-foreground">{totals.count} blocked</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 space-y-0.5">
              <p className="text-[11px] text-muted-foreground">Overrides</p>
              <p className="text-base font-bold text-blue-600">{totals.blocked}</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">Per Grade</h3>

        {/* Mobile: grade cards */}
        <div className="md:hidden space-y-2">
          {perGrade.map((g) => (
            <Card key={g.grade}>
              <CardContent className="p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-sm">Grade {g.grade}</p>
                  <Badge variant="secondary" className="text-[11px]">{g.learners} learners</Badge>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div className="flex justify-between"><span className="text-muted-foreground">Owing</span><span className="font-medium">{money(g.owing)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Paid</span><span className="font-medium text-emerald-600">{money(g.paid)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Outstanding</span><span className={`font-medium ${g.balance > 0 ? "text-amber-600" : ""}`}>{money(g.balance)}</span></div>
                  <div className="flex justify-between"><span className="text-muted-foreground">Blocked / Overrides</span><span className="font-medium">{g.outstandingCount} / <span className="text-blue-600">{g.overrides}</span></span></div>
                </div>
              </CardContent>
            </Card>
          ))}
          {!loading && perGrade.length === 0 && <p className="text-sm text-muted-foreground py-2">No grade data.</p>}
        </div>

        {/* Desktop: grade table */}
        <div className="hidden md:block border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="text-left p-3 font-semibold">Grade</th>
                <th className="text-right p-3 font-semibold">Learners</th>
                <th className="text-right p-3 font-semibold">Owing</th>
                <th className="text-right p-3 font-semibold">Paid</th>
                <th className="text-right p-3 font-semibold">Outstanding</th>
                <th className="text-right p-3 font-semibold">Blocked</th>
                <th className="text-right p-3 font-semibold">Overrides</th>
              </tr>
            </thead>
            <tbody>
              {perGrade.map((g) => (
                <tr key={g.grade} className="border-t border-border">
                  <td className="p-3 font-medium whitespace-nowrap">Grade {g.grade}</td>
                  <td className="p-3 text-right whitespace-nowrap">{g.learners}</td>
                  <td className="p-3 text-right whitespace-nowrap">{money(g.owing)}</td>
                  <td className="p-3 text-right text-emerald-600 whitespace-nowrap">{money(g.paid)}</td>
                  <td className={`p-3 text-right font-semibold whitespace-nowrap ${g.balance > 0 ? "text-amber-600" : ""}`}>{money(g.balance)}</td>
                  <td className="p-3 text-right whitespace-nowrap">{g.outstandingCount}</td>
                  <td className="p-3 text-right text-blue-600 whitespace-nowrap">{g.overrides}</td>
                </tr>
              ))}
              {!loading && perGrade.length > 0 && (
                <tr className="border-t-2 border-border bg-muted/30 font-semibold">
                  <td className="p-3 whitespace-nowrap">All grades</td>
                  <td className="p-3 text-right whitespace-nowrap">{rows.length}</td>
                  <td className="p-3 text-right whitespace-nowrap">{money(totals.owing)}</td>
                  <td className="p-3 text-right text-emerald-600 whitespace-nowrap">{money(totals.paid)}</td>
                  <td className={`p-3 text-right whitespace-nowrap ${totals.balance > 0 ? "text-amber-600" : ""}`}>{money(totals.balance)}</td>
                  <td className="p-3 text-right whitespace-nowrap">{totals.count}</td>
                  <td className="p-3 text-right text-blue-600 whitespace-nowrap">{totals.blocked}</td>
                </tr>
              )}
            </tbody>
          </table>
          {!loading && perGrade.length === 0 && <p className="text-center py-6 text-sm text-muted-foreground">No grade data.</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search surname, name, account, ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <select
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="all">All grades</option>
          {grades.map((g) => <option key={g} value={g}>Grade {g}</option>)}
        </select>
      </div>

      {/* Mobile: card list */}
      <div className="md:hidden space-y-2">
        {loading ? (
          <div className="flex items-center justify-center py-8 text-muted-foreground gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-center py-8 text-sm text-muted-foreground">No balances found.</p>
        ) : (
          filtered.map((r) => <BalanceCard key={r.id} r={r} />)
        )}
      </div>

      {/* Desktop: table */}
      <div className="hidden md:block border border-border rounded-lg overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="text-left p-3 font-semibold">Name</th>
              <th className="text-left p-3 font-semibold">Grade</th>
              <th className="text-left p-3 font-semibold">Account No</th>
              <th className="text-right p-3 font-semibold">Owing</th>
              <th className="text-right p-3 font-semibold">Paid</th>
              <th className="text-right p-3 font-semibold">Balance</th>
              <th className="text-center p-3 font-semibold">Override</th>
              <th className="text-left p-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="p-3 font-medium whitespace-nowrap">{r.surname || ""}, {r.first_name || ""}</td>
                <td className="p-3 whitespace-nowrap">{r.grade || ""}</td>
                <td className="p-3 font-mono text-xs whitespace-nowrap">{r.account_no || "—"}</td>
                <td className="p-3 text-right whitespace-nowrap">{money(r.total_owing)}</td>
                <td className="p-3 text-right whitespace-nowrap">{money(r.total_paid)}</td>
                <td className={`p-3 text-right font-semibold whitespace-nowrap ${Number(r.balance || 0) > 0 ? "text-amber-600" : ""}`}>
                  {money(r.balance)}
                </td>
                <td className="p-3 text-center">
                  {r.enrolled_learner_id ? (
                    <div className="flex items-center justify-center gap-1.5">
                      {r.override_fee_block ? (
                        <ShieldCheck className="w-4 h-4 text-blue-600" />
                      ) : (
                        <ShieldOff className="w-4 h-4 text-muted-foreground" />
                      )}
                      <Switch
                        checked={!!r.override_fee_block}
                        onCheckedChange={() => handleToggleOverride(r)}
                        aria-label="Toggle fee block override"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
                <td className="p-3">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1"
                    onClick={() => { setPaymentRow(r); setPaymentAmount(""); setPaymentNotes(""); }}
                  >
                    <DollarSign className="w-3 h-3" /> Capture
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && filtered.length === 0 && (
          <p className="text-center py-8 text-sm text-muted-foreground">No balances found.</p>
        )}
      </div>

      <Dialog open={!!paymentRow} onOpenChange={(open) => { if (!open) setPaymentRow(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Capture Payment</DialogTitle>
            <DialogDescription>
              Record a payment for <strong>{paymentRow?.surname}, {paymentRow?.first_name}</strong> (Account: {paymentRow?.account_no}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">Current Balance</p>
                <p className="font-semibold">{money(paymentRow?.balance)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Total Paid</p>
                <p className="font-semibold">{money(paymentRow?.total_paid)}</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="payment-amount">Payment Amount (R) *</Label>
              <Input
                id="payment-amount"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payment-notes">Notes (optional)</Label>
              <Textarea
                id="payment-notes"
                placeholder="e.g. Cash, EFT, reference number..."
                rows={2}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentRow(null)}>Cancel</Button>
            <Button onClick={handleCapturePayment} disabled={paymentLoading || !paymentAmount}>
              {paymentLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <DollarSign className="w-4 h-4 mr-1" />}
              Record Payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminFinancials;
