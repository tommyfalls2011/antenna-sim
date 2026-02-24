import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    
    // Antenna is at bottom center, lobes radiate upward
    const margin = { top: 50, right: 30, bottom: 60, left: 30 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    const radius = Math.min(chartWidth / 2, chartHeight) - 10;
    
    // Antenna position at bottom center
    const antennaX = width / 2;
    const antennaY = height - margin.bottom;

    svg.selectAll("*").remove();

    const g = svg.append("g");

    // Ground line
    g.append("line")
      .attr("x1", 0)
      .attr("x2", width)
      .attr("y1", antennaY)
      .attr("y2", antennaY)
      .attr("stroke", "#5d4037")
      .attr("stroke-width", 4);

    // Ground fill (earth below)
    g.append("rect")
      .attr("x", 0)
      .attr("y", antennaY)
      .attr("width", width)
      .attr("height", margin.bottom)
      .attr("fill", "#3e2723")
      .attr("opacity", 0.5);

    // Ground hatching
    for (let i = 0; i < width; i += 20) {
      g.append("line")
        .attr("x1", i)
        .attr("x2", i - 10)
        .attr("y1", antennaY + 2)
        .attr("y2", antennaY + 15)
        .attr("stroke", "#5d4037")
        .attr("stroke-width", 1)
        .attr("opacity", 0.4);
    }

    // Antenna symbol at center bottom
    g.append("line")
      .attr("x1", antennaX)
      .attr("x2", antennaX)
      .attr("y1", antennaY)
      .attr("y2", antennaY - 25)
      .attr("stroke", "#f59e0b")
      .attr("stroke-width", 3);
    
    g.append("circle")
      .attr("cx", antennaX)
      .attr("cy", antennaY - 25)
      .attr("r", 5)
      .attr("fill", "#f59e0b");

    // Elevation angle arc guides (from antenna going up)
    // 0° = horizon (right), 90° = straight up
    const angleGuides = [15, 30, 45, 60, 75, 90];
    
    angleGuides.forEach(angle => {
      const angleRad = angle * Math.PI / 180;
      const x = antennaX + radius * Math.cos(angleRad);
      const y = antennaY - radius * Math.sin(angleRad);
      
      // Dashed guide line
      g.append("line")
        .attr("x1", antennaX)
        .attr("y1", antennaY)
        .attr("x2", x)
        .attr("y2", y)
        .attr("stroke", "hsl(240 5% 25%)")
        .attr("stroke-width", 0.5)
        .attr("stroke-dasharray", "4,4")
        .attr("opacity", 0.6);

      // Angle label
      const labelR = radius + 18;
      g.append("text")
        .attr("x", antennaX + labelR * Math.cos(angleRad))
        .attr("y", antennaY - labelR * Math.sin(angleRad) + 4)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 50%)")
        .attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${angle}°`);
    });

    // Horizon line label (0°)
    g.append("text")
      .attr("x", antennaX + radius + 18)
      .attr("y", antennaY + 4)
      .attr("text-anchor", "start")
      .attr("fill", "hsl(240 5% 50%)")
      .attr("font-size", "10px")
      .attr("font-family", "JetBrains Mono, monospace")
      .text("0°");

    // Gain circles (dB scale)
    const dbLevels = [-20, -10, -6, -3, 0];
    dbLevels.forEach(db => {
      const r = radius * (1 + db / 25);
      if (r > 10) {
        // Quarter circle arc from horizon up
        const arc = d3.arc()
          .innerRadius(r)
          .outerRadius(r)
          .startAngle(-Math.PI / 2)  // top
          .endAngle(0);               // right
        
        g.append("path")
          .attr("d", arc)
          .attr("transform", `translate(${antennaX}, ${antennaY}) rotate(90)`)
          .attr("fill", "none")
          .attr("stroke", db === 0 ? "hsl(240 5% 30%)" : "hsl(240 5% 18%)")
          .attr("stroke-width", db === 0 ? 1 : 0.5)
          .attr("stroke-dasharray", db === 0 ? "none" : "2,4");
      }
    });

    // Plot the radiation pattern
    if (data.length > 0) {
      const maxGain = Math.max(...data.map(d => d.gain_total));
      const peakPoint = data.find(d => d.gain_total === maxGain);
      const peakElevation = peakPoint?.elevation || 0;

      // Normalize gain to radius
      const gainToRadius = (gain) => {
        const dbFromMax = gain - maxGain;
        return radius * Math.max(0.05, 1 + dbFromMax / 25);
      };

      // Build the lobe path - starts from antenna, goes up at elevation angles
      const lobePoints = data
        .filter(d => d.elevation >= 0 && d.elevation <= 90)
        .map(d => {
          const angleRad = d.elevation * Math.PI / 180;
          const r = gainToRadius(d.gain_total);
          return {
            x: antennaX + r * Math.cos(angleRad),
            y: antennaY - r * Math.sin(angleRad),
            elevation: d.elevation,
            gain: d.gain_total
          };
        });

      // Add antenna point at start to close shape
      lobePoints.unshift({ x: antennaX, y: antennaY, elevation: 0, gain: -30 });

      // Draw filled lobe
      const lobeLine = d3.line()
        .x(d => d.x)
        .y(d => d.y)
        .curve(d3.curveCardinal.tension(0.4));

      // Gradient fill for the lobe
      const gradient = svg.append("defs")
        .append("radialGradient")
        .attr("id", "lobeGradient")
        .attr("cx", "0%")
        .attr("cy", "100%")
        .attr("r", "100%");
      
      gradient.append("stop")
        .attr("offset", "0%")
        .attr("stop-color", "#10b981")
        .attr("stop-opacity", 0.6);
      
      gradient.append("stop")
        .attr("offset", "100%")
        .attr("stop-color", "#10b981")
        .attr("stop-opacity", 0.1);

      // Filled lobe area
      g.append("path")
        .datum(lobePoints)
        .attr("d", lobeLine)
        .attr("fill", "url(#lobeGradient)")
        .attr("stroke", "none");

      // Lobe outline
      g.append("path")
        .datum(lobePoints.slice(1))  // Skip antenna point for outline
        .attr("d", lobeLine)
        .attr("fill", "none")
        .attr("stroke", "#10b981")
        .attr("stroke-width", 3);

      // Mark the peak (take-off angle)
      if (peakElevation > 0) {
        const peakAngleRad = peakElevation * Math.PI / 180;
        const peakR = gainToRadius(peakPoint.gain_total);
        const peakX = antennaX + peakR * Math.cos(peakAngleRad);
        const peakY = antennaY - peakR * Math.sin(peakAngleRad);

        // Line from antenna to peak
        g.append("line")
          .attr("x1", antennaX)
          .attr("y1", antennaY)
          .attr("x2", peakX)
          .attr("y2", peakY)
          .attr("stroke", "#fbbf24")
          .attr("stroke-width", 2)
          .attr("stroke-dasharray", "8,4");

        // Peak marker
        g.append("circle")
          .attr("cx", peakX)
          .attr("cy", peakY)
          .attr("r", 8)
          .attr("fill", "#fbbf24")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);

        // Arc showing the take-off angle
        const arcPath = d3.arc()
          .innerRadius(50)
          .outerRadius(50)
          .startAngle(0)
          .endAngle(-peakElevation * Math.PI / 180);

        g.append("path")
          .attr("d", arcPath)
          .attr("transform", `translate(${antennaX}, ${antennaY})`)
          .attr("fill", "none")
          .attr("stroke", "#fbbf24")
          .attr("stroke-width", 2);

        // Angle annotation
        const annotationR = 70;
        const annotationAngle = (peakElevation / 2) * Math.PI / 180;
        g.append("text")
          .attr("x", antennaX + annotationR * Math.cos(annotationAngle))
          .attr("y", antennaY - annotationR * Math.sin(annotationAngle))
          .attr("text-anchor", "middle")
          .attr("fill", "#fbbf24")
          .attr("font-size", "14px")
          .attr("font-weight", "bold")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(`${peakElevation}°`);
      }

      // Title
      svg.append("text")
        .attr("x", width / 2)
        .attr("y", 25)
        .attr("text-anchor", "middle")
        .attr("fill", "#10b981")
        .attr("font-size", "20px")
        .attr("font-weight", "600")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off Angle: ${peakElevation.toFixed(1)}°`);

      svg.append("text")
        .attr("x", width / 2)
        .attr("y", 45)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 55%)")
        .attr("font-size", "12px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Max Gain: ${maxGain.toFixed(1)} dB at ${peakElevation}° elevation`);

    } else {
      svg.append("text")
        .attr("x", width / 2)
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
