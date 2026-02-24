import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function TakeoffAngle({ data = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    
    // Full semicircle: BACK (left) - NVIS (top) - FWD (right)
    const margin = { top: 50, right: 20, bottom: 50, left: 20 };
    const chartWidth = width - margin.left - margin.right;
    const chartHeight = height - margin.top - margin.bottom;
    const radius = Math.min(chartWidth / 2, chartHeight) - 20;
    
    // Antenna at bottom center
    const centerX = width / 2;
    const centerY = height - margin.bottom;

    svg.selectAll("*").remove();

    // Background gradient (sky)
    const defs = svg.append("defs");
    const skyGradient = defs.append("linearGradient")
      .attr("id", "skyGradient")
      .attr("x1", "0%").attr("y1", "0%")
      .attr("x2", "0%").attr("y2", "100%");
    skyGradient.append("stop").attr("offset", "0%").attr("stop-color", "#0a1628");
    skyGradient.append("stop").attr("offset", "100%").attr("stop-color", "#1a2744");

    // Sky background
    svg.append("rect")
      .attr("x", 0)
      .attr("y", margin.top - 20)
      .attr("width", width)
      .attr("height", centerY - margin.top + 20)
      .attr("fill", "url(#skyGradient)");

    const g = svg.append("g");

    // Ground
    g.append("rect")
      .attr("x", 0)
      .attr("y", centerY)
      .attr("width", width)
      .attr("height", margin.bottom)
      .attr("fill", "#2d5016");

    g.append("line")
      .attr("x1", 0)
      .attr("x2", width)
      .attr("y1", centerY)
      .attr("y2", centerY)
      .attr("stroke", "#4a7c23")
      .attr("stroke-width", 3);

    // Angle grid arcs
    const gridAngles = [15, 30, 45, 60, 75];
    gridAngles.forEach(angle => {
      const arc = d3.arc()
        .innerRadius(radius * 0.3)
        .outerRadius(radius * 0.3)
        .startAngle(-Math.PI + (angle * Math.PI / 180))
        .endAngle(-(angle * Math.PI / 180));

      g.append("path")
        .attr("d", arc)
        .attr("transform", `translate(${centerX}, ${centerY})`)
        .attr("fill", "none")
        .attr("stroke", "rgba(100, 150, 200, 0.2)")
        .attr("stroke-width", 0.5);
    });

    // Radial guide lines with angle labels
    const guideAngles = [
      { angle: 0, label: "", side: "right" },      // FWD/Horizon
      { angle: 30, label: "30°", side: "right" },
      { angle: 45, label: "45°", side: "right" },
      { angle: 60, label: "60°", side: "right" },
      { angle: 75, label: "75°", side: "right" },
      { angle: 90, label: "", side: "top" },       // NVIS
      { angle: 75, label: "75°", side: "left" },
      { angle: 60, label: "60°", side: "left" },
      { angle: 45, label: "45°", side: "left" },
      { angle: 30, label: "30°", side: "left" },
    ];

    guideAngles.forEach(({ angle, label, side }) => {
      let angleRad;
      if (side === "right") {
        angleRad = angle * Math.PI / 180;
      } else if (side === "left") {
        angleRad = Math.PI - (angle * Math.PI / 180);
      } else {
        angleRad = Math.PI / 2;
      }
      
      const x = centerX + radius * Math.cos(angleRad);
      const y = centerY - radius * Math.sin(angleRad);

      g.append("line")
        .attr("x1", centerX)
        .attr("y1", centerY)
        .attr("x2", x)
        .attr("y2", y)
        .attr("stroke", "rgba(100, 150, 200, 0.3)")
        .attr("stroke-width", 0.5)
        .attr("stroke-dasharray", "4,4");

      if (label) {
        const labelR = radius + 15;
        g.append("text")
          .attr("x", centerX + labelR * Math.cos(angleRad))
          .attr("y", centerY - labelR * Math.sin(angleRad) + 4)
          .attr("text-anchor", "middle")
          .attr("fill", "rgba(150, 180, 210, 0.7)")
          .attr("font-size", "10px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(label);
      }
    });

    // Labels: BACK, NVIS, FWD
    g.append("text")
      .attr("x", centerX - radius - 30)
      .attr("y", centerY + 4)
      .attr("text-anchor", "end")
      .attr("fill", "#f97316")
      .attr("font-size", "12px")
      .attr("font-weight", "bold")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("BACK");

    g.append("text")
      .attr("x", centerX + radius + 30)
      .attr("y", centerY + 4)
      .attr("text-anchor", "start")
      .attr("fill", "#22c55e")
      .attr("font-size", "12px")
      .attr("font-weight", "bold")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("FWD");

    g.append("text")
      .attr("x", centerX)
      .attr("y", centerY - radius - 10)
      .attr("text-anchor", "middle")
      .attr("fill", "#60a5fa")
      .attr("font-size", "12px")
      .attr("font-weight", "bold")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("NVIS");

    // Horizon dashed line
    g.append("line")
      .attr("x1", centerX - radius)
      .attr("x2", centerX + radius)
      .attr("y1", centerY)
      .attr("y2", centerY)
      .attr("stroke", "#f97316")
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", "8,4")
      .attr("opacity", 0.7);

    // Antenna symbol
    g.append("polygon")
      .attr("points", `${centerX},${centerY - 20} ${centerX - 8},${centerY} ${centerX + 8},${centerY}`)
      .attr("fill", "#f59e0b");

    // Plot the radiation pattern
    if (data.length > 0) {
      const maxGain = Math.max(...data.map(d => d.gain_total));
      const peakPoint = data.find(d => d.gain_total === maxGain);
      const peakElevation = peakPoint?.elevation || 0;

      // Normalize gain to radius
      const gainToRadius = (gain) => {
        const dbFromMax = gain - maxGain;
        return radius * Math.max(0.02, (1 + dbFromMax / 30));
      };

      // Forward lobe (0° to 90°) - RIGHT SIDE
      const fwdPoints = data
        .filter(d => d.elevation >= 0 && d.elevation <= 90)
        .map(d => {
          const angleRad = d.elevation * Math.PI / 180;
          const r = gainToRadius(d.gain_total);
          return {
            x: centerX + r * Math.cos(angleRad),
            y: centerY - r * Math.sin(angleRad),
          };
        });

      // Back lobe (mirror on left side) - simulated back radiation
      // In reality this would come from back pattern data, but we'll mirror with attenuation
      const backPoints = data
        .filter(d => d.elevation >= 0 && d.elevation <= 90)
        .map(d => {
          const angleRad = Math.PI - (d.elevation * Math.PI / 180);
          // Back lobe is typically 10-20dB down from front
          const backGain = d.gain_total - 15;  // F/B ratio approximation
          const r = gainToRadius(backGain);
          return {
            x: centerX + r * Math.cos(angleRad),
            y: centerY - r * Math.sin(angleRad),
          };
        });

      // Combine for full pattern: back (reversed) + center + forward
      const fullPattern = [
        { x: centerX, y: centerY },  // Start at antenna
        ...backPoints.reverse(),
        ...fwdPoints,
        { x: centerX, y: centerY },  // End at antenna
      ];

      const patternLine = d3.line()
        .x(d => d.x)
        .y(d => d.y)
        .curve(d3.curveCardinal.tension(0.3));

      // Main lobe gradient
      const lobeGradient = defs.append("radialGradient")
        .attr("id", "mainLobeGradient")
        .attr("cx", "50%")
        .attr("cy", "100%")
        .attr("r", "80%");
      lobeGradient.append("stop").attr("offset", "0%").attr("stop-color", "#22c55e").attr("stop-opacity", 0.8);
      lobeGradient.append("stop").attr("offset", "100%").attr("stop-color", "#22c55e").attr("stop-opacity", 0.2);

      // Draw forward lobe (green)
      const fwdPath = [{ x: centerX, y: centerY }, ...fwdPoints, { x: centerX, y: centerY }];
      g.append("path")
        .datum(fwdPath)
        .attr("d", patternLine)
        .attr("fill", "url(#mainLobeGradient)")
        .attr("stroke", "#22c55e")
        .attr("stroke-width", 2);

      // Back lobe gradient (orange)
      const backGradient = defs.append("radialGradient")
        .attr("id", "backLobeGradient")
        .attr("cx", "50%")
        .attr("cy", "100%")
        .attr("r", "80%");
      backGradient.append("stop").attr("offset", "0%").attr("stop-color", "#f97316").attr("stop-opacity", 0.6);
      backGradient.append("stop").attr("offset", "100%").attr("stop-color", "#f97316").attr("stop-opacity", 0.1);

      // Draw back lobe (orange)
      const backPath = [{ x: centerX, y: centerY }, ...backPoints.reverse(), { x: centerX, y: centerY }];
      g.append("path")
        .datum(backPath)
        .attr("d", patternLine)
        .attr("fill", "url(#backLobeGradient)")
        .attr("stroke", "#f97316")
        .attr("stroke-width", 1.5);

      // Mark the peak take-off angle
      if (peakElevation >= 0) {
        const peakAngleRad = peakElevation * Math.PI / 180;
        const peakR = gainToRadius(peakPoint.gain_total);
        const peakX = centerX + peakR * Math.cos(peakAngleRad);
        const peakY = centerY - peakR * Math.sin(peakAngleRad);

        // Line to peak
        g.append("line")
          .attr("x1", centerX)
          .attr("y1", centerY)
          .attr("x2", peakX)
          .attr("y2", peakY)
          .attr("stroke", "#fbbf24")
          .attr("stroke-width", 2)
          .attr("stroke-dasharray", "6,3");

        // Peak marker
        g.append("circle")
          .attr("cx", peakX)
          .attr("cy", peakY)
          .attr("r", 6)
          .attr("fill", "#fbbf24")
          .attr("stroke", "#fff")
          .attr("stroke-width", 2);
      }

      // Title
      svg.append("text")
        .attr("x", width / 2)
        .attr("y", 22)
        .attr("text-anchor", "middle")
        .attr("fill", "#22c55e")
        .attr("font-size", "18px")
        .attr("font-weight", "600")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Take-off Angle: ${peakElevation.toFixed(1)}°`);

      // Subtitle with classification
      let classification = "DX";
      if (peakElevation > 60) classification = "NVIS";
      else if (peakElevation > 30) classification = "Regional";
      
      svg.append("text")
        .attr("x", width / 2)
        .attr("y", 40)
        .attr("text-anchor", "middle")
        .attr("fill", "hsl(240 5% 55%)")
        .attr("font-size", "11px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${classification} | Max Gain: ${maxGain.toFixed(1)} dB`);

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
      <svg ref={svgRef} className="w-full h-[420px]" />
    </div>
  );
}
