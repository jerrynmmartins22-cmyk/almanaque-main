import { createFileRoute } from "@tanstack/react-router";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, AlertTriangle, Activity, Zap, Radio } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/design-system")({
  component: DesignSystem,
});

function DesignSystem() {
  return (
    <div className="min-h-screen bg-background p-10 space-y-10">
      <div className="max-w-[1200px] mx-auto space-y-10">
        <header>
          <h1 className="text-4xl font-bold neon-text mb-2">Design System & Regression Test</h1>
          <p className="text-muted-foreground">
            Verificando cores funcionais e opacidade dos cards no tema Midnight Blue Cyber.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold border-l-4 border-primary pl-3">
            Status Colors (Functional)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <ColorCard
              label="Online / OK"
              variable="--status-online"
              tone="online"
              icon={<ShieldCheck className="w-5 h-5" />}
            />
            <ColorCard
              label="Warning / Atenção"
              variable="--status-warning"
              tone="warning"
              icon={<AlertTriangle className="w-5 h-5" />}
            />
            <ColorCard
              label="Critical / Erro"
              variable="--status-critical"
              tone="critical"
              icon={<Activity className="w-5 h-5" />}
            />
            <ColorCard
              label="Offline / Muted"
              variable="--status-offline"
              tone="offline"
              icon={<Zap className="w-5 h-5" />}
            />
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold border-l-4 border-cyan-500 pl-3">
            Card Opacity Test
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--primary)_0%,_transparent_100%)] opacity-10 -z-10 blur-3xl" />

            <Card className="p-6">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-lg">Standard Card (Glass)</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <p className="text-sm text-muted-foreground mb-4">
                  Este card deve ser opaco o suficiente para ler este texto claramente.
                </p>
                <div className="flex gap-2">
                  <Badge
                    variant="outline"
                    className="bg-cyan-500/20 text-cyan-400 border-cyan-500/50"
                  >
                    CYBER BADGE
                  </Badge>
                  <Badge
                    variant="outline"
                    className="bg-rose-500/20 text-rose-400 border-rose-500/50"
                  >
                    CRITICAL BADGE
                  </Badge>
                </div>
              </CardContent>
            </Card>

            <Card className="p-6 bg-black/60">
              <CardHeader className="p-0 mb-4">
                <CardTitle className="text-lg">Deep Card (Opaque)</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <p className="text-sm text-muted-foreground">
                  Card com fundo mais escuro (bg-black/60) para contraste extra.
                </p>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold border-l-4 border-amber-500 pl-3">
            Signal Indicators
          </h2>
          <div className="glass-card p-6">
            <div className="space-y-3">
              <SignalRow label="Excelente (-21.5 dBm)" rx={-21.5} />
              <SignalRow label="Boa (-24.8 dBm)" rx={-24.8} />
              <SignalRow label="Atenção (-26.2 dBm)" rx={-26.2} />
              <SignalRow label="Crítico (-28.5 dBm)" rx={-28.5} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function ColorCard({
  label,
  variable,
  icon,
}: {
  label: string;
  variable: string;
  icon: React.ReactNode;
  tone: string;
}) {
  return (
    <div className="glass-card p-6 flex flex-col items-center gap-4 text-center">
      <div
        className={cn(
          "p-4 rounded-full",
          `bg-[oklch(var(${variable})/.15)] text-[oklch(var(${variable}))]`,
        )}
      >
        {icon}
      </div>
      <div>
        <div className="text-sm font-bold uppercase tracking-wider">{label}</div>
        <div className="text-[10px] font-mono opacity-50">{variable}</div>
      </div>
      <div className={cn("w-full h-2 rounded-full", `bg-[oklch(var(${variable}))]`)} />
    </div>
  );
}

function SignalRow({ label, rx }: { label: string; rx: number }) {
  const getStatus = (v: number) => {
    if (v >= -22)
      return { label: "Excelente", bg: "bg-cyan-500/20 text-cyan-400 border-cyan-500/50" };
    if (v >= -25) return { label: "Boa", bg: "bg-blue-500/20 text-blue-400 border-blue-500/50" };
    if (v >= -27)
      return { label: "Atenção", bg: "bg-amber-500/20 text-amber-400 border-amber-500/50" };
    return { label: "Crítico", bg: "bg-rose-500/20 text-rose-400 border-rose-500/50" };
  };
  const status = getStatus(rx);
  return (
    <div className="flex items-center justify-between p-2 hover:bg-white/5 rounded transition-colors">
      <span className="text-xs font-mono">{label}</span>
      <div className="flex items-center gap-4">
        <Badge variant="outline" className={cn("text-[10px] uppercase font-mono", status.bg)}>
          {status.label}
        </Badge>
        <span
          className={cn(
            "font-mono text-xs w-16 text-right",
            rx < -27 ? "text-rose-500 font-bold" : "text-cyan-400",
          )}
        >
          <Radio className="inline w-3 h-3 mr-1" /> {rx}
        </span>
      </div>
    </div>
  );
}
