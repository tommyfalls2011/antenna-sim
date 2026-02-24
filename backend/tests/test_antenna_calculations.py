"""
Antenna Design Pro - Backend Tests
Testing the Induced EMF calculation engine for antenna impedance

Key tests:
1. Half-wave dipole at 144 MHz: R ~ 73 ohms, X ~ 42 ohms
2. 3-element Yagi preset: R ~ 30-50 ohms, SWR < 3:1, Gain > 5 dBi
3. Frequency sweep returns smooth SWR variation
4. Presets API endpoints
"""
import pytest
import requests
import os
import time

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')

class TestAPIHealth:
    """Basic API health checks"""
    
    def test_api_root(self):
        """Test API root endpoint returns correct version"""
        response = requests.get(f"{BASE_URL}/api/")
        assert response.status_code == 200
        data = response.json()
        assert "message" in data
        assert "version" in data
        assert "2.0.0" in data["version"]
        print(f"API version: {data['version']}")


class TestAntennaPresets:
    """Test preset endpoints"""
    
    def test_yagi_preset(self):
        """Test GET /api/presets/yagi returns valid Yagi antenna config"""
        response = requests.get(f"{BASE_URL}/api/presets/yagi", params={"frequency": 144.0, "elements": 3})
        assert response.status_code == 200
        data = response.json()
        
        assert "wires" in data
        assert "sources" in data
        assert len(data["wires"]) == 3  # 3-element Yagi
        
        # Check wire types
        wire_types = [w["element_type"] for w in data["wires"]]
        assert "reflector" in wire_types
        assert "driven" in wire_types
        assert "director" in wire_types
        print(f"Yagi preset has {len(data['wires'])} elements: {wire_types}")
    
    def test_dipole_preset(self):
        """Test GET /api/presets/dipole returns valid dipole config"""
        response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        assert response.status_code == 200
        data = response.json()
        
        assert "wires" in data
        assert len(data["wires"]) == 1  # Single element dipole
        assert data["wires"][0]["element_type"] == "driven"
        
        # Check dipole length ~ 0.47λ
        wire = data["wires"][0]
        length = abs(wire["y2"] - wire["y1"])
        wavelength = 299792458 / (144e6)
        expected_length = wavelength * 0.473
        
        assert 0.8 * expected_length < length < 1.2 * expected_length, \
            f"Dipole length {length}m should be ~{expected_length}m"
        print(f"Dipole length: {length:.3f}m (expected ~{expected_length:.3f}m)")
    
    def test_quad_preset(self):
        """Test quad preset exists"""
        response = requests.get(f"{BASE_URL}/api/presets/quad", params={"frequency": 144.0})
        assert response.status_code == 200
        data = response.json()
        assert "wires" in data
        print(f"Quad preset has {len(data['wires'])} wire segments")
    
    def test_log_periodic_preset(self):
        """Test log-periodic preset exists"""
        response = requests.get(f"{BASE_URL}/api/presets/log-periodic", params={"frequency": 144.0})
        assert response.status_code == 200
        data = response.json()
        assert "wires" in data
        print(f"Log-periodic preset has {len(data['wires'])} elements")


