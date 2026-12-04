import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PenLine, Keyboard } from "lucide-react";
import SignatureCanvas from "@/components/SignatureCanvas";

interface SignatureFieldProps {
  signature: string;
  onSignatureChange: (v: string) => void;
  mode: "typed" | "drawn";
  onModeChange: (m: "typed" | "drawn") => void;
}

const SignatureField = ({ signature, onSignatureChange, mode, onModeChange }: SignatureFieldProps) => {
  const handleTabChange = (val: string) => {
    onModeChange(val as "typed" | "drawn");
    onSignatureChange("");
  };

  return (
    <div className="space-y-3">
      <Label>Parent/Guardian Signature *</Label>
      <Tabs value={mode} onValueChange={handleTabChange}>
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="typed" className="gap-2 text-sm">
            <Keyboard className="w-4 h-4" /> Type Signature
          </TabsTrigger>
          <TabsTrigger value="drawn" className="gap-2 text-sm">
            <PenLine className="w-4 h-4" /> Draw Signature
          </TabsTrigger>
        </TabsList>
        <TabsContent value="typed" className="mt-3">
          <Input
            placeholder="Type your full name as signature"
            value={mode === "typed" ? signature : ""}
            onChange={e => onSignatureChange(e.target.value)}
          />
        </TabsContent>
        <TabsContent value="drawn" className="mt-3">
          <SignatureCanvas
            signature={mode === "drawn" ? signature : ""}
            onSignatureChange={onSignatureChange}
          />
        </TabsContent>
      </Tabs>
      <p className="text-xs text-muted-foreground">
        Signed on: <strong>{new Date().toLocaleString("en-ZA", { dateStyle: "long", timeStyle: "short" })}</strong>
      </p>
    </div>
  );
};

export default SignatureField;
