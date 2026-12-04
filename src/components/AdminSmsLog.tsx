import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Search, RefreshCw, Loader2, MessageSquare, CheckCircle2, XCircle, Clock, Send } from "lucide-react";
import { toast } from "sonner";

interface SmsRecord {
  id: string;
  applicationId: string | null;
  referenceNumber: string | null;
  phoneNumber: string;
  message: string;
  smsType: string;
  status: string;
  externalMessageId: string | null;
  errorDetails: string | null;
  createdAt: string;
}

const statusConfig: Record<string, { label: string; color: string; icon: any }> = {
  pending: { label: "Pending", color: "bg-amber-100 text-amber-800", icon: Clock },
  sent: { label: "Sent", color: "bg-blue-100 text-blue-800", icon: Send },
  delivered: { label: "Delivered", color: "bg-green-100 text-green-800", icon: CheckCircle2 },
  failed: { label: "Failed", color: "bg-red-100 text-red-800", icon: XCircle },
  unknown: { label: "Unknown", color: "bg-muted text-muted-foreground", icon: Clock },
};

const AdminSmsLog = () => {
  const [logs, setLogs] = useState<SmsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("sms_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("Failed to load SMS logs:", error);
      toast.error("Failed to load SMS logs.");
      setLoading(false);
      return;
    }

    setLogs(
      (data || []).map((r: any) => ({
        id: r.id,
        applicationId: r.application_id,
        referenceNumber: r.reference_number,
        phoneNumber: r.phone_number,
        message: r.message,
        smsType: r.sms_type,
        status: r.status,
        externalMessageId: r.external_message_id,
        errorDetails: r.error_details,
        createdAt: r.created_at,
      }))
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const checkDelivery = async (record: SmsRecord) => {
    if (!record.externalMessageId) {
      toast.error("No external message ID available for delivery check.");
      return;
    }

    setCheckingId(record.id);
    try {
      const { data, error } = await supabase.functions.invoke("send-sms", {
        body: { action: "check-delivery", messageId: record.externalMessageId },
      });

      if (error) throw error;

      toast.success(`Delivery status: ${data.status}`);
      // Refresh logs to show updated status
      await fetchLogs();
    } catch (e: any) {
      toast.error(e.message || "Failed to check delivery status.");
    } finally {
      setCheckingId(null);
    }
  };

  const filtered = logs.filter((log) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      log.phoneNumber.includes(q) ||
      (log.referenceNumber || "").toLowerCase().includes(q) ||
      log.smsType.toLowerCase().includes(q) ||
      log.status.toLowerCase().includes(q)
    );
  });

  // Group by phone number for summary
  const phoneSummary = new Map<string, { total: number; delivered: number; failed: number; pending: number; sent: number }>();
  logs.forEach((log) => {
    const existing = phoneSummary.get(log.phoneNumber) || { total: 0, delivered: 0, failed: 0, pending: 0, sent: 0 };
    existing.total++;
    if (log.status === "delivered") existing.delivered++;
    else if (log.status === "failed") existing.failed++;
    else if (log.status === "pending") existing.pending++;
    else if (log.status === "sent") existing.sent++;
    phoneSummary.set(log.phoneNumber, existing);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">SMS Delivery Log</h2>
          <Badge variant="secondary">{logs.length} messages</Badge>
        </div>
        <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loading} className="gap-2">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Refresh
        </Button>
      </div>

      {/* Phone number summary cards */}
      {phoneSummary.size > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {Array.from(phoneSummary.entries())
            .sort((a, b) => b[1].total - a[1].total)
            .slice(0, 6)
            .map(([phone, stats]) => (
              <button
                key={phone}
                onClick={() => setSearchQuery(phone)}
                className="bg-card border border-border rounded-lg p-3 text-left hover:shadow-md transition-shadow"
              >
                <p className="font-mono font-semibold text-sm">{phone}</p>
                <div className="flex gap-2 mt-1 text-xs">
                  <span className="text-muted-foreground">{stats.total} total</span>
                  {stats.delivered > 0 && <span className="text-green-600">✓ {stats.delivered}</span>}
                  {stats.sent > 0 && <span className="text-blue-600">↗ {stats.sent}</span>}
                  {stats.failed > 0 && <span className="text-red-600">✗ {stats.failed}</span>}
                  {stats.pending > 0 && <span className="text-amber-600">⏳ {stats.pending}</span>}
                </div>
              </button>
            ))}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search by phone number, reference number, type, or status..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-9"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 gap-2 text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading SMS logs…</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          <MessageSquare className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>No SMS records found.</p>
          {searchQuery && <p className="text-sm mt-1">Try a different search term.</p>}
        </div>
      ) : (
        <div className="border border-border rounded-lg overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Phone</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((log) => {
                const cfg = statusConfig[log.status] || statusConfig.unknown;
                const Icon = cfg.icon;
                return (
                  <TableRow key={log.id}>
                    <TableCell className="font-mono text-sm">{log.phoneNumber}</TableCell>
                    <TableCell>
                      <span className="font-mono text-xs text-primary font-semibold">{log.referenceNumber || "—"}</span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-xs capitalize">{log.smsType}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge className={`${cfg.color} border-0 gap-1`}>
                        <Icon className="w-3 h-3" />
                        {cfg.label}
                      </Badge>
                      {log.errorDetails && (
                        <p className="text-xs text-destructive mt-1 max-w-[200px] truncate" title={log.errorDetails}>
                          {log.errorDetails}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString("en-ZA")}
                    </TableCell>
                    <TableCell className="text-right">
                      {log.externalMessageId && log.status !== "delivered" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => checkDelivery(log)}
                          disabled={checkingId === log.id}
                          className="gap-1 text-xs"
                        >
                          {checkingId === log.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          Check
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};

export default AdminSmsLog;
