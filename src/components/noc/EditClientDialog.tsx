import { useState, useEffect } from "react";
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
import { User, MapPin, Globe, Hash, Home, Info } from "lucide-react";
import type { ClientData } from "@/types/olt";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: ClientData;
  onSave: (updated: Partial<ClientData>) => void;
}

export function EditClientDialog({ open, onOpenChange, client, onSave }: Props) {
  const [formData, setFormData] = useState<Partial<ClientData>>({});

  useEffect(() => {
    if (open) {
      setFormData({
        clientName: client.clientName,
        serviceCode: client.serviceCode,
        ppoe: client.ppoe,
        street: client.street,
        number: client.number,
        neighborhood: client.neighborhood,
        reference: client.reference,
      });
    }
  }, [open, client]);

  const handleSave = () => {
    onSave(formData);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] bg-card border-border">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Editar Informações do Cliente
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
                <User className="h-3 w-3" /> Nome
              </Label>
              <Input
                value={formData.clientName || ""}
                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                placeholder="Nome do cliente"
                className="h-9"
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
                <Hash className="h-3 w-3" /> COD
              </Label>
              <Input
                value={formData.serviceCode || ""}
                onChange={(e) => setFormData({ ...formData, serviceCode: e.target.value })}
                placeholder="70390"
                className="h-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
              <Globe className="h-3 w-3" /> PPPoE
            </Label>
            <Input
              value={formData.ppoe || ""}
              onChange={(e) => setFormData({ ...formData, ppoe: e.target.value })}
              placeholder="exemplo@isp.com.br"
              className="h-9 font-mono"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-2">
              <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
                <MapPin className="h-3 w-3" /> Rua / Avenida
              </Label>
              <Input
                value={formData.street || ""}
                onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                placeholder="Nome da rua"
                className="h-9"
              />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
                <Home className="h-3 w-3" /> Nº
              </Label>
              <Input
                value={formData.number || ""}
                onChange={(e) => setFormData({ ...formData, number: e.target.value })}
                placeholder="123"
                className="h-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
              <MapPin className="h-3 w-3" /> Bairro
            </Label>
            <Input
              value={formData.neighborhood || ""}
              onChange={(e) => setFormData({ ...formData, neighborhood: e.target.value })}
              placeholder="Centro"
              className="h-9"
            />
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider font-bold">
              <Info className="h-3 w-3" /> Referência
            </Label>
            <Input
              value={formData.reference || ""}
              onChange={(e) => setFormData({ ...formData, reference: e.target.value })}
              placeholder="Apto 201..."
              className="h-9"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave}>Salvar Alterações</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
