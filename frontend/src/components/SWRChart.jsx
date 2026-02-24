import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, 
  ResponsiveContainer, ReferenceLine, Legend 
} from "recharts";

const C_LIGHT = 299792458;

function computeMatchedSWR(dataPoint, gamma) {
  if (!gamma || !dataPoint) return null;
  const f = dataPoint.frequency * 1e6;
  const k = (2 * Math.PI * f) / C_LIGHT;
  const omega = 2 * Math.PI * f;
  const n = gamma.step_up_ratio;
  const Zg = gamma.z_gamma_ohms;
  const Lg = gamma.rod_length_m;
  const CpF = gamma.capacitor_pF;

  const Ra = dataPoint.impedance_real;
  const Xa = dataPoint.impedance_imag;

  // Transformed impedance
  const Rt = n * n * Ra;
  const Xt = n * n * Xa;

  // Stub reactance at this frequency
  const Xstub = Zg * Math.tan(k * Lg);

  // Capacitor reactance at this frequency
  const Xcap = CpF > 0 ? -1e12 / (omega * CpF) : 0;

  const Zreal = Rt;
  const Zimag = Xt + Xstub + Xcap;

  // SWR from matched impedance
  const dR = Zreal - 50;
  const gammaRe = (dR * (Zreal + 50) + Zimag * Zimag) / ((Zreal + 50) * (Zreal + 50) + Zimag * Zimag);
  const gammaIm = (Zimag * 100) / ((Zreal + 50) * (Zreal + 50) + Zimag * Zimag);
  const gammaMag = Math.sqrt(gammaRe * gammaRe + gammaIm * gammaIm);
  
  if (gammaMag >= 0.999) return 99.9;
  return Math.min((1 + gammaMag) / (1 - gammaMag), 99.9);
}

export default function SWRChart({ data = [], gammaResult = null }) {
  if (data.length === 0) {
    return (
      <div className="h-[350px] flex items-center justify-center text-muted-foreground font-mono text-sm" data-testid="swr-chart-empty">
        Run calculation to see SWR data
      </div>
    );
  }

  const chartData = data.map(d => {
    const entry = {
      frequency: d.frequency,
      swr: Math.min(d.swr, 10),
      resistance: d.impedance_real,
      reactance: d.impedance_imag,
    };
    if (gammaResult) {
      entry.swr_matched = Math.min(computeMatchedSWR(d, gammaResult) || d.swr, 10);
    }
    return entry;
  });

  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-card border border-border p-3 rounded-md shadow-lg">
          <p className="text-xs font-mono text-muted-foreground mb-2">
            {label?.toFixed(3)} MHz
          </p>
          {payload.map((entry, index) => (
            <p key={index} className="text-xs font-mono" style={{ color: entry.color }}>
              {entry.name}: {entry.value?.toFixed(2)}{entry.name.includes('SWR') ? ':1' : ' Ω'}
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4" data-testid="swr-chart">
      {/* SWR Chart */}
      <div className="h-[180px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(240 5% 16%)" />
            <XAxis 
              dataKey="frequency" 
              stroke="hsl(240 5% 50%)"
              fontSize={10}
              fontFamily="JetBrains Mono"
              tickFormatter={(v) => v.toFixed(3)}
            />
            <YAxis 
              stroke="hsl(240 5% 50%)"
              fontSize={10}
              fontFamily="JetBrains Mono"
              domain={[1, 'auto']}
              tickFormatter={(v) => `${v}:1`}
            />
            <Tooltip content={<CustomTooltip />} />
            <ReferenceLine y={1.5} stroke="hsl(160 84% 39%)" strokeDasharray="4 4" />
            <ReferenceLine y={2} stroke="hsl(38 92% 50%)" strokeDasharray="4 4" />
            <ReferenceLine y={3} stroke="hsl(0 84% 60%)" strokeDasharray="4 4" />
            <Line 
              type="monotone" 
              dataKey="swr" 
              name="SWR"
              stroke="hsl(0 84% 60%)" 
              strokeWidth={2}
              dot={data.length <= 1}
              activeDot={{ r: 6, fill: 'hsl(0 84% 60%)' }}
            />
            {gammaResult && (
              <Line 
                type="monotone" 
                dataKey="swr_matched" 
                name="SWR (Gamma)"
                stroke="hsl(160 84% 39%)" 
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
                activeDot={{ r: 5, fill: 'hsl(160 84% 39%)' }}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Impedance Chart */}
      <div className="h-[180px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(240 5% 16%)" />
            <XAxis 
              dataKey="frequency" 
              stroke="hsl(240 5% 50%)"
              fontSize={10}
              fontFamily="JetBrains Mono"
              tickFormatter={(v) => v.toFixed(3)}
              label={{ 
                value: 'Frequency (MHz)', 
                position: 'bottom', 
                offset: -5,
                fill: 'hsl(240 5% 50%)',
                fontSize: 10,
                fontFamily: 'Barlow Condensed'
              }}
            />
            <YAxis 
              stroke="hsl(240 5% 50%)"
              fontSize={10}
              fontFamily="JetBrains Mono"
              label={{ 
                value: 'Impedance (Ω)', 
                angle: -90, 
                position: 'insideLeft',
                fill: 'hsl(240 5% 50%)',
                fontSize: 10,
                fontFamily: 'Barlow Condensed'
              }}
            />
            <Tooltip content={<CustomTooltip />} />
            <Legend 
              wrapperStyle={{ 
                fontFamily: 'JetBrains Mono', 
                fontSize: 10 
              }}
            />
            <ReferenceLine y={50} stroke="hsl(240 5% 30%)" strokeDasharray="4 4" />
            <ReferenceLine y={0} stroke="hsl(240 5% 30%)" strokeDasharray="2 2" />
            <Line 
              type="monotone" 
              dataKey="resistance" 
              name="R"
              stroke="hsl(38 92% 50%)" 
              strokeWidth={2}
              dot={data.length <= 1}
              activeDot={{ r: 6, fill: 'hsl(38 92% 50%)' }}
            />
            <Line 
              type="monotone" 
              dataKey="reactance" 
              name="jX"
              stroke="hsl(160 84% 39%)" 
              strokeWidth={2}
              dot={data.length <= 1}
              activeDot={{ r: 6, fill: 'hsl(160 84% 39%)' }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
