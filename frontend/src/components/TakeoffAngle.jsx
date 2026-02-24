import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    
    // Layout: Center at bottom, 0° pointing right (horizon), 90° pointing up (zenith)
    const margin = { top: 60, right: 50, bottom: 50, left: 50 };
    const chartHeight = height - margin.top - margin.bottom;
    const radius = Math.min((width - margin.left - margin.right) / 2, chartHeight) - 10;
    const centerX = width / 2;
    const centerY = height - margin.bottom;

    svg.selectAll("*").remove();

    const g = svg.append("g");

    // Draw ground (brown line at bottom)
    g.append("line")
      .attr("x1", centerX - radius - 40)
      .attr("x2", centerX + radius + 40)
      .attr("y1", centerY)
      .attr("y2", centerY)
      .attr("stroke", "#8B4513")
      .attr("stroke-width", 4);

    // Ground hatching
    for (let i = -radius - 30; i < radius + 30; i += 12) {
      g.append("line")
        .attr("x1", centerX + i)
        .attr("x2", centerX + i - 8)
        .attr("y1", centerY + 2)
        .attr("y2", centerY + 12)
        .attr("stroke", "#8B4513")
        .attr("stroke-width", 1.5)
        .attr("opacity", 0.5);
    }

    g.append("text")
      .attr("x", centerX)
      .attr("y", centerY + 30)
      .attr("text-anchor", "middle")
      .attr("fill", "#8B4513")
      .attr("font-size", "11px")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .attr("letter-spacing", "0.15em")
      .text("GROUND");

    // dB level arcs
    const dbLevels = [0, -3, -6, -10, -20];
    dbLevels.forEach(db => {
      const r = radius * (1 + db / 25);
      if (r > 5) {
        g.append("path")
          .attr("d", d3.arc()
            .innerRadius(r)
            .outerRadius(r)
            .startAngle(-Math.PI / 2)  // Start at top (90° elevation)
            .endAngle(0)               // End at right (0° elevation/horizon)
          )
          .attr("transform", `translate(${centerX}, ${centerY})`)
          .attr("fill", "none")
          .attr("stroke", db === 0 ? "hsl(240 5% 35%)" : "hsl(240 5% 20%)")
          .attr("stroke-width", db === 0 ? 1.5 : 0.5)
          .attr("stroke-dasharray", db === 0 ? "none" : "3,3");

        // dB label on left side
        g.append("text")
          .attr("x", centerX - r - 8)
          .attr("y", centerY + 4)
          .attr("text-anchor", "end")
          .attr("fill", "hsl(240 5% 50%)")
          .attr("font-size", "9px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`${db}dB`);
      }
    });

    // Elevation angle grid lines: 0° (horizon/right), 90° (zenith/up)
    [0, 15, 30, 45, 60, 75, 90].forEach(elev => {
      // In this coordinate system:
      // - 0° elevation = pointing right = angle 0 from positive X axis
      // - 90° elevation = pointing up = angle 90° from positive X axis
      const angleFromX = elev * Math.PI / 180;  // Convert elevation to radians
      const x = centerX + radius * Math.cos(angleFromX);
      const y = centerY - radius * Math.sin(angleFromX);
      
      // Radial line
      g.append("line")
        .attr("x1", centerX)
        .attr("y1", centerY)
        .attr("x2", x)
        .attr("y2", y)
        .attr("stroke", elev % 30 === 0 ? "hsl(240 5% 30%)" : "hsl(240 5% 20%)")
        .attr("stroke-width", elev % 30 === 0 ? 1 : 0.5);

      // Angle label
      const labelR = radius + 22;
      const labelX = centerX + labelR * Math.cos(angleFromX);
      const labelY = centerY - labelR * Math.sin(angleFromX);
      
      g.append("text")
        .attr("x", labelX)
        .attr("y", labelY + (elev === 90 ? -5 : 4))
        .attr("text-anchor", elev === 90 ? "middle" : (elev === 0 ? "start" : "middle"))
        .attr("fill", "hsl(240 5% 60%)")
        .attr("font-size", "11px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${elev}°`);
    });

    // Plot elevation pattern
    if (data.length > 0) {
      const maxGain = Math.max(...data.map(d => d.gain_total));
      const peakPoint = data.find(d => d.gain_total === maxGain);
      const peakElevation = peakPoint?.elevation || 0;

      const normalizeGain = (gain) => {
        const dbFromMax = gain - maxGain;
        return Math.max(0, 1 + dbFromMax / 25);
      };

      // Build path data - elevation 0° = right, 90° = up
      const pathData = data
        .filter(d => d.elevation >= 0 && d.elevation <= 90)
        .map(d => {
          const angleFromX = d.elevation * Math.PI / 180;
          const r = radius * normalizeGain(d.gain_total);
          return {
            x: centerX + r * Math.cos(angleFromX),
            y: centerY - r * Math.sin(angleFromX),
            elevation: d.elevation,
            gain: d.gain_total
          };
        });

      // Add center point at start and end to close the shape
      pathData.unshift({ x: centerX, y: centerY });
      pathData.push({ x: centerX, y: centerY });

      // Filled area
      const lineGen = d3.line().x(d => d.x).y(d => d.y).curve(d3.curveCardinal.tension(0.3));
      
      g.append("path")
        .datum(pathData)
        .attr("d", lineGen)
        .attr("fill", "rgba(16, 185, 129, 0.3)")
        .attr("stroke", "none");

      // Pattern outline (skip center points)
      const outlineData = pathData.slice(1, -1);
      g.append("path")
        .datum(outlineData)
        .attr("d", d3.line().x(d => d.x).y(d => d.y).curve(d3.curveCardinal.tension(0.3)))
        .attr("fill", "none")
        .attr("stroke", "#10b981")
        .attr("stroke-width", 2.5);

      // Mark peak take-off angle
      if (peakPoint && peakElevation > 0) {
        const peakAngle = peakElevation * Math.PI / 180;
        const peakR = radius * normalizeGain(peakPoint.gain_total);
        const peakX = centerX + peakR * Math.cos(peakAngle);
        const peakY = centerY - peakR * Math.sin(peakAngle);

        // Dashed line to peak
        g.append("line")
          .attr("x1", centerX)
          .attr("y1", centerY)
          .attr("x2", peakX)
          .attr("y2", peakY)
          .attr("stroke", "#10b981")
          .attr("stroke-width", 2)
          .attr("stroke-dasharray", "6,4");

        // Peak marker
        g.append("circle")
          .attr("cx", peakX)
          .attr("cy", peakY)
          .attr("r", 8)
          .attr("fill", "#10b981")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);

        // Peak label
        const labelAngle = peakElevation * Math.PI / 180;
        const labelR = radius + 50;
        g.append("text")
          .attr("x", centerX + labelR * Math.cos(labelAngle))
          .attr("y", centerY - labelR * Math.sin(labelAngle))
          .attr("text-anchor", "middle")
          .attr("fill", "#10b981")
          .attr("font-size", "13px")
          .attr("font-weight", "bold")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`← ${peakElevation}°`);
      }

      // Title
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 28)
        .attr("text-anchor", "middle")
        .attr("fill", "#10b981")
        .attr("font-size", "22px")
        .attr("font-weight", "600")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off Angle: ${peakElevation.toFixed(1)}°`);

      svg.append("text")
        .attr("x", centerX)
        .attr("y", 50)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 55%)")
        .attr("font-size", "13px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Peak Gain: ${maxGain.toFixed(1)} dB`);

    } else {
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 40)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 45%)")
        .attr("font-size", "14px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text("Run calculation to see elevation pattern");
    }

  }, [data]);

  return (
    <div className="w-full" data-testid="takeoff-angle">
      <svg ref={svgRef} className="w-full h-[450px]" />
    </div>
  );
}