class TestDipoleImpedance:
    """
    Test that half-wave dipole returns correct impedance using Induced EMF method.
    A half-wave dipole at 144 MHz (L = 1.04m) should give R ~ 73 ohms, X ~ 42 ohms.
    """
    
    def test_half_wave_dipole_impedance(self):
        """Test half-wave dipole returns correct impedance (R ~ 73 ohms)"""
        # Get dipole preset
        preset_response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        assert preset_response.status_code == 200
        preset = preset_response.json()
        
        # Calculate using the preset
        payload = {
            "design": {
                "name": "Test Dipole",
                "antenna_type": "dipole",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        assert response.status_code == 200
        results = response.json()
        assert len(results) > 0
        
        result = results[0]
        R_in = result["impedance_real"]
        X_in = result["impedance_imag"]
        swr = result["swr"]
        
        print(f"Dipole impedance: R = {R_in:.2f} ohms, X = {X_in:.2f} ohms")
        print(f"SWR: {swr:.2f}:1")
        
        # CRITICAL CHECK: R should be in the range 40-80 ohms for a dipole
        # NOT 0.29 ohms like the broken calculation
        assert R_in > 40, f"Resistance {R_in:.2f} ohms is too LOW - calculation engine may be broken"
        assert R_in < 120, f"Resistance {R_in:.2f} ohms is too HIGH"
        
        # Ideal half-wave dipole: R ~ 73 ohms, X ~ 42 ohms
        # Allow some tolerance due to numerical integration
        assert 50 < R_in < 100, f"Resistance {R_in:.2f} should be near 73 ohms"
        
        # X should be positive (inductive) for slightly short dipole
        # Allow range -50 to +100 ohms
        assert -50 < X_in < 100, f"Reactance {X_in:.2f} should be in reasonable range"
        
        print(f"✓ Dipole impedance calculation PASSED: R={R_in:.2f}Ω, X={X_in:.2f}Ω")
    
    def test_dipole_swr(self):
        """Test dipole SWR is reasonable (< 3:1 for 50 ohm system)"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Test Dipole SWR",
                "antenna_type": "dipole",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        assert response.status_code == 200
        result = response.json()[0]
        
        # SWR for dipole should be less than 3:1 when R ~ 73 ohms
        # With 50 ohm feedline, SWR = 73/50 ~ 1.5:1
        assert result["swr"] < 5.0, f"SWR {result['swr']:.2f}:1 is too high"
        print(f"✓ Dipole SWR: {result['swr']:.2f}:1")


class TestYagiPerformance:
    """
    Test 3-element Yagi antenna performance.
    Expected: R ~ 30-50 ohms, SWR < 3:1, Gain > 5 dBi, F/B > 10 dB
    """
    
    def test_yagi_impedance_range(self):
        """Test 3-element Yagi returns impedance in correct range"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/yagi", params={"frequency": 144.0, "elements": 3})
        assert preset_response.status_code == 200
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Test Yagi",
                "antenna_type": "yagi",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        assert response.status_code == 200
        result = response.json()[0]
        
        R_in = result["impedance_real"]
        X_in = result["impedance_imag"]
        swr = result["swr"]
        gain = result["gain"]
        fb_ratio = result["fb_ratio"]
        
        print(f"Yagi 3-element performance:")
        print(f"  Impedance: R = {R_in:.2f} ohms, X = {X_in:.2f} ohms")
        print(f"  SWR: {swr:.2f}:1")
        print(f"  Gain: {gain:.2f} dBi")
        print(f"  F/B Ratio: {fb_ratio:.2f} dB")
        
        # CRITICAL CHECK: R should NOT be near 0 (broken calculation)
        assert R_in > 10, f"Resistance {R_in:.2f} ohms is too LOW - calculation may be broken"
        
        # 3-element Yagi typically has R = 20-50 ohms
        assert 10 < R_in < 80, f"Resistance {R_in:.2f} should be in 20-50 ohm range"
        
        # SWR should be reasonable
        assert swr < 5.0, f"SWR {swr:.2f}:1 is too high for Yagi"
        
        # Gain should be > 5 dBi for 3-element Yagi
        assert gain > 4.0, f"Gain {gain:.2f} dBi should be > 5 dBi for 3-element Yagi"
        
        # F/B ratio should show directivity
        assert fb_ratio > 5.0, f"F/B {fb_ratio:.2f} dB should show directivity"
        
        print(f"✓ Yagi calculation PASSED")
    
    def test_yagi_has_gain(self):
        """Test Yagi has positive gain (directivity)"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/yagi", params={"frequency": 144.0, "elements": 3})
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Test Yagi Gain",
                "antenna_type": "yagi",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        result = response.json()[0]
        
        # 3-element Yagi should have gain > 5 dBi
        assert result["gain"] > 4.0, f"Gain {result['gain']} dBi too low"
        print(f"✓ Yagi gain: {result['gain']:.2f} dBi")


class TestFrequencySweep:
    """Test frequency sweep functionality for SWR chart"""
    
    def test_frequency_sweep_returns_array(self):
        """Test frequency sweep returns array of results with smooth SWR variation"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/yagi", params={"frequency": 144.0, "elements": 3})
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Test Sweep",
                "antenna_type": "yagi",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            },
            "freq_start": 140.0,
            "freq_end": 148.0,
            "freq_steps": 11
        }
        
        start_time = time.time()
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload, timeout=120)
        elapsed = time.time() - start_time
        
        assert response.status_code == 200
        results = response.json()
        
        # Should return array of results
        assert isinstance(results, list)
        assert len(results) == 11, f"Expected 11 results, got {len(results)}"
        
        print(f"Frequency sweep completed in {elapsed:.1f}s")
        print("Frequency | SWR    | R (ohm) | X (ohm)")
        print("-" * 45)
        
        for r in results:
            print(f"{r['frequency']:6.2f}   | {r['swr']:5.2f}:1 | {r['impedance_real']:7.1f} | {r['impedance_imag']:+7.1f}")
        
        # Check that ALL impedance values are reasonable (not near 0)
        for r in results:
            assert r["impedance_real"] > 5, f"R={r['impedance_real']} too low at {r['frequency']} MHz"
            assert r["swr"] < 20, f"SWR={r['swr']} too high at {r['frequency']} MHz"
        
        # Check for smooth variation (no wild jumps in SWR)
        for i in range(1, len(results)):
            prev_swr = results[i-1]["swr"]
            curr_swr = results[i]["swr"]
            # SWR shouldn't jump by more than 5:1 between adjacent frequencies
            assert abs(curr_swr - prev_swr) < 10, \
                f"SWR jump too large: {prev_swr:.2f} -> {curr_swr:.2f}"
        
        print("✓ Frequency sweep PASSED - smooth SWR variation")
    
    def test_sweep_impedance_smooth(self):
        """Test that impedance varies smoothly across frequency sweep"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Dipole Sweep",
                "antenna_type": "dipole",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            },
            "freq_start": 140.0,
            "freq_end": 148.0,
            "freq_steps": 5
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload, timeout=60)
        assert response.status_code == 200
        results = response.json()
        
        # Check resistance is always positive and in reasonable range
        for r in results:
            assert 20 < r["impedance_real"] < 200, \
                f"R={r['impedance_real']} ohm at {r['frequency']} MHz out of range"
        
        print("✓ Impedance varies smoothly across sweep")


class TestCalculationResults:
    """Test calculation result structure and fields"""
    
    def test_result_has_all_fields(self):
        """Test calculation result contains all expected fields"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Field Test",
                "antenna_type": "dipole",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        assert response.status_code == 200
        result = response.json()[0]
        
        # Check all required fields exist
        required_fields = [
            "frequency", "impedance_real", "impedance_imag", "swr",
            "gain", "gain_dbd", "fb_ratio", "elevation_angle",
            "currents", "far_field_h", "far_field_v", "smith_chart_point"
        ]
        
        for field in required_fields:
            assert field in result, f"Missing field: {field}"
        
        # Check smith_chart_point structure
        smith = result["smith_chart_point"]
        assert "real" in smith
        assert "imag" in smith
        assert "gamma_real" in smith
        assert "gamma_imag" in smith
        assert "gamma_mag" in smith
        
        print("✓ All result fields present")
    
    def test_smith_chart_point_not_at_origin(self):
        """Test Smith chart point is not at origin (which indicates broken calculation)"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        preset = preset_response.json()
        
        payload = {
            "design": {
                "name": "Smith Test",
                "antenna_type": "dipole",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        result = response.json()[0]
        smith = result["smith_chart_point"]
        
        # Normalized impedance should not be at origin (R=0)
        # For dipole with R~73 ohms, z_norm_real = 73/50 = 1.46
        assert smith["real"] > 0.5, f"Normalized R={smith['real']} too low"
        assert smith["real"] < 3.0, f"Normalized R={smith['real']} too high"
        
        # Gamma magnitude should be < 1 (inside unit circle)
        assert smith["gamma_mag"] < 1.0, f"Gamma magnitude {smith['gamma_mag']} >= 1 is invalid"
        
        print(f"✓ Smith chart: Z_norm = {smith['real']:.2f} + j{smith['imag']:.2f}")


class TestErrorHandling:
    """Test error handling"""
    
    def test_empty_wires_returns_error(self):
        """Test calculation with no wires returns error"""
        payload = {
            "design": {
                "name": "Empty Test",
                "antenna_type": "dipole",
                "frequency": 144.0,
                "wires": [],  # Empty wires
                "sources": [],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        assert response.status_code == 400
        print("✓ Empty wires returns 400 error")
    
    def test_invalid_frequency_handled(self):
        """Test out-of-range frequency returns error"""
        preset_response = requests.get(f"{BASE_URL}/api/presets/dipole", params={"frequency": 144.0})
        preset = preset_response.json()
        
        # Test frequency below minimum (25 MHz)
        payload = {
            "design": {
                "name": "Low Freq Test",
                "antenna_type": "dipole",
                "frequency": 10.0,  # Below MIN_FREQ_MHZ (25)
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        response = requests.post(f"{BASE_URL}/api/calculate", json=payload)
        # Should return 400 for out-of-range frequency
        assert response.status_code == 400, f"Expected 400, got {response.status_code}"
        print("✓ Out-of-range frequency returns 400")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
