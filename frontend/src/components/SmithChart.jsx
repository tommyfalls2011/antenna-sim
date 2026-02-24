import { useRef, useEffect } from "react";
import * as d3 from "d3";

export default function SmithChart({ point, sweepData = [] }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    const size = Math.min(width, height);
    const radius = (size - 40) / 2;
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

    // Smith chart circles and arcs
    const chartGroup = svg.append("g")
      .attr("transform", `translate(${centerX}, ${centerY})`);

    // Constant resistance circles (R = 0, 0.2, 0.5, 1, 2, 5)
    const rValues = [0, 0.2, 0.5, 1, 2, 5];
    rValues.forEach(r => {
      const circleRadius = radius / (1 + r);
      const circleX = radius - circleRadius;
      
      chartGroup.append("circle")
        .attr("cx", circleX)
        .attr("cy", 0)
        .attr("r", circleRadius)
        .attr("fill", "none")
        .attr("stroke", "hsl(240 5% 25%)")
        .attr("stroke-width", r === 1 ? 1.5 : 0.5);

      // Label
      if (r > 0) {
        chartGroup.append("text")
          .attr("x", circleX + circleRadius + 3)
          .attr("y", 3)
          .attr("fill", "hsl(240 5% 50%)")
          .attr("font-size", "8px")
          .attr("font-family", "JetBrains Mono, monospace")
          .text(r);
      }
    });

    // Constant reactance arcs (X = ±0.2, ±0.5, ±1, ±2, ±5)
    const xValues = [0.2, 0.5, 1, 2, 5];
    xValues.forEach(x => {
      const arcRadius = radius / x;
      
      // Positive reactance (top half)
      const arcPath = d3.arc()
        .innerRadius(0)
        .outerRadius(arcRadius)
        .startAngle(-Math.PI / 2)
        .endAngle(Math.PI / 2);

      // Draw reactance arcs using parametric approach
      const numPoints = 50;
      const positiveArc = [];
      const negativeArc = [];
      
      for (let i = 0; i <= numPoints; i++) {
        const theta = (i / numPoints) * Math.PI;
        const arcX = radius + arcRadius * Math.cos(theta);
        const arcY = -arcRadius + arcRadius * Math.sin(theta);
        
        // Check if point is within unit circle
        const dist = Math.sqrt(arcX * arcX + arcY * arcY);
        if (dist <= radius) {
          positiveArc.push([arcX, arcY]);
        }
      }
      
      for (let i = 0; i <= numPoints; i++) {
        const theta = (i / numPoints) * Math.PI;
        const arcX = radius + arcRadius * Math.cos(theta);
        const arcY = arcRadius - arcRadius * Math.sin(theta);
        
        const dist = Math.sqrt(arcX * arcX + arcY * arcY);
        if (dist <= radius) {
          negativeArc.push([arcX, arcY]);
        }
      }

      if (positiveArc.length > 1) {
        const line = d3.line().x(d => d[0]).y(d => d[1]);
        chartGroup.append("path")
          .attr("d", line(positiveArc))
          .attr("fill", "none")
          .attr("stroke", "hsl(240 5% 25%)")
          .attr("stroke-width", 0.5);
      }

      if (negativeArc.length > 1) {
        const line = d3.line().x(d => d[0]).y(d => d[1]);
        chartGroup.append("path")
          .attr("d", line(negativeArc))
          .attr("fill", "none")
          .attr("stroke", "hsl(240 5% 25%)")
          .attr("stroke-width", 0.5);
      }
    });

    // Center horizontal line (X = 0)
    chartGroup.append("line")
      .attr("x1", -radius)
      .attr("x2", radius)
      .attr("y1", 0)
      .attr("y2", 0)
      .attr("stroke", "hsl(240 5% 30%)")
      .attr("stroke-width", 1);

    // SWR circles (1.5:1, 2:1, 3:1)
    const swrValues = [1.5, 2, 3];
    swrValues.forEach(swr => {
      const gamma = (swr - 1) / (swr + 1);
      chartGroup.append("circle")
        .attr("cx", 0)
        .attr("cy", 0)
        .attr("r", gamma * radius)
        .attr("fill", "none")
        .attr("stroke", "hsl(0 84% 60% / 0.3)")
        .attr("stroke-width", 1)
        .attr("stroke-dasharray", "4,4");
    });

    // Plot sweep data points if available
    if (sweepData.length > 1) {
      const lineData = sweepData
        .filter(p => p && p.gamma_real !== undefined)
        .map(p => [p.gamma_real * radius, -p.gamma_imag * radius]);

      if (lineData.length > 1) {
        const line = d3.line().x(d => d[0]).y(d => d[1]).curve(d3.curveCardinal);
        chartGroup.append("path")
          .attr("d", line(lineData))
          .attr("fill", "none")
          .attr("stroke", "#f59e0b")
          .attr("stroke-width", 2)
          .attr("stroke-opacity", 0.8);
      }
    }

    // Plot current point
    if (point && point.gamma_real !== undefined) {
      const px = point.gamma_real * radius;
      const py = -point.gamma_imag * radius;

      // Glow effect
      chartGroup.append("circle")
        .attr("cx", px)
        .attr("cy", py)
        .attr("r", 12)
        .attr("fill", "hsl(187 94% 43% / 0.3)")
        .attr("stroke", "none");

      // Main point
      chartGroup.append("circle")
        .attr("cx", px)
        .attr("cy", py)
        .attr("r", 6)
        .attr("fill", "#06b6d4")
        .attr("stroke", "#fff")
        .attr("stroke-width", 2);

      // Point label
      chartGroup.append("text")
        .attr("x", px + 12)
        .attr("y", py - 5)
        .attr("fill", "#06b6d4")
        .attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`Z: ${point.real?.toFixed(2) || 0}+j${point.imag?.toFixed(2) || 0}`);
    }

    // Labels
    svg.append("text")
      .attr("x", centerX + radius - 5)
      .attr("y", centerY + 15)
      .attr("fill", "hsl(240 5% 50%)")
      .attr("font-size", "10px")
      .attr("font-family", "JetBrains Mono, monospace")
      .attr("text-anchor", "end")
      .text("∞");

    svg.append("text")
      .attr("x", centerX - radius + 5)
      .attr("y", centerY + 15)
      .attr("fill", "hsl(240 5% 50%)")
      .attr("font-size", "10px")
      .attr("font-family", "JetBrains Mono, monospace")
      .text("0");

  }, [point, sweepData]);

  return (
    <div className="smith-chart-container" data-testid="smith-chart">
      <svg ref={svgRef} className="w-full h-[400px]" />
      {point && (
        <div className="flex justify-center gap-6 mt-4 text-xs font-mono">
          <div className="text-muted-foreground">
            Γ: <span className="text-foreground">{point.gamma_mag?.toFixed(3) || 0}</span>
            <span className="text-muted-foreground"> ∠ </span>
            <span className="text-foreground">{point.gamma_angle?.toFixed(1) || 0}°</span>
          </div>
          <div className="text-muted-foreground">
            Z<sub>norm</sub>: <span className="text-foreground">{point.real?.toFixed(3) || 0}</span>
            <span className="text-foreground"> + j{point.imag?.toFixed(3) || 0}</span>
          </div>
        </div>
      )}
    </div>
  );
}
