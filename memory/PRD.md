# Antenna Design Pro - Handoff Document

## Project Overview
Full-stack antenna design application with MMANA-GAL style MININEC moment method calculations.

**Stack:** FastAPI + MongoDB backend, React + D3 + Recharts frontend

## Current State

### What's Working ✅
1. **UI/UX Complete:**
   - Dashboard with configuration panel
   - Element editor (add/remove/edit reflector, driven, director)
   - Unit toggle (m ↔ ft-in) for all measurements
   - Frequency input with scale-to-frequency button
   - Antenna type presets (Yagi, Dipole, Quad, Log-Periodic)
   - Save/load designs to MongoDB
   - Frequency range restricted to 25-450 MHz

2. **Visualizations:**
   - Antenna top view layout (D3)
   - Smith Chart (D3) - structure done but data wrong
   - SWR Chart (Recharts) - structure done but data wrong
   - Beam Pattern azimuth (D3) - working
   - Take-off Angle elevation (D3) - visual matches reference app style (BACK-NVIS-FWD layout)

3. **Backend Structure:**
   - All API endpoints working
   - MongoDB CRUD operations
   - Preset generation
   - Frequency sweep capability

### What's BROKEN ❌ (CRITICAL)

**The moment method impedance calculation is completely wrong!**

Current output for a half-wave dipole at 27 MHz:
- Z = 1 + j146 ohms ← WRONG
- SWR = 99:1 ← WRONG

Should be approximately:
- Z ≈ 73 + j42 ohms for half-wave dipole
- Z ≈ 35 + j0 ohms for Yagi driven element (per user's app screenshots)
- SWR ≈ 1.0:1 to 1.5:1 at resonance

**Root Cause:** The `_impedance_thin_wire()` function in `/app/backend/server.py` (around line 320-400) is not correctly implementing the thin-wire moment method.

### Reference from User's App
User provided screenshots showing correct values:
1. **SWR Bandwidth chart** - Shows smooth SWR curve from 1:1 at center
2. **Smith Chart** - Shows R=49.87Ω, X=-0.07Ω at 27.185 MHz (properly tuned)
3. **Take-off Angle** - Shows BACK/NVIS/FWD layout with lobes
4. **Gamma Match** - Shows feedpoint R=35.1Ω before matching

### Files to Fix

**Primary:** `/app/backend/server.py`
- Class `MMANACalculator` starting ~line 250
- Method `_impedance_thin_wire()` ~line 320 - THE MAIN PROBLEM
- Method `_build_impedance_matrix()` ~line 388
- Method `_build_excitation_vector()` ~line 435

**The impedance calculation needs to produce:**
1. Proper self-impedance (~73Ω for half-wave dipole)
2. Proper mutual impedance between elements
3. Realistic SWR curves (1:1 at resonance, rising away from resonance)

### Key Constants
```python
SPEED_OF_LIGHT = 299792458.0  # m/s
MU_0 = 4 * np.pi * 1e-7  # Permeability
EPSILON_0 = 8.854187817e-12  # Permittivity  
Z0_FREE = 376.730313668  # Free space impedance
```

### Wavelength at Common Frequencies
- 27.185 MHz: λ = 11.03m, half-wave = 5.5m
- 144 MHz: λ = 2.08m, half-wave = 1.04m
- 432 MHz: λ = 0.69m, half-wave = 0.35m

### What the Moment Method Should Do

1. **Segment the wire** into N segments
2. **Build impedance matrix [Z]** where:
   - Z[n,n] = self-impedance of segment n
   - Z[m,n] = mutual impedance between segments m and n
3. **Build excitation vector [V]** with voltage at feed point
4. **Solve [Z][I] = [V]** for current distribution [I]
5. **Calculate input impedance:** Z_in = V_feed / I_feed
6. **Calculate SWR:** from Z_in vs 50Ω reference

### Recommended Fix Approach

Research and implement one of these established methods:
1. **MININEC-3 method** (what MMANA-GAL uses)
2. **NEC-2 style thin-wire kernel**
3. **Induced EMF method** with proper psi functions

Key formulas needed:
- Self-impedance: Based on King-Middleton or similar
- Mutual impedance: Induced EMF integral
- For half-wave dipole at resonance: R ≈ 73Ω, X ≈ 42Ω

### Test Case
```bash
# A half-wave dipole at 27.185 MHz should show:
curl -X POST ".../api/calculate" -d '{
  "design": {
    "name": "test",
    "frequency": 27.185,
    "wires": [{
      "id": "1",
      "x1": 0, "y1": -5.5, "z1": 0,
      "x2": 0, "y2": 5.5, "z2": 0,
      "radius": 0.005,
      "segments": 21,
      "element_type": "driven"
    }],
    "sources": [{"wire_id": "1", "position": 0.5, "voltage": 1, "phase": 0}],
    "loads": [],
    "height": 10,
    "ground_type": "free_space"
  }
}'
# Expected: R ≈ 70-80Ω, X ≈ 30-50Ω, SWR ≈ 1.4-1.6:1
```

### User Requirements Recap
- Frequency range: 25-450 MHz
- Units: meters or ft-in toggle
- Antenna types: Yagi, Dipole, Quad, Log-Periodic, custom
- Calculations: MMANA-GAL style (MININEC-3 moment method)
- Outputs: Layout, Smith chart, SWR graph, Take-off angle, Beam pattern
- Must match accuracy of user's existing "SMA Antenna Analyzer" app

### Frontend Files (all working)
- `/app/frontend/src/pages/Dashboard.jsx` - Main UI
- `/app/frontend/src/pages/SavedDesigns.jsx` - Saved designs list
- `/app/frontend/src/components/AntennaTopView.jsx` - D3 layout
- `/app/frontend/src/components/SmithChart.jsx` - D3 Smith chart
- `/app/frontend/src/components/SWRChart.jsx` - Recharts SWR/Z
- `/app/frontend/src/components/BeamPattern.jsx` - D3 polar pattern
- `/app/frontend/src/components/TakeoffAngle.jsx` - D3 elevation pattern

### Backend File Structure
- `/app/backend/server.py` - All backend code (FastAPI + calculations)
- `/app/backend/.env` - MongoDB connection

---
**PRIORITY:** Fix the impedance calculation in server.py to produce realistic values. Everything else is ready and waiting for correct data.
