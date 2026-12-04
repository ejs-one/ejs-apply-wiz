import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Save, RefreshCw, Loader2, MessageSquareText, Info } from "lucide-react";
import { toast } from "sonner";
import { SCHOOL } from "@/lib/school.config";

interface SmsTemplate {
  id: string;
  smsType: string;
  templateText: string;
  description: string | null;
}

const AVAILABLE_VARIABLES = [
  { name: "{{learnerName}}", desc: "Learner's full name" },
  { name: "{{refNumber}}", desc: "Application reference number" },
  { name: "{{previousRefNumber}}", desc: "Earlier (set-aside) application reference number(s)" },
  { name: "{{decisionNote}}", desc: "Decision note (rejection reason)" },
  { name: "{{applicationLink}}", desc: "Status lookup link (upload documents)" },
];

const AdminSmsTemplates = () => {
  const [templates, setTemplates] = useState<SmsTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("sms_templates")
      .select("*")
      .order("sms_type");

    if (error) {
      toast.error("Failed to load SMS templates.");
      console.error(error);
      setLoading(false);
      return;
    }

    const mapped = (data || []).map((r: any) => ({
      id: r.id,
      smsType: r.sms_type,
      templateText: r.template_text,
      description: r.description,
    }));
    setTemplates(mapped);
    setEdits({});
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const handleSave = async (template: SmsTemplate) => {
    const newText = edits[template.id];
    if (!newText || newText === template.templateText) return;

    setSaving(template.id);
    const { error } = await supabase
      .from("sms_templates")
      .update({ template_text: newText })
      .eq("id", template.id);

    if (error) {
      toast.error("Failed to save template.");
      console.error(error);
    } else {
      toast.success(`${template.smsType} template saved.`);
      await fetchTemplates();
    }
    setSaving(null);
  };

  const typeLabels: Record<string, string> = {
    submission: "📩 Submission Confirmation",
    late_submission: "⏰ Late Application Request Confirmation",
    duplicate_notice: "🔁 Duplicate Application Notice",
    approved: "✅ Application Approved",
    rejected: "❌ Application Rejected",
    payment_required: `💳 Proof of Payment Required (${SCHOOL.depositAmount})`,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 gap-2 text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading templates…</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquareText className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-bold">SMS Templates</h2>
          <Badge variant="secondary">{templates.length} templates</Badge>
        </div>
        <Button variant="outline" size="sm" onClick={fetchTemplates} className="gap-2">
          <RefreshCw className="w-4 h-4" /> Refresh
        </Button>
      </div>

      <Card className="bg-muted/50">
        <CardContent className="p-4">
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 mt-0.5 text-primary shrink-0" />
            <div className="text-sm">
              <p className="font-medium mb-1">Available Variables</p>
              <div className="flex flex-wrap gap-2">
                {AVAILABLE_VARIABLES.map((v) => (
                  <span key={v.name} className="inline-flex items-center gap-1">
                    <code className="bg-background px-1.5 py-0.5 rounded text-xs font-mono text-primary border">{v.name}</code>
                    <span className="text-muted-foreground text-xs">— {v.desc}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {templates.map((template) => {
        const currentText = edits[template.id] ?? template.templateText;
        const isDirty = edits[template.id] !== undefined && edits[template.id] !== template.templateText;
        const charCount = currentText.length;
        const smsCount = Math.ceil(charCount / 160);

        return (
          <Card key={template.id}>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{typeLabels[template.smsType] || template.smsType}</CardTitle>
              {template.description && (
                <CardDescription>{template.description}</CardDescription>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                value={currentText}
                onChange={(e) => setEdits((prev) => ({ ...prev, [template.id]: e.target.value }))}
                rows={4}
                className="font-mono text-sm"
              />
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>{charCount} characters</span>
                  <span>~{smsCount} SMS part{smsCount > 1 ? "s" : ""}</span>
                  {isDirty && <Badge variant="outline" className="text-amber-600 border-amber-300">Unsaved</Badge>}
                </div>
                <Button
                  size="sm"
                  onClick={() => handleSave(template)}
                  disabled={!isDirty || saving === template.id}
                  className="gap-2"
                >
                  {saving === template.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Save className="w-3 h-3" />
                  )}
                  Save
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
};

export default AdminSmsTemplates;
