import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { SCHOOL } from "@/lib/school.config";
import { UserPlus, KeyRound, Trash2, Loader2, Link2, CheckCircle2, CircleDot } from "lucide-react";
import { toast } from "sonner";

type CesAccount = {
  id: string;
  name: string;
  email: string;
  password: string;
  created_at: string;
};

type CesReferral = {
  id: string;
  referenceNumber: string;
  submittedAt: string;
  status: string;
  learner: Record<string, string>;
  referral: Record<string, string>;
};

const referralStatus: Record<string, { label: string; cls: string }> = {
  standard: { label: "Standard", cls: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  flagged: { label: "Flagged", cls: "bg-amber-100 text-amber-800 border-amber-200" },
  verified: { label: "Verified", cls: "bg-blue-100 text-blue-800 border-blue-200" },
  approved: { label: "Approved", cls: "bg-green-100 text-green-800 border-green-200" },
  rejected: { label: "Rejected", cls: "bg-red-100 text-red-800 border-red-200" },
};

function generatePassword(len = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  let out = "";
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

const AdminCesAccess = () => {
  const [accounts, setAccounts] = useState<CesAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [createdCreds, setCreatedCreds] = useState<{ name: string; email: string; password: string } | null>(null);
  const [referrals, setReferrals] = useState<CesReferral[]>([]);
  const [referralsLoading, setReferralsLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.from("ces_accounts" as any).select("*").order("created_at", { ascending: false });
    if (error) {
      console.error(error);
      toast.error("Failed to load CES accounts.");
    } else {
      setAccounts((data as CesAccount[]) || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    loadReferrals();
  }, []);

  const loadReferrals = async () => {
    setReferralsLoading(true);
    const { data, error } = await supabase
      .from("applications")
      .select("*")
      .or("application_type.eq.referred,referral.not.is.null")
      .order("submitted_at", { ascending: false });
    if (error) {
      console.error(error);
      toast.error("Failed to load CES referrals.");
    } else {
      const rows = ((data as any[]) || []).map((r): CesReferral => ({
        id: r.id,
        referenceNumber: r.reference_number || r.referenceNumber,
        submittedAt: r.submitted_at || r.submittedAt,
        status: r.status || r.application_status,
        learner: r.learner || {},
        referral: r.referral || {},
      }));
      setReferrals(rows);
    }
    setReferralsLoading(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) { toast.error("Enter the CES officer's name."); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) { toast.error("Enter a valid email address."); return; }
    const password = generatePassword();
    setCreating(true);
    const { data, error } = await supabase.rpc("create_ces_account" as any, {
      p_name: cleanName, p_email: cleanEmail, p_password: password,
    });
    setCreating(false);
    const res = data as any;
    if (error || res?.error) {
      toast.error(error?.message || res?.error || "Failed to create CES account.");
      return;
    }
    setCreatedCreds({ name: res.name, email: res.email, password: res.password });
    setName("");
    setEmail("");
    load();
  };

  const handleDelete = async (id: string, addr: string) => {
    if (!window.confirm(`Permanently remove ${addr} as a CES user? The account and its login will be deleted.`)) return;
    setDeletingId(id);
    const { data, error } = await supabase.rpc("delete_ces_account" as any, { p_account_id: id });
    setDeletingId(null);
    const res = data as any;
    if (error || res?.error) {
      toast.error(error?.message || res?.error || "Failed to remove CES account.");
      return;
    }
    toast.success(`${addr} removed.`);
    load();
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-primary" /> CES Access
        </h2>
        <p className="text-sm text-muted-foreground">
          Create login accounts for CES (referring) officials. They sign in at{" "}
          <span className="font-mono text-foreground">/ces/login</span> and capture referrals for admission.
          Referrals appear below and under the <strong>Referred</strong> scope in Applications.
        </p>
      </div>

      {/* CES referrals */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <CircleDot className="w-4 h-4 text-primary" />
          <h3 className="font-semibold text-sm">CES Referrals</h3>
          {!referralsLoading && (
            <Badge variant="secondary">{referrals.length}</Badge>
          )}
        </div>
        {referralsLoading ? (
          <div className="flex items-center gap-2 justify-center py-8 text-muted-foreground text-sm">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading referrals…
          </div>
        ) : referrals.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            No referrals captured yet.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {referrals.map((ref) => (
              <div key={ref.id} className="flex items-center gap-3 p-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {ref.learner?.fullName || "Unnamed Learner"}
                  </p>
                  <p className="text-xs text-muted-foreground truncate font-mono">
                    {ref.referenceNumber}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    Referred by {ref.referral?.referringOfficial || "CES"} ·{" "}
                    {new Date(ref.submittedAt).toLocaleDateString()}
                  </p>
                </div>
                <span className={`text-xs font-medium px-2 py-1 rounded-full border whitespace-nowrap ${referralStatus[ref.status]?.cls || referralStatus.standard.cls}`}>
                  {referralStatus[ref.status]?.label || ref.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
        <Link2 className="w-4 h-4 shrink-0" />
        <span>
          CES login page:{" "}
          <a
            href={SCHOOL.cesUrl}
            target="_blank"
            rel="noreferrer"
            className="font-mono font-semibold underline underline-offset-2"
          >
            {SCHOOL.cesUrl}
          </a>
        </span>
      </div>

      <form onSubmit={handleCreate} className="bg-card border border-border rounded-lg p-4 space-y-3">
        <Label className="font-semibold">Create a CES account</Label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Input
            placeholder="Officer name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={creating}
          />
          <Input
            type="email"
            placeholder="officer@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={creating}
          />
        </div>
        <Button type="submit" disabled={creating} className="gap-2">
          {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
          Create Account & Generate Credentials
        </Button>
        <p className="text-xs text-muted-foreground">
          A secure password is generated automatically. Share the email and password with the CES officer.
        </p>
      </form>

      <div className="bg-card border border-border rounded-lg divide-y divide-border">
        {loading ? (
          <div className="flex items-center gap-2 justify-center py-8 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : accounts.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            No CES accounts created yet.
          </div>
        ) : (
          accounts.map((acc) => (
            <div key={acc.id} className="flex items-center gap-3 p-3">
              <div className="p-2 rounded-full bg-primary/10 text-primary shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{acc.name}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {acc.email} · <span className="font-mono">{acc.password}</span>
                </p>
              </div>
              <span className="text-xs text-muted-foreground hidden sm:inline shrink-0">
                {new Date(acc.created_at).toLocaleDateString()}
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive shrink-0"
                onClick={() => handleDelete(acc.id, acc.email)}
                disabled={deletingId === acc.id}
              >
                {deletingId === acc.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              </Button>
            </div>
          ))
        )}
      </div>

      <Dialog open={!!createdCreds} onOpenChange={(o) => { if (!o) setCreatedCreds(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-green-700">
              <CheckCircle2 className="w-5 h-5" /> CES Account Created
            </DialogTitle>
            <DialogDescription>
              Share these login credentials with the CES officer. They can sign in at{" "}
              <span className="font-mono">/ces/login</span>.
            </DialogDescription>
          </DialogHeader>
          {createdCreds && (
            <div className="space-y-3">
              <div className="bg-muted rounded-lg p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Officer</span>
                  <span className="text-sm font-semibold">{createdCreds.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Email</span>
                  <span className="text-sm font-mono font-semibold">{createdCreds.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">Password</span>
                  <span className="text-sm font-mono font-semibold">{createdCreds.password}</span>
                </div>
              </div>
              <Badge variant="outline" className="text-xs">Credentials are saved on this tab for later reference.</Badge>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setCreatedCreds(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminCesAccess;
