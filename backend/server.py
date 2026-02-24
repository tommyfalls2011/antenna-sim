from fastapi import FastAPI, APIRouter, HTTPException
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
from scipy import linalg, integrate
import math

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI()
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

# Constants (MMANA-GAL style)
SPEED_OF_LIGHT = 299792458.0  # m/s
MU_0 = 4 * np.pi * 1e-7  # Permeability of free space
EPSILON_0 = 8.854187817e-12  # Permittivity of free space
Z0_FREE = 376.730313668  # Free space impedance (ohms)
MIN_FREQ_MHZ = 25  # Minimum frequency (MHz)
MAX_FREQ_MHZ = 450  # Maximum frequency (MHz)

# ============= MODELS (MMANA-GAL Style) =============

class WireElement(BaseModel):
    """Wire definition matching MMANA-GAL format: X1,Y1,Z1,X2,Y2,Z2,R,SEG"""
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    x1: float = 0.0  # X-axis starting position (meters)
    y1: float = 0.0  # Y-axis starting position (meters)
    z1: float = 0.0  # Z-axis starting position (meters)
    x2: float = 0.0  # X-axis ending position (meters)
    y2: float = 0.0  # Y-axis ending position (meters)
    z2: float = 0.0  # Z-axis ending position (meters)
    radius: float = 0.001  # Wire radius in meters (R in MMANA-GAL is mm, we use m)
    segments: int = -1  # SEG: -1=tapering (default), 0=auto regular, >0=manual
    element_type: str = "director"  # reflector, driven, director

class Source(BaseModel):
    """Source definition - MMANA-GAL style: Pulse position, Phase, Voltage"""
    wire_id: str
    position: float = 0.5  # 0.0-1.0 along wire (W#C = center)
    voltage: float = 1.0  # Voltage magnitude
    phase: float = 0.0  # Phase in degrees

class Load(BaseModel):
    """Lumped constant load - MMANA-GAL style: LC, R+jX, or S-parameter"""
    wire_id: str
    position: float = 0.5
    load_type: str = "LC"  # LC, RjX, S
    resistance: float = 0.0  # R in ohms
    reactance: float = 0.0  # jX in ohms (for RjX type)
    inductance: float = 0.0  # L in uH (for LC type)
    capacitance: float = 0.0  # C in pF (for LC type)
    q_factor: float = 0.0  # Q (0 = lossless)

class SegmentationParams(BaseModel):
    """MMANA-GAL segmentation parameters"""
    dm1: int = 400  # Start interval for tapering (lambda/DM1)
    dm2: int = 40   # End interval for tapering (lambda/DM2)
    sc: float = 2.0  # Easing parameter (1 < SC < 3)
    ec: int = 1     # Number of DM1 segments at tapering end

