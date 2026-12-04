import { Suspense, lazy, useState, useMemo } from "react";
import { useApplications, type ApplicationData } from "@/context/ApplicationContext";
import { useAuth } from "@/context/AuthContext";
import { APP_VERSION } from "@/lib/version";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import AdminSidebar from "@/components/AdminSidebar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Users, AlertTriangle, CheckCircle, XCircle, FileText, TrendingUp, LogOut, Loader2, Search, ThumbsUp, ArrowUpDown, UserPlus, RefreshCw, Trash2, Copy, Clock, MessageSquare, Wallet, BarChart3, Settings, MoreHorizontal, CircleDot, KeyRound, Send, ListChecks, ShieldCheck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { SMS_TYPE_LABELS } from "@/lib/smsTemplates";
import { invokeSendSms } from "@/lib/sendSms";
import { useInactivityTimeout } from "@/hooks/useInactivityTimeout";
import InactivityWarning from "@/components/InactivityWarning";

const ApplicationDetail = lazy(() => import("@/components/ApplicationDetail"));
const AdminSettings = lazy(() => import("@/components/AdminSettings"));
const AdminWhitelist = lazy(() => import("@/components/AdminWhitelist"));
const AdminCommunications = lazy(() => import("@/components/AdminCommunications"));
const AdminSmsLog = lazy(() => import("@/components/AdminSmsLog"));
const AdminSmsTemplates = lazy(() => import("@/components/AdminSmsTemplates"));
const AdminSmsTest = lazy(() => import("@/components/AdminSmsTest"));
const AdminEnrolledLearners = lazy(() => import("@/components/AdminEnrolledLearners"));
const AdminDeletedApplications = lazy(() => import("@/components/AdminDeletedApplications"));
const AdminEditedApplications = lazy(() => import("@/components/AdminEditedApplications"));
const AdminRegistrations = lazy(() => import("@/components/AdminRegistrations"));
const AdminReporting = lazy(() => import("@/components/AdminReporting"));
const AdminFinancials = lazy(() => import("@/components/AdminFinancials"));
const AdminCesAccess = lazy(() => import("@/components/AdminCesAccess"));

const statusConfig: Record<string, { label: string; color: string; icon: any }> = {
  standard: { label: "Standard", color: "bg-emerald-100 text-emerald-800 border-emerald-200", icon: CheckCircle },
  flagged: { label: "Flagged", color: "bg-amber-100 text-amber-800 border-amber-200", icon: AlertTriangle },
  verified: { label: "Verified", color: "bg-blue-100 text-blue-800 border-blue-200", icon: CheckCircle },
  approved: { label: "Approved", color: "bg-green-100 text-green-800 border-green-200", icon: CheckCircle },
  rejected: { label: "Rejected", color: "bg-red-100 text-red-800 border-red-200", icon: XCircle },
};

const PanelFallback = () => (
  <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
    <Loader2 className="w-4 h-4 animate-spin text-primary" />
    <span>Loading…</span>
  </div>
);

/**
 * Tabs that don't fit in the mobile bottom bar. They are surfaced in the "More"
 * sheet, ordered by how often staff reach for them. Keep this in sync with the
 * desktop TabsList below.
 */
const SECONDARY_TABS: { tab: string; label: string; icon: any }[] = [
  { tab: "registrations", label: "Registrations", icon: FileText },
  { tab: "reporting", label: "Reporting", icon: BarChart3 },
  { tab: "sms-test", label: "SMS Test", icon: Send },
  { tab: "sms-log", label: "SMS Log", icon: MessageSquare },
  { tab: "sms-templates", label: "SMS Templates", icon: ListChecks },
  { tab: "whitelist", label: "Admin Access", icon: ShieldCheck },
  { tab: "ces", label: "CES Access", icon: KeyRound },
  { tab: "edited", label: "Edited Applications", icon: Clock },
  { tab: "deleted", label: "Deleted Applications", icon: Trash2 },
  { tab: "settings", label: "Settings", icon: Settings },
];

