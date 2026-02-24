import { useRef, useEffect, useMemo } from "react";
import * as d3 from "d3";

const SPEED_OF_LIGHT = 299792458;

export default function AntennaTopView({ 
  wires, 
  frequency, 
  currents = [], 
  selectedWire, 
  onSelectWire 
}) {
  const svgRef = useRef(null);
  const wavelength = useMemo(() => SPEED_OF_LIGHT / (frequency * 1e6), [frequency]);

  useEffect(() => {
    if (!svgRef.current || wires.length === 0) return;

    const svg = d3.select(svgRef.current);
    const width = svgRef.current.clientWidth;
    const height = svgRef.current.clientHeight;
    
    svg.selectAll("*").remove();

    // Calculate bounds
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    
    wires.forEach(wire => {
      minX = Math.min(minX, wire.x1, wire.x2);
      maxX = Math.max(maxX, wire.x1, wire.x2);
      minY = Math.min(minY, wire.y1, wire.y2);
      maxY = Math.max(maxY, wire.y1, wire.y2);
    });

    const padding = wavelength * 0.2;
    minX -= padding;
    maxX += padding;
    minY -= padding;
    maxY += padding;

    const xRange = maxX - minX;
    const yRange = maxY - minY;
    const scale = Math.min((width - 80) / xRange, (height - 80) / yRange);

    const xScale = d3.scaleLinear()
      .domain([minX, maxX])
      .range([40, width - 40]);

    const yScale = d3.scaleLinear()
      .domain([minY, maxY])
      .range([height - 40, 40]);

    // Background grid
    const gridGroup = svg.append("g").attr("class", "grid");
    
    // Vertical grid lines (X axis)
    const xTicks = d3.range(Math.floor(minX / wavelength) * wavelength, maxX, wavelength * 0.25);
    xTicks.forEach(x => {
      gridGroup.append("line")
        .attr("x1", xScale(x))
        .attr("x2", xScale(x))
        .attr("y1", 40)
        .attr("y2", height - 40)
        .attr("stroke", "hsl(240 5% 16% / 0.5)")
        .attr("stroke-width", x % wavelength === 0 ? 1 : 0.5);
    });

    // Horizontal grid lines (Y axis)
    const yTicks = d3.range(Math.floor(minY / wavelength) * wavelength, maxY, wavelength * 0.25);
    yTicks.forEach(y => {
      gridGroup.append("line")
        .attr("x1", 40)
        .attr("x2", width - 40)
        .attr("y1", yScale(y))
        .attr("y2", yScale(y))
        .attr("stroke", "hsl(240 5% 16% / 0.5)")
        .attr("stroke-width", y % wavelength === 0 ? 1 : 0.5);
    });

    // Boom line (X axis through center)
    svg.append("line")
      .attr("x1", xScale(minX))
      .attr("x2", xScale(maxX))
      .attr("y1", yScale(0))
      .attr("y2", yScale(0))
      .attr("stroke", "#3f3f46")
      .attr("stroke-width", 3)
      .attr("stroke-linecap", "round");

    // Wire elements
    const wiresGroup = svg.append("g").attr("class", "wires");

    wires.forEach((wire, idx) => {
      const isSelected = selectedWire === wire.id;
      const color = wire.element_type === 'reflector' ? '#f59e0b' :
                    wire.element_type === 'driven' ? '#06b6d4' : '#10b981';

      // Wire line
      const wireLine = wiresGroup.append("line")
        .attr("x1", xScale(wire.x1))
        .attr("y1", yScale(wire.y1))
        .attr("x2", xScale(wire.x2))
        .attr("y2", yScale(wire.y2))
        .attr("stroke", color)
        .attr("stroke-width", isSelected ? 6 : 4)
        .attr("stroke-linecap", "round")
        .attr("cursor", "pointer")
        .attr("class", "wire-element")
        .attr("data-testid", `antenna-wire-${idx}`)
        .on("click", () => onSelectWire && onSelectWire(wire.id));

      if (isSelected) {
        wireLine.attr("filter", `drop-shadow(0 0 6px ${color})`);
      }

      // Element endpoints
      [wire.y1, wire.y2].forEach(y => {
        wiresGroup.append("circle")
          .attr("cx", xScale(wire.x1))
          .attr("cy", yScale(y))
          .attr("r", isSelected ? 5 : 3)
          .attr("fill", color);
      });

      // Element label (per-type numbering: R1, R2, D1, DIR1, DIR2...)
      const prefix = wire.element_type === 'reflector' ? 'R' :
                     wire.element_type === 'driven' ? 'D' : 'DIR';
      const sameType = wires.filter(w => w.element_type === wire.element_type);
      const typeNum = sameType.indexOf(wire) + 1;
      wiresGroup.append("text")
        .attr("x", xScale(wire.x1))
        .attr("y", yScale(wire.y2) - 10)
        .attr("text-anchor", "middle")
        .attr("fill", color)
        .attr("font-size", "10px")
        .attr("font-family", "JetBrains Mono, monospace")
        .text(`${prefix}${typeNum}`);
    });

    // Current distribution overlay
    if (currents.length > 0) {
      const maxCurrent = Math.max(...currents.map(c => c.magnitude));
      const currentGroup = svg.append("g").attr("class", "currents");

      currents.forEach(current => {
        const normalizedMag = current.magnitude / maxCurrent;
        currentGroup.append("circle")
          .attr("cx", xScale(current.x))
          .attr("cy", yScale(current.y))
          .attr("r", normalizedMag * 8 + 2)
          .attr("fill", `rgba(6, 182, 212, ${normalizedMag * 0.6 + 0.2})`)
          .attr("stroke", "none");
      });
    }

    // Axis labels
    svg.append("text")
      .attr("x", width / 2)
      .attr("y", height - 10)
      .attr("text-anchor", "middle")
      .attr("fill", "hsl(240 5% 65%)")
      .attr("font-size", "11px")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .text("BOOM DIRECTION (X)");

    svg.append("text")
      .attr("x", 15)
      .attr("y", height / 2)
      .attr("text-anchor", "middle")
      .attr("fill", "hsl(240 5% 65%)")
      .attr("font-size", "11px")
      .attr("font-family", "Barlow Condensed, sans-serif")
      .attr("transform", `rotate(-90, 15, ${height / 2})`)
      .text("ELEMENT (Y)");

    // Scale indicator
    const scaleWidth = wavelength * scale * 0.25;
    svg.append("line")
      .attr("x1", width - 20 - scaleWidth)
      .attr("x2", width - 20)
      .attr("y1", 25)
      .attr("y2", 25)
      .attr("stroke", "hsl(240 5% 65%)")
      .attr("stroke-width", 2);

    svg.append("text")
      .attr("x", width - 20 - scaleWidth / 2)
      .attr("y", 15)
      .attr("text-anchor", "middle")
      .attr("fill", "hsl(240 5% 65%)")
      .attr("font-size", "10px")
      .attr("font-family", "JetBrains Mono, monospace")
      .text(`λ/4`);

  }, [wires, frequency, currents, selectedWire, onSelectWire, wavelength]);

  return (
    <div className="antenna-canvas w-full h-[400px] rounded-lg overflow-hidden" data-testid="antenna-top-view">
      <svg ref={svgRef} className="w-full h-full" />
    </div>
  );
}
