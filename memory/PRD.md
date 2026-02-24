# Antenna Design Pro - Product Requirements Document

## Original Problem Statement
Build an antenna design application that takes users input dimensions and produces an antenna layout on the boom, above top view, smith chart graph, SWR graph, take-off-angle, beam pattern above view, allow any element order design. Bring the math and algorithms to figure the antenna specs accurately.

## User Preferences
- **Antenna Types**: Yagi-Uda, Dipole, Quad Loop, Log-Periodic + Custom flexible design
- **Frequency Range**: 30cm-15m (~20 MHz to 1 GHz)
- **Calculation Engine**: MMANA-GAL style MININEC-3 moment method algorithms
- **Export/Save**: Save to MongoDB + export as PDF/image
- **Design Rules**: Performance spacing/length rules with override options, height-optimized builds

## User Personas
1. **Amateur Radio Operators (HAMs)** - Design custom antennas for various bands
2. **Antenna Engineers** - Professional RF design and analysis
3. **Radio Hobbyists** - Learning antenna theory and experimentation
4. **RF Enthusiasts** - Building and optimizing directional antennas

## Core Requirements (Static)
1. Multi-element antenna design with drag-and-drop element management
2. Real-time 2D antenna visualization (boom layout, top view)
3. Smith Chart impedance display with normalized impedance
4. SWR vs frequency graph with sweep capability
5. Beam pattern polar diagram (azimuth)
6. Take-off angle/elevation pattern display
7. Element editor (add/remove/reorder elements)
8. MININEC-3 moment method calculation engine
9. Design save/load from MongoDB
10. Multiple antenna type presets

## What's Been Implemented

### Backend (FastAPI + MongoDB)
- ✅ MININEC-3 moment method calculation engine using scipy
- ✅ Wire segmentation with tapering
- ✅ Impedance matrix calculation
- ✅ Current distribution analysis
- ✅ Far field pattern calculation
- ✅ SWR, Gain, F/B ratio computation
- ✅ Antenna presets (Yagi, Dipole, Quad, Log-Periodic)
- ✅ CRUD API for antenna designs
- ✅ Frequency sweep calculations

### Frontend (React + D3 + Recharts)
- ✅ Dashboard with high-density grid layout
- ✅ Configuration panel (antenna type, frequency, height, ground)
- ✅ Element editor with add/remove/edit capabilities
- ✅ Antenna top view visualization (D3)
- ✅ Smith Chart with resistance/reactance circles (D3)
- ✅ SWR & Impedance charts (Recharts)
- ✅ Beam pattern polar diagram (D3)
- ✅ Take-off angle elevation display (D3)
- ✅ Results panel with key metrics
- ✅ Design save/load functionality
- ✅ Saved designs page

### Design System
- Dark mode engineering aesthetic
- Barlow Condensed headings, JetBrains Mono for data
- Cyan primary accent (#06b6d4)
- Element color coding (Amber: Reflector, Cyan: Driven, Green: Director)

## P0/P1/P2 Features Remaining

### P0 (Critical)
- None - Core functionality complete

### P1 (Important)
- [ ] PDF/Image export functionality
- [ ] Design import/export as .maa file format
- [ ] Optimization routine for SWR minimization
- [ ] Ground reflection improvements for accuracy
- [ ] Multiple source/load support

### P2 (Nice to Have)
- [ ] 3D antenna visualization
- [ ] Element taper schedule support
- [ ] Multiple ground types (Sommerfeld-Norton)
- [ ] Near field visualization
- [ ] Matching network calculator
- [ ] Design comparison feature
- [ ] Design sharing/export

## Architecture
```
/app/
├── backend/
│   └── server.py              # FastAPI + MININEC-3 engine
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx  # Main design workspace
│   │   │   └── SavedDesigns.jsx
│   │   ├── components/
│   │   │   ├── AntennaTopView.jsx  # D3 antenna layout
│   │   │   ├── SmithChart.jsx      # D3 Smith chart
│   │   │   ├── SWRChart.jsx        # Recharts SWR/Z
│   │   │   ├── BeamPattern.jsx     # D3 polar pattern
│   │   │   ├── TakeoffAngle.jsx    # D3 elevation
│   │   │   └── ResultsPanel.jsx    # Key metrics
│   │   └── App.js
└── memory/
    └── PRD.md
```

## Next Action Items
1. Fine-tune calculation engine for improved accuracy
2. Add PDF export with jsPDF
3. Implement design optimization feature
4. Add wire taper schedule support
5. Consider adding 3D visualization with Three.js

---
*Last Updated: January 2026*
