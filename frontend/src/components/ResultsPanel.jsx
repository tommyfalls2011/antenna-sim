import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { 
  Activity, Gauge, Radio, TrendingUp, ArrowUp, Zap
} from "lucide-react";

export default function ResultsPanel({ results }) {
  if (!results) return null;

  const getSWRStatus = (swr) => {
    if (swr <= 1.5) return { label: "Excellent", color: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30" };
    if (swr <= 2) return { label: "Good", color: "bg-cyan-500/20 text-cyan-400 border-cyan-500/30" };
    if (swr <= 3) return { label: "Acceptable", color: "bg-amber-500/20 text-amber-400 border-amber-500/30" };
    return { label: "Poor", color: "bg-red-500/20 text-red-400 border-red-500/30" };
  };

  const swrStatus = getSWRStatus(results.swr);

  return (
    <Card className="border-border/40 bg-gradient-to-r from-card to-background" data-testid="results-panel">
      <CardContent className="p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
          {/* Frequency */}
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground uppercase tracking-wider">
              <Radio className="w-3 h-3" />
              Frequency
            </div>
            <div className="text-xl font-mono font-bold text-foreground">
              {results.frequency.toFixed(3)}
              <span className="text-sm text-muted-foreground ml-1">MHz</span>
            </div>
          </div>

          {/* SWR */}
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground uppercase tracking-wider">
              <Gauge className="w-3 h-3" />
              SWR
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-mono font-bold text-foreground">
                {results.swr.toFixed(2)}:1
              </span>
              <Badge variant="outline" className={`text-[10px] ${swrStatus.color}`}>
                {swrStatus.label}
              </Badge>
            </div>
          </div>

          {/* Impedance */}
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground uppercase tracking-wider">
              <Zap className="w-3 h-3" />
              Impedance
            </div>
            <div className="text-xl font-mono font-bold text-foreground">
              {results.impedance_real.toFixed(1)}
              <span className="text-amber-400">
                {results.impedance_imag >= 0 ? '+' : ''}{results.impedance_imag.toFixed(1)}j
              </span>
              <span className="text-sm text-muted-foreground ml-1">Ω</span>
            </div>
          </div>

          {/* Gain */}
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground uppercase tracking-wider">
              <TrendingUp className="w-3 h-3" />
              Gain
            </div>
            <div className="text-xl font-mono font-bold text-foreground">
              {results.gain.toFixed(1)}
              <span className="text-sm text-muted-foreground ml-1">dBi</span>
            </div>
            <div className="text-xs font-mono text-muted-foreground">
              ({results.gain_dbd.toFixed(1)} dBd)
            </div>
          </div>

          {/* F/B Ratio */}
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground uppercase tracking-wider">
              <Activity className="w-3 h-3" />
              F/B Ratio
            </div>
            <div className="text-xl font-mono font-bold text-foreground">
              {results.fb_ratio.toFixed(1)}
              <span className="text-sm text-muted-foreground ml-1">dB</span>
            </div>
          </div>

          {/* Elevation */}
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground uppercase tracking-wider">
              <ArrowUp className="w-3 h-3" />
              Take-off
            </div>
            <div className="text-xl font-mono font-bold text-foreground">
              {results.elevation_angle.toFixed(1)}°
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
