import { useState, useEffect, useRef } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, X, Loader2 } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { renderAsync } from "docx-preview";

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

interface Props {
  open: boolean;
  onClose: () => void;
  referenceNumber: string;
  docxPath: string | null;
}

const RegistrationPreview = ({ open, onClose, referenceNumber, docxPath }: Props) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function load() {
      if (!docxPath) {
        setError("No form file is available for this registration.");
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const { data, error } = await supabase.storage
          .from("documents")
          .download(docxPath);
        if (error || !data) throw new Error(error?.message || "Could not download the form.");

        if (!cancelled && containerRef.current) {
          // Clear any previous render
          containerRef.current.innerHTML = "";
          await renderAsync(data as unknown as ArrayBuffer, containerRef.current, undefined, {
            className: "docx",
            inWrapper: true,
            ignoreWidth: true,
            ignoreHeight: true,
            ignoreLastRenderedPageBreak: false,
          });
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || "Could not render the form preview.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, [open, docxPath]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0 gap-0 print-override">
        <DialogHeader className="px-6 pt-5 pb-3 border-b print-hidden">
          <DialogTitle className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-primary" />
            Registration Form — {referenceNumber}
          </DialogTitle>
          <DialogDescription>
            This is the actual generated form. Use Print to produce a hard copy.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto bg-slate-100 px-6 py-6 print-bg-none" id="reg-print-area">
          {loading && (
            <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              <span>Loading form preview…</span>
            </div>
          )}
          {error && (
            <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" onClick={onClose} className="gap-2">
                <X className="w-4 h-4" /> Close
              </Button>
            </div>
          )}
          <div
            ref={containerRef}
            className="mx-auto bg-white shadow border border-slate-300 p-6 min-h-[50vh] max-w-[820px] print-doc"
          />
        </div>

        <DialogFooter className="px-6 py-3 border-t print-hidden">
          <Button variant="outline" onClick={onClose} className="gap-2"><X className="w-4 h-4" /> Close</Button>
          <Button onClick={() => window.print()} disabled={!!error || loading} className="gap-2">
            <Printer className="w-4 h-4" /> Print
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default RegistrationPreview;
