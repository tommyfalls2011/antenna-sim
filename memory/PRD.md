# Antenna Design Pro - Product Requirements Document

## Project Overview
Full-stack antenna design application with MMANA-GAL style calculations using the Induced EMF method for impedance computation.

**Stack:** FastAPI + MongoDB backend, React + D3 + Recharts frontend

## Current State (Feb 2026)

### Working Features
1. **Core Calculation Engine (FIXED)**
   - Induced EMF method for self-impedance and mutual impedance
   - Half-wave dipole: R=72.88, X=41.28 (textbook: 73.13 + j42.5)
   - 3-element Yagi: R=42.4, X=-26.8, SWR=1.82, Gain=8.8dBi, F/B=14.5dB
   - Frequency sweep with smooth SWR curves
   - Verified by testing agent: 15/15 backend tests passed

2. **UI/UX**
   - Dashboard with configuration panel
   - Element editor (add/remove/edit reflector, driven, director)
   - Unit toggle (m / ft-in)
   - Frequency input with 3 decimal places + scale-to-frequency button
   - Antenna type presets (Yagi, Dipole, Quad, Log-Periodic)
   - Frequency range: 25-450 MHz

3. **Visualizations**
   - Antenna Top View layout (D3) with current distribution
   - Smith Chart (D3) - now showing correct impedance data
   - SWR Chart (Recharts) - now showing correct sweep data
   - Beam Pattern azimuth (D3)
   - Take-off Angle elevation (D3) - matches reference app style

4. **Backend**
   - All API endpoints working
   - MongoDB CRUD for saved designs
   - Preset generation (Yagi, Dipole, Quad, Log-Periodic)

## Architecture
```
/app/
├── backend/
│   ├── server.py         # FastAPI + Induced EMF calculation engine
│   ├── tests/
│   └── .env
├── frontend/
│   ├── src/
│   │   ├── pages/Dashboard.jsx, SavedDesigns.jsx
│   │   └── components/AntennaTopView, SmithChart, SWRChart, BeamPattern, TakeoffAngle
│   └── .env
└── memory/PRD.md
```

## Key API Endpoints
- `POST /api/calculate` - antenna analysis (single freq or sweep)
- `GET /api/presets/{type}` - load preset antenna design
- `GET/POST/PUT/DELETE /api/designs` - CRUD for saved designs

## Upcoming Tasks (P1)
- Save/Load designs to database (frontend integration)
- Custom/flexible element order designs
- Export designs as PDF/image

## Future Tasks (P2)
- Height-optimized builds
- Proper quad loop and non-parallel element analysis
- Additional antenna types

## User Requirements
- Frequency range: 25-450 MHz
- Units: meters or ft-in toggle
- Antenna types: Yagi, Dipole, Quad, Log-Periodic, custom
- Calculations: MMANA-GAL style (Induced EMF method)
- Outputs: Layout, Smith chart, SWR graph, Take-off angle, Beam pattern
- Save designs, export as PDF/image
