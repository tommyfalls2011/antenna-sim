# Antenna Design Pro - Product Requirements Document

## Project Overview
Full-stack antenna design application with MMANA-GAL style calculations using the Induced EMF method.

**Stack:** FastAPI + MongoDB backend, React + D3 + Recharts frontend

## Current State (Feb 2026)

### Working Features
1. **Core Calculation Engine** — Induced EMF method, verified against textbook values (dipole R=73Ω, Yagi R=42Ω)
2. **Gamma Match** — Real impedance matching math (partial-fold two-wire line model). Achieves SWR 1.00:1. Currently standalone computation — NOT yet affecting SWR sweep chart
3. **Visualizations** — Layout, Smith Chart, SWR Chart, Beam Pattern (FRONT at top), Take-off Angle (real FWD/BACK lobes)
4. **Unit System** — Three modes: meters (m), feet-inches (ft-in), inches-only (in)
5. **Frequency Format** — xx.xxx (3 decimal places) throughout
6. **Element Labels** — Per-type numbering: R1, R2, D1, DIR1, DIR2, DIR3
7. **Reorderable Elements** — Drag-and-drop + move up/down arrows. Any element order allowed
8. **Presets** — Yagi, Dipole, Quad, Log-Periodic with frequency scaling
9. **Default ground**: Perfect Ground

### Key API Endpoints
- `POST /api/calculate` — antenna analysis (single freq or sweep)
- `POST /api/gamma-match` — compute gamma match parameters
- `GET /api/presets/{type}` — load preset antenna design
- `GET/POST/PUT/DELETE /api/designs` — CRUD for saved designs

### Architecture
```
/app/backend/server.py       # FastAPI + Induced EMF engine + Gamma match
/app/frontend/src/pages/Dashboard.jsx   # Main UI
/app/frontend/src/components/           # SmithChart, SWRChart, BeamPattern, TakeoffAngle, AntennaTopView, ResultsPanel
```

## IN PROGRESS / Pending Items
1. **Gamma match not affecting SWR chart** (P0) — SWRChart.jsx was updated to compute matched SWR curve using gamma params but needs testing. The `computeMatchedSWR` function applies gamma transformation at each frequency.
2. **Boom/element total length display** (P0) — User wants total boom length (reflector to last director) and element lengths shown
3. **Element inputs can't swipe/scroll** (P0) — Inputs are `type="text"`, need `type="number"` for meters/inches-only modes so mouse scroll works
4. **freq_steps changed to 401** (Done) — Increased from 21 to 401 for smoother SWR curves

## Upcoming Tasks (P1)
- Save/Load designs to database (frontend integration)
- Export designs as PDF/image

## Future Tasks (P2)
- Height-optimized builds
- Proper quad loop / non-parallel element analysis
- Additional antenna types

## Key Technical Notes
- Induced EMF method: `_emf_self_impedance` and `_emf_mutual_impedance` in server.py
- Gamma match model: partial-fold two-wire line, `compute_gamma_match()` in server.py
- Element reorder: `moveWire()` in Dashboard.jsx reassigns boom x-positions
- Unit modes: useInches + useJustInches state in Dashboard.jsx
- SWR Chart gamma overlay: `computeMatchedSWR()` in SWRChart.jsx applies frequency-dependent gamma transformation

## User Preferences
- Technically knowledgeable ham radio operator
- Frequency format: xx.xxx (3 decimal places)
- Element naming: R1, D1, DIR1 (per-type)
- Wants flexible element ordering (R1 R2 D1 DIR1 DIR2 DIR3 etc.)
- Wants gamma match to visibly affect SWR sweep curve
- Wants swipeable/scrollable number inputs for element dimensions
- Wants boom length and element length totals displayed
