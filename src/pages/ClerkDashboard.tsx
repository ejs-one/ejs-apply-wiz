import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { useInactivityTimeout } from "@/hooks/useInactivityTimeout";
import InactivityWarning from "@/components/InactivityWarning";
import { APP_VERSION } from "@/lib/version";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Loader2, Search, LogOut, DollarSign, ArrowLeft, Phone, User } from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import schoolCrest from "@/assets/school-crest.png";
import { SCHOOL } from "@/lib/school.config";

const money = (n: number | null | undefined) =>
  n == null ? "—" : new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(Number(n));

interface LearnerRow {
  id: string;
  account_no: string | null;
  surname: string | null;
  first_name: string | null;
  grade: string | null;
  id_number: string | null;
  balance: number | null;
  total_owing: number | null;
  total_paid: number | null;
  as_of_date: string | null;
}

type View = "search" | "results" | "detail";

const ClerkDashboard = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { showWarning, secondsLeft, stayLoggedIn } = useInactivityTimeout(signOut, !!user);

  const [view, setView] = useState<View>("search");
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<LearnerRow[]>([]);
  const [selected, setSelected] = useState<LearnerRow | null>(null);
  // Fee-block overrides live on enrolled_learners, not learner_balances.
  const [overridden, setOverridden] = useState<Set<string>>(new Set());

  const [payOpen, setPayOpen] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [paymentLoading, setPaymentLoading] = useState(false);

  const handleSearch = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setResults([]);
    setSelected(null);
    try {
      const pattern = `%${q}%`;
      const { data, error } = await supabase
        .from("learner_balances" as any)
        .select("*")
        .or(`surname.ilike.${pattern},first_name.ilike.${pattern},account_no.eq.${q},id_number.ilike.${pattern}`)
        .order("surname", { ascending: true })
        .order("first_name", { ascending: true });
      if (error) { console.error(error); toast.error("Search failed."); return; }
      const rows = (data || []) as unknown as LearnerRow[];
      setResults(rows);
      setView("results");

      // Which of these learners are actually unblocked? A balance above zero is
      // not the same as a blocked reapplication -- an admin can override it.
      // Read-only lookup; clerks keep SELECT on enrolled_learners.
      const accounts = [
        ...new Set(rows.map((r) => r.account_no).filter((a): a is string => !!a)),
      ];
      if (accounts.length === 0) {
        setOverridden(new Set());
      } else {
        const { data: overrideRows } = await supabase
          .from("enrolled_learners")
          .select("account_no, override_fee_block")
          .in("account_no", accounts)
          .eq("override_fee_block", true);
        setOverridden(
          new Set(
            (overrideRows || [])
              .map((o) => o.account_no)
              .filter((a): a is string => !!a)
          )
        );
      }
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "Search failed.");
    } finally {
      setSearching(false);
    }
  };

  const handleCapturePayment = async () => {
    if (!selected?.account_no || !paymentAmount) return;
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) { toast.error("Enter a valid amount."); return; }
    setPaymentLoading(true);
    try {
      const { data, error } = await supabase.rpc("capture_fee_payment" as any, {
        p_account_no: selected.account_no, p_amount: amount, p_notes: paymentNotes || null,
      });
      if (error) throw error;
      const updated = data as any;
      toast.success(`R ${amount.toLocaleString("en-ZA", { minimumFractionDigits: 2 })} recorded.`);
      const patch: Partial<LearnerRow> = { balance: updated.balance, total_paid: updated.total_paid, total_owing: updated.total_owing, as_of_date: updated.as_of_date };
      setSelected((p) => p ? { ...p, ...patch } : null);
      setResults((prev) => prev.map((r) => r.account_no === selected.account_no ? { ...r, ...patch } : r));
      setPayOpen(false);
      setPaymentAmount("");
      setPaymentNotes("");
    } catch (e: any) {
      toast.error(e?.message || "Failed to record payment.");
    } finally {
      setPaymentLoading(false);
    }
  };

  const bal = selected ? Number(selected.balance || 0) : 0;
  const selectedOverridden = !!selected?.account_no && overridden.has(selected.account_no);

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      {/* Header */}
      <header className="shrink-0 border-b border-border px-4 py-3 flex items-center gap-3">
        {view === "detail" ? (
          <button onClick={() => setView("results")} className="p-2 -ml-2 rounded-full active:bg-muted">
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : view === "results" ? (
          <button onClick={() => { setView("search"); setResults([]); setSearchQuery(""); }} className="p-2 -ml-2 rounded-full active:bg-muted">
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : (
          <img src={schoolCrest} alt="" className="w-7 h-7" />
        )}
        <h1 className="text-base font-bold flex-1 truncate">
          {view === "detail" && selected ? `${selected.first_name} ${selected.surname}` :
           view === "results" ? `${results.length} result${results.length !== 1 ? "s" : ""}` :
           "Fee Clerk"}
        </h1>
        {view === "search" && (
          <span className="text-xs text-muted-foreground">{user?.email}</span>
        )}
        <button onClick={async () => { await signOut(); navigate("/clerk/login"); }} className="p-2 -mr-2 rounded-full active:bg-muted">
          <LogOut className="w-5 h-5 text-muted-foreground" />
        </button>
      </header>

      {/* Search View */}
      {view === "search" && (
        <div className="flex-1 flex flex-col items-center justify-center px-4 pb-20">
          <img src={schoolCrest} alt={SCHOOL.brandName} className="w-20 h-20 mb-4 opacity-80" />
          <p className="text-sm text-muted-foreground mb-6 text-center">Search by name, account number, or ID</p>
          <div className="w-full max-w-md space-y-3">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <Input
                placeholder="Type to search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                className="pl-12 h-14 text-base rounded-xl"
                autoFocus
              />
            </div>
            <Button onClick={handleSearch} disabled={searching || !searchQuery.trim()} className="w-full h-14 text-base rounded-xl">
              {searching ? <Loader2 className="w-5 h-5 animate-spin mr-2" /> : <Search className="w-5 h-5 mr-2" />}
              Search
            </Button>
          </div>
        </div>
      )}

      {/* Results View */}
      {view === "results" && (
        <div className="flex-1 overflow-y-auto">
          {results.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 px-4">
              <p className="text-muted-foreground text-center">No learners found matching "{searchQuery}"</p>
              <Button variant="ghost" className="mt-4" onClick={() => { setView("search"); setSearchQuery(""); }}>
                Search again
              </Button>
            </div>
          ) : (
            <div className="p-3 space-y-2">
              {results.map((r) => {
                const b = Number(r.balance || 0);
                const isOverridden = !!r.account_no && overridden.has(r.account_no);
                return (
                  <button
                    key={r.account_no || r.id}
                    onClick={() => { setSelected(r); setView("detail"); }}
                    className="w-full text-left p-4 rounded-xl border border-border active:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-base truncate">{r.surname}, {r.first_name}</p>
                        <p className="text-sm text-muted-foreground mt-0.5">
                          Grade {r.grade || "—"} · {r.account_no || "—"}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-lg font-bold ${b > 0 ? "text-amber-600" : b < 0 ? "text-emerald-600" : "text-muted-foreground"}`}>
                          {money(r.balance)}
                        </p>
                        <div className="flex gap-1.5 justify-end mt-1">
                          {b > 0 && isOverridden && (
                            <Badge className="text-[10px] px-1.5 bg-amber-100 text-amber-800 border-amber-200">Override</Badge>
                          )}
                          {b > 0 && !isOverridden && (
                            <Badge variant="destructive" className="text-[10px] px-1.5">Blocked</Badge>
                          )}
                          {b <= 0 && (
                            <Badge className="text-[10px] px-1.5 bg-emerald-100 text-emerald-700 border-emerald-200">Paid</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Detail View */}
      {view === "detail" && selected && (
        <div className="flex-1 overflow-y-auto pb-24">
          {/* Status Banner */}
          <div className={`mx-4 mt-4 p-4 rounded-xl ${
            bal <= 0
              ? "bg-emerald-50 border border-emerald-200"
              : selectedOverridden
                ? "bg-amber-50 border border-amber-200"
                : "bg-red-50 border border-red-200"
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <p className={`text-sm font-medium ${
                  bal <= 0 ? "text-emerald-700" : selectedOverridden ? "text-amber-800" : "text-red-700"
                }`}>
                  {bal <= 0 ? "Fees Paid Up" : selectedOverridden ? "Fee block overridden" : "Reapplication Blocked"}
                </p>
                <p className={`text-2xl font-bold mt-1 ${
                  bal <= 0 ? "text-emerald-700" : selectedOverridden ? "text-amber-800" : "text-red-700"
                }`}>
                  {money(selected.balance)}
                </p>
              </div>
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                bal <= 0 ? "bg-emerald-100" : selectedOverridden ? "bg-amber-100" : "bg-red-100"
              }`}>
                <DollarSign className={`w-6 h-6 ${
                  bal <= 0 ? "text-emerald-600" : selectedOverridden ? "text-amber-600" : "text-red-600"
                }`} />
              </div>
            </div>
          </div>

          {/* Info Rows */}
          <div className="mx-4 mt-4 space-y-0 divide-y divide-border rounded-xl border border-border overflow-hidden">
            <InfoRow label="Account No" value={selected.account_no || "—"} />
            <InfoRow label="Grade" value={`Grade ${selected.grade || "—"}`} />
            <InfoRow label="ID Number" value={selected.id_number || "—"} mono />
            <InfoRow label="Total Owing" value={money(selected.total_owing)} />
            <InfoRow label="Total Paid" value={money(selected.total_paid)} accent="emerald" />
            <InfoRow label="Last Updated" value={selected.as_of_date || "—"} />
          </div>

          {/* Payment Button - fixed at bottom */}
          <div className="fixed bottom-0 left-0 right-0 p-4 bg-background border-t border-border safe-area-bottom">
            <Button onClick={() => setPayOpen(true)} className="w-full h-14 text-base rounded-xl" size="lg">
              <DollarSign className="w-5 h-5 mr-2" /> Record Payment
            </Button>
          </div>
        </div>
      )}

      {/* Payment Sheet */}
      <Sheet open={payOpen} onOpenChange={setPayOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl max-h-[85dvh]">
          <SheetHeader>
            <SheetTitle>Record Payment</SheetTitle>
            <SheetDescription>
              {selected?.first_name} {selected?.surname} · Balance: {money(selected?.balance)}
            </SheetDescription>
          </SheetHeader>
          <div className="space-y-4 pt-4 pb-8">
            <div className="space-y-2">
              <Label htmlFor="pay-amt" className="text-sm font-medium">Amount (R) *</Label>
              <Input
                id="pay-amt"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={paymentAmount}
                onChange={(e) => setPaymentAmount(e.target.value)}
                className="h-12 text-base"
                inputMode="decimal"
                autoFocus
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-notes" className="text-sm font-medium">Notes</Label>
              <Textarea
                id="pay-notes"
                placeholder="Cash, EFT, reference..."
                rows={2}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
              />
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setPayOpen(false)} className="flex-1 h-12 rounded-xl">Cancel</Button>
              <Button onClick={handleCapturePayment} disabled={paymentLoading || !paymentAmount} className="flex-1 h-12 rounded-xl">
                {paymentLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <DollarSign className="w-4 h-4 mr-1" />}
                Record
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      <InactivityWarning open={showWarning} secondsLeft={secondsLeft} onStayLoggedIn={stayLoggedIn} />

      <footer className="shrink-0 text-center text-[11px] text-muted-foreground py-2 border-t border-border">
        {SCHOOL.brandName} v{APP_VERSION}
      </footer>
    </div>
  );
};

function InfoRow({ label, value, mono, accent }: { label: string; value: string; mono?: boolean; accent?: "emerald" | "red" }) {
  return (
    <div className="flex items-center justify-between px-4 py-3 bg-background">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={`text-sm font-medium ${mono ? "font-mono text-xs" : ""} ${accent === "emerald" ? "text-emerald-600" : accent === "red" ? "text-red-600" : ""}`}>
        {value}
      </span>
    </div>
  );
}

export default ClerkDashboard;