const Admin = () => {
  const { applications, deletedApplications, loading, batchApproveApplications, deleteApplication } = useApplications();
  const { signOut, user } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<import("@/components/AdminSidebar").FilterType>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"submitted_desc" | "submitted_asc" | "name_asc" | "name_desc" | "ref_asc" | "ref_desc" | "docs_asc">("submitted_desc");
  const [docsFilter, setDocsFilter] = useState<"any" | "complete" | "missing">("any");
  const [gradeFilter, setGradeFilter] = useState<string>("all");
  const [scope, setScope] = useState<"new" | "reapplication" | "late" | "referred">("new");
  const [activeTab, setActiveTab] = useState("applications");
  const [moreOpen, setMoreOpen] = useState(false);

  const goToTab = (tab: string) => {
    setActiveTab(tab);
    setMoreOpen(false);
  };

  const { showWarning, secondsLeft, stayLoggedIn } = useInactivityTimeout(signOut, !!user);

  // New applications require 4 documents; re-applications only need 2 (proof of residence + optional deposit).
  const expectedDocs = scope === "reapplication" ? 2 : scope === "late" || scope === "referred" ? 0 : 4;

  // Batch approval state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBatchConfirm, setShowBatchConfirm] = useState(false);
  const [batchNote, setBatchNote] = useState("");
  const [batchSendSms, setBatchSendSms] = useState(false);
  const [batchApproving, setBatchApproving] = useState(false);

  // Batch SMS state
  const [showSmsBatch, setShowSmsBatch] = useState(false);
  const [smsType, setSmsType] = useState<string>("submission");
  const [smsTestNumber, setSmsTestNumber] = useState("");
  const [sendingSms, setSendingSms] = useState(false);

  // Single-application delete state
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deleteTarget = deleteTargetId ? applications.find((a) => a.id === deleteTargetId) : null;

  const handleDelete = async () => {
    if (!deleteTargetId) return;
    setDeleting(true);
    const ok = await deleteApplication(deleteTargetId);
    if (ok) {
      toast.success("Application deleted. You can find it in the Deleted tab.");
      if (selectedId === deleteTargetId) setSelectedId(null);
      setDeleteTargetId(null);
    }
    setDeleting(false);
  };

  const handleFilterChange = (f: string) => {
    setFilter(f as import("@/components/AdminSidebar").FilterType);
    setSelectedId(null);
    setSelectedIds(new Set());
  };

  // Scope the entire dashboard section (list, counts, filters) to one intake type.
  const scopedApps = applications.filter((a) =>
    scope === "reapplication"
      ? a.applicationType === "reapplication"
      : scope === "late"
        ? a.applicationType === "late"
        : scope === "referred"
          ? a.applicationType === "referred"
          : a.applicationType !== "reapplication" && a.applicationType !== "late" && a.applicationType !== "referred"
  );

  // Detect duplicate applications by learner ID number across all applications (not just scoped)
  const duplicatesMap = useMemo(() => {
    const map: Record<string, string[]> = {};
    const groups: Record<string, string[]> = {};
    for (const app of applications) {
      const idNum = app.learner.idNumber;
      if (!idNum) continue;
      if (!groups[idNum]) groups[idNum] = [];
      groups[idNum].push(app.id);
    }
    for (const [, ids] of Object.entries(groups)) {
      if (ids.length > 1) {
        for (const id of ids) {
          map[id] = ids.filter((otherId) => otherId !== id);
        }
      }
    }
    return map;
  }, [applications]);

  const filtered = scopedApps
    .filter((a) => {
      const matchesFilter = filter === "all" || (filter === "duplicates" ? (duplicatesMap[a.id]?.length > 0) : a.status === filter);
      const q = searchQuery.toLowerCase();
      const matchesSearch = !q ||
        a.referenceNumber?.toLowerCase().includes(q) ||
        a.learner.fullName?.toLowerCase().includes(q) ||
        a.learner.idNumber?.toLowerCase().includes(q);
      const matchesGrade = gradeFilter === "all" || String(a.learner.gradeApplyingFor ?? "") === gradeFilter;
      const docCount = Object.values(a.fileNames || {}).filter(Boolean).length;
      const matchesDocs =
        docsFilter === "any" ||
        (docsFilter === "complete" && docCount >= expectedDocs) ||
        (docsFilter === "missing" && docCount < expectedDocs);
      return matchesFilter && matchesSearch && matchesGrade && matchesDocs;
    })
    .sort((a, b) => {
      const nameA = (a.learner.fullName || "").toLowerCase();
      const nameB = (b.learner.fullName || "").toLowerCase();
      const refA = a.referenceNumber || "";
      const refB = b.referenceNumber || "";
      const docsA = Object.values(a.fileNames || {}).filter(Boolean).length;
      const docsB = Object.values(b.fileNames || {}).filter(Boolean).length;
      const tA = new Date(a.submittedAt).getTime();
      const tB = new Date(b.submittedAt).getTime();
      switch (sortBy) {
        case "submitted_asc": return tA - tB;
        case "name_asc": return nameA.localeCompare(nameB);
        case "name_desc": return nameB.localeCompare(nameA);
        case "ref_asc": return refA.localeCompare(refB);
        case "ref_desc": return refB.localeCompare(refA);
        case "docs_asc": return docsA - docsB;
        case "submitted_desc":
        default: return tB - tA;
      }
    });

  // Verified apps in the current filtered list are batch-approvable (checklist no longer required)
  const verifiedInList = filtered.filter((a) => a.status === "verified");
  const allSelected = filtered.length > 0 && filtered.every((a) => selectedIds.has(a.id));
  const canBatchApprove = selectedIds.size > 0 && verifiedInList.filter((a) => selectedIds.has(a.id)).length === selectedIds.size;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((a) => a.id)));
    }
  };

  const openSmsBatchDialog = () => {
    const allDup = selectedIds.size > 0 && Array.from(selectedIds).every((id) => (duplicatesMap[id]?.length ?? 0) > 0);
    setSmsType(allDup ? "duplicate_notice" : "submission");
    setSmsTestNumber("");
    setShowSmsBatch(true);
  };

  const handleBatchSms = async () => {
    if (!smsType || selectedIds.size === 0) return;
    setSendingSms(true);
    try {
      const data = await invokeSendSms({
        action: "bulk",
        type: smsType,
        applicationIds: Array.from(selectedIds),
        to: smsTestNumber.trim() || undefined,
      });
      const { sent = 0, failed = 0, results = [] } = data || {};
      toast.success(`${sent} SMS sent, ${failed} failed.`);
      const failures = results.filter((r: any) => !r.success);
      if (failures.length > 0) {
        const reasons = failures
          .slice(0, 3)
          .map((r: any) => `${r.referenceNumber || "?"}: ${r.error}`)
          .join(" · ");
        toast.error(`${failures.length} failed: ${reasons}${failures.length > 3 ? " …" : ""}`);
      }
      setSelectedIds(new Set());
      setShowSmsBatch(false);
    } catch (e: any) {
      console.error("Batch SMS failed:", e);
      toast.error(e.message || "Batch SMS failed.");
    } finally {
      setSendingSms(false);
    }
  };

  const handleBatchApprove = async () => {
    if (!batchNote.trim()) {
      toast.error("Please add a decision note.");
      return;
    }
    setBatchApproving(true);
    try {
      const count = await batchApproveApplications(Array.from(selectedIds), batchNote.trim(), batchSendSms);
      toast.success(`${count} application${count !== 1 ? "s" : ""} provisionally approved${batchSendSms ? ". SMS notifications sent." : "."}`);
      setSelectedIds(new Set());
      setShowBatchConfirm(false);
      setBatchNote("");
      setBatchSendSms(false);
    } catch {
      toast.error("Batch approval failed.");
    } finally {
      setBatchApproving(false);
    }
  };

  const selectedApp = selectedId ? applications.find((a) => a.id === selectedId) : null;
  const duplicateApps = selectedApp && duplicatesMap[selectedApp.id]
    ? duplicatesMap[selectedApp.id].map((id) => applications.find((a) => a.id === id)).filter(Boolean) as ApplicationData[]
    : [];

  const counts = {
    all: scopedApps.length,
    flagged: scopedApps.filter((a) => a.status === "flagged").length,
    verified: scopedApps.filter((a) => a.status === "verified").length,
    approved: scopedApps.filter((a) => a.status === "approved").length,
    rejected: scopedApps.filter((a) => a.status === "rejected").length,
    duplicates: scopedApps.filter((a) => duplicatesMap[a.id]?.length > 0).length,
  };

  const editedCount = applications.filter((a) => (a.resubmissionCount ?? 0) > 0).length;

  const scopeCounts = {
    new: applications.filter((a) => a.applicationType !== "reapplication" && a.applicationType !== "late" && a.applicationType !== "referred").length,
    reapplication: applications.filter((a) => a.applicationType === "reapplication").length,
    late: applications.filter((a) => a.applicationType === "late").length,
    referred: applications.filter((a) => a.applicationType === "referred").length,
  };

  // Distinct grades present in the current scope, sorted numerically
  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    for (const a of scopedApps) {
      const g = a.learner.gradeApplyingFor;
      if (g != null && String(g).trim() !== "") set.add(String(g));
    }
    return Array.from(set).sort((x, y) => Number(x) - Number(y));
  }, [scopedApps]);

  const handleScopeChange = (s: "new" | "reapplication" | "late" | "referred") => {
    if (s === scope) return;
    setScope(s);
    setSelectedId(null);
    setSelectedIds(new Set());
    setFilter("all");
    setSearchQuery("");
    setGradeFilter("all");
  };

  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full bg-background">
        <AdminSidebar filter={filter} onFilterChange={handleFilterChange} counts={counts} />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="h-14 flex items-center border-b border-border px-3 sm:px-4 gap-2 sm:gap-3 bg-card">
            <SidebarTrigger className="mr-1 shrink-0" />
            <Link to="/" className="shrink-0">
              <Button variant="ghost" size="sm" className="gap-2 px-2 sm:px-3">
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back to Form</span>
              </Button>
            </Link>
            <h1 className="text-base sm:text-lg font-bold ml-1 sm:ml-2 truncate min-w-0">Admin Dashboard</h1>
            <div className="ml-auto flex items-center gap-1 sm:gap-2 shrink-0">
              <Link to="/principal" className="shrink-0">
                <Button variant="outline" size="sm" className="gap-1.5 px-2 sm:px-3">
                  <TrendingUp className="w-4 h-4" />
                  <span className="hidden md:inline">Analytics</span>
                </Button>
              </Link>
              <span className="text-xs text-muted-foreground hidden xl:inline">{user?.email}</span>
              <Button variant="ghost" size="sm" className="gap-1.5 px-2 sm:px-3" onClick={async () => { await signOut(); navigate("/admin/login"); }}>
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Sign Out</span>
              </Button>
            </div>
          </header>
          <main className="flex-1 p-3 sm:p-6 pb-24 md:pb-6 overflow-hidden max-md:pb-[calc(6rem+env(safe-area-inset-bottom,0px))]">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4 sm:space-y-6">
              {/* Desktop tab list - hidden on mobile */}
              <div className="hidden md:block">
                <TabsList className="flex-wrap w-auto">
                  <TabsTrigger value="applications" className="whitespace-nowrap">Applications</TabsTrigger>
                  <TabsTrigger value="deleted" className="gap-1 whitespace-nowrap">
                    Deleted
                    <Badge variant="secondary" className="text-xs">{deletedApplications.length}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="edited" className="gap-1 whitespace-nowrap">
                    Edited
                    <Badge variant="secondary" className="text-xs">{editedCount}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="enrolled" className="whitespace-nowrap">Enrolled Learners</TabsTrigger>
                  <TabsTrigger value="registrations" className="whitespace-nowrap">Registrations</TabsTrigger>
                  <TabsTrigger value="reporting" className="whitespace-nowrap">Reporting</TabsTrigger>
                  <TabsTrigger value="financials" className="whitespace-nowrap">Financials</TabsTrigger>
                  <TabsTrigger value="communications" className="whitespace-nowrap">Communications</TabsTrigger>
                  <TabsTrigger value="sms-test" className="whitespace-nowrap">SMS Test</TabsTrigger>
                  <TabsTrigger value="sms-log" className="whitespace-nowrap">SMS Log</TabsTrigger>
                  <TabsTrigger value="sms-templates" className="whitespace-nowrap">SMS Templates</TabsTrigger>
                  <TabsTrigger value="whitelist" className="whitespace-nowrap">Admin Access</TabsTrigger>
                  <TabsTrigger value="ces" className="gap-1 whitespace-nowrap">
                    <KeyRound className="w-3.5 h-3.5" />
                    CES Access
                    <Badge variant="secondary" className="ml-1">{scopeCounts.referred}</Badge>
                  </TabsTrigger>
                  <TabsTrigger value="settings" className="whitespace-nowrap">Settings</TabsTrigger>
                </TabsList>
              </div>

              <TabsContent value="applications">
                {selectedApp ? (
                  <div>
                    <Button variant="ghost" size="sm" className="gap-2 mb-4" onClick={() => setSelectedId(null)}>
                      <ArrowLeft className="w-4 h-4" /> Back to List
                    </Button>
                    <Suspense fallback={<PanelFallback />}>
                      <ApplicationDetail application={selectedApp} duplicateApps={duplicateApps} onNavigateToApp={setSelectedId} />
                    </Suspense>
                  </div>
                ) : (
                  <div>
                    {/* Scope switcher: keep each intake type completely separate */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mb-5 p-1 bg-muted rounded-lg">
                      <button
                        type="button"
                        onClick={() => handleScopeChange("new")}
                        className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-sm font-semibold transition ${
                          scope === "new" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <UserPlus className="w-4 h-4" />
                        New Applications
                        <Badge variant="secondary" className="ml-1">{scopeCounts.new}</Badge>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeChange("reapplication")}
                        className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-sm font-semibold transition ${
                          scope === "reapplication" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <RefreshCw className="w-4 h-4" />
                        Re-Applications
                        <Badge variant="secondary" className="ml-1">{scopeCounts.reapplication}</Badge>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeChange("late")}
                        className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-sm font-semibold transition ${
                          scope === "late" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Clock className="w-4 h-4" />
                        Late Applications
                        <Badge variant="secondary" className="ml-1">{scopeCounts.late}</Badge>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeChange("referred")}
                        className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-md text-sm font-semibold transition ${
                          scope === "referred" ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <CircleDot className="w-4 h-4" />
                        Referred
                        <Badge variant="secondary" className="ml-1">{scopeCounts.referred}</Badge>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 mb-4">
                      <Users className="w-5 h-5 text-primary" />
                      <h2 className="text-xl font-bold">
                        {filter === "all" ? "All" : statusConfig[filter]?.label || filter}{" "}
                        {scope === "reapplication" ? "Re-Applications" : scope === "late" ? "Late Applications" : scope === "referred" ? "Referred Applications" : "New Applications"}
                      </h2>
                      <Badge variant="secondary" className="ml-2">{filtered.length}</Badge>
                    </div>

                    {/* Search bar */}
                    <div className="relative mb-4">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input
                        placeholder={`Search ${scope === "reapplication" ? "re-applications" : scope === "late" ? "late applications" : scope === "referred" ? "referred applications" : "new applications"} by reference, name, or ID...`}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9"
                      />
                    </div>

                    {/* Filter tabs */}
                    <div className="flex gap-2 mb-4 flex-wrap">
                      {(["all", "standard", "flagged", "verified", "approved", "rejected"] as const).map((f) => (
                        <Button
                          key={f}
                          variant={filter === f ? "default" : "outline"}
                          size="sm"
                          onClick={() => handleFilterChange(f)}
                          className="gap-1"
                        >
                          {f === "all" ? "All" : statusConfig[f]?.label || f}
                          <Badge variant="secondary" className="ml-1 text-xs">{f === "all" ? counts.all : counts[f as keyof typeof counts] || 0}</Badge>
                        </Button>
                      ))}
                      <Button
                        variant={filter === "duplicates" ? "default" : "outline"}
                        size="sm"
                        onClick={() => handleFilterChange("duplicates")}
                        className="gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Duplicates
                        <Badge variant="secondary" className="ml-1 text-xs">{counts.duplicates}</Badge>
                      </Button>
                    </div>

                    {/* Sort & Documents filter */}
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      <div className="flex items-center gap-2">
                        <ArrowUpDown className="w-4 h-4 text-muted-foreground" />
                        <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                          <SelectTrigger className="w-[200px] h-9">
                            <SelectValue placeholder="Sort by" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="submitted_desc">Newest first</SelectItem>
                            <SelectItem value="submitted_asc">Oldest first</SelectItem>
                            <SelectItem value="name_asc">Name (A–Z)</SelectItem>
                            <SelectItem value="name_desc">Name (Z–A)</SelectItem>
                            <SelectItem value="ref_asc">Reference (asc)</SelectItem>
                            <SelectItem value="ref_desc">Reference (desc)</SelectItem>
                            <SelectItem value="docs_asc">Fewest documents</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-muted-foreground" />
                        <Select value={docsFilter} onValueChange={(v) => setDocsFilter(v as typeof docsFilter)}>
                          <SelectTrigger className="w-[180px] h-9">
                            <SelectValue placeholder="Documents" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="any">All documents</SelectItem>
                            <SelectItem value="complete">Complete ({expectedDocs}/{expectedDocs})</SelectItem>
                            <SelectItem value="missing">Missing documents</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-muted-foreground" />
                        <Select value={gradeFilter} onValueChange={setGradeFilter}>
                          <SelectTrigger className="w-[150px] h-9">
                            <SelectValue placeholder="Grade" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All grades</SelectItem>
                            {availableGrades.map((g) => (
                              <SelectItem key={g} value={g}>Grade {g}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {(sortBy !== "submitted_desc" || docsFilter !== "any" || searchQuery || gradeFilter !== "all") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => { setSortBy("submitted_desc"); setDocsFilter("any"); setSearchQuery(""); setGradeFilter("all"); }}
                        >
                          Reset
                        </Button>
                      )}
                    </div>

                    {/* Batch action bar */}
                    {filtered.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-4 bg-blue-50 border border-blue-200 rounded-lg p-3">
                        <Checkbox
                          checked={allSelected}
                          onCheckedChange={toggleSelectAll}
                          id="select-all"
                        />
                        <label htmlFor="select-all" className="text-sm font-medium cursor-pointer">
                          Select all ({filtered.length})
                        </label>
                        {selectedIds.size > 0 && (
                          <>
                            <Button
                              size="sm"
                              className="ml-auto gap-2 bg-green-600 hover:bg-green-700 text-white"
                              onClick={() => { setBatchNote(""); setBatchSendSms(false); setShowBatchConfirm(true); }}
                              disabled={!canBatchApprove}
                              title={!canBatchApprove ? "Batch approve only applies to verified applications" : ""}                            >
                              <ThumbsUp className="w-4 h-4" />
                              Batch Approve ({selectedIds.size})                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={openSmsBatchDialog}
                            >
                              <MessageSquare className="w-4 h-4" />
                              Send SMS ({selectedIds.size})
                            </Button>
                          </>
                        )}
                      </div>
                    )}

                    {loading ? (
                      <PanelFallback />
                    ) : filtered.length === 0 ? (
                      <div className="text-center py-20 text-muted-foreground">
                        <FileText className="w-12 h-12 mx-auto mb-3 opacity-40" />
                        <p>No applications found.</p>
                        {searchQuery && <p className="text-sm mt-1">Try a different search term.</p>}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filtered.map((app) => {
                          const cfg = statusConfig[app.status] || statusConfig.standard;
                          const Icon = cfg.icon;
                          const docCount = Object.values(app.fileNames || {}).filter(Boolean).length;
                          const missingDocs = docCount < expectedDocs;
                          return (
                            <div key={app.id} className="flex items-center gap-2 sm:gap-3">
                              <Checkbox
                                checked={selectedIds.has(app.id)}
                                onCheckedChange={() => toggleSelect(app.id)}
                                className="shrink-0"
                                aria-label={`Select ${app.learner.fullName || app.referenceNumber || "application"}`}
                              />
                              <button
                                onClick={() => setSelectedId(app.id)}
                                className={`flex-1 min-w-0 text-left bg-card border border-border rounded-lg p-3 sm:p-4 hover:shadow-md transition-shadow flex items-center gap-2 sm:gap-4 ${
                                  selectedIds.has(app.id) ? "ring-2 ring-green-400" : ""
                                } ${missingDocs ? "border-l-4 border-l-amber-500 bg-amber-50/40" : ""}`}
                              >
                                <div className={`p-2 rounded-full shrink-0 ${cfg.color}`}>
                                  <Icon className="w-4 h-4" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="font-semibold truncate">{app.learner.fullName || "Unnamed"}</p>
                                  <p className="text-sm text-muted-foreground break-words">
                                    <span className="font-mono font-bold text-primary">{app.referenceNumber}</span>
                                    {" · "}ID: {app.learner.idNumber || "N/A"} · Submitted {new Date(app.submittedAt).toLocaleDateString()}
                                  </p>
                                </div>
                                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 shrink-0">
                                {missingDocs && (
                                  <Badge className="bg-amber-100 text-amber-800 border-amber-300 border gap-1 whitespace-nowrap">
                                    <AlertTriangle className="w-3 h-3" />
                                    {docCount}/{expectedDocs} docs
                                  </Badge>
                                )}
                                {duplicatesMap[app.id]?.length > 0 && (
                                  <Badge className="bg-orange-100 text-orange-800 border-orange-300 border gap-1 whitespace-nowrap">
                                    <Users className="w-3 h-3" />
                                    {duplicatesMap[app.id].length} duplicate{duplicatesMap[app.id].length !== 1 ? "s" : ""}
                                  </Badge>
                                )}
                                <Badge className={`${cfg.color} border whitespace-nowrap`}>{cfg.label}</Badge>
                                </div>
                              </button>
                              <Button
                                variant="outline"
                                size="icon"
                                aria-label={`Delete application ${app.referenceNumber || ""}`}
                                title="Delete application"
                                className="shrink-0 text-destructive border-destructive/30 hover:bg-destructive hover:text-destructive-foreground"
                                onClick={() => setDeleteTargetId(app.id)}
                              >
                                <Trash2 className="w-4 h-4" />
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="deleted">
                <Suspense fallback={<PanelFallback />}>
                  <AdminDeletedApplications />
                </Suspense>
              </TabsContent>

              <TabsContent value="edited">
                <Suspense fallback={<PanelFallback />}>
                  <AdminEditedApplications />
                </Suspense>
              </TabsContent>

              <TabsContent value="enrolled">
                <Suspense fallback={<PanelFallback />}>
                  <AdminEnrolledLearners />
                </Suspense>
              </TabsContent>

              <TabsContent value="registrations">
                <Suspense fallback={<PanelFallback />}>
                  <AdminRegistrations />
                </Suspense>
              </TabsContent>

              <TabsContent value="reporting">
                <Suspense fallback={<PanelFallback />}>
                  <AdminReporting />
                </Suspense>
              </TabsContent>

              <TabsContent value="financials">
                <Suspense fallback={<PanelFallback />}>
                  <AdminFinancials />
                </Suspense>
              </TabsContent>

              <TabsContent value="communications">
                <Suspense fallback={<PanelFallback />}>
                  <AdminCommunications />
                </Suspense>
              </TabsContent>

              <TabsContent value="sms-test">
                <Suspense fallback={<PanelFallback />}>
                  <AdminSmsTest />
                </Suspense>
              </TabsContent>

              <TabsContent value="sms-log">
                <Suspense fallback={<PanelFallback />}>
                  <AdminSmsLog />
                </Suspense>
              </TabsContent>

              <TabsContent value="sms-templates">
                <Suspense fallback={<PanelFallback />}>
                  <AdminSmsTemplates />
                </Suspense>
              </TabsContent>

              <TabsContent value="whitelist">
                <Suspense fallback={<PanelFallback />}>
                  <AdminWhitelist />
                </Suspense>
              </TabsContent>

              <TabsContent value="ces">
                <Suspense fallback={<PanelFallback />}>
                  <AdminCesAccess />
                </Suspense>
              </TabsContent>

              <TabsContent value="settings">
                <Suspense fallback={<PanelFallback />}>
                  <AdminSettings />
                </Suspense>
              </TabsContent>
            </Tabs>
            <footer className="text-center text-xs text-muted-foreground py-4 border-t border-border mt-6">
              <p>v{APP_VERSION}</p>
            </footer>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-card border-t border-border z-50 safe-area-bottom">
        <div className="flex items-center justify-around h-16">
          {[
            { tab: "applications", icon: Users, label: "Apps" },
            { tab: "financials", icon: Wallet, label: "Finance" },
            { tab: "communications", icon: MessageSquare, label: "Messages" },
            { tab: "enrolled", icon: UserPlus, label: "Enrolled" },
          ].map(({ tab, icon: Icon, label }) => (
            <button
              key={tab}
              onClick={() => goToTab(tab)}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 w-16 h-full transition-colors ${
                activeTab === tab ? "text-primary" : "text-muted-foreground active:text-foreground"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium leading-tight">{label}</span>
            </button>
          ))}
          <button
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            className={`flex flex-col items-center justify-center gap-0.5 w-16 h-full transition-colors ${
              SECONDARY_TABS.some((s) => s.tab === activeTab)
                ? "text-primary"
                : "text-muted-foreground active:text-foreground"
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
            <span className="text-[10px] font-medium leading-tight">More</span>
          </button>
        </div>
      </nav>

      {/* Mobile "More" sheet — every tab that doesn't fit the bottom bar */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto px-0 pb-0">
          <SheetHeader className="px-4 text-left">
            <SheetTitle>More</SheetTitle>
          </SheetHeader>
          <nav className="pb-2 safe-area-bottom">
            {SECONDARY_TABS.map(({ tab, label, icon: Icon }) => {
              const badge = tab === "deleted" ? deletedApplications.length : tab === "edited" ? editedCount : tab === "ces" ? scopeCounts.referred : undefined;
              const active = activeTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => goToTab(tab)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium transition-colors active:bg-muted ${
                    active ? "text-primary bg-primary/5" : "text-foreground"
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0 text-muted-foreground" />
                  <span className="flex-1">{label}</span>
                  {badge != null && badge > 0 && (
                    <Badge variant="secondary" className="text-xs">{badge}</Badge>
                  )}
                </button>
              );
            })}
          </nav>
        </SheetContent>
      </Sheet>

      {/* Single Delete Confirmation Dialog */}
      <Dialog open={!!deleteTargetId} onOpenChange={(o) => !o && setDeleteTargetId(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-destructive" />
              Delete Application
            </DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? `Delete ${deleteTarget.learner.fullName || "this application"} (${deleteTarget.referenceNumber || "no reference"})? It will be moved to the Deleted tab and can be restored.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTargetId(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" className="gap-2" onClick={handleDelete} disabled={deleting}>
              {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Batch Approval Confirmation Dialog */}
      <Dialog open={showBatchConfirm} onOpenChange={setShowBatchConfirm}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ThumbsUp className="w-5 h-5 text-green-600" />
              Batch Provisionally Approve Applications
            </DialogTitle>
            <DialogDescription>
              You are about to provisionally approve {selectedIds.size} verified application{selectedIds.size !== 1 ? "s" : ""}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 max-h-40 overflow-y-auto">
            {Array.from(selectedIds).map((id) => {
              const app = applications.find((a) => a.id === id);
              return app ? (
                <div key={id} className="flex items-center gap-2 text-sm bg-muted/50 rounded p-2">
                  <CheckCircle className="w-3.5 h-3.5 text-green-600 shrink-0" />
                  <span className="font-medium">{app.learner.fullName || "Unnamed"}</span>
                  <span className="text-muted-foreground font-mono text-xs ml-auto">{app.referenceNumber}</span>
                </div>
              ) : null;
            })}
          </div>

          <div className="flex items-center justify-between gap-3 bg-muted/40 rounded-lg p-3">
            <div>
              <p className="text-sm font-medium">Send provisional approval SMS</p>
              <p className="text-xs text-muted-foreground">Notify each parent/guardian by SMS</p>
            </div>
            <Switch checked={batchSendSms} onCheckedChange={setBatchSendSms} />
          </div>

          <Textarea
            placeholder="Decision note for all selected applications..."
            value={batchNote}
            onChange={(e) => setBatchNote(e.target.value)}
            rows={3}
          />

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowBatchConfirm(false)} disabled={batchApproving}>
              Cancel
            </Button>
            <Button
              onClick={handleBatchApprove}
              disabled={!batchNote.trim() || batchApproving}
              className="gap-2 bg-green-600 hover:bg-green-700 text-white"
            >
              {batchApproving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ThumbsUp className="w-4 h-4" />}
              Provisionally Approve {selectedIds.size} Application{selectedIds.size !== 1 ? "s" : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Batch SMS Dialog */}
      <Dialog open={showSmsBatch} onOpenChange={setShowSmsBatch}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-primary" />
              Batch Send SMS
            </DialogTitle>
            <DialogDescription>
              Send an SMS to the parents of {selectedIds.size} selected application{selectedIds.size !== 1 ? "s" : ""}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {Array.from(selectedIds).map((id) => {
                const app = applications.find((a) => a.id === id);
                return app ? (
                  <div key={id} className="flex items-center gap-2 text-sm bg-muted/50 rounded p-2">
                    <span className="font-medium">{app.learner.fullName || "Unnamed"}</span>
                    <span className="text-muted-foreground font-mono text-xs">{app.referenceNumber}</span>
                    <span className="font-mono text-xs ml-auto">{app.parent1.cellPhone || "no phone"}</span>
                  </div>
                ) : null;
              })}
            </div>

            <label className="text-sm font-medium">Message type</label>
            <Select value={smsType} onValueChange={setSmsType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SMS_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {smsType === "duplicate_notice" && (
              <p className="text-xs text-muted-foreground">
                For each recipient, includes the most recent application reference (taken into account) and the earlier
                application reference(s) that have been set aside.
              </p>
            )}
            <label className="text-sm font-medium">Test phone number (optional)</label>
            <Input
              placeholder="e.g. 072 123 4567 — overrides all parents' numbers"
              value={smsTestNumber}
              onChange={(e) => setSmsTestNumber(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Leave blank to send to each parent's phone on file.
            </p>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowSmsBatch(false)} disabled={sendingSms}>
              Cancel
            </Button>
            <Button onClick={handleBatchSms} disabled={sendingSms} className="gap-2">
              {sendingSms ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
              {sendingSms ? "Sending..." : `Send SMS to ${selectedIds.size} Application${selectedIds.size !== 1 ? "s" : ""}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <InactivityWarning open={showWarning} secondsLeft={secondsLeft} onStayLoggedIn={stayLoggedIn} />
    </SidebarProvider>
  );
};

export default Admin;
