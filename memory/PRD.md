# Antenna Design Pro - Product Requirements Document

## Project Overview
Full-stack antenna design application with MMANA-GAL style calculations using the Induced EMF method.

**Stack:** FastAPI + MongoDB backend, React + D3 + Recharts frontend

## Current State (Feb 2026)

### Working Features
1. **Core Calculation Engine** — Induced EMF method, verified against textbook values
2. **Gamma Match** — Real impedance matching math (two-wire line model with partial fold). Computes rod length, spacing, capacitor for SWR 1.00:1
3. **Visualizations** — Layout, Smith Chart, SWR Chart, Beam Pattern (FRONT at top), Take-off Angle (real FWD/BACK lobes with ground reflection)
4. **Unit System** — Three modes: meters (m), feet-inches (ft-in), inches-only (in). Sub-toggle appears when imperial is active
5. **Presets** — Yagi, Dipole, Quad, Log-Periodic with frequency scaling
6. **Default ground type**: Perfect Ground for realistic patterns

### Key API Endpoints
- `POST /api/calculate` — antenna analysis (single freq or sweep)
- `POST /api/gamma-match` — compute gamma match parameters for impedance matching
- `GET /api/presets/{type}` — load preset antenna design
- `GET/POST/PUT/DELETE /api/designs` — CRUD for saved designs

### Architecture
```
/app/backend/server.py       # FastAPI + Induced EMF engine + Gamma match
/app/frontend/src/pages/Dashboard.jsx   # Main UI
/app/frontend/src/components/           # SmithChart, SWRChart, BeamPattern, TakeoffAngle, AntennaTopView
```

## Upcoming Tasks (P1)
- Save/Load designs to database (frontend integration)
- Custom/flexible element order designs
- Export designs as PDF/image

## Future Tasks (P2)
- Height-optimized builds
- Proper quad loop / non-parallel element analysis
- Additional antenna types
