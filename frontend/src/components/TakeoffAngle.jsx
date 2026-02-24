import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    const radius = Math.min(width, height - 80) / 2;
    const centerX = width / 2;
    const centerY = height - 50;

    svg.selectAll("*").remove();

    // Background arc (quarter circle for 0-90 degrees)
    const chartGroup = svg.append("g")
      .attr("transform", `translate(${centerX}, ${centerY})`);

    // Draw background
    chartGroup.append("path")
      .attr("d", d3.arc()
        .innerRadius(0)
        .outerRadius(radius)
        .startAngle(-Math.PI / 2)
        .endAngle(0)
      )
      .attr("fill", "hsl(240 10% 5%)")
      .attr("stroke", "hsl(240 5% 20%)")
      .attr("stroke-width", 1);

    // Concentric arcs for dB scale (every 10 dB from 0 to -30)
    const dbLevels = [0, -10, -20, -30];
    dbLevels.forEach(db => {
      const r = radius * (1 + db / 40);  // Scale: 0dB = full radius, -40dB = 0
      if (r > 0) {
        chartGroup.append("path")
          .attr("d", d3.arc()
            .innerRadius(r)
            .outerRadius(r)
            .startAngle(-Math.PI / 2)
            .endAngle(0)
          )
          .attr("fill", "none")
          .attr("stroke", db === 0 ? "hsl(240 5% 30%)" : "hsl(240 5% 18%)")
          .attr("stroke-width", db === 0 ? 1.5 : 0.5)
          .attr("stroke-dasharray", db === 0 ? "none" : "2,2");

        // dB labels
        chartGroup.append("text")
          .attr("x", -r - 8)
          .attr("y", 4)
          .attr("text-anchor", "end")
          .attr("fill", "hsl(240 5% 45%)")
          .attr("font-size", "9px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`${db}`);
      }
    });

    // Radial lines for elevation angles
    [0, 15, 30, 45, 60, 75, 90].forEach(angle => {
      const rad = -angle * Math.PI / 180;  // Negative because we start from horizontal
      const x = Math.cos(rad) * radius;
      const y = Math.sin(rad) * radius;

      chartGroup.append("line")
        .attr("x1", 0)
        .attr("y1", 0)
        .attr("x2", x)
        .attr("y2", y)
        .attr("stroke", angle % 30 === 0 ? "hsl(240 5% 25%)" : "hsl(240 5% 18%)")
        .attr("stroke-width", angle % 30 === 0 ? 1 : 0.5);

      // Angle labels
      const labelR = radius + 18;
      chartGroup.append("text")
        .attr("x", Math.cos(rad) * labelR)
        .attr("y", Math.sin(rad) * labelR)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "middle")
        .attr("fill", "hsl(240 5% 55%)")
        .attr("font-size", "11px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${angle}°`);
    });

    // Ground line (horizontal at 0 degrees)
    chartGroup.append("line")
      .attr("x1", -30)
      .attr("x2", radius + 30)
      .attr("y1", 0)
      .attr("y2", 0)
      .attr("stroke", "hsl(30 70% 35%)")
      .attr("stroke-width", 3);

    chartGroup.append("text")
      .attr("x", radius / 2)
      .attr("y", 20)
      .attr("text-anchor", "middle")
      .attr("fill", "hsl(30 70% 45%)")
      .attr("font-size", "10px")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .attr("letter-spacing", "0.1em")
      .text("GROUND");

    // Plot elevation pattern
    if (data.length > 0) {
      // Find max gain and normalize
      const maxGain = Math.max(...data.map(d => d.gain_total));
      const peakPoint = data.find(d => d.gain_total === maxGain);
      const peakElevation = peakPoint?.elevation || 0;

      // Filter to valid elevation range (0-90)
      const validData = data.filter(d => d.elevation >= 0 && d.elevation <= 90);

      // Create polar line generator
      // Angle: elevation 0° = horizontal (0 rad), 90° = vertical (-π/2 rad)
      const polarLine = d3.lineRadial()
        .angle(d => -d.elevation * Math.PI / 180)
        .radius(d => {
          const normalizedDb = d.gain_total - maxGain;  // Relative to max
          const r = radius * Math.max(0, 1 + normalizedDb / 40);  // 40dB range
          return r;
        })
        .curve(d3.curveCardinal.tension(0.5));

      // Filled area
      chartGroup.append("path")
        .datum(validData)
        .attr("d", polarLine)
        .attr("fill", "hsl(160 84% 39% / 0.25)")
        .attr("stroke", "none");

      // Pattern line
      chartGroup.append("path")
        .datum(validData)
        .attr("d", polarLine)
        .attr("fill", "none")
        .attr("stroke", "#10b981")
        .attr("stroke-width", 2.5);

      // Mark the peak (take-off angle)
      if (peakPoint && peakPoint.elevation > 0) {
        const peakRad = -peakPoint.elevation * Math.PI / 180;
        const peakR = radius;  // Max gain = full radius

        // Dashed line to peak
        chartGroup.append("line")
          .attr("x1", 0)
          .attr("y1", 0)
          .attr("x2", Math.cos(peakRad) * peakR)
          .attr("y2", Math.sin(peakRad) * peakR)
          .attr("stroke", "#10b981")
          .attr("stroke-width", 1.5)
          .attr("stroke-dasharray", "6,4");

        // Peak marker
        chartGroup.append("circle")
          .attr("cx", Math.cos(peakRad) * peakR)
          .attr("cy", Math.sin(peakRad) * peakR)
          .attr("r", 7)
          .attr("fill", "#10b981")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);
      }

      // Info labels at top
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 28)
        .attr("text-anchor", "middle")
        .attr("fill", "#10b981")
        .attr("font-size", "18px")
        .attr("font-weight", "600")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off Angle: ${peakElevation.toFixed(1)}°`);

      svg.append("text")
        .attr("x", centerX)
        .attr("y", 50)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 55%)")
        .attr("font-size", "12px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Peak Gain: ${maxGain.toFixed(1)} dB`);

    } else {
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 40)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 40%)")
        .attr("font-size", "14px")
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
