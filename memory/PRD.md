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
   - Multi-lobe ground reflection patterns (perfect/real ground)

2. **Visualizations (ALL WORKING)**
   - Antenna Top View layout (D3) with current distribution
   - Smith Chart (D3) - correct impedance data
   - SWR Chart (Recharts) - correct sweep data
   - Beam Pattern (D3) - correct direction (FRONT at top)
   - Take-off Angle (D3) - real computed FWD/BACK lobes with ground reflection

3. **UI/UX**
   - Dashboard with configuration panel
   - Element editor (add/remove/edit reflector, driven, director)
   - Unit toggle (m / ft-in), frequency scaling
   - Default ground type: "Perfect Ground" for realistic patterns
   - Antenna type presets (Yagi, Dipole, Quad, Log-Periodic)

4. **Backend**
   - All API endpoints working
   - Both FWD (azimuth=0) and BACK (azimuth=180) elevation data computed
   - MongoDB CRUD for saved designs

## Architecture
```
/app/
├── backend/
│   ├── server.py         # FastAPI + Induced EMF calculation engine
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
