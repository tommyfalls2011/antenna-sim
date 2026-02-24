from fastapi import FastAPI, APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone
import numpy as np
from scipy import linalg
import math
import io
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app
app = FastAPI()
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Constants
SPEED_OF_LIGHT = 299792458  # m/s
Z0 = 376.730313668  # Free space impedance

# ============= MODELS =============

class WireElement(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    x1: float = 0.0
    y1: float = 0.0
    z1: float = 0.0
    x2: float = 0.0
    y2: float = 0.0
    z2: float = 0.0
    radius: float = 0.001  # meters (1mm default)
    segments: int = 11
    element_type: str = "director"  # reflector, driven, director

class Source(BaseModel):
    wire_id: str
    position: float = 0.5  # 0.0-1.0, center by default
    voltage: float = 1.0
    phase: float = 0.0

class Load(BaseModel):
    wire_id: str
    position: float = 0.5
    load_type: str = "RLC"  # RLC, R+jX
    resistance: float = 0.0
    inductance: float = 0.0  # uH
    capacitance: float = 0.0  # pF

class AntennaDesign(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str = ""
    antenna_type: str = "yagi"  # yagi, dipole, quad, log-periodic, custom
    frequency: float = 144.0  # MHz
    wires: List[WireElement] = []
    sources: List[Source] = []
    loads: List[Load] = []
    height: float = 10.0  # meters above ground
    ground_type: str = "free_space"  # free_space, perfect, real
    ground_conductivity: float = 5.0  # mS/m
    ground_permittivity: float = 13.0
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class AntennaDesignCreate(BaseModel):
    name: str
    description: str = ""
    antenna_type: str = "yagi"
    frequency: float = 144.0
    wires: List[WireElement] = []
    sources: List[Source] = []
    loads: List[Load] = []
    height: float = 10.0
    ground_type: str = "free_space"
    ground_conductivity: float = 5.0
    ground_permittivity: float = 13.0

class CalculationRequest(BaseModel):
    design: AntennaDesignCreate
    freq_start: Optional[float] = None
    freq_end: Optional[float] = None
    freq_steps: int = 21

class FarFieldPoint(BaseModel):
    azimuth: float
    elevation: float
    gain_v: float
    gain_h: float
    gain_total: float

class CalculationResult(BaseModel):
    frequency: float
    impedance_real: float
    impedance_imag: float
    swr: float
    gain: float
    gain_dbd: float
    fb_ratio: float
    elevation_angle: float
    bandwidth_2_1: Optional[float] = None
    currents: List[Dict[str, Any]] = []
    far_field_h: List[FarFieldPoint] = []
    far_field_v: List[FarFieldPoint] = []
    smith_chart_point: Dict[str, float] = {}

# ============= ANTENNA CALCULATION ENGINE (MININEC-3 Style) =============

class AntennaCalculator:
    """MININEC-3 moment method based antenna calculator"""
    
    def __init__(self, frequency: float, wires: List[WireElement], sources: List[Source], 
                 height: float = 10.0, ground_type: str = "free_space"):
        self.frequency = frequency * 1e6  # Convert MHz to Hz
        self.wavelength = SPEED_OF_LIGHT / self.frequency
        self.k = 2 * np.pi / self.wavelength  # Wave number
        self.wires = wires
        self.sources = sources
        self.height = height
        self.ground_type = ground_type
        self.segments = []
        self.pulses = []
        
    def _create_segments(self):
        """Create wire segments with tapering for moment method"""
        self.segments = []
        for wire in self.wires:
            dx = wire.x2 - wire.x1
            dy = wire.y2 - wire.y1
            dz = wire.z2 - wire.z1
            length = np.sqrt(dx**2 + dy**2 + dz**2)
            n_seg = max(wire.segments, int(length / (self.wavelength / 20)))
            
            for i in range(n_seg):
                t0 = i / n_seg
                t1 = (i + 1) / n_seg
                seg = {
                    'wire_id': wire.id,
                    'x1': wire.x1 + dx * t0,
                    'y1': wire.y1 + dy * t0,
                    'z1': wire.z1 + dz * t0,
                    'x2': wire.x1 + dx * t1,
                    'y2': wire.y1 + dy * t1,
                    'z2': wire.z1 + dz * t1,
                    'radius': wire.radius,
                    'length': length / n_seg,
                    'center_x': wire.x1 + dx * (t0 + t1) / 2,
                    'center_y': wire.y1 + dy * (t0 + t1) / 2,
                    'center_z': wire.z1 + dz * (t0 + t1) / 2 + self.height,
                }
                self.segments.append(seg)
        
        # Create pulses at segment junctions
        self.pulses = []
        for i, seg in enumerate(self.segments):
            self.pulses.append({
                'index': i,
                'x': seg['center_x'],
                'y': seg['center_y'],
                'z': seg['center_z'],
                'length': seg['length'],
                'radius': seg['radius'],
                'wire_id': seg['wire_id']
            })
    
    def _green_function(self, r: float) -> complex:
        """Free space Green's function"""
        if r < 1e-10:
            return 0j
        return np.exp(-1j * self.k * r) / (4 * np.pi * r)
    
    def _mutual_impedance(self, pulse_m: dict, pulse_n: dict) -> complex:
        """Calculate mutual impedance between two pulses using simplified EMF method"""
        dx = pulse_m['x'] - pulse_n['x']
        dy = pulse_m['y'] - pulse_n['y']
        dz = pulse_m['z'] - pulse_n['z']
        r = np.sqrt(dx**2 + dy**2 + dz**2)
        
        if r < 1e-10:
            # Self impedance approximation
            a = pulse_m['radius']
            L = pulse_m['length']
            # Improved self-impedance using King-Middleton
            psi = 2 * np.log(L / a) - 1
            Z_self = 1j * Z0 / (2 * np.pi) * self.k * L * (psi - 1j * np.pi/2)
            return Z_self
        
        # Mutual impedance using induced EMF
        L_m = pulse_m['length']
        L_n = pulse_n['length']
        
        G = self._green_function(r)
        Z_mutual = 1j * self.k * Z0 * L_m * L_n * G
        
        # Ground reflection for real ground
        if self.ground_type != "free_space":
            z_image = -pulse_n['z']
            dz_img = pulse_m['z'] - z_image
            r_img = np.sqrt(dx**2 + dy**2 + dz_img**2)
            G_img = self._green_function(r_img)
            
            if self.ground_type == "perfect":
                reflection = -1.0
            else:
                reflection = -0.7  # Approximation for real ground
            
            Z_mutual += reflection * 1j * self.k * Z0 * L_m * L_n * G_img
        
        return Z_mutual
    
    def _build_impedance_matrix(self) -> np.ndarray:
        """Build the impedance matrix [Z]"""
        n = len(self.pulses)
        Z = np.zeros((n, n), dtype=complex)
        
        for m in range(n):
            for n_idx in range(n):
                Z[m, n_idx] = self._mutual_impedance(self.pulses[m], self.pulses[n_idx])
        
        return Z
    
    def _build_excitation_vector(self) -> np.ndarray:
        """Build the excitation voltage vector [V]"""
        n = len(self.pulses)
        V = np.zeros(n, dtype=complex)
        
        for source in self.sources:
            # Find the pulse closest to source position
            for i, pulse in enumerate(self.pulses):
                if pulse['wire_id'] == source.wire_id:
                    # Simple center-fed source
                    wire = next((w for w in self.wires if w.id == source.wire_id), None)
                    if wire:
                        wire_center_y = (wire.y1 + wire.y2) / 2
                        if abs(pulse['y'] - wire_center_y) < pulse['length']:
                            V[i] = source.voltage * np.exp(1j * np.radians(source.phase))
                            break
        
        return V
    
    def _calculate_far_field(self, currents: np.ndarray, theta: float, phi: float) -> tuple:
        """Calculate far field at given angles (theta=elevation from horizon, phi=azimuth)"""
        theta_rad = np.radians(90 - theta)  # Convert to standard spherical
        phi_rad = np.radians(phi)
        
        # Direction unit vector
        kx = np.sin(theta_rad) * np.cos(phi_rad)
        ky = np.sin(theta_rad) * np.sin(phi_rad)
        kz = np.cos(theta_rad)
        
        E_theta = 0j
        E_phi = 0j
        
        for i, pulse in enumerate(self.pulses):
            # Phase from pulse position
            phase = self.k * (pulse['x'] * kx + pulse['y'] * ky + pulse['z'] * kz)
            
            # Current contribution
            I = currents[i] * pulse['length']
            
            # Simple dipole radiation pattern
            E_theta += I * np.exp(1j * phase) * np.sin(theta_rad)
            E_phi += I * np.exp(1j * phase) * np.cos(theta_rad)
        
        return E_theta, E_phi
    
    def calculate(self) -> CalculationResult:
        """Main calculation routine"""
        self._create_segments()
        
        if len(self.pulses) == 0:
            return self._empty_result()
        
        # Build and solve matrix equation [Z][I] = [V]
        Z_matrix = self._build_impedance_matrix()
        V_vector = self._build_excitation_vector()
        
        try:
            I_vector = linalg.solve(Z_matrix, V_vector)
        except Exception as e:
            logger.error(f"Matrix solve failed: {e}")
            return self._empty_result()
        
        # Calculate input impedance at feed point
        feed_idx = np.argmax(np.abs(V_vector))
        if np.abs(I_vector[feed_idx]) > 1e-12:
            Z_in = V_vector[feed_idx] / I_vector[feed_idx]
        else:
            Z_in = 50 + 0j
        
        R_in = Z_in.real
        X_in = Z_in.imag
        
        # Calculate SWR (50 ohm reference)
        Z0_ref = 50.0
        gamma = (Z_in - Z0_ref) / (Z_in + Z0_ref)
        swr = (1 + np.abs(gamma)) / (1 - np.abs(gamma))
        swr = min(swr, 99.9)
        
        # Calculate far field pattern
        far_field_h = []
        far_field_v = []
        max_gain = -999
        max_elevation = 0
        
        # Horizontal pattern at peak elevation
        for az in range(0, 360, 5):
            for el in [0, 5, 10, 15, 20, 30, 45, 60, 90]:
                E_theta, E_phi = self._calculate_far_field(I_vector, el, az)
                power = np.abs(E_theta)**2 + np.abs(E_phi)**2
                gain_db = 10 * np.log10(max(power, 1e-20)) + 2.15  # Approximate dBi
                
                if gain_db > max_gain:
                    max_gain = gain_db
                    max_elevation = el
        
        # Horizontal pattern at peak elevation
        for az in range(0, 360, 2):
            E_theta, E_phi = self._calculate_far_field(I_vector, max_elevation, az)
            power_v = np.abs(E_theta)**2
            power_h = np.abs(E_phi)**2
            power_total = power_v + power_h
            
            far_field_h.append(FarFieldPoint(
                azimuth=az,
                elevation=max_elevation,
                gain_v=10 * np.log10(max(power_v, 1e-20)) + 2.15,
                gain_h=10 * np.log10(max(power_h, 1e-20)) + 2.15,
                gain_total=10 * np.log10(max(power_total, 1e-20)) + 2.15
            ))
        
        # Vertical pattern at azimuth 0
        for el in range(-5, 91, 2):
            E_theta, E_phi = self._calculate_far_field(I_vector, el, 0)
            power_v = np.abs(E_theta)**2
            power_h = np.abs(E_phi)**2
            power_total = power_v + power_h
            
            far_field_v.append(FarFieldPoint(
                azimuth=0,
                elevation=el,
                gain_v=10 * np.log10(max(power_v, 1e-20)) + 2.15,
                gain_h=10 * np.log10(max(power_h, 1e-20)) + 2.15,
                gain_total=10 * np.log10(max(power_total, 1e-20)) + 2.15
            ))
        
        # Calculate F/B ratio
        E_front, _ = self._calculate_far_field(I_vector, max_elevation, 0)
        E_back, _ = self._calculate_far_field(I_vector, max_elevation, 180)
        fb_ratio = 20 * np.log10(max(np.abs(E_front) / max(np.abs(E_back), 1e-12), 0.01))
        fb_ratio = min(max(fb_ratio, 0), 50)
        
        # Smith chart normalized impedance
        z_norm_real = R_in / Z0_ref
        z_norm_imag = X_in / Z0_ref
        
        # Current distribution
        currents = []
        for i, pulse in enumerate(self.pulses):
            currents.append({
                'x': pulse['x'],
                'y': pulse['y'],
                'z': pulse['z'] - self.height,
                'magnitude': float(np.abs(I_vector[i])),
                'phase': float(np.degrees(np.angle(I_vector[i]))),
                'wire_id': pulse['wire_id']
            })
        
        return CalculationResult(
            frequency=self.frequency / 1e6,
            impedance_real=float(R_in),
            impedance_imag=float(X_in),
            swr=float(swr),
            gain=float(max_gain),
            gain_dbd=float(max_gain - 2.15),
            fb_ratio=float(fb_ratio),
            elevation_angle=float(max_elevation),
            currents=currents,
            far_field_h=far_field_h,
            far_field_v=far_field_v,
            smith_chart_point={
                'real': float(z_norm_real),
                'imag': float(z_norm_imag),
                'gamma_real': float(gamma.real),
                'gamma_imag': float(gamma.imag),
                'gamma_mag': float(np.abs(gamma)),
                'gamma_angle': float(np.degrees(np.angle(gamma)))
            }
        )
    
    def _empty_result(self) -> CalculationResult:
        return CalculationResult(
            frequency=self.frequency / 1e6,
            impedance_real=50.0,
            impedance_imag=0.0,
            swr=1.0,
            gain=0.0,
            gain_dbd=-2.15,
            fb_ratio=0.0,
            elevation_angle=0.0,
            currents=[],
            far_field_h=[],
            far_field_v=[],
            smith_chart_point={'real': 1.0, 'imag': 0.0, 'gamma_real': 0, 'gamma_imag': 0, 'gamma_mag': 0, 'gamma_angle': 0}
        )

# ============= ANTENNA PRESETS =============

def create_yagi_preset(frequency: float, num_elements: int = 3) -> List[WireElement]:
    """Create a Yagi-Uda antenna preset"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    elements = []
    
    # Reflector (slightly longer than dipole)
    reflector_length = wavelength * 0.495
    elements.append(WireElement(
        x1=0, y1=-reflector_length/2, z1=0,
        x2=0, y2=reflector_length/2, z2=0,
        radius=wavelength * 0.001,
        element_type="reflector"
    ))
    
    # Driven element (dipole)
    driven_length = wavelength * 0.47
    spacing = wavelength * 0.2
    elements.append(WireElement(
        x1=spacing, y1=-driven_length/2, z1=0,
        x2=spacing, y2=driven_length/2, z2=0,
        radius=wavelength * 0.001,
        element_type="driven"
    ))
    
    # Directors (shorter)
    director_length = wavelength * 0.44
    for i in range(num_elements - 2):
        dir_spacing = spacing + wavelength * 0.25 * (i + 1)
        elements.append(WireElement(
            x1=dir_spacing, y1=-director_length/2, z1=0,
            x2=dir_spacing, y2=director_length/2, z2=0,
            radius=wavelength * 0.001,
            element_type="director"
        ))
        director_length *= 0.97  # Each director slightly shorter
    
    return elements

def create_dipole_preset(frequency: float) -> List[WireElement]:
    """Create a simple dipole antenna"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    dipole_length = wavelength * 0.47
    
    return [WireElement(
        x1=0, y1=-dipole_length/2, z1=0,
        x2=0, y2=dipole_length/2, z2=0,
        radius=wavelength * 0.001,
        element_type="driven"
    )]

def create_quad_preset(frequency: float) -> List[WireElement]:
    """Create a quad loop antenna"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    side = wavelength / 4
    
    # Single quad loop (4 wires forming a square)
    elements = [
        WireElement(x1=0, y1=-side/2, z1=-side/2, x2=0, y2=side/2, z2=-side/2, radius=wavelength*0.001, element_type="driven"),
        WireElement(x1=0, y1=side/2, z1=-side/2, x2=0, y2=side/2, z2=side/2, radius=wavelength*0.001, element_type="driven"),
        WireElement(x1=0, y1=side/2, z1=side/2, x2=0, y2=-side/2, z2=side/2, radius=wavelength*0.001, element_type="driven"),
        WireElement(x1=0, y1=-side/2, z1=side/2, x2=0, y2=-side/2, z2=-side/2, radius=wavelength*0.001, element_type="driven"),
    ]
    return elements

def create_log_periodic_preset(frequency: float) -> List[WireElement]:
    """Create a log-periodic dipole array"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    tau = 0.9  # Design ratio
    sigma = 0.15  # Spacing ratio
    
    elements = []
    L = wavelength * 0.47  # Start length
    d = 0  # Position
    
    for i in range(5):
        elements.append(WireElement(
            x1=d, y1=-L/2, z1=0,
            x2=d, y2=L/2, z2=0,
            radius=wavelength * 0.001,
            element_type="driven" if i == 2 else "director"
        ))
        spacing = sigma * L
        d += spacing
        L *= tau
    
    return elements

# ============= API ROUTES =============

@api_router.get("/")
async def root():
    return {"message": "Antenna Design Pro API", "version": "1.0.0"}

@api_router.get("/designs", response_model=List[AntennaDesign])
async def get_designs():
    """Get all saved antenna designs"""
    designs = await db.antenna_designs.find({}, {"_id": 0}).to_list(100)
    for design in designs:
        if isinstance(design.get('created_at'), str):
            design['created_at'] = datetime.fromisoformat(design['created_at'])
        if isinstance(design.get('updated_at'), str):
            design['updated_at'] = datetime.fromisoformat(design['updated_at'])
    return designs

@api_router.get("/designs/{design_id}", response_model=AntennaDesign)
async def get_design(design_id: str):
    """Get a single antenna design"""
    design = await db.antenna_designs.find_one({"id": design_id}, {"_id": 0})
    if not design:
        raise HTTPException(status_code=404, detail="Design not found")
    if isinstance(design.get('created_at'), str):
        design['created_at'] = datetime.fromisoformat(design['created_at'])
    if isinstance(design.get('updated_at'), str):
        design['updated_at'] = datetime.fromisoformat(design['updated_at'])
    return design

@api_router.post("/designs", response_model=AntennaDesign)
async def create_design(design: AntennaDesignCreate):
    """Create a new antenna design"""
    design_obj = AntennaDesign(**design.model_dump())
    doc = design_obj.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    doc['updated_at'] = doc['updated_at'].isoformat()
    
    # Convert wire elements
    doc['wires'] = [w.model_dump() if hasattr(w, 'model_dump') else w for w in doc['wires']]
    doc['sources'] = [s.model_dump() if hasattr(s, 'model_dump') else s for s in doc['sources']]
    doc['loads'] = [l.model_dump() if hasattr(l, 'model_dump') else l for l in doc['loads']]
    
    await db.antenna_designs.insert_one(doc)
    return design_obj

@api_router.put("/designs/{design_id}", response_model=AntennaDesign)
async def update_design(design_id: str, design: AntennaDesignCreate):
    """Update an existing antenna design"""
    existing = await db.antenna_designs.find_one({"id": design_id})
    if not existing:
        raise HTTPException(status_code=404, detail="Design not found")
    
    update_data = design.model_dump()
    update_data['updated_at'] = datetime.now(timezone.utc).isoformat()
    update_data['wires'] = [w.model_dump() if hasattr(w, 'model_dump') else w for w in update_data['wires']]
    update_data['sources'] = [s.model_dump() if hasattr(s, 'model_dump') else s for s in update_data['sources']]
    update_data['loads'] = [l.model_dump() if hasattr(l, 'model_dump') else l for l in update_data['loads']]
    
    await db.antenna_designs.update_one({"id": design_id}, {"$set": update_data})
    
    updated = await db.antenna_designs.find_one({"id": design_id}, {"_id": 0})
    if isinstance(updated.get('created_at'), str):
        updated['created_at'] = datetime.fromisoformat(updated['created_at'])
    if isinstance(updated.get('updated_at'), str):
        updated['updated_at'] = datetime.fromisoformat(updated['updated_at'])
    return updated

@api_router.delete("/designs/{design_id}")
async def delete_design(design_id: str):
    """Delete an antenna design"""
    result = await db.antenna_designs.delete_one({"id": design_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Design not found")
    return {"message": "Design deleted successfully"}

@api_router.post("/calculate", response_model=List[CalculationResult])
async def calculate_antenna(request: CalculationRequest):
    """Calculate antenna characteristics"""
    design = request.design
    
    if len(design.wires) == 0:
        raise HTTPException(status_code=400, detail="No wire elements defined")
    
    # Convert wires to WireElement objects
    wires = [WireElement(**w) if isinstance(w, dict) else w for w in design.wires]
    
    # Create default source if none provided
    sources = design.sources
    if len(sources) == 0:
        # Find driven element
        driven_wire = next((w for w in wires if w.element_type == "driven"), wires[0])
        sources = [Source(wire_id=driven_wire.id)]
    else:
        sources = [Source(**s) if isinstance(s, dict) else s for s in sources]
    
    results = []
    
    if request.freq_start and request.freq_end:
        # Frequency sweep
        freqs = np.linspace(request.freq_start, request.freq_end, request.freq_steps)
        for freq in freqs:
            calc = AntennaCalculator(freq, wires, sources, design.height, design.ground_type)
            results.append(calc.calculate())
    else:
        # Single frequency
        calc = AntennaCalculator(design.frequency, wires, sources, design.height, design.ground_type)
        results.append(calc.calculate())
    
    return results

@api_router.get("/presets/{preset_type}")
async def get_preset(preset_type: str, frequency: float = 144.0, elements: int = 3):
    """Get antenna preset configuration"""
    if preset_type == "yagi":
        wires = create_yagi_preset(frequency, elements)
    elif preset_type == "dipole":
        wires = create_dipole_preset(frequency)
    elif preset_type == "quad":
        wires = create_quad_preset(frequency)
    elif preset_type == "log-periodic":
        wires = create_log_periodic_preset(frequency)
    else:
        raise HTTPException(status_code=400, detail="Unknown preset type")
    
    # Find driven element for source
    driven_wire = next((w for w in wires if w.element_type == "driven"), wires[0])
    
    return {
        "wires": [w.model_dump() for w in wires],
        "sources": [{"wire_id": driven_wire.id, "position": 0.5, "voltage": 1.0, "phase": 0.0}]
    }

# Include router
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
