import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    
    // Semi-circle layout: 0° at right (horizon), 90° at top (zenith)
    const margin = { top: 60, right: 40, bottom: 40, left: 40 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    const radius = Math.min(chartWidth / 2, chartHeight) - 20;
    const centerX = width / 2;
    const centerY = height - margin.bottom - 10;

    svg.selectAll("*").remove();

    const g = svg.append("g");

    // Draw ground (brown/earth colored line)
    g.append("line")
      .attr("x1", centerX - radius - 30)
      .attr("x2", centerX + radius + 30)
      .attr("y1", centerY)
      .attr("y2", centerY)
      .attr("stroke", "#8B4513")
      .attr("stroke-width", 4);

    // Ground hatching pattern to indicate earth
    for (let i = -radius - 20; i < radius + 20; i += 15) {
      g.append("line")
        .attr("x1", centerX + i)
        .attr("x2", centerX + i - 10)
        .attr("y1", centerY)
        .attr("y2", centerY + 12)
        .attr("stroke", "#8B4513")
        .attr("stroke-width", 1.5)
        .attr("opacity", 0.6);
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

    // Draw elevation angle grid lines and arcs
    const dbLevels = [0, -3, -6, -10, -20];
    
    dbLevels.forEach((db, i) => {
      const r = radius * (1 + db / 25);
      if (r > 5) {
        // Arc for this dB level
        const arc = d3.arc()
          .innerRadius(r)
          .outerRadius(r)
          .startAngle(-Math.PI / 2)
          .endAngle(Math.PI / 2);
        
        g.append("path")
          .attr("d", arc)
          .attr("transform", `translate(${centerX}, ${centerY})`)
          .attr("fill", "none")
          .attr("stroke", db === 0 ? "hsl(240 5% 35%)" : "hsl(240 5% 20%)")
          .attr("stroke-width", db === 0 ? 1.5 : 0.5)
          .attr("stroke-dasharray", db === 0 ? "none" : "3,3");

        // dB label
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

    // Elevation angle lines: 0°, 15°, 30°, 45°, 60°, 75°, 90°
    [0, 15, 30, 45, 60, 75, 90].forEach(angle => {
      // Convert elevation angle to polar coordinates
      // 0° = horizon (pointing right), 90° = zenith (pointing up)
      const angleRad = (90 - angle) * Math.PI / 180;
      const x = centerX + radius * Math.cos(angleRad);
      const y = centerY - radius * Math.sin(angleRad);
      
      // Radial line
      g.append("line")
        .attr("x1", centerX)
        .attr("y1", centerY)
        .attr("x2", x)
        .attr("y2", y)
        .attr("stroke", angle % 30 === 0 ? "hsl(240 5% 30%)" : "hsl(240 5% 20%)")
        .attr("stroke-width", angle % 30 === 0 ? 1 : 0.5);

      // Angle label
      const labelR = radius + 20;
      const labelX = centerX + labelR * Math.cos(angleRad);
      const labelY = centerY - labelR * Math.sin(angleRad);
      
      g.append("text")
        .attr("x", labelX)
        .attr("y", labelY + 4)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 60%)")
        .attr("font-size", "11px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${angle}°`);
    });

    // Plot elevation pattern
    if (data.length > 0) {
      const maxGain = Math.max(...data.map(d => d.gain_total));
      const minGain = Math.min(...data.map(d => d.gain_total));
      const peakPoint = data.find(d => d.gain_total === maxGain);
      const peakElevation = peakPoint?.elevation || 0;

      // Normalize gains to 0-1 range for radius
      const normalizeGain = (gain) => {
        const dbFromMax = gain - maxGain;
        return Math.max(0, 1 + dbFromMax / 25); // 25dB range
      };

      // Create path data points
      // 0° elevation = horizon (pointing right), 90° = zenith (pointing up)
      const pathData = data
        .filter(d => d.elevation >= 0 && d.elevation <= 90)
        .map(d => {
          const angleRad = (90 - d.elevation) * Math.PI / 180;
          const r = radius * normalizeGain(d.gain_total);
          return {
            x: centerX + r * Math.cos(angleRad),
            y: centerY - r * Math.sin(angleRad),
            elevation: d.elevation,
            gain: d.gain_total
          };
        });

      // Add origin point to close the shape
      pathData.unshift({ x: centerX, y: centerY, elevation: 0, gain: minGain });
      pathData.push({ x: centerX, y: centerY, elevation: 90, gain: minGain });

      // Draw filled pattern
      const lineGenerator = d3.line()
        .x(d => d.x)
        .y(d => d.y)
        .curve(d3.curveCardinal.tension(0.3));

      // Fill area
      g.append("path")
        .datum(pathData)
        .attr("d", lineGenerator)
        .attr("fill", "rgba(16, 185, 129, 0.25)")
        .attr("stroke", "none");

      // Outline
      const outlineData = pathData.slice(1, -1); // Remove origin points for outline
      g.append("path")
        .datum(outlineData)
        .attr("d", d3.line().x(d => d.x).y(d => d.y).curve(d3.curveCardinal.tension(0.3)))
        .attr("fill", "none")
        .attr("stroke", "#10b981")
        .attr("stroke-width", 2.5);

      // Mark peak take-off angle
      if (peakPoint && peakElevation > 0) {
        const peakAngleRad = (90 - peakElevation) * Math.PI / 180;
        const peakR = radius * normalizeGain(peakPoint.gain_total);
        const peakX = centerX + peakR * Math.cos(peakAngleRad);
        const peakY = centerY - peakR * Math.sin(peakAngleRad);

        // Dashed line from center to peak
        g.append("line")
          .attr("x1", centerX)
          .attr("y1", centerY)
          .attr("x2", peakX)
          .attr("y2", peakY)
          .attr("stroke", "#10b981")
          .attr("stroke-width", 1.5)
          .attr("stroke-dasharray", "6,4");

        // Peak marker
        g.append("circle")
          .attr("cx", peakX)
          .attr("cy", peakY)
          .attr("r", 7)
          .attr("fill", "#10b981")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);

        // Arrow annotation pointing to take-off angle
        const arrowAngleRad = (90 - peakElevation) * Math.PI / 180;
        const arrowR = radius + 45;
        const arrowX = centerX + arrowR * Math.cos(arrowAngleRad);
        const arrowY = centerY - arrowR * Math.sin(arrowAngleRad);
        
        g.append("text")
          .attr("x", arrowX)
          .attr("y", arrowY)
          .attr("text-anchor", "middle")
          .attr("fill", "#10b981")
          .attr("font-size", "12px")
          .attr("font-weight", "bold")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`↑ ${peakElevation}°`);
      }

      // Title with stats
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 25)
        .attr("text-anchor", "middle")
        .attr("fill", "#10b981")
        .attr("font-size", "20px")
        .attr("font-weight", "600")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off Angle: ${peakElevation.toFixed(1)}°`);

      svg.append("text")
        .attr("x", centerX)
        .attr("y", 48)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 55%)")
        .attr("font-size", "13px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Peak Gain: ${maxGain.toFixed(1)} dB`);

    } else {
      // No data message
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 35)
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
