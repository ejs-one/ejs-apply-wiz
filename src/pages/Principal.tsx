import { useApplications } from "@/context/ApplicationContext";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, TrendingUp, Award, Users, FileCheck } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";

const LANG_LABELS: Record<string, string> = {
  english_home: "English Home",
  english_fal: "English FAL",
  isizulu_home: "isiZulu Home",
  afrikaans_home: "Afrikaans Home",
  other: "Other",
};

const GRADE_COLORS = ["hsl(var(--primary))", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444"];
const LANG_COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444"];

const Principal = () => {
  const { applications, loading } = useApplications();

  // Grade breakdown
  const gradeCounts: Record<string, number> = {};
  applications.forEach((a) => {
    const grade = a.learner.gradeApplyingFor || "Unknown";
    gradeCounts[grade] = (gradeCounts[grade] || 0) + 1;
  });
  const gradeData = Object.entries(gradeCounts)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([grade, count]) => ({ grade: `Grade ${grade}`, count }));

  // Language breakdown
  const langCounts: Record<string, number> = {};
  applications.forEach((a) => {
    const lang = a.learner.previousLanguage || "unknown";
    langCounts[lang] = (langCounts[lang] || 0) + 1;
  });
  const langData = Object.entries(langCounts).map(([key, count]) => ({
    name: LANG_LABELS[key] || key,
    value: count,
  }));

  // Auto-ranking
  const requiredDocs = ["birthCertificate", "term2Report", "proofOfResidence", "idDocuments"];
  const ranked = applications
    .map((a) => {
      let score = 0;
      // English Home Language priority
      if (a.learner.previousLanguage === "english_home") score += 50;
      // All documents uploaded
      const uploadedDocs = requiredDocs.filter((d) => a.fileNames[d]);
      score += uploadedDocs.length * 10;
      const allDocs = uploadedDocs.length === requiredDocs.length;
      // Verified status bonus
      if (a.status === "verified") score += 20;
      // No flags bonus
      if (a.flagReasons.length === 0) score += 10;
      return { app: a, score, allDocs, isEnglish: a.learner.previousLanguage === "english_home" };
    })
    .sort((a, b) => b.score - a.score);

  const stats = {
    total: applications.length,
    verified: applications.filter((a) => a.status === "verified").length,
    flagged: applications.filter((a) => a.status === "flagged").length,
    englishHome: applications.filter((a) => a.learner.previousLanguage === "english_home").length,
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Loading analytics...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="h-14 flex items-center border-b border-border px-6 bg-card gap-3">
        <Link to="/admin">
          <Button variant="ghost" size="sm" className="gap-2">
            <ArrowLeft className="w-4 h-4" /> Back to Admin
          </Button>
        </Link>
        <h1 className="text-lg font-bold">Principal's Analytics Dashboard</h1>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-8">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <KpiCard icon={Users} label="Total Applications" value={stats.total} color="text-primary" />
          <KpiCard icon={FileCheck} label="Verified" value={stats.verified} color="text-emerald-600" />
          <KpiCard icon={TrendingUp} label="English Home Language" value={stats.englishHome} color="text-blue-600" />
          <KpiCard icon={Award} label="Flagged" value={stats.flagged} color="text-amber-600" />
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-card border border-border rounded-lg p-5">
            <h3 className="font-bold text-lg mb-4">Applications by Grade</h3>
            {gradeData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={gradeData}>
                  <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                  <XAxis dataKey="grade" fontSize={12} />
                  <YAxis allowDecimals={false} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]}>
                    {gradeData.map((_, i) => (
                      <Cell key={i} fill={GRADE_COLORS[i % GRADE_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-muted-foreground text-sm text-center py-10">No grade data available</p>
            )}
          </div>

          <div className="bg-card border border-border rounded-lg p-5">
            <h3 className="font-bold text-lg mb-4">Language Priority Distribution</h3>
            {langData.length > 0 ? (
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie data={langData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                    {langData.map((_, i) => (
                      <Cell key={i} fill={LANG_COLORS[i % LANG_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-muted-foreground text-sm text-center py-10">No language data available</p>
            )}
          </div>
        </div>

        {/* Auto-Ranked List */}
        <div className="bg-card border border-border rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <Award className="w-5 h-5 text-primary" />
            <h3 className="font-bold text-lg">Auto-Ranked Applicants</h3>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Priority: English Home Language (+50pts) · All Documents Uploaded (+40pts) · Verified (+20pts) · No Flags (+10pts)
          </p>
          <div className="space-y-2">
            {ranked.map(({ app, score, allDocs, isEnglish }, i) => (
              <div
                key={app.id}
                className="flex items-center gap-4 p-3 rounded-lg border border-border hover:bg-muted/50 transition-colors"
              >
                <span className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold text-primary">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">{app.learner.fullName || "Unnamed"}</p>
                  <p className="text-xs text-muted-foreground">
                    Grade {app.learner.gradeApplyingFor || "?"} · {LANG_LABELS[app.learner.previousLanguage] || "Unknown"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isEnglish && <Badge className="bg-blue-100 text-blue-800 border-blue-200 border text-xs">ENG</Badge>}
                  {allDocs && <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 border text-xs">DOCS ✓</Badge>}
                  <Badge
                    className={
                      app.status === "verified"
                        ? "bg-blue-100 text-blue-800 border-blue-200 border"
                        : app.status === "flagged"
                        ? "bg-amber-100 text-amber-800 border-amber-200 border"
                        : "bg-emerald-100 text-emerald-800 border-emerald-200 border"
                    }
                  >
                    {app.status}
                  </Badge>
                  <span className="text-sm font-bold text-primary w-12 text-right">{score}pts</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
};

const KpiCard = ({ icon: Icon, label, value, color }: { icon: any; label: string; value: number; color: string }) => (
  <div className="bg-card border border-border rounded-lg p-4 text-center">
    <Icon className={`w-6 h-6 mx-auto mb-2 ${color}`} />
    <p className="text-2xl font-bold">{value}</p>
    <p className="text-xs text-muted-foreground">{label}</p>
  </div>
);

export default Principal;
