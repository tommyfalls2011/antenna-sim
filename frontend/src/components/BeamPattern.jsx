import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function BeamPattern({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    const size = Math.min(width, height);
    const radius = (size - 60) / 2;
    const centerX = width / 2;
    const centerY = height / 2;

    svg.selectAll("*").remove();

    // Background
    svg.append("circle")
      .attr("cx", centerX)
      .attr("cy", centerY)
      .attr("r", radius)
      .attr("fill", "hsl(240 10% 5%)")
      .attr("stroke", "hsl(240 5% 16%)")
      .attr("stroke-width", 2);

    const chartGroup = svg.append("g")
      .attr("transform", `translate(${centerX}, ${centerY})`);

    // Concentric circles (dB scale)
    const dbLevels = [0, -3, -6, -10, -20, -30];
    dbLevels.forEach(db => {
      const r = radius * (1 + db / 30);
      if (r > 0) {
        chartGroup.append("circle")
          .attr("r", r)
          .attr("fill", "none")
          .attr("stroke", "hsl(240 5% 20%)")
          .attr("stroke-width", db === 0 || db === -3 ? 1 : 0.5);

        // Label
        chartGroup.append("text")
          .attr("x", 5)
          .attr("y", -r - 2)
          .attr("fill", "hsl(240 5% 40%)")
          .attr("font-size", "8px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`${db} dB`);
      }
    });

    // Radial lines every 30 degrees
    for (let angle = 0; angle < 360; angle += 30) {
      const rad = (angle - 90) * Math.PI / 180;
      chartGroup.append("line")
        .attr("x1", 0)
        .attr("y1", 0)
        .attr("x2", Math.cos(rad) * radius)
        .attr("y2", Math.sin(rad) * radius)
        .attr("stroke", "hsl(240 5% 20%)")
        .attr("stroke-width", angle % 90 === 0 ? 1 : 0.5);

      // Angle labels
      const labelR = radius + 15;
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

    // Direction indicator
    chartGroup.append("text")
      .attr("x", 0)
      .attr("y", -radius - 25)
      .attr("text-anchor", "middle")
      .attr("fill", "hsl(240 5% 65%)")
      .attr("font-size", "11px")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("FRONT");

    // Plot beam pattern
    if (data.length > 0) {
      const maxGain = Math.max(...data.map(d => d.gain_total));
      
      const polarLine = d3.lineRadial()
        .angle(d => (d.azimuth - 90) * Math.PI / 180)
        .radius(d => {
          const normalizedDb = d.gain_total - maxGain;
          return radius * Math.max(0, 1 + normalizedDb / 30);
        })
        .curve(d3.curveCardinalClosed);

      // Fill
      chartGroup.append("path")
        .datum(data)
        .attr("d", polarLine)
        .attr("fill", "hsl(187 94% 43% / 0.2)")
        .attr("stroke", "none");

      // Line
      chartGroup.append("path")
        .datum(data)
        .attr("d", polarLine)
        .attr("fill", "none")
        .attr("stroke", "#06b6d4")
        .attr("stroke-width", 2);

      // Max gain marker
      const maxPoint = data.find(d => d.gain_total === maxGain);
      if (maxPoint) {
        const rad = (maxPoint.azimuth - 90) * Math.PI / 180;
        const r = radius;
        
        chartGroup.append("circle")
          .attr("cx", Math.cos(rad) * r)
          .attr("cy", Math.sin(rad) * r)
          .attr("r", 5)
          .attr("fill", "#06b6d4")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);
      }

      // Front/Back gain labels
      const frontGain = data.find(d => d.azimuth === 0)?.gain_total || 0;
      const backGain = data.find(d => d.azimuth === 180)?.gain_total || 0;
      
      chartGroup.append("text")
        .attr("x", 0)
        .attr("y", radius + 35)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 50%)")
        .attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`F: ${frontGain.toFixed(1)} dBi | B: ${backGain.toFixed(1)} dBi`);
    } else {
      chartGroup.append("text")
        .attr("x", 0)
        .attr("y", 0)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 40%)")
        .attr("font-size", "12px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text("No data");
    }

  }, [data]);

  return (
    <div className="beam-pattern-container" data-testid="beam-pattern">
      <svg ref={svgRef} className="w-full h-[400px]" />
    </div>
  );
}