class AntennaDesign(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str = ""
    antenna_type: str = "yagi"
    frequency: float = 144.0  # MHz
    wires: List[WireElement] = []
    sources: List[Source] = []
    loads: List[Load] = []
    height: float = 10.0  # Add height (meters above ground)
    ground_type: str = "free_space"  # free_space, perfect, real
    ground_conductivity: float = 5.0  # mS/m (for real ground)
    ground_permittivity: float = 13.0  # Dielectric constant
    segmentation: SegmentationParams = Field(default_factory=SegmentationParams)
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
    segmentation: Optional[SegmentationParams] = None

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

class GammaMatchRequest(BaseModel):
    impedance_real: float
    impedance_imag: float
    frequency_mhz: float
    element_diameter_m: float
    element_half_length_m: float
    rod_diameter_m: Optional[float] = None
    z0_target: float = 50.0

class GammaMatchResult(BaseModel):
    rod_length_m: float
    rod_spacing_m: float
    rod_diameter_m: float
    capacitor_pF: float
    swr_matched: float
    z_matched_real: float
    z_matched_imag: float
    step_up_ratio: float
    z_gamma_ohms: float

# ============= MMANA-GAL STYLE CALCULATION ENGINE =============

class MMANACalculator:
    """
    MMANA-GAL style antenna calculator based on MININEC-3 moment method.
    
    Key MMANA-GAL characteristics implemented:
    - Tapering segmentation for improved accuracy
    - EMF method for impedance matrix
    - Far field calculation with ground reflection
    - F/B ratio calculation over rear sector
    """
    
    def __init__(self, frequency: float, wires: List[WireElement], sources: List[Source],
                 loads: List[Load] = None, height: float = 10.0, ground_type: str = "free_space",
                 ground_conductivity: float = 5.0, ground_permittivity: float = 13.0,
                 segmentation: SegmentationParams = None):
        
        self.freq_mhz = frequency
        self.frequency = frequency * 1e6  # Hz
        self.wavelength = SPEED_OF_LIGHT / self.frequency
        self.k = 2 * np.pi / self.wavelength  # Wave number
        self.omega = 2 * np.pi * self.frequency
        
        self.wires = wires
        self.sources = sources
        self.loads = loads or []
        self.height = height
        self.ground_type = ground_type
        self.ground_conductivity = ground_conductivity * 1e-3  # Convert mS/m to S/m
        self.ground_permittivity = ground_permittivity
        
        self.seg_params = segmentation or SegmentationParams()
        
        self.segments = []
        self.pulses = []
        self.n_pulses = 0
        
    def _apply_tapering(self, wire_length: float, n_base: int) -> List[float]:
        """
        MMANA-GAL tapering segmentation.
        Segment lengths vary from (lambda/(SC*DM1)) to (lambda/DM2)
        """
        dm1 = self.seg_params.dm1
        dm2 = self.seg_params.dm2
        sc = self.seg_params.sc
        
        min_seg = self.wavelength / (sc * dm1)
        max_seg = self.wavelength / dm2
        
        # Generate tapered segment lengths
        segments = []
        total_length = 0
        position = 0
        
        # Use tapering from both ends toward center
        half_length = wire_length / 2
        half_segments = []
        
        current_seg = min_seg
        while total_length < half_length:
            seg_len = min(current_seg, half_length - total_length)
            half_segments.append(seg_len)
            total_length += seg_len
            # Gradually increase segment length
            current_seg = min(current_seg * sc, max_seg)
        
        # Mirror for full wire (center-symmetric)
        segments = half_segments[::-1] + half_segments
        
        return segments
    
    def _create_segments(self):
        """Create wire segments with MMANA-GAL style tapering"""
        self.segments = []
        
        for wire in self.wires:
            dx = wire.x2 - wire.x1
            dy = wire.y2 - wire.y1
            dz = wire.z2 - wire.z1
            wire_length = np.sqrt(dx**2 + dy**2 + dz**2)
            
            if wire_length < 1e-10:
                continue
            
            # Direction unit vector
            ux = dx / wire_length
            uy = dy / wire_length
            uz = dz / wire_length
            
            # Determine segmentation
            if wire.segments == -1:
                # Tapering segmentation (MMANA-GAL default)
                min_segs = max(5, int(wire_length / (self.wavelength / 10)))
                seg_lengths = self._apply_tapering(wire_length, min_segs)
            elif wire.segments == 0:
                # Auto regular segmentation
                n_seg = max(5, int(wire_length / (self.wavelength / 20)))
                seg_lengths = [wire_length / n_seg] * n_seg
            else:
                # Manual segmentation
                n_seg = wire.segments
                seg_lengths = [wire_length / n_seg] * n_seg
            
            # Normalize segment lengths to match wire length
            total = sum(seg_lengths)
            seg_lengths = [s * wire_length / total for s in seg_lengths]
            
            # Create segments
            position = 0
            for i, seg_len in enumerate(seg_lengths):
                t0 = position / wire_length
                t1 = (position + seg_len) / wire_length
                tc = (t0 + t1) / 2
                
                seg = {
                    'wire_id': wire.id,
                    'wire_idx': self.wires.index(wire),
                    'seg_idx': i,
                    'x1': wire.x1 + dx * t0,
                    'y1': wire.y1 + dy * t0,
                    'z1': wire.z1 + dz * t0,
                    'x2': wire.x1 + dx * t1,
                    'y2': wire.y1 + dy * t1,
                    'z2': wire.z1 + dz * t1,
                    'center_x': wire.x1 + dx * tc,
                    'center_y': wire.y1 + dy * tc,
                    'center_z': wire.z1 + dz * tc + self.height,
                    'length': seg_len,
                    'radius': wire.radius,
                    'ux': ux,
                    'uy': uy,
                    'uz': uz,
                }
                self.segments.append(seg)
                position += seg_len
        
        # Create pulses at segment centers (MININEC pulse model)
        self.pulses = []
        for i, seg in enumerate(self.segments):
            self.pulses.append({
                'index': i,
                'x': seg['center_x'],
                'y': seg['center_y'],
                'z': seg['center_z'],
                'length': seg['length'],
                'radius': seg['radius'],
                'ux': seg['ux'],
                'uy': seg['uy'],
                'uz': seg['uz'],
                'wire_id': seg['wire_id'],
                'wire_idx': seg['wire_idx'],
            })
        
        self.n_pulses = len(self.pulses)
    
    def _wire_length(self, wire):
        """Calculate wire element length"""
        dx = wire.x2 - wire.x1
        dy = wire.y2 - wire.y1
        dz = wire.z2 - wire.z1
        return np.sqrt(dx*dx + dy*dy + dz*dz)

    def _wire_center(self, wire):
        """Get wire element center point"""
        return ((wire.x1 + wire.x2) / 2, (wire.y1 + wire.y2) / 2, (wire.z1 + wire.z2) / 2)

    def _wire_direction(self, wire):
        """Get wire element direction unit vector"""
        dx = wire.x2 - wire.x1
        dy = wire.y2 - wire.y1
        dz = wire.z2 - wire.z1
        L = np.sqrt(dx*dx + dy*dy + dz*dz)
        if L < 1e-10:
            return (0, 0, 1)
        return (dx / L, dy / L, dz / L)

    def _element_separation(self, wire_a, wire_b):
        """Calculate perpendicular separation and axial offset between two parallel elements"""
        ca = self._wire_center(wire_a)
        cb = self._wire_center(wire_b)
        ua = self._wire_direction(wire_a)

        vx = cb[0] - ca[0]
        vy = cb[1] - ca[1]
        vz = cb[2] - ca[2]

        offset = vx * ua[0] + vy * ua[1] + vz * ua[2]

        v_sq = vx * vx + vy * vy + vz * vz
        d = np.sqrt(max(v_sq - offset * offset, 1e-12))
        return d, offset

    def _emf_self_impedance(self, half_length, radius):
        """
        Self-impedance of a center-fed thin dipole using the Induced EMF method.
        
        Z = (j * eta / (4*pi*sin^2(kh))) * integral_{-h}^{h} sin(k(h-|z|)) *
            [exp(-jkR1)/R1 + exp(-jkR2)/R2 - 2*cos(kh)*exp(-jkR0)/R0] dz
        
        For a half-wave dipole (h=lambda/4), this gives Z ~ 73 + j42 ohms.
        """
        k = self.k
        h = half_length
        a = max(radius, 1e-6)
        kh = k * h
        cos_kh = np.cos(kh)
        sin_kh = np.sin(kh)

        if abs(sin_kh) < 0.01:
            h *= 0.995
            kh = k * h
            cos_kh = np.cos(kh)
            sin_kh = np.sin(kh)

        def integrand_re(z):
            R0 = np.sqrt(a * a + z * z)
            R1 = np.sqrt(a * a + (z - h) ** 2)
            R2 = np.sqrt(a * a + (z + h) ** 2)
            sf = np.sin(k * (h - abs(z)))
            return sf * (np.cos(k * R1) / R1 + np.cos(k * R2) / R2 - 2 * cos_kh * np.cos(k * R0) / R0)

        def integrand_im(z):
            R0 = np.sqrt(a * a + z * z)
            R1 = np.sqrt(a * a + (z - h) ** 2)
            R2 = np.sqrt(a * a + (z + h) ** 2)
            sf = np.sin(k * (h - abs(z)))
            return sf * (-np.sin(k * R1) / R1 - np.sin(k * R2) / R2 + 2 * cos_kh * np.sin(k * R0) / R0)

        I_re, _ = integrate.quad(integrand_re, -h, h, points=[0], limit=200)
        I_im, _ = integrate.quad(integrand_im, -h, h, points=[0], limit=200)

        factor = Z0_FREE / (4 * np.pi * sin_kh ** 2)
        Z = factor * (-I_im + 1j * I_re)
        return Z

    def _emf_mutual_impedance(self, h1, h2, d, offset=0.0):
        """
        Mutual impedance between two parallel center-fed dipoles (Induced EMF method).
        
        Element 1: half-length h1
        Element 2: half-length h2
        d: perpendicular (boom) separation
        offset: axial offset between centers (0 for standard Yagi)
        """
        k = self.k
        cos_kh1 = np.cos(k * h1)
        sin_kh1 = np.sin(k * h1)
        sin_kh2 = np.sin(k * h2)

        if abs(sin_kh1) < 0.01 or abs(sin_kh2) < 0.01:
            return 0j
        if d < 1e-6:
            d = 1e-6

        def integrand_re(z):
            zo = z + offset
            R0 = np.sqrt(d * d + zo * zo)
            R1 = np.sqrt(d * d + (zo - h1) ** 2)
            R2 = np.sqrt(d * d + (zo + h1) ** 2)
            sf = np.sin(k * (h2 - abs(z)))
            return sf * (np.cos(k * R1) / R1 + np.cos(k * R2) / R2 - 2 * cos_kh1 * np.cos(k * R0) / R0)

        def integrand_im(z):
            zo = z + offset
            R0 = np.sqrt(d * d + zo * zo)
            R1 = np.sqrt(d * d + (zo - h1) ** 2)
            R2 = np.sqrt(d * d + (zo + h1) ** 2)
            sf = np.sin(k * (h2 - abs(z)))
            return sf * (-np.sin(k * R1) / R1 - np.sin(k * R2) / R2 + 2 * cos_kh1 * np.sin(k * R0) / R0)

        I_re, _ = integrate.quad(integrand_re, -h2, h2, points=[0], limit=200)
        I_im, _ = integrate.quad(integrand_im, -h2, h2, points=[0], limit=200)

        factor = Z0_FREE / (4 * np.pi * sin_kh1 * sin_kh2)
        Z = factor * (-I_im + 1j * I_re)
        return Z

    def _build_element_impedance_matrix(self):
        """Build element-level impedance matrix using Induced EMF method"""
        N = len(self.wires)
        Z = np.zeros((N, N), dtype=complex)

        for i in range(N):
            h_i = self._wire_length(self.wires[i]) / 2
            for j in range(N):
                h_j = self._wire_length(self.wires[j]) / 2
                if i == j:
                    Z[i, j] = self._emf_self_impedance(h_i, self.wires[i].radius)
                else:
                    d, offset = self._element_separation(self.wires[i], self.wires[j])
                    Z[i, j] = self._emf_mutual_impedance(h_i, h_j, d, offset)

        # Apply lumped loads to diagonal
        for load in self.loads:
            for i, wire in enumerate(self.wires):
                if wire.id == load.wire_id:
                    if load.load_type == "RjX":
                        Z[i, i] += load.resistance + 1j * load.reactance
                    elif load.load_type == "LC":
                        omega = self.omega
                        Z_L = 1j * omega * load.inductance * 1e-6 if load.inductance > 0 else 1e12 + 0j
                        Z_C = -1j / (omega * load.capacitance * 1e-12) if load.capacitance > 0 else 1e12 + 0j
                        if load.inductance > 0 and load.capacitance > 0:
                            Z_load = (Z_L * Z_C) / (Z_L + Z_C)
                        elif load.inductance > 0:
                            Z_load = Z_L
                        else:
                            Z_load = Z_C
                        if load.q_factor > 0:
                            Z_load += abs(Z_load) / load.q_factor
                        Z[i, i] += Z_load
                    break
        return Z

    def _distribute_currents_to_segments(self, I_elements):
        """Distribute element-level currents to segments using sinusoidal current distribution"""
        I_seg = np.zeros(self.n_pulses, dtype=complex)

        for elem_idx, wire in enumerate(self.wires):
            I_elem = I_elements[elem_idx]
            wire_len = self._wire_length(wire)
            half_len = wire_len / 2
            kh = self.k * half_len
            sin_kh = np.sin(kh)
            if abs(sin_kh) < 1e-10:
                sin_kh = 1e-10

            cx, cy, cz = self._wire_center(wire)
            ux, uy, uz = self._wire_direction(wire)

            for i, pulse in enumerate(self.pulses):
                if pulse['wire_id'] == wire.id:
                    px = pulse['x'] - cx
                    py = pulse['y'] - cy
                    pz = (pulse['z'] - self.height) - cz
                    pos_along = px * ux + py * uy + pz * uz
                    arg = self.k * (half_len - abs(pos_along))
                    if arg > 0:
                        I_seg[i] = I_elem * np.sin(arg) / sin_kh
                    else:
                        I_seg[i] = 0j
        return I_seg
    
    def _calculate_far_field(self, currents: np.ndarray, theta_deg: float, phi_deg: float) -> tuple:
        """
        Calculate far field at given angles using proper ground reflection.
        For horizontal antenna, uses the standard ground reflection formula:
        E_total = E_direct * |1 + Γ * exp(j*2*k*h*sin(θ))|
        
        This creates the characteristic lobe pattern where:
        - First lobe angle ≈ arcsin(λ/(4h)) for perfect ground
        - Nulls occur when 2*h*sin(θ)/λ = 0, 1, 2, ...
        - Maxima occur when 2*h*sin(θ)/λ = 0.5, 1.5, 2.5, ...
        
        theta = elevation from horizon (0° = horizon, 90° = zenith)
        phi = azimuth (0° = +X direction, front of antenna)
        
        Returns (E_theta, E_phi) field components
        """
        # Clamp elevation to valid range
        theta_deg = max(0.1, min(90, theta_deg))
        elevation_rad = np.radians(theta_deg)
        
        # Convert to standard spherical (theta from Z-axis)
        theta_std = np.radians(90 - theta_deg)
        phi = np.radians(phi_deg)
        
        # Direction unit vectors
        sin_t = np.sin(theta_std)
        cos_t = np.cos(theta_std)
        sin_p = np.sin(phi)
        cos_p = np.cos(phi)
        
        r_hat = np.array([sin_t * cos_p, sin_t * sin_p, cos_t])
        theta_hat = np.array([cos_t * cos_p, cos_t * sin_p, -sin_t])
        phi_hat = np.array([-sin_p, cos_p, 0])
        
        E_theta = 0j
        E_phi = 0j
        
        # Calculate free-space pattern first
        for i, pulse in enumerate(self.pulses):
            r_vec = np.array([pulse['x'], pulse['y'], pulse['z'] - self.height])  # Relative to ground
            phase = self.k * np.dot(r_vec, r_hat)
            I_moment = currents[i] * pulse['length'] * np.array([pulse['ux'], pulse['uy'], pulse['uz']])
            exp_phase = np.exp(1j * phase)
            
            E_theta += np.dot(I_moment, theta_hat) * exp_phase
            E_phi += np.dot(I_moment, phi_hat) * exp_phase
        
        # Apply ground reflection factor
        if self.ground_type != "free_space":
            # Average height of antenna above ground
            avg_height = self.height
            
            # Ground reflection coefficient
            if self.ground_type == "perfect":
                # Perfect ground: Γ = -1 for horizontal polarization
                gamma = -1.0
            else:
                # Real ground: Fresnel reflection coefficient for horizontal polarization
                sin_psi = np.sin(elevation_rad)
                cos_psi = np.cos(elevation_rad)
                
                # Complex relative permittivity with conductivity
                # ε_r = ε - j*60*λ*σ (where σ is in S/m)
                epsilon_r = self.ground_permittivity - 1j * 60 * self.wavelength * self.ground_conductivity
                
                sqrt_term = np.sqrt(epsilon_r - cos_psi**2)
                gamma = (sin_psi - sqrt_term) / (sin_psi + sqrt_term)
                gamma = complex(gamma)
            
            # Ground reflection factor: F = 1 + Γ * exp(j * 2 * k * h * sin(θ))
            # This is the key formula for elevation pattern with ground reflection
            phase_diff = 2 * self.k * avg_height * np.sin(elevation_rad)
            ground_factor = 1 + gamma * np.exp(1j * phase_diff)
            
            # Apply ground reflection to horizontal polarization (dominant for horizontal antenna)
            E_phi *= ground_factor
            E_theta *= ground_factor
        
        # Scale by wave impedance factor
        scale = 1j * self.omega * MU_0 / (4 * np.pi)
        E_theta *= scale
        E_phi *= scale
        
        return E_theta, E_phi
    
    def calculate(self) -> CalculationResult:
        """Main MMANA-GAL style calculation routine"""
        self._create_segments()
        
        if self.n_pulses == 0:
            return self._empty_result()
        
        # Build element-level impedance matrix using Induced EMF method
        N_elem = len(self.wires)
        Z_elem = self._build_element_impedance_matrix()

        # Build element excitation vector
        V_elem = np.zeros(N_elem, dtype=complex)
        driven_idx = None
        for source in self.sources:
            for i, wire in enumerate(self.wires):
                if wire.id == source.wire_id:
                    V_elem[i] = source.voltage * np.exp(1j * np.radians(source.phase))
                    if driven_idx is None:
                        driven_idx = i
                    break

        if driven_idx is None:
            for i, wire in enumerate(self.wires):
                if wire.element_type == "driven":
                    V_elem[i] = 1.0
                    driven_idx = i
                    break
            if driven_idx is None:
                driven_idx = 0
                V_elem[0] = 1.0

        try:
            I_elements = linalg.solve(Z_elem, V_elem)
        except Exception as e:
            logger.error(f"Matrix solve failed: {e}")
            return self._empty_result()

        # Distribute element currents to segments for far-field calculation
        I_vector = self._distribute_currents_to_segments(I_elements)

        # Input impedance at driven element
        if abs(I_elements[driven_idx]) > 1e-15:
            Z_in = V_elem[driven_idx] / I_elements[driven_idx]
        else:
            Z_in = 50 + 0j
        
        R_in = float(np.real(Z_in))
        X_in = float(np.imag(Z_in))
        
        # SWR calculation (50 ohm reference)
        Z0_ref = 50.0
        gamma = (Z_in - Z0_ref) / (Z_in + Z0_ref)
        gamma_mag = float(np.abs(gamma))
        
        if gamma_mag < 0.999:
            swr = (1 + gamma_mag) / (1 - gamma_mag)
        else:
            swr = 99.9
        swr = min(swr, 99.9)
        
        # Far field pattern calculation
        far_field_h = []
        far_field_v = []
        
        # For horizontal antenna over ground, theoretical first lobe angle:
        # TOA = arcsin(λ / (4 * h)) for perfect ground
        # This gives us an expected angle to check against
        theoretical_toa = np.degrees(np.arcsin(min(1, self.wavelength / (4 * self.height)))) if self.height > 0 else 15
        
        # Calculate reference power for normalization
        P_total = 0
        for az in range(0, 360, 15):
            for el in range(1, 91, 5):
                E_t, E_p = self._calculate_far_field(I_vector, el, az)
                P_total += (np.abs(E_t)**2 + np.abs(E_p)**2) * np.cos(np.radians(el))
        P_ref = P_total / (24 * 18) if P_total > 0 else 1e-30
        
        # Find elevation with maximum gain at azimuth 0 (front)
        max_gain = -999
        max_elevation = theoretical_toa  # Start with theoretical estimate
        elevation_data = []
        
        for el in range(1, 91, 1):
            E_theta, E_phi = self._calculate_far_field(I_vector, el, 0)
            power = np.abs(E_theta)**2 + np.abs(E_phi)**2
            gain_db = 10 * np.log10(max(power / P_ref, 1e-30))
            elevation_data.append((el, gain_db, power))
            
            if gain_db > max_gain:
                max_gain = gain_db
                max_elevation = el
        
        # Horizontal pattern at peak elevation
        for az in range(0, 360, 2):
            E_theta, E_phi = self._calculate_far_field(I_vector, max_elevation, az)
            power_v = np.abs(E_theta)**2
            power_h = np.abs(E_phi)**2
            power_total = power_v + power_h
            
            gain_total = 10 * np.log10(max(power_total / P_ref, 1e-30))
            
            far_field_h.append(FarFieldPoint(
                azimuth=az,
                elevation=max_elevation,
                gain_v=10 * np.log10(max(power_v / P_ref, 1e-30)),
                gain_h=10 * np.log10(max(power_h / P_ref, 1e-30)),
                gain_total=gain_total
            ))
        
        # Vertical/elevation pattern — compute BOTH forward (az=0) and back (az=180)
        for az_dir in [0, 180]:
            for el in range(0, 91, 1):
                E_theta, E_phi = self._calculate_far_field(I_vector, max(el, 0.1), az_dir)
                power_v = np.abs(E_theta)**2
                power_h = np.abs(E_phi)**2
                power_total = power_v + power_h
                
                gain_total = 10 * np.log10(max(power_total / P_ref, 1e-30))
                
                far_field_v.append(FarFieldPoint(
                    azimuth=az_dir,
                    elevation=el,
                    gain_v=10 * np.log10(max(power_v / P_ref, 1e-30)),
                    gain_h=10 * np.log10(max(power_h / P_ref, 1e-30)),
                    gain_total=gain_total
                ))
        
        # Calculate actual gain at peak direction (dBi)
        E_front_t, E_front_p = self._calculate_far_field(I_vector, max_elevation, 0)
        P_front = np.abs(E_front_t)**2 + np.abs(E_front_p)**2
        gain_dbi = 10 * np.log10(max(P_front / P_ref, 1e-30))
        
        # F/B ratio (MMANA-GAL uses 120° rear sector by default)
        rear_gains = []
        for az in range(120, 241, 5):  # 120° rear sector
            E_t, E_p = self._calculate_far_field(I_vector, max_elevation, az)
            rear_gains.append(np.abs(E_t)**2 + np.abs(E_p)**2)
        
        P_back = max(rear_gains) if rear_gains else 1e-30
        fb_ratio = 10 * np.log10(max(P_front / P_back, 1e-30))
        fb_ratio = float(min(max(fb_ratio, 0), 50))
        
        # Current distribution for visualization
        currents = []
        max_current = max(np.abs(I_vector)) if len(I_vector) > 0 else 1
        for i, pulse in enumerate(self.pulses):
            currents.append({
                'x': pulse['x'],
                'y': pulse['y'],
                'z': pulse['z'] - self.height,
                'magnitude': float(np.abs(I_vector[i]) / max_current),
                'phase': float(np.degrees(np.angle(I_vector[i]))),
                'wire_id': pulse['wire_id']
            })
        
        # Smith chart point
        z_norm_real = R_in / Z0_ref
        z_norm_imag = X_in / Z0_ref
        
        return CalculationResult(
            frequency=self.freq_mhz,
            impedance_real=R_in,
            impedance_imag=X_in,
            swr=float(swr),
            gain=float(gain_dbi),
            gain_dbd=float(gain_dbi - 2.15),
            fb_ratio=fb_ratio,
            elevation_angle=float(max_elevation),
            currents=currents,
            far_field_h=far_field_h,
            far_field_v=far_field_v,
            smith_chart_point={
                'real': z_norm_real,
                'imag': z_norm_imag,
                'gamma_real': float(np.real(gamma)),
                'gamma_imag': float(np.imag(gamma)),
                'gamma_mag': gamma_mag,
                'gamma_angle': float(np.degrees(np.angle(gamma)))
            }
        )
    
    def _empty_result(self) -> CalculationResult:
        return CalculationResult(
            frequency=self.freq_mhz,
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

# ============= MMANA-GAL STYLE PRESETS =============

def create_yagi_preset(frequency: float, num_elements: int = 3) -> List[WireElement]:
    """
    Create Yagi-Uda antenna with MMANA-GAL style dimensions.
    Based on NBS/DL6WU design guidelines.
    """
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    elements = []
    
    # Element diameter (typical for VHF/UHF)
    radius = wavelength * 0.003  # ~3mm for 2m, ~1mm for 70cm
    
    # Reflector: 0.495λ, positioned at X=0
    ref_length = wavelength * 0.495
    elements.append(WireElement(
        x1=0, y1=-ref_length/2, z1=0,
        x2=0, y2=ref_length/2, z2=0,
        radius=radius,
        segments=-1,
        element_type="reflector"
    ))
    
    # Driven element: 0.473λ, spacing 0.2λ from reflector
    driven_length = wavelength * 0.473
    driven_pos = wavelength * 0.2
    elements.append(WireElement(
        x1=driven_pos, y1=-driven_length/2, z1=0,
        x2=driven_pos, y2=driven_length/2, z2=0,
        radius=radius,
        segments=-1,
        element_type="driven"
    ))
    
    # Directors (DL6WU optimized spacing)
    # D1: 0.440λ, 0.075λ from driven
    # Dn: progressive shortening and spacing
    director_data = [
        (0.440, 0.075),  # D1
        (0.435, 0.18),   # D2
        (0.430, 0.18),   # D3
        (0.425, 0.18),   # D4
        (0.420, 0.20),   # D5
        (0.415, 0.20),   # D6
    ]
    
    current_pos = driven_pos
    for i in range(min(num_elements - 2, len(director_data))):
        length_factor, spacing_factor = director_data[i]
        current_pos += wavelength * spacing_factor
        dir_length = wavelength * length_factor
        
        elements.append(WireElement(
            x1=current_pos, y1=-dir_length/2, z1=0,
            x2=current_pos, y2=dir_length/2, z2=0,
            radius=radius,
            segments=-1,
            element_type="director"
        ))
    
    return elements

def create_dipole_preset(frequency: float) -> List[WireElement]:
    """Create half-wave dipole"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    dipole_length = wavelength * 0.473  # Slightly short for real-world
    radius = wavelength * 0.002
    
    return [WireElement(
        x1=0, y1=-dipole_length/2, z1=0,
        x2=0, y2=dipole_length/2, z2=0,
        radius=radius,
        segments=-1,
        element_type="driven"
    )]

def create_quad_preset(frequency: float) -> List[WireElement]:
    """Create full-wave quad loop"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    # Full wave quad: perimeter = λ, each side = λ/4
    side = wavelength / 4
    radius = wavelength * 0.001
    
    # Diamond orientation (rotated 45°)
    half_diag = side * np.sqrt(2) / 2
    
    return [
        WireElement(x1=0, y1=0, z1=-half_diag, x2=0, y2=half_diag, z2=0, radius=radius, segments=-1, element_type="driven"),
        WireElement(x1=0, y1=half_diag, z1=0, x2=0, y2=0, z2=half_diag, radius=radius, segments=-1, element_type="driven"),
        WireElement(x1=0, y1=0, z1=half_diag, x2=0, y2=-half_diag, z2=0, radius=radius, segments=-1, element_type="driven"),
        WireElement(x1=0, y1=-half_diag, z1=0, x2=0, y2=0, z2=-half_diag, radius=radius, segments=-1, element_type="driven"),
    ]

def create_log_periodic_preset(frequency: float) -> List[WireElement]:
    """Create log-periodic dipole array (LPDA)"""
    wavelength = SPEED_OF_LIGHT / (frequency * 1e6)
    
    # LPDA design parameters
    tau = 0.93  # Scale factor
    sigma = 0.06  # Spacing factor
    
    elements = []
    L = wavelength * 0.52  # Longest element
    pos = 0
    radius = wavelength * 0.002
    
    for i in range(6):
        elements.append(WireElement(
            x1=pos, y1=-L/2, z1=0,
            x2=pos, y2=L/2, z2=0,
            radius=radius,
            segments=-1,
            element_type="driven" if i == 3 else "director"
        ))
        
        spacing = sigma * 2 * L
        pos += spacing
        L *= tau
    
    return elements

def compute_gamma_match(R_a, X_a, freq_mhz, d_elem, half_length, d_rod=None, z0=50.0):
    """
    Compute gamma match parameters using the partial-fold two-wire line model.

    The gamma rod extends length L_g along a driven element of half-length h.
    Step-up ratio:  n = 1 + (L_g/h) * ln(2S/d_e) / ln(2S/d_r)
    Char impedance: Z_g = 276 * log10(2S / sqrt(d_e * d_r))
    Stub reactance: X_stub = Z_g * tan(k * L_g)
    The series capacitor cancels any residual reactance.
    """
    freq_hz = freq_mhz * 1e6
    lam = SPEED_OF_LIGHT / freq_hz
    k = 2 * np.pi / lam
    omega = 2 * np.pi * freq_hz
    h = half_length

    if d_rod is None:
        d_rod = d_elem * 0.5

    if R_a < 0.1 or h < 0.01:
        return None

    n_target = np.sqrt(z0 / R_a)

    S_min = max(d_elem, d_rod) * 1.5
    S_max = lam * 0.05
    best = None

    for S in np.linspace(S_min, S_max, 500):
        ln_e = np.log(2 * S / d_elem)
        ln_r = np.log(2 * S / d_rod)
        if abs(ln_r) < 0.01 or ln_e <= 0:
            continue
        F_S = ln_e / ln_r
        if F_S <= 0:
            continue

        Z_g = 276 * np.log10(2 * S / np.sqrt(d_elem * d_rod))
        if Z_g < 10:
            continue

        # Rod length from step-up requirement
        L_g = (n_target - 1) * h / F_S

        if L_g < 0.005 or L_g > h * 0.95:
            continue

        # Check tan(kL_g) is defined (kL_g must not be near pi/2)
        kLg = k * L_g
        if abs(np.cos(kLg)) < 0.05:
            continue

        # Stub reactance
        X_stub = Z_g * np.tan(kLg)

        # Transformed impedance
        R_t = n_target ** 2 * R_a
        X_t = n_target ** 2 * X_a
        X_total = X_t + X_stub

        # Series capacitor to cancel residual reactance
        if abs(X_total) > 0.5:
            C_pF = 1e12 / (omega * abs(X_total))
        else:
            C_pF = 0.0

        # Matched impedance
        Z_real = R_t
        Z_imag = 0.0 if C_pF > 0 else X_total

        gamma_c = abs((Z_real - z0) / (Z_real + z0))
        swr = (1 + gamma_c) / (1 - gamma_c) if gamma_c < 0.999 else 99.9

        if best is None or swr < best['swr']:
            best = {
                'swr': swr,
                'rod_length_m': float(L_g),
                'rod_spacing_m': float(S),
                'rod_diameter_m': float(d_rod),
                'capacitor_pF': float(C_pF),
                'z_matched_real': float(Z_real),
                'z_matched_imag': float(Z_imag),
                'step_up_ratio': float(n_target),
                'z_gamma_ohms': float(Z_g),
            }

    if best is None:
        return None

    best['swr_matched'] = best.pop('swr')
    return best


# ============= API ROUTES =============

@api_router.get("/")
async def root():
    return {"message": "Antenna Design Pro API (MMANA-GAL Style)", "version": "2.0.0"}

@api_router.get("/designs", response_model=List[AntennaDesign])
async def get_designs():
    designs = await db.antenna_designs.find({}, {"_id": 0}).to_list(100)
    for design in designs:
        if isinstance(design.get('created_at'), str):
            design['created_at'] = datetime.fromisoformat(design['created_at'])
        if isinstance(design.get('updated_at'), str):
            design['updated_at'] = datetime.fromisoformat(design['updated_at'])
    return designs

@api_router.get("/designs/{design_id}", response_model=AntennaDesign)
async def get_design(design_id: str):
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
    design_obj = AntennaDesign(**design.model_dump())
    doc = design_obj.model_dump()
    doc['created_at'] = doc['created_at'].isoformat()
    doc['updated_at'] = doc['updated_at'].isoformat()
    doc['wires'] = [w.model_dump() if hasattr(w, 'model_dump') else w for w in doc['wires']]
    doc['sources'] = [s.model_dump() if hasattr(s, 'model_dump') else s for s in doc['sources']]
    doc['loads'] = [l.model_dump() if hasattr(l, 'model_dump') else l for l in doc['loads']]
    if doc.get('segmentation'):
        doc['segmentation'] = doc['segmentation'].model_dump() if hasattr(doc['segmentation'], 'model_dump') else doc['segmentation']
    
    await db.antenna_designs.insert_one(doc)
    return design_obj

@api_router.put("/designs/{design_id}", response_model=AntennaDesign)
async def update_design(design_id: str, design: AntennaDesignCreate):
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
    result = await db.antenna_designs.delete_one({"id": design_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Design not found")
    return {"message": "Design deleted successfully"}

@api_router.post("/calculate", response_model=List[CalculationResult])
async def calculate_antenna(request: CalculationRequest):
    design = request.design
    
    if len(design.wires) == 0:
        raise HTTPException(status_code=400, detail="No wire elements defined")
    
    # Validate frequency range
    if design.frequency < MIN_FREQ_MHZ or design.frequency > MAX_FREQ_MHZ:
        raise HTTPException(status_code=400, detail=f"Frequency must be between {MIN_FREQ_MHZ} and {MAX_FREQ_MHZ} MHz")
    
    wires = [WireElement(**w) if isinstance(w, dict) else w for w in design.wires]
    
    sources = design.sources
    if len(sources) == 0:
        driven_wire = next((w for w in wires if w.element_type == "driven"), wires[0])
        sources = [Source(wire_id=driven_wire.id)]
    else:
        sources = [Source(**s) if isinstance(s, dict) else s for s in sources]
    
    loads = [Load(**l) if isinstance(l, dict) else l for l in design.loads] if design.loads else []
    
    seg_params = SegmentationParams(**(design.segmentation.model_dump() if hasattr(design.segmentation, 'model_dump') else design.segmentation)) if design.segmentation else None
    
    results = []
    
    if request.freq_start and request.freq_end:
        # Validate sweep range
        freq_start = max(MIN_FREQ_MHZ, min(request.freq_start, MAX_FREQ_MHZ))
        freq_end = max(MIN_FREQ_MHZ, min(request.freq_end, MAX_FREQ_MHZ))
        
        freqs = np.linspace(freq_start, freq_end, request.freq_steps)
        for freq in freqs:
            calc = MMANACalculator(freq, wires, sources, loads, design.height, 
                                   design.ground_type, design.ground_conductivity,
                                   design.ground_permittivity, seg_params)
            results.append(calc.calculate())
    else:
        calc = MMANACalculator(design.frequency, wires, sources, loads, design.height,
                               design.ground_type, design.ground_conductivity,
                               design.ground_permittivity, seg_params)
        results.append(calc.calculate())
    
    return results

@api_router.post("/gamma-match", response_model=GammaMatchResult)
async def calculate_gamma_match(request: GammaMatchRequest):
    result = compute_gamma_match(
        R_a=request.impedance_real,
        X_a=request.impedance_imag,
        freq_mhz=request.frequency_mhz,
        d_elem=request.element_diameter_m,
        half_length=request.element_half_length_m,
        d_rod=request.rod_diameter_m,
        z0=request.z0_target
    )
    if result is None:
        raise HTTPException(status_code=400, detail="Cannot compute gamma match for given parameters")
    return result

@api_router.get("/presets/{preset_type}")
async def get_preset(preset_type: str, frequency: float = 144.0, elements: int = 3):
    # Validate frequency range
    frequency = max(MIN_FREQ_MHZ, min(frequency, MAX_FREQ_MHZ))
    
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
    
    driven_wire = next((w for w in wires if w.element_type == "driven"), wires[0])
    
    return {
        "wires": [w.model_dump() for w in wires],
        "sources": [{"wire_id": driven_wire.id, "position": 0.5, "voltage": 1.0, "phase": 0.0}],
        "frequency_range": {"min": MIN_FREQ_MHZ, "max": MAX_FREQ_MHZ}
    }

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
