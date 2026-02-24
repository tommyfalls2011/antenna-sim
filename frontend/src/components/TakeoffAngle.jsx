import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    
    const margin = { top: 50, right: 20, bottom: 50, left: 20 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    const radius = Math.min(chartWidth / 2, chartHeight) - 20;
    
    const centerX = width / 2;
    const centerY = height - margin.bottom;

    svg.selectAll("*").remove();

    const defs = svg.append("defs");
    const skyGradient = defs.append("linearGradient")
      .attr("id", "skyGradient")
      .attr("x1", "0%").attr("y1", "0%")
      .attr("x2", "0%").attr("y2", "100%");
    skyGradient.append("stop").attr("offset", "0%").attr("stop-color", "#0a1628");
    skyGradient.append("stop").attr("offset", "100%").attr("stop-color", "#1a2744");

    svg.append("rect")
      .attr("x", 0).attr("y", margin.top - 20)
      .attr("width", width)
      .attr("height", centerY - margin.top + 20)
      .attr("fill", "url(#skyGradient)");

    const g = svg.append("g");

    // Ground
    g.append("rect")
      .attr("x", 0).attr("y", centerY)
      .attr("width", width).attr("height", margin.bottom)
      .attr("fill", "#2d5016");
    g.append("line")
      .attr("x1", 0).attr("x2", width)
      .attr("y1", centerY).attr("y2", centerY)
      .attr("stroke", "#4a7c23").attr("stroke-width", 3);

    // Dashed radial guide lines with angle labels
    const guideAngles = [
      { angle: 0, label: "", side: "right" },
      { angle: 15, label: "15", side: "right" },
      { angle: 30, label: "30", side: "right" },
      { angle: 45, label: "45", side: "right" },
      { angle: 60, label: "60", side: "right" },
      { angle: 75, label: "75", side: "right" },
      { angle: 90, label: "", side: "top" },
      { angle: 75, label: "75", side: "left" },
      { angle: 60, label: "60", side: "left" },
      { angle: 45, label: "45", side: "left" },
      { angle: 30, label: "30", side: "left" },
      { angle: 15, label: "15", side: "left" },
    ];

    guideAngles.forEach(({ angle, label, side }) => {
      let angleRad;
      if (side === "right") angleRad = angle * Math.PI / 180;
      else if (side === "left") angleRad = Math.PI - (angle * Math.PI / 180);
      else angleRad = Math.PI / 2;

      const x = centerX + radius * Math.cos(angleRad);
      const y = centerY - radius * Math.sin(angleRad);

      g.append("line")
        .attr("x1", centerX).attr("y1", centerY)
        .attr("x2", x).attr("y2", y)
        .attr("stroke", "rgba(100, 150, 200, 0.25)")
        .attr("stroke-width", 0.5)
        .attr("stroke-dasharray", "4,4");

      if (label) {
        const labelR = radius + 14;
        g.append("text")
          .attr("x", centerX + labelR * Math.cos(angleRad))
          .attr("y", centerY - labelR * Math.sin(angleRad) + 4)
          .attr("text-anchor", "middle")
          .attr("fill", "rgba(150, 180, 210, 0.6)")
          .attr("font-size", "9px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(label + "\u00B0");
      }
    });

    // Concentric arcs for dB scale
    [0.25, 0.5, 0.75].forEach(frac => {
      const arc = d3.arc()
        .innerRadius(radius * frac).outerRadius(radius * frac)
        .startAngle(-Math.PI).endAngle(0);
      g.append("path")
        .attr("d", arc)
        .attr("transform", `translate(${centerX}, ${centerY})`)
        .attr("fill", "none")
        .attr("stroke", "rgba(100, 150, 200, 0.12)")
        .attr("stroke-width", 0.5);
    });

    // Labels: BACK, NVIS, FWD
    g.append("text")
      .attr("x", centerX - radius - 30).attr("y", centerY + 4)
      .attr("text-anchor", "end")
      .attr("fill", "#f97316").attr("font-size", "12px").attr("font-weight", "bold")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("BACK");

    g.append("text")
      .attr("x", centerX + radius + 30).attr("y", centerY + 4)
      .attr("text-anchor", "start")
      .attr("fill", "#22c55e").attr("font-size", "12px").attr("font-weight", "bold")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("FWD");

    g.append("text")
      .attr("x", centerX).attr("y", centerY - radius - 10)
      .attr("text-anchor", "middle")
      .attr("fill", "#60a5fa").attr("font-size", "12px").attr("font-weight", "bold")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("NVIS");

    // Horizon line
    g.append("line")
      .attr("x1", centerX - radius).attr("x2", centerX + radius)
      .attr("y1", centerY).attr("y2", centerY)
      .attr("stroke", "#f97316").attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "8,4").attr("opacity", 0.7);

    // Antenna symbol
    g.append("polygon")
      .attr("points", `${centerX},${centerY - 20} ${centerX - 8},${centerY} ${centerX + 8},${centerY}`)
      .attr("fill", "#f59e0b");

    // Plot the radiation pattern using actual data
    if (data.length > 0) {
      // Separate FWD (azimuth=0) and BACK (azimuth=180) data
      const fwdData = data.filter(d => d.azimuth === 0 || d.azimuth === undefined);
      const backData = data.filter(d => d.azimuth === 180);

      const allGains = data.map(d => d.gain_total);
      const maxGain = Math.max(...allGains);
      const minGain = Math.min(...allGains);
      const gainRange = Math.max(maxGain - minGain, 1);

      const peakFwd = fwdData.length > 0 ? fwdData.reduce((a, b) => a.gain_total > b.gain_total ? a : b) : null;
      const peakElevation = peakFwd?.elevation || 0;

      const gainToRadius = (gain) => {
        const dbFromMax = gain - maxGain;
        return radius * Math.max(0.02, (1 + dbFromMax / 30));
      };

      // Forward lobe (right side): elevation 0-90 mapped to angle 0 to pi/2
      const fwdPoints = fwdData
        .filter(d => d.elevation >= 0 && d.elevation <= 90)
        .sort((a, b) => a.elevation - b.elevation)
        .map(d => {
          const angleRad = d.elevation * Math.PI / 180;
          const r = gainToRadius(d.gain_total);
          return { x: centerX + r * Math.cos(angleRad), y: centerY - r * Math.sin(angleRad) };
        });

      // Back lobe (left side): actual computed back radiation data
      let backPoints;
      if (backData.length > 0) {
        backPoints = backData
          .filter(d => d.elevation >= 0 && d.elevation <= 90)
          .sort((a, b) => a.elevation - b.elevation)
          .map(d => {
            const angleRad = Math.PI - (d.elevation * Math.PI / 180);
            const r = gainToRadius(d.gain_total);
            return { x: centerX + r * Math.cos(angleRad), y: centerY - r * Math.sin(angleRad) };
          });
      } else {
        // Fallback: no back data available, use attenuated mirror
        backPoints = fwdData
          .filter(d => d.elevation >= 0 && d.elevation <= 90)
          .sort((a, b) => a.elevation - b.elevation)
          .map(d => {
            const angleRad = Math.PI - (d.elevation * Math.PI / 180);
            const r = gainToRadius(d.gain_total - 15);
            return { x: centerX + r * Math.cos(angleRad), y: centerY - r * Math.sin(angleRad) };
          });
      }

      const patternLine = d3.line()
        .x(d => d.x).y(d => d.y)
        .curve(d3.curveCardinal.tension(0.3));

      // Forward lobe gradient (green)
      const fwdGrad = defs.append("radialGradient")
        .attr("id", "fwdLobeGrad")
        .attr("cx", "50%").attr("cy", "100%").attr("r", "80%");
      fwdGrad.append("stop").attr("offset", "0%").attr("stop-color", "#22c55e").attr("stop-opacity", 0.8);
      fwdGrad.append("stop").attr("offset", "100%").attr("stop-color", "#22c55e").attr("stop-opacity", 0.15);

      // Draw forward lobe
      const fwdPath = [{ x: centerX, y: centerY }, ...fwdPoints, { x: centerX, y: centerY }];
      g.append("path")
        .datum(fwdPath).attr("d", patternLine)
        .attr("fill", "url(#fwdLobeGrad)")
        .attr("stroke", "#22c55e").attr("stroke-width", 2);

      // Back lobe gradient (orange)
      const backGrad = defs.append("radialGradient")
        .attr("id", "backLobeGrad")
        .attr("cx", "50%").attr("cy", "100%").attr("r", "80%");
      backGrad.append("stop").attr("offset", "0%").attr("stop-color", "#f97316").attr("stop-opacity", 0.6);
      backGrad.append("stop").attr("offset", "100%").attr("stop-color", "#f97316").attr("stop-opacity", 0.1);

      // Draw back lobe
      const backPath = [{ x: centerX, y: centerY }, ...backPoints.reverse(), { x: centerX, y: centerY }];
      g.append("path")
        .datum(backPath).attr("d", patternLine)
        .attr("fill", "url(#backLobeGrad)")
        .attr("stroke", "#f97316").attr("stroke-width", 1.5);

      // Peak take-off angle marker
      if (peakElevation >= 0 && peakFwd) {
        const peakAngleRad = peakElevation * Math.PI / 180;
        const peakR = gainToRadius(peakFwd.gain_total);
        const peakX = centerX + peakR * Math.cos(peakAngleRad);
        const peakY = centerY - peakR * Math.sin(peakAngleRad);

        g.append("line")
          .attr("x1", centerX).attr("y1", centerY)
          .attr("x2", peakX).attr("y2", peakY)
          .attr("stroke", "#fbbf24").attr("stroke-width", 2)
          .attr("stroke-dasharray", "6,3");

        g.append("circle")
          .attr("cx", peakX).attr("cy", peakY).attr("r", 6)
          .attr("fill", "#fbbf24").attr("stroke", "#fff").attr("stroke-width", 2);
      }

      // F/B ratio from actual data
      const peakBack = backData.length > 0 ? backData.reduce((a, b) => a.gain_total > b.gain_total ? a : b) : null;
      const fbRatio = peakFwd && peakBack ? (peakFwd.gain_total - peakBack.gain_total).toFixed(1) : "N/A";

      // Classification
      let classification = "DX";
      let classColor = "#22c55e";
      if (peakElevation > 60) { classification = "NVIS"; classColor = "#60a5fa"; }
      else if (peakElevation > 30) { classification = "Regional"; classColor = "#f59e0b"; }
      else if (peakElevation > 15) { classification = "Medium DX"; classColor = "#06b6d4"; }
      else if (peakElevation <= 5) { classification = "Elite DX"; classColor = "#a855f7"; }

      // Title
      svg.append("text")
        .attr("x", width / 2).attr("y", 22)
        .attr("text-anchor", "middle")
        .attr("fill", classColor).attr("font-size", "16px").attr("font-weight", "600")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off: ${peakElevation.toFixed(1)}\u00B0  \u2022  ${classification}`);

      // Legend
      const legendY = 40;
      svg.append("circle").attr("cx", width / 2 - 90).attr("cy", legendY).attr("r", 4).attr("fill", "#22c55e");
      svg.append("text")
        .attr("x", width / 2 - 82).attr("y", legendY + 4)
        .attr("fill", "hsl(240 5% 55%)").attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`FWD: ${peakFwd ? peakFwd.gain_total.toFixed(1) : "?"} dBi`);

      svg.append("circle").attr("cx", width / 2 + 20).attr("cy", legendY).attr("r", 4).attr("fill", "#f97316");
      svg.append("text")
        .attr("x", width / 2 + 28).attr("y", legendY + 4)
        .attr("fill", "hsl(240 5% 55%)").attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`F/B: ${fbRatio} dB`);

    } else {
      svg.append("text")
        .attr("x", width / 2).attr("y", 35)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 45%)").attr("font-size", "14px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text("Run calculation to see elevation pattern");
    }

  }, [data]);

  return (
    <div className="w-full" data-testid="takeoff-angle">
      <svg ref={svgRef} className="w-full h-[420px]" />
    </div>
  );
}
