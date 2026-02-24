import { useState, useCallback, useEffect } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import axios from "axios";
import { 
  Radio, Save, FolderOpen, Download, Play, Settings2, 
  Plus, Trash2, GripVertical, Antenna, Waves, Target, Ruler, Zap, ChevronUp, ChevronDown
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import AntennaTopView from "@/components/AntennaTopView";
import SmithChart from "@/components/SmithChart";
import SWRChart from "@/components/SWRChart";
import BeamPattern from "@/components/BeamPattern";
import TakeoffAngle from "@/components/TakeoffAngle";
import ResultsPanel from "@/components/ResultsPanel";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const DEFAULT_DESIGN = {
  name: "New Antenna",
  description: "",
  antenna_type: "yagi",
  frequency: 144.0,
  wires: [],
  sources: [],
  loads: [],
  height: 10.0,
  ground_type: "perfect",
  ground_conductivity: 5.0,
  ground_permittivity: 13.0,
};

const MIN_FREQ = 25;
const MAX_FREQ = 450;
const INCH_TO_METER = 0.0254;
const METER_TO_INCH = 39.3701;

export default function Dashboard() {
  const [design, setDesign] = useState(DEFAULT_DESIGN);
  const [results, setResults] = useState(null);
  const [sweepResults, setSweepResults] = useState([]);
  const [isCalculating, setIsCalculating] = useState(false);
  const [selectedWire, setSelectedWire] = useState(null);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [sweepStartInput, setSweepStartInput] = useState("140");
  const [sweepEndInput, setSweepEndInput] = useState("148");
  const [useInches, setUseInches] = useState(false);
  const [useJustInches, setUseJustInches] = useState(false);
  const [freqInput, setFreqInput] = useState("144.000");
  const [heightInput, setHeightInput] = useState("10.0");
  const [gammaEnabled, setGammaEnabled] = useState(false);
  const [gammaResult, setGammaResult] = useState(null);

  // Unit conversion helpers
  const toDisplayUnit = useCallback((meters) => {
    if (useInches) {
      const totalInches = meters * METER_TO_INCH;
      if (useJustInches) {
        return totalInches.toFixed(3);
      }
      const feet = Math.floor(totalInches / 12);
      const inches = (totalInches % 12).toFixed(3);
      return `${feet}' ${inches}"`;
    }
    return meters.toFixed(3);
  }, [useInches, useJustInches]);

  const fromDisplayUnit = useCallback((value) => {
    if (useInches) {
      if (useJustInches) {
        const num = parseFloat(value.replace(/["']/g, '')) || 0;
        return num * INCH_TO_METER;
      }
      // Parse ft-in format like "32' 9.701"" or just inches "393.701"
      const ftInMatch = value.match(/(\d+)'\s*(\d+\.?\d*)"/);
      if (ftInMatch) {
        const feet = parseFloat(ftInMatch[1]) || 0;
        const inches = parseFloat(ftInMatch[2]) || 0;
        return (feet * 12 + inches) * INCH_TO_METER;
      }
      // Try just number (assume inches)
      const num = parseFloat(value.replace(/['"]/g, '')) || 0;
      return num * INCH_TO_METER;
    }
    return parseFloat(value) || 0;
  }, [useInches, useJustInches]);

  // For element dimensions - ft-in or inches when in imperial mode
  const toElementDisplay = useCallback((meters) => {
    if (useInches) {
      const totalInches = meters * METER_TO_INCH;
      if (useJustInches) {
        const sign = totalInches < 0 ? '-' : '';
        return `${sign}${Math.abs(totalInches).toFixed(3)}"`;
      }
      const feet = Math.floor(Math.abs(totalInches) / 12);
      const inches = (Math.abs(totalInches) % 12).toFixed(3);
      const sign = totalInches < 0 ? '-' : '';
      return feet > 0 ? `${sign}${feet}' ${inches}"` : `${sign}${inches}"`;
    }
    return meters.toFixed(3);
  }, [useInches, useJustInches]);

  const fromElementDisplay = useCallback((value) => {
    if (useInches) {
      if (useJustInches) {
        const num = parseFloat(value.replace(/["']/g, '')) || 0;
        return num * INCH_TO_METER;
      }
      // Parse ft-in format like "17' 2.5"" or just "206.5"" or "206.5"
      const ftInMatch = value.match(/(-?\d+)'\s*(\d+\.?\d*)[""]?/);
      if (ftInMatch) {
        const feet = parseFloat(ftInMatch[1]) || 0;
        const inches = parseFloat(ftInMatch[2]) || 0;
        const sign = feet < 0 ? -1 : 1;
        return (Math.abs(feet) * 12 + inches) * sign * INCH_TO_METER;
      }
      // Try just inches "206.5" or "206.5""
      const num = parseFloat(value.replace(/["']/g, '')) || 0;
      return num * INCH_TO_METER;
    }
    return parseFloat(value) || 0;
  }, [useInches, useJustInches]);

  const elementUnitLabel = useInches ? (useJustInches ? "in" : "ft-in") : "m";
  const heightUnitLabel = useInches ? (useJustInches ? "in" : "ft-in") : "m";
  const radiusUnitLabel = useInches ? "in" : "mm";

  // Scale elements to new frequency
  const scaleElementsToFreq = useCallback(() => {
    if (design.wires.length === 0) {
      toast.error("No elements to scale");
      return;
    }
    
    // Calculate wavelength ratio
    const newWavelength = 299792458 / (design.frequency * 1e6);
    
    // Find the original wavelength based on current driven element length
    // Driven element is typically ~0.47λ
    const drivenWire = design.wires.find(w => w.element_type === "driven") || design.wires[0];
    const currentDrivenLength = Math.abs(drivenWire.y2 - drivenWire.y1);
    const estimatedOldWavelength = currentDrivenLength / 0.47;
    
    const scaleFactor = newWavelength / estimatedOldWavelength;
    
    // Scale all wire dimensions
    const scaledWires = design.wires.map(wire => ({
      ...wire,
      x1: wire.x1 * scaleFactor,
      x2: wire.x2 * scaleFactor,
      y1: wire.y1 * scaleFactor,
      y2: wire.y2 * scaleFactor,
      z1: wire.z1 * scaleFactor,
      z2: wire.z2 * scaleFactor,
      radius: wire.radius * scaleFactor,
    }));
    
    setDesign(prev => ({ ...prev, wires: scaledWires }));
    toast.success(`Elements scaled to ${design.frequency} MHz (λ = ${newWavelength.toFixed(2)}m)`);
  }, [design.frequency, design.wires]);

  // Load preset on antenna type change
  const loadPreset = useCallback(async (type, freq, elements = 3) => {
    // Clamp frequency to valid range
    const clampedFreq = Math.min(Math.max(freq, MIN_FREQ), MAX_FREQ);
    try {
      const response = await axios.get(`${API}/presets/${type}`, {
        params: { frequency: clampedFreq, elements }
      });
      setDesign(prev => ({
        ...prev,
        antenna_type: type,
        frequency: clampedFreq,
        wires: response.data.wires,
        sources: response.data.sources,
      }));
      setFreqInput(clampedFreq.toFixed(3));
      toast.success(`Loaded ${type} preset`);
    } catch (error) {
      toast.error("Failed to load preset");
      console.error(error);
    }
  }, []);

  // Handle frequency change with validation
  const handleFrequencyChange = useCallback((value) => {
    setFreqInput(value);
  }, []);

  const applyFrequency = useCallback(() => {
    let freq = parseFloat(freqInput);
    if (isNaN(freq)) freq = 144;
    freq = Math.min(Math.max(freq, MIN_FREQ), MAX_FREQ);
    // Keep 3 decimal places (xx.xxx format)
    setFreqInput(freq.toFixed(3));
    setDesign(prev => ({ ...prev, frequency: freq }));
    
    // Update sweep range based on frequency
    const bw = freq * 0.03; // 3% bandwidth
    setSweepStartInput(Math.max(MIN_FREQ, freq - bw).toFixed(3));
    setSweepEndInput(Math.min(MAX_FREQ, freq + bw).toFixed(3));
  }, [freqInput]);

  // Handle height change
  const handleHeightChange = useCallback((value) => {
    setHeightInput(value);
  }, []);

  const applyHeight = useCallback(() => {
    const height = fromDisplayUnit(heightInput);
    setDesign(prev => ({ ...prev, height }));
  }, [heightInput, fromDisplayUnit]);

  // Compute gamma match after getting results
  const computeGammaMatch = useCallback(async (calcResult) => {
    if (!gammaEnabled || !calcResult) {
      setGammaResult(null);
      return;
    }
    const drivenWire = design.wires.find(w => w.element_type === "driven");
    if (!drivenWire) return;
    const dx = drivenWire.x2 - drivenWire.x1;
    const dy = drivenWire.y2 - drivenWire.y1;
    const dz = drivenWire.z2 - drivenWire.z1;
    const halfLen = Math.sqrt(dx*dx + dy*dy + dz*dz) / 2;
    try {
      const resp = await axios.post(`${API}/gamma-match`, {
        impedance_real: calcResult.impedance_real,
        impedance_imag: calcResult.impedance_imag,
        frequency_mhz: calcResult.frequency,
        element_diameter_m: drivenWire.radius * 2,
        element_half_length_m: halfLen,
      });
      setGammaResult(resp.data);
    } catch {
      setGammaResult(null);
    }
  }, [gammaEnabled, design.wires]);

  // Recompute gamma when toggled on with existing results
  useEffect(() => {
    if (gammaEnabled && results) {
      computeGammaMatch(results);
    } else if (!gammaEnabled) {
      setGammaResult(null);
    }
  }, [gammaEnabled]);

  // Track design changes to mark results as stale
  const wireFingerprint = useMemo(() => 
    design.wires.map(w => `${w.id}:${w.x1}:${w.y1}:${w.y2}`).join('|'),
    [design.wires]
  );
  const [lastCalcFingerprint, setLastCalcFingerprint] = useState('');
  const resultsStale = results && wireFingerprint !== lastCalcFingerprint;

  // Calculate antenna
  const calculate = useCallback(async (sweep = false) => {
    if (design.wires.length === 0) {
      toast.error("Add at least one wire element");
      return;
    }

    setIsCalculating(true);
    try {
      const sweepStart = parseFloat(sweepStartInput) || design.frequency - 4;
      const sweepEnd = parseFloat(sweepEndInput) || design.frequency + 4;
      
      const payload = {
        design,
        ...(sweep ? { 
          freq_start: Math.max(MIN_FREQ, Math.min(sweepStart, MAX_FREQ)), 
          freq_end: Math.max(MIN_FREQ, Math.min(sweepEnd, MAX_FREQ)), 
          freq_steps: 401 
        } : {})
      };

      const response = await axios.post(`${API}/calculate`, payload);
      
      if (sweep) {
        setSweepResults(response.data);
        const midResult = response.data[Math.floor(response.data.length / 2)];
        setResults(midResult);
        computeGammaMatch(midResult);
      } else {
        setResults(response.data[0]);
        setSweepResults([]);
        computeGammaMatch(response.data[0]);
      }
      
      toast.success("Calculation complete");
    } catch (error) {
      toast.error("Calculation failed");
      console.error(error);
    } finally {
      setIsCalculating(false);
    }
  }, [design, sweepStartInput, sweepEndInput, computeGammaMatch]);

  // Save design
  const saveDesign = useCallback(async () => {
    try {
      await axios.post(`${API}/designs`, design);
      toast.success("Design saved");
      setSaveDialogOpen(false);
    } catch (error) {
      toast.error("Failed to save design");
      console.error(error);
    }
  }, [design]);

  // Add wire element
  const addWire = useCallback((type = "director") => {
    const wavelength = 299792458 / (design.frequency * 1e6);
    const lastWire = design.wires[design.wires.length - 1];
    const xPos = lastWire ? Math.max(lastWire.x1, lastWire.x2) + wavelength * 0.2 : 0;
    
    let length = wavelength * 0.44;
    if (type === "reflector") length = wavelength * 0.495;
    if (type === "driven") length = wavelength * 0.47;

    const newWire = {
      id: crypto.randomUUID(),
      x1: xPos,
      y1: -length / 2,
      z1: 0,
      x2: xPos,
      y2: length / 2,
      z2: 0,
      radius: wavelength * 0.003,
      segments: -1, // MMANA-GAL tapering
      element_type: type,
    };

    setDesign(prev => ({
      ...prev,
      wires: [...prev.wires, newWire],
      sources: type === "driven" 
        ? [...prev.sources.filter(s => s.wire_id !== newWire.id), { wire_id: newWire.id, position: 0.5, voltage: 1.0, phase: 0.0 }]
        : prev.sources
    }));
  }, [design.frequency, design.wires]);

  // Sync inputs when units change
  useEffect(() => {
    setHeightInput(toDisplayUnit(design.height));
  }, [useInches, design.height, toDisplayUnit]);

  // Remove wire
  const removeWire = useCallback((wireId) => {
    setDesign(prev => ({
      ...prev,
      wires: prev.wires.filter(w => w.id !== wireId),
      sources: prev.sources.filter(s => s.wire_id !== wireId)
    }));
    if (selectedWire === wireId) setSelectedWire(null);
  }, [selectedWire]);

  // Move wire in element list (reorder on boom)
  const moveWire = useCallback((fromIdx, toIdx) => {
    if (toIdx < 0 || toIdx >= design.wires.length) return;
    setDesign(prev => {
      const wires = [...prev.wires];
      const [moved] = wires.splice(fromIdx, 1);
      wires.splice(toIdx, 0, moved);
      // Reassign boom positions to match new display order
      const xPositions = prev.wires.map(w => w.x1).sort((a, b) => a - b);
      const updatedWires = wires.map((wire, i) => ({
        ...wire, x1: xPositions[i], x2: xPositions[i],
      }));
      return { ...prev, wires: updatedWires };
    });
  }, [design.wires.length]);

  // Drag state for element reorder
  const [dragIdx, setDragIdx] = useState(null);

  // Get element label: R1, R2, D1, DIR1, DIR2 etc.
  const getElementLabel = useCallback((wire) => {
    const prefix = wire.element_type === 'reflector' ? 'R' :
                   wire.element_type === 'driven' ? 'D' : 'DIR';
    const sameType = design.wires.filter(w => w.element_type === wire.element_type);
    const num = sameType.indexOf(wire) + 1;
    return `${prefix}${num}`;
  }, [design.wires]);

  // Update wire
  const updateWire = useCallback((wireId, updates) => {
    setDesign(prev => ({
      ...prev,
      wires: prev.wires.map(w => w.id === wireId ? { ...w, ...updates } : w)
    }));
  }, []);

  // Initialize with preset
  useEffect(() => {
    loadPreset("yagi", 144.0, 3);
  }, [loadPreset]);

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="h-16 border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-[1920px] mx-auto px-4 h-full flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Antenna className="w-8 h-8 text-primary" />
            <h1 className="text-2xl font-heading font-bold tracking-tight uppercase">
              Antenna Design Pro
            </h1>
          </div>
          
          <div className="flex items-center gap-2">
            <Button 
              variant="ghost" 
              size="sm" 
              asChild
              data-testid="saved-designs-link"
            >
              <Link to="/designs" className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4" />
                <span className="hidden sm:inline">Saved Designs</span>
              </Link>
            </Button>
            
            <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="secondary" size="sm" data-testid="save-design-btn">
                  <Save className="w-4 h-4 mr-2" />
                  Save
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="font-heading">Save Antenna Design</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div>
                    <Label htmlFor="design-name">Design Name</Label>
                    <Input
                      id="design-name"
                      value={design.name}
                      onChange={(e) => setDesign(prev => ({ ...prev, name: e.target.value }))}
                      data-testid="design-name-input"
                    />
                  </div>
                  <div>
                    <Label htmlFor="design-desc">Description</Label>
                    <Input
                      id="design-desc"
                      value={design.description}
                      onChange={(e) => setDesign(prev => ({ ...prev, description: e.target.value }))}
                      data-testid="design-description-input"
                    />
                  </div>
                  <Button onClick={saveDesign} className="w-full glow-primary" data-testid="confirm-save-btn">
                    Save Design
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-[1920px] mx-auto p-4">
        <div className="dashboard-grid">
          {/* Left Sidebar - Design Controls */}
          <aside className="space-y-4">
            {/* Antenna Configuration */}
            <Card className="border-border/40">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-heading flex items-center gap-2">
                    <Settings2 className="w-5 h-5 text-primary" />
                    Configuration
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground font-mono">m</span>
                    <Switch
                      checked={useInches}
                      onCheckedChange={(v) => { setUseInches(v); if (!v) setUseJustInches(false); }}
                      data-testid="unit-toggle"
                    />
                    <span className="text-xs text-muted-foreground font-mono">in</span>
                    {useInches && (
                      <button
                        className={`ml-1 px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${useJustInches ? 'bg-primary text-primary-foreground border-primary' : 'bg-muted text-muted-foreground border-border hover:border-primary/50'}`}
                        onClick={() => setUseJustInches(!useJustInches)}
                        data-testid="inches-only-toggle"
                      >
                        {useJustInches ? 'in' : 'ft-in'}
                      </button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Antenna Type</Label>
                  <Select 
                    value={design.antenna_type} 
                    onValueChange={(v) => loadPreset(v, design.frequency, 3)}
                    data-testid="antenna-type-select"
                  >
                    <SelectTrigger className="mt-1 font-mono">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="yagi">Yagi-Uda</SelectItem>
                      <SelectItem value="dipole">Dipole</SelectItem>
                      <SelectItem value="quad">Quad Loop</SelectItem>
                      <SelectItem value="log-periodic">Log-Periodic</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                      Frequency ({MIN_FREQ}-{MAX_FREQ} MHz)
                    </Label>
                    <div className="flex gap-1 mt-1">
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={freqInput}
                        onChange={(e) => handleFrequencyChange(e.target.value)}
                        onBlur={applyFrequency}
                        onKeyDown={(e) => e.key === 'Enter' && applyFrequency()}
                        className="font-mono flex-1"
                        data-testid="frequency-input"
                      />
                      <Button 
                        variant="secondary" 
                        size="sm"
                        onClick={scaleElementsToFreq}
                        title="Scale elements to frequency"
                        className="px-2"
                        data-testid="scale-freq-btn"
                      >
                        <Ruler className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                      Height ({heightUnitLabel})
                    </Label>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={heightInput}
                      onChange={(e) => handleHeightChange(e.target.value)}
                      onBlur={applyHeight}
                      onKeyDown={(e) => e.key === 'Enter' && applyHeight()}
                      className="mt-1 font-mono"
                      data-testid="height-input"
                    />
                  </div>
                </div>

                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Ground Type</Label>
                  <Select 
                    value={design.ground_type} 
                    onValueChange={(v) => setDesign(prev => ({ ...prev, ground_type: v }))}
                    data-testid="ground-type-select"
                  >
                    <SelectTrigger className="mt-1 font-mono">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="free_space">Free Space</SelectItem>
                      <SelectItem value="perfect">Perfect Ground</SelectItem>
                      <SelectItem value="real">Real Ground</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardContent>
            </Card>

            {/* Wire Elements */}
            <Card className="border-border/40">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg font-heading flex items-center gap-2">
                    <Waves className="w-5 h-5 text-primary" />
                    Elements
                  </CardTitle>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" onClick={() => addWire("reflector")} title="Add Reflector" data-testid="add-reflector-btn">
                      <Plus className="w-4 h-4 text-amber-500" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => addWire("driven")} title="Add Driven" data-testid="add-driven-btn">
                      <Plus className="w-4 h-4 text-cyan-500" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => addWire("director")} title="Add Director" data-testid="add-director-btn">
                      <Plus className="w-4 h-4 text-emerald-500" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[280px] pr-3">
                  <div className="space-y-2">
                    {design.wires.map((wire, idx) => (
                      <div 
                        key={wire.id}
                        draggable
                        onDragStart={() => setDragIdx(idx)}
                        onDragOver={(e) => { e.preventDefault(); }}
                        onDrop={() => { if (dragIdx !== null && dragIdx !== idx) moveWire(dragIdx, idx); setDragIdx(null); }}
                        onDragEnd={() => setDragIdx(null)}
                        className={`p-3 rounded-md border transition-colors cursor-pointer ${
                          dragIdx === idx ? 'opacity-50 border-primary' :
                          selectedWire === wire.id 
                            ? 'border-primary bg-primary/10' 
                            : 'border-border/40 hover:border-border'
                        }`}
                        onClick={() => setSelectedWire(selectedWire === wire.id ? null : wire.id)}
                        data-testid={`wire-element-${idx}`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <GripVertical className="w-4 h-4 text-muted-foreground cursor-grab" />
                            <span className={`text-xs font-bold uppercase tracking-wider ${
                              wire.element_type === 'reflector' ? 'text-amber-500' :
                              wire.element_type === 'driven' ? 'text-cyan-500' : 'text-emerald-500'
                            }`}>
                              {getElementLabel(wire)}
                            </span>
                            <span className="text-[10px] text-muted-foreground font-mono">
                              {wire.element_type}
                            </span>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <Button 
                              size="icon" variant="ghost" className="h-5 w-5"
                              onClick={(e) => { e.stopPropagation(); moveWire(idx, idx - 1); }}
                              disabled={idx === 0}
                              data-testid={`move-up-${idx}`}
                            >
                              <ChevronUp className="w-3 h-3" />
                            </Button>
                            <Button 
                              size="icon" variant="ghost" className="h-5 w-5"
                              onClick={(e) => { e.stopPropagation(); moveWire(idx, idx + 1); }}
                              disabled={idx === design.wires.length - 1}
                              data-testid={`move-down-${idx}`}
                            >
                              <ChevronDown className="w-3 h-3" />
                            </Button>
                            <Button 
                              size="icon" 
                              variant="ghost" 
                              className="h-5 w-5"
                              onClick={(e) => { e.stopPropagation(); removeWire(wire.id); }}
                              data-testid={`remove-wire-${idx}-btn`}
                            >
                              <Trash2 className="w-3 h-3 text-destructive" />
                            </Button>
                          </div>
                        </div>
                        
                        {selectedWire === wire.id && (
                          <div className="space-y-3 mt-3 pt-3 border-t border-border/40" onClick={(e) => e.stopPropagation()}>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Position X ({elementUnitLabel})</Label>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  key={`pos-${wire.id}-${useInches}`}
                                  defaultValue={toElementDisplay(wire.x1)}
                                  onBlur={(e) => {
                                    const x = fromElementDisplay(e.target.value);
                                    updateWire(wire.id, { x1: x, x2: x });
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      const x = fromElementDisplay(e.target.value);
                                      updateWire(wire.id, { x1: x, x2: x });
                                    }
                                  }}
                                  className="h-8 font-mono text-xs"
                                  data-testid={`wire-${idx}-x-input`}
                                />
                              </div>
                              <div>
                                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">Length ({elementUnitLabel})</Label>
                                <Input
                                  type="text"
                                  inputMode="decimal"
                                  key={`len-${wire.id}-${useInches}`}
                                  defaultValue={toElementDisplay(wire.y2 - wire.y1)}
                                  onBlur={(e) => {
                                    const len = fromElementDisplay(e.target.value) || 0.5;
                                    updateWire(wire.id, { y1: -len/2, y2: len/2 });
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      const len = fromElementDisplay(e.target.value) || 0.5;
                                      updateWire(wire.id, { y1: -len/2, y2: len/2 });
                                    }
                                  }}
                                  className="h-8 font-mono text-xs"
                                  data-testid={`wire-${idx}-length-input`}
                                />
                              </div>
                            </div>
                            <div>
                              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                Radius ({radiusUnitLabel})
                              </Label>
                              <Input
                                type="text"
                                inputMode="decimal"
                                key={`rad-${wire.id}-${useInches}`}
                                defaultValue={useInches ? (wire.radius * METER_TO_INCH).toFixed(4) : (wire.radius * 1000).toFixed(1)}
                                onBlur={(e) => {
                                  const val = parseFloat(e.target.value) || 1;
                                  const radiusM = useInches ? val * INCH_TO_METER : val / 1000;
                                  updateWire(wire.id, { radius: radiusM });
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    const val = parseFloat(e.target.value) || 1;
                                    const radiusM = useInches ? val * INCH_TO_METER : val / 1000;
                                    updateWire(wire.id, { radius: radiusM });
                                  }
                                }}
                                className="h-8 font-mono text-xs"
                                data-testid={`wire-${idx}-radius-input`}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>

            {/* Gamma Match */}
            <Card className="bg-card border-border/50">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-heading flex items-center gap-2">
                    <Zap className="w-4 h-4 text-yellow-500" />
                    Gamma Match
                  </CardTitle>
                  <Switch
                    checked={gammaEnabled}
                    onCheckedChange={setGammaEnabled}
                    data-testid="gamma-toggle"
                  />
                </div>
              </CardHeader>
              {gammaEnabled && (
                <CardContent className="space-y-3 pt-0">
                  {gammaResult ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Rod Length</span>
                          <span className="font-mono text-sm text-foreground" data-testid="gamma-rod-length">
                            {useInches
                              ? (useJustInches
                                  ? `${(gammaResult.rod_length_m * METER_TO_INCH).toFixed(2)}"`
                                  : (() => { const ti = gammaResult.rod_length_m * METER_TO_INCH; const ft = Math.floor(ti/12); const inch = (ti%12).toFixed(2); return ft > 0 ? `${ft}' ${inch}"` : `${inch}"`; })()
                                )
                              : `${(gammaResult.rod_length_m * 100).toFixed(1)} cm`
                            }
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Spacing</span>
                          <span className="font-mono text-sm text-foreground" data-testid="gamma-spacing">
                            {useInches
                              ? `${(gammaResult.rod_spacing_m * METER_TO_INCH).toFixed(2)}"`
                              : `${(gammaResult.rod_spacing_m * 100).toFixed(1)} cm`
                            }
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Capacitor</span>
                          <span className="font-mono text-sm text-foreground" data-testid="gamma-capacitor">
                            {gammaResult.capacitor_pF.toFixed(1)} pF
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Step-up</span>
                          <span className="font-mono text-sm text-foreground">
                            {gammaResult.step_up_ratio.toFixed(3)}:1
                          </span>
                        </div>
                      </div>
                      <div className="border-t border-border/50 pt-2 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Matched Z</span>
                          <span className="font-mono text-sm text-green-400" data-testid="gamma-matched-z">
                            {gammaResult.z_matched_real.toFixed(1)} {gammaResult.z_matched_imag >= 0 ? '+' : '-'} j{Math.abs(gammaResult.z_matched_imag).toFixed(1)} Ω
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">Matched SWR</span>
                          <span className="font-mono text-lg font-bold text-green-400" data-testid="gamma-matched-swr">
                            {gammaResult.swr_matched.toFixed(2)}:1
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground text-center py-2">
                      Run calculation to compute gamma match
                    </p>
                  )}
                </CardContent>
              )}
            </Card>

            {/* Calculate Button */}
            <div className="space-y-3">
              <Button 
                className="w-full glow-primary h-12 text-lg font-heading uppercase tracking-wider"
                onClick={() => calculate(false)}
                disabled={isCalculating}
                data-testid="calculate-btn"
              >
                <Play className="w-5 h-5 mr-2" />
                {isCalculating ? "Calculating..." : "Calculate"}
              </Button>
              
              <div className="grid grid-cols-3 gap-2">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={sweepStartInput}
                  onChange={(e) => setSweepStartInput(e.target.value)}
                  className="font-mono text-xs"
                  placeholder="Start MHz"
                  data-testid="sweep-start-input"
                />
                <Input
                  type="text"
                  inputMode="decimal"
                  value={sweepEndInput}
                  onChange={(e) => setSweepEndInput(e.target.value)}
                  className="font-mono text-xs"
                  placeholder="End MHz"
                  data-testid="sweep-end-input"
                />
                <Button 
                  variant="secondary" 
                  size="sm"
                  onClick={() => calculate(true)}
                  disabled={isCalculating}
                  data-testid="sweep-btn"
                >
                  Sweep
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground text-center">
                Freq range: {MIN_FREQ}-{MAX_FREQ} MHz
              </p>
            </div>
          </aside>

          {/* Main Content Area */}
          <div className="space-y-4 overflow-auto">
            {/* Results Summary */}
            {results && <ResultsPanel results={results} />}

            {/* Visualization Tabs */}
            <Tabs defaultValue="layout" className="w-full">
              <TabsList className="w-full justify-start bg-card border border-border/40">
                <TabsTrigger value="layout" className="font-heading uppercase" data-testid="tab-layout">
                  <Target className="w-4 h-4 mr-2" />
                  Layout
                </TabsTrigger>
                <TabsTrigger value="smith" className="font-heading uppercase" data-testid="tab-smith">
                  Smith Chart
                </TabsTrigger>
                <TabsTrigger value="swr" className="font-heading uppercase" data-testid="tab-swr">
                  SWR
                </TabsTrigger>
                <TabsTrigger value="pattern" className="font-heading uppercase" data-testid="tab-pattern">
                  Pattern
                </TabsTrigger>
                <TabsTrigger value="takeoff" className="font-heading uppercase" data-testid="tab-takeoff">
                  Take-off
                </TabsTrigger>
              </TabsList>

              <TabsContent value="layout" className="mt-4">
                <Card className="border-border/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg font-heading">Antenna Layout - Top View</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AntennaTopView 
                      wires={design.wires} 
                      frequency={design.frequency}
                      currents={results?.currents || []}
                      selectedWire={selectedWire}
                      onSelectWire={setSelectedWire}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="smith" className="mt-4">
                <Card className="border-border/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg font-heading">Smith Chart</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SmithChart 
                      point={results?.smith_chart_point}
                      sweepData={sweepResults.map(r => r.smith_chart_point)}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="swr" className="mt-4">
                <Card className="border-border/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg font-heading">SWR & Impedance</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <SWRChart 
                      data={sweepResults.length > 0 ? sweepResults : (results ? [results] : [])}
                      gammaResult={gammaEnabled ? gammaResult : null}
                    />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="pattern" className="mt-4">
                <Card className="border-border/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg font-heading">Beam Pattern - Azimuth</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <BeamPattern data={results?.far_field_h || []} />
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="takeoff" className="mt-4">
                <Card className="border-border/40">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-lg font-heading">Take-off Angle - Elevation</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <TakeoffAngle data={results?.far_field_v || []} />
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>
        </div>
      </main>
    </div>
  );
}
