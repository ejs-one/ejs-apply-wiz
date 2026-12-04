import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { MessageSquare, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { SMS_TYPE_LABELS } from "@/lib/smsTemplates";
import { invokeSendSms } from "@/lib/sendSms";
import { SCHOOL } from "@/lib/school.config";

const AdminSmsTest = () => {
  const [phone, setPhone] = useState("");
  const [useCustomMessage, setUseCustomMessage] = useState(false);
  const [smsType, setSmsType] = useState<string>("submission");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSend = async () => {
    if (!phone.trim()) {
      toast.error("Enter a phone number.");
      return;
    }
    if (!useCustomMessage && !smsType) {
      toast.error("Choose a template type.");
      return;
    }
    if (useCustomMessage && !message.trim()) {
      toast.error("Enter a message.");
      return;
    }
    setSending(true);
    setResult(null);
    try {
      const data = await invokeSendSms({
        action: "test",
        to: phone.trim(),
        ...(useCustomMessage ? { message: message.trim() } : { smsType }),
      });
      setResult({ ok: true, text: `SMS sent successfully${data?.messageId ? ` (message ID: ${data.messageId})` : ""}.` });
      toast.success("Test SMS sent.");
    } catch (e: any) {
      setResult({ ok: false, text: e.message || "Test SMS failed." });
      toast.error("Test SMS failed.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-bold mb-1">SMS Test</h2>
        <p className="text-sm text-muted-foreground">
          Send a test message to a phone number to verify the SMS service is working.
        </p>
      </div>

      <div className="bg-card border border-border rounded-lg p-5 space-y-4">
        <div className="space-y-1.5">
          <label className="text-sm font-medium" htmlFor="sms-test-phone">
            Phone number
          </label>
          <Input
            id="sms-test-phone"
            placeholder="e.g. 072 123 4567"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-2">
          <Checkbox
            id="sms-test-custom"
            checked={useCustomMessage}
            onCheckedChange={(v) => setUseCustomMessage(v === true)}
          />
          <label htmlFor="sms-test-custom" className="text-sm cursor-pointer">
            Send a custom message instead of a template
          </label>
        </div>

        {useCustomMessage ? (
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="sms-test-message">
              Message
            </label>
            <Textarea
              id="sms-test-message"
              placeholder="Type your test message…"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
            />
            <p className="text-xs text-muted-foreground">
              SMSWorx charges per message segment; long messages may be split or fail.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor="sms-test-type">
              Template type
            </label>
            <Select value={smsType} onValueChange={setSmsType}>
              <SelectTrigger id="sms-test-type">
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
            <p className="text-xs text-muted-foreground">
              Placeholders are replaced with sample values (e.g. &quot;Test Learner&quot;, reference &quot;{SCHOOL.referencePrefix}TEST&quot;).
            </p>
          </div>
        )}

        <Button onClick={handleSend} disabled={sending} className="gap-2">
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <MessageSquare className="w-4 h-4" />}
          {sending ? "Sending…" : "Send Test SMS"}
        </Button>

        {result && (
          <div
            className={`flex items-start gap-2 text-sm rounded p-3 ${
              result.ok
                ? "text-emerald-700 bg-emerald-50 border border-emerald-200"
                : "text-red-700 bg-red-50 border border-red-200"
            }`}
          >
            {result.ok ? <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" /> : <XCircle className="w-4 h-4 shrink-0 mt-0.5" />}
            <span className="break-all">{result.text}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminSmsTest;
