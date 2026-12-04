import { useState } from "react";
import { toast } from "sonner";
import { Search, Loader2, FileText, ArrowLeft, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@supabase/supabase-js";
import { SCHOOL } from "@/lib/school.config";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

export default function RegistrationLookup() {
  const [referenceNumber, setReferenceNumber] = useState("");
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  async function handleSearch() {
    if (!referenceNumber.trim()) {
      toast.error("Please enter a reference number");
      return;
    }
    setLoading(true);
    setResult(null);
    setSearched(true);
    try {
      // The table itself is admin-only now. This function returns just the three
      // fields the page needs, for the reference that was typed in.
      const { data, error } = await supabase.rpc("lookup_registration" as any, {
        _reference_number: referenceNumber.trim(),
      });

      if (error || !data || (data as any[]).length === 0) {
        setResult(null);
      } else {
        setResult((data as any[])[0]);
      }
    } catch (err) {
      console.error(err);
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  async function downloadDocx() {
    if (!result) return;
    try {
      const { data, error } = await supabase.storage
        .from("documents")
        .download(`registrations/${result.reference_number}.docx`);
      if (error || !data) {
        toast.error("Could not download form");
        return;
      }
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${result.reference_number}-form.docx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Download failed");
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-emerald-50">
      <div className="container max-w-xl mx-auto px-4 py-12">
        <Button variant="ghost" onClick={() => window.location.href = "/"} className="mb-6 gap-1 text-muted-foreground">
          <ArrowLeft className="w-4 h-4" /> Back to Home
        </Button>

        <Card className="shadow-lg">
          <CardHeader className="text-center">
            <FileText className="w-12 h-12 text-primary mx-auto mb-2" />
            <CardTitle className="text-2xl">Registration Lookup</CardTitle>
            <p className="text-muted-foreground text-sm">Enter your reference number to check status or download your form.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="ref">Reference Number</Label>
              <div className="flex gap-2">
                <Input
                  id="ref"
                  placeholder={`e.g. ${SCHOOL.registrationPrefix}${SCHOOL.academicYear}-0001`}
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                />
                <Button onClick={handleSearch} disabled={loading} className="gap-1">
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  Search
                </Button>
              </div>
            </div>

            {searched && !loading && (
              result ? (
                <div className="border rounded-lg p-4 space-y-3 bg-muted/30">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-xs text-muted-foreground">Reference</p>
                      <p className="font-mono font-bold text-lg">{result.reference_number}</p>
                    </div>
                    <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                      result.status === "completed" ? "bg-emerald-100 text-emerald-700" :
                      result.status === "printed" ? "bg-blue-100 text-blue-700" :
                      "bg-amber-100 text-amber-700"
                    }`}>
                      {result.status.charAt(0).toUpperCase() + result.status.slice(1)}
                    </span>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Submitted</p>
                    <p className="text-sm">{new Date(result.created_at).toLocaleDateString("en-ZA", { year: "numeric", month: "long", day: "numeric" })}</p>
                  </div>
                  <Button onClick={downloadDocx} variant="outline" className="w-full gap-2 mt-2">
                    <Download className="w-4 h-4" /> Download Completed Form (DOCX)
                  </Button>
                </div>
              ) : (
                <div className="text-center py-6 text-muted-foreground">
                  <p className="font-medium">Registration not found</p>
                  <p className="text-sm mt-1">Please check your reference number and try again.</p>
                </div>
              )
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
