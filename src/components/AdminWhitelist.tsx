import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Trash2, ShieldCheck, ClipboardList } from "lucide-react";
import { toast } from "sonner";

type WhitelistEntry = {
  id: string;
  email: string;
  created_at: string;
  user_id: string | null;
  role: "admin" | "clerk" | "user" | null;
};

const AdminWhitelist = () => {
  const [entries, setEntries] = useState<WhitelistEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [roleLoadingId, setRoleLoadingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc("get_whitelist_with_roles" as any);
    if (error) toast.error("Failed to load whitelist.");
    else setEntries((data as WhitelistEntry[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      toast.error("Enter a valid email address.");
      return;
    }
    setAdding(true);
    const { error } = await supabase.from("admin_whitelist").insert({ email: clean });
    setAdding(false);
    if (error) {
      if (error.code === "23505") toast.error("Email is already whitelisted.");
      else toast.error("Failed to add email.");
      return;
    }
    toast.success(`${clean} added to whitelist.`);
    setEmail("");
    load();
  };

  const handleDelete = async (id: string, addr: string) => {
    if (!confirm(`Remove ${addr} from the whitelist?`)) return;
    setDeletingId(id);
    // Also remove their role
    const entry = entries.find((e) => e.id === id);
    if (entry?.user_id) {
      await supabase.from("user_roles").delete().eq("user_id", entry.user_id);
    }
    const { error } = await supabase.from("admin_whitelist").delete().eq("id", id);
    setDeletingId(null);
    if (error) {
      toast.error("Failed to remove email.");
      return;
    }
    toast.success(`${addr} removed.`);
    load();
  };

  const handleRoleChange = async (entry: WhitelistEntry, newRole: string) => {
    if (!entry.user_id) {
      toast.error(`${entry.email} hasn't created an account yet — no role to assign.`);
      return;
    }
    setRoleLoadingId(entry.id);
    const { error } = await supabase.rpc("set_user_role" as any, {
      p_email: entry.email,
      p_role: newRole,
    });
    setRoleLoadingId(null);
    if (error) {
      toast.error(error.message || "Failed to update role.");
      return;
    }
    toast.success(`${entry.email} is now a ${newRole}.`);
    load();
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary" /> Access Control
        </h2>
        <p className="text-sm text-muted-foreground">
          Manage who can sign in and their role. Assign <strong>admin</strong> for full dashboard access, or <strong>clerk</strong> for the fee dashboard only.
        </p>
      </div>

      <form onSubmit={handleAdd} className="bg-card border border-border rounded-lg p-4 space-y-3">
        <Label htmlFor="wl-email" className="font-semibold">Add email</Label>
        <div className="flex gap-2">
          <Input
            id="wl-email"
            type="email"
            placeholder="name@school.co.za"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={adding}
          />
          <Button type="submit" disabled={adding} className="gap-2">
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            Add
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          The user must sign up with this exact email on the login page. Then assign a role below.
        </p>
      </form>

      <div className="bg-card border border-border rounded-lg divide-y divide-border">
        {loading ? (
          <div className="flex items-center gap-2 justify-center py-8 text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading…
          </div>
        ) : entries.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground text-sm">
            No emails whitelisted yet.
          </div>
        ) : (
          entries.map((entry) => {
            const hasAccount = !!entry.user_id;
            const currentRole = entry.role || (hasAccount ? "user" : null);
            return (
              <div key={entry.id} className="flex items-center gap-3 p-3">
                {roleLoadingId === entry.id ? (
                  <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                ) : currentRole === "admin" ? (
                  <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                ) : currentRole === "clerk" ? (
                  <ClipboardList className="w-4 h-4 text-blue-600 shrink-0" />
                ) : (
                  <div className="w-4 h-4 shrink-0" />
                )}
                <span className="flex-1 truncate text-sm">{entry.email}</span>
                {!hasAccount ? (
                  <Badge variant="outline" className="text-xs">no account</Badge>
                ) : (
                  <Select
                    value={currentRole || "user"}
                    onValueChange={(val) => handleRoleChange(entry, val)}
                    disabled={roleLoadingId === entry.id}
                  >
                    <SelectTrigger className="w-[110px] h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="clerk">Clerk</SelectItem>
                      <SelectItem value="user">User</SelectItem>
                    </SelectContent>
                  </Select>
                )}
                <span className="text-xs text-muted-foreground hidden sm:inline">
                  {new Date(entry.created_at).toLocaleDateString()}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => handleDelete(entry.id, entry.email)}
                  disabled={deletingId === entry.id}
                >
                  {deletingId === entry.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </Button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default AdminWhitelist;
