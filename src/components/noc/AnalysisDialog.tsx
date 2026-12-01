import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreate: (data: { name: string; oltName: string; slot: number; pon: number }) => void;
}

export function AnalysisDialog({ open, onOpenChange, onCreate }: Props) {
  const [name, setName] = useState("");
  const [oltName, setOltName] = useState("");
  const [slot, setSlot] = useState("1");
  const [pon, setPon] = useState("1");

  const submit = () => {
    if (!name.trim() || !oltName.trim()) return;
    onCreate({
      name: name.trim(),
      oltName: oltName.trim(),
      slot: parseInt(slot, 10) || 1,
      pon: parseInt(pon, 10) || 1,
    });
    setName("");
    setOltName("");
    setSlot("1");
    setPon("1");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova análise</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nome</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="SESI S1/P1 - Santa Edwiges"
            />
          </div>
          <div className="space-y-1.5">
            <Label>OLT</Label>
            <Input
              value={oltName}
              onChange={(e) => setOltName(e.target.value)}
              placeholder="PIRAUBA"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Slot</Label>
              <Input type="number" value={slot} onChange={(e) => setSlot(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>PON</Label>
              <Input type="number" value={pon} onChange={(e) => setPon(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={submit}>Criar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
