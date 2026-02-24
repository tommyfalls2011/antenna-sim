import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    const radius = Math.min(width, height) - 60;
    const centerX = width / 2;
    const centerY = height - 30;

    svg.selectAll("*").remove();

    // Semi-circle background
    const arc = d3.arc()
      .innerRadius(0)
      .outerRadius(radius / 2)
      .startAngle(-Math.PI / 2)
      .endAngle(Math.PI / 2);

    svg.append("path")
      .attr("d", arc)
      .attr("transform", `translate(${centerX}, ${centerY})`)
      .attr("fill", "hsl(240 10% 5%)")
      .attr("stroke", "hsl(240 5% 16%)")
      .attr("stroke-width", 2);

    const chartGroup = svg.append("g")
      .attr("transform", `translate(${centerX}, ${centerY})`);

    // Concentric arcs (dB scale)
    const dbLevels = [0, -3, -6, -10, -20, -30];
    dbLevels.forEach(db => {
      const r = (radius / 2) * (1 + db / 30);
      if (r > 0) {
        const levelArc = d3.arc()
          .innerRadius(r)
          .outerRadius(r)
          .startAngle(-Math.PI / 2)
          .endAngle(Math.PI / 2);

        chartGroup.append("path")
          .attr("d", levelArc)
          .attr("fill", "none")
          .attr("stroke", "hsl(240 5% 20%)")
          .attr("stroke-width", db === 0 || db === -3 ? 1 : 0.5);

        // Label on left side
        chartGroup.append("text")
          .attr("x", -r - 5)
          .attr("y", 3)
          .attr("text-anchor", "end")
          .attr("fill", "hsl(240 5% 40%)")
          .attr("font-size", "8px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`${db}`);
      }
    });

    // Radial lines every 15 degrees
    for (let angle = 0; angle <= 90; angle += 15) {
      const rad = (angle - 90) * Math.PI / 180;
      chartGroup.append("line")
        .attr("x1", 0)
        .attr("y1", 0)
        .attr("x2", Math.cos(rad) * radius / 2)
        .attr("y2", Math.sin(rad) * radius / 2)
        .attr("stroke", "hsl(240 5% 20%)")
        .attr("stroke-width", angle % 30 === 0 ? 1 : 0.5);

      // Angle labels
      const labelR = radius / 2 + 15;
      chartGroup.append("text")
        .attr("x", Math.cos(rad) * labelR)
        .attr("y", Math.sin(rad) * labelR)
        .attr("text-anchor", "middle")
        .attr("dominant-baseline", "middle")
        .attr("fill", "hsl(240 5% 50%)")
        .attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${angle}°`);
    }

    // Mirror for negative side
    for (let angle = 15; angle < 90; angle += 15) {
      const rad = (-angle - 90) * Math.PI / 180;
      chartGroup.append("line")
        .attr("x1", 0)
        .attr("y1", 0)
        .attr("x2", Math.cos(rad) * radius / 2)
        .attr("y2", Math.sin(rad) * radius / 2)
        .attr("stroke", "hsl(240 5% 20%)")
        .attr("stroke-width", 0.5);
    }

    // Ground line
    chartGroup.append("line")
      .attr("x1", -radius / 2 - 20)
      .attr("x2", radius / 2 + 20)
      .attr("y1", 0)
      .attr("y2", 0)
      .attr("stroke", "hsl(120 50% 30%)")
      .attr("stroke-width", 3);

    chartGroup.append("text")
      .attr("x", 0)
      .attr("y", 15)
      .attr("text-anchor", "middle")
      .attr("fill", "hsl(120 50% 40%)")
      .attr("font-size", "10px")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("GROUND");

    // Plot elevation pattern
    if (data.length > 0) {
      const maxGain = Math.max(...data.map(d => d.gain_total));
      const peakElevation = data.find(d => d.gain_total === maxGain)?.elevation || 0;

      // Filter to positive elevations for main lobe
      const positiveData = data.filter(d => d.elevation >= 0);

      const polarLine = d3.lineRadial()
        .angle(d => (d.elevation - 90) * Math.PI / 180)
        .radius(d => {
          const normalizedDb = d.gain_total - maxGain;
          return (radius / 2) * Math.max(0, 1 + normalizedDb / 30);
        })
        .curve(d3.curveCardinal);

      // Fill
      chartGroup.append("path")
        .datum(positiveData)
        .attr("d", polarLine)
        .attr("fill", "hsl(160 84% 39% / 0.2)")
        .attr("stroke", "none");

      // Line
      chartGroup.append("path")
        .datum(positiveData)
        .attr("d", polarLine)
        .attr("fill", "none")
        .attr("stroke", "#10b981")
        .attr("stroke-width", 2);

      // Peak elevation marker
      const peakPoint = positiveData.find(d => d.gain_total === maxGain);
      if (peakPoint) {
        const rad = (peakPoint.elevation - 90) * Math.PI / 180;
        const r = radius / 2;
        
        chartGroup.append("line")
          .attr("x1", 0)
          .attr("y1", 0)
          .attr("x2", Math.cos(rad) * r)
          .attr("y2", Math.sin(rad) * r)
          .attr("stroke", "#10b981")
          .attr("stroke-width", 1)
          .attr("stroke-dasharray", "4,4");

        chartGroup.append("circle")
          .attr("cx", Math.cos(rad) * r)
          .attr("cy", Math.sin(rad) * r)
          .attr("r", 5)
          .attr("fill", "#10b981")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);
      }

      // Take-off angle label
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 25)
        .attr("text-anchor", "middle")
        .attr("fill", "#10b981")
        .attr("font-size", "14px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off Angle: ${peakElevation.toFixed(1)}°`);

      svg.append("text")
        .attr("x", centerX)
        .attr("y", 45)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 50%)")
        .attr("font-size", "11px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Peak Gain: ${maxGain.toFixed(1)} dBi`);
    } else {
      svg.append("text")
        .attr("x", centerX)
        .attr("y", 30)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 40%)")
        .attr("font-size", "12px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text("No data");
    }

  }, [data]);

  return (
    <div className="w-full" data-testid="takeoff-angle">
      <svg ref={svgRef} className="w-full h-[400px]" />
    </div>
  );
}
