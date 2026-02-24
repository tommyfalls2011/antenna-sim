# Antenna Design Pro - Product Requirements Document

## Project Overview
Full-stack antenna design application with MMANA-GAL style calculations using the Induced EMF method.

**Stack:** FastAPI + MongoDB backend, React + D3 + Recharts frontend

## Current State (Feb 2026)

### Working Features
1. **Core Calculation Engine** — Induced EMF method, verified against textbook values
2. **Gamma Match** — Real impedance matching math (partial-fold two-wire line model). Achieves SWR 1.00:1
3. **Visualizations** — Layout, Smith Chart, SWR Chart, Beam Pattern (FRONT at top), Take-off Angle (real FWD/BACK lobes)
4. **Unit System** — Three modes: meters (m), feet-inches (ft-in), inches-only (in)
5. **Frequency Format** — xx.xxx (3 decimal places) throughout
6. **Element Labels** — Per-type numbering: R1, R2, D1, DIR1, DIR2, DIR3
7. **Reorderable Elements** — Drag-and-drop + move up/down arrows. Any element order allowed (e.g., R1 R2 D1 DIR1 DIR2 DIR3). Boom positions auto-reassign on reorder.
8. **Presets** — Yagi, Dipole, Quad, Log-Periodic with frequency scaling

### Key API Endpoints
- `POST /api/calculate` — antenna analysis (single freq or sweep)
- `POST /api/gamma-match` — compute gamma match parameters
- `GET /api/presets/{type}` — load preset antenna design
- `GET/POST/PUT/DELETE /api/designs` — CRUD for saved designs

## Upcoming Tasks (P1)
- Save/Load designs to database (frontend integration)
- Export designs as PDF/image

## Future Tasks (P2)
- Height-optimized builds
- Proper quad loop / non-parallel element analysis
- Additional antenna types
