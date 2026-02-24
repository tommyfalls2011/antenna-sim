"""
Antenna Design Pro - Gamma Match Tests
Testing the new gamma match endpoint and calculation

Key tests:
1. Gamma match API returns valid parameters for typical Yagi impedance
2. Gamma match produces SWR near 1.0:1 for matching 42+j(-27) to 50 ohms
3. All required fields are present in the response
"""
import pytest
import requests
import os

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')


class TestGammaMatchAPI:
    """Test POST /api/gamma-match endpoint"""
    
    def test_gamma_match_endpoint_exists(self):
        """Test gamma match endpoint is accessible"""
        payload = {
            "impedance_real": 42.0,
            "impedance_imag": -27.0,
            "frequency_mhz": 144.0,
            "element_diameter_m": 0.01,  # 10mm driven element
            "element_half_length_m": 0.5,  # ~1m total element length
        }
        response = requests.post(f"{BASE_URL}/api/gamma-match", json=payload)
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        print("✓ Gamma match endpoint accessible")
    
    def test_gamma_match_returns_required_fields(self):
        """Test gamma match response contains all required fields"""
        payload = {
            "impedance_real": 42.0,
            "impedance_imag": -27.0,
            "frequency_mhz": 144.0,
            "element_diameter_m": 0.01,
            "element_half_length_m": 0.5,
        }
        response = requests.post(f"{BASE_URL}/api/gamma-match", json=payload)
        assert response.status_code == 200
        data = response.json()
        
        # Check all required fields
        required_fields = [
            "rod_length_m",
            "rod_spacing_m",
            "rod_diameter_m",
            "capacitor_pF",
            "swr_matched",
            "z_matched_real",
            "z_matched_imag",
            "step_up_ratio",
            "z_gamma_ohms"
        ]
        
        for field in required_fields:
            assert field in data, f"Missing required field: {field}"
            print(f"  {field}: {data[field]}")
        
        print("✓ All required fields present in gamma match response")
    
    def test_gamma_match_typical_yagi_impedance(self):
        """
        Test gamma match with typical Yagi impedance: R=42, X=-27 at 144 MHz
        Should produce SWR near 1.0:1 when matched to 50 ohms
        """
        payload = {
            "impedance_real": 42.0,
            "impedance_imag": -27.0,
            "frequency_mhz": 144.0,
            "element_diameter_m": 0.01,  # 10mm diameter
            "element_half_length_m": 0.5,  # ~1m total length for 2m band
            "z0_target": 50.0
        }
        
        response = requests.post(f"{BASE_URL}/api/gamma-match", json=payload)
        assert response.status_code == 200
        data = response.json()
        
        print(f"Gamma match results for Z = 42 - j27 Ω at 144 MHz:")
        print(f"  Rod length: {data['rod_length_m']*100:.2f} cm")
        print(f"  Rod spacing: {data['rod_spacing_m']*100:.2f} cm")
        print(f"  Capacitor: {data['capacitor_pF']:.1f} pF")
        print(f"  Step-up ratio: {data['step_up_ratio']:.3f}:1")
        print(f"  Matched Z: {data['z_matched_real']:.1f} + j{data['z_matched_imag']:.1f} Ω")
        print(f"  Matched SWR: {data['swr_matched']:.2f}:1")
        
        # CRITICAL: SWR should be very close to 1.0:1
        assert data['swr_matched'] < 1.2, f"SWR {data['swr_matched']:.2f}:1 should be near 1.0:1"
        
        # Matched Z should be close to 50 ohms real
        assert 45 < data['z_matched_real'] < 55, f"Matched R={data['z_matched_real']:.1f} should be ~50Ω"
        
        # Matched imaginary should be near 0
        assert abs(data['z_matched_imag']) < 5, f"Matched X={data['z_matched_imag']:.1f} should be ~0"
        
        # Step-up ratio should be reasonable (1.0 to 2.0 range)
        assert 1.0 < data['step_up_ratio'] < 2.0, f"Step-up ratio {data['step_up_ratio']:.3f} should be in 1.0-2.0 range"
        
        # Physical parameters should be reasonable
        assert data['rod_length_m'] > 0.01, "Rod length should be > 1cm"
        assert data['rod_length_m'] < 0.5, "Rod length should be < 50cm (not longer than half element)"
        assert data['rod_spacing_m'] > 0.005, "Rod spacing should be > 5mm"
        assert data['capacitor_pF'] > 1, "Capacitor should be > 1pF"
        assert data['capacitor_pF'] < 500, "Capacitor should be < 500pF"
        
        print("✓ Gamma match produces SWR near 1.0:1")
    
    def test_gamma_match_different_impedances(self):
        """Test gamma match with various input impedances"""
        test_cases = [
            {"R": 30, "X": -20, "desc": "Low R, capacitive"},
            {"R": 50, "X": 0, "desc": "50 ohms pure resistance"},
            {"R": 35, "X": -15, "desc": "Typical Yagi"},
            {"R": 60, "X": 10, "desc": "Slightly inductive"},
        ]
        
        for tc in test_cases:
            payload = {
                "impedance_real": tc["R"],
                "impedance_imag": tc["X"],
                "frequency_mhz": 144.0,
                "element_diameter_m": 0.01,
                "element_half_length_m": 0.5,
            }
            
            response = requests.post(f"{BASE_URL}/api/gamma-match", json=payload)
            
            if response.status_code == 200:
                data = response.json()
                print(f"  {tc['desc']} (Z={tc['R']}+j{tc['X']}): SWR={data['swr_matched']:.2f}:1")
                # For cases where gamma match can achieve match, SWR should be low
                assert data['swr_matched'] < 2.0, f"SWR too high for {tc['desc']}"
            else:
                # Some impedances may not be matchable
                print(f"  {tc['desc']} (Z={tc['R']}+j{tc['X']}): Not matchable (expected)")
        
        print("✓ Gamma match handles various impedances")
    
    def test_gamma_match_optional_rod_diameter(self):
        """Test gamma match with optional rod diameter parameter"""
        # Without rod_diameter_m (should use default = element_diameter/2)
        payload1 = {
            "impedance_real": 42.0,
            "impedance_imag": -27.0,
            "frequency_mhz": 144.0,
            "element_diameter_m": 0.01,
            "element_half_length_m": 0.5,
        }
        
        # With explicit rod_diameter_m
        payload2 = {
            "impedance_real": 42.0,
            "impedance_imag": -27.0,
            "frequency_mhz": 144.0,
            "element_diameter_m": 0.01,
            "element_half_length_m": 0.5,
            "rod_diameter_m": 0.006,  # 6mm rod
        }
        
        response1 = requests.post(f"{BASE_URL}/api/gamma-match", json=payload1)
        response2 = requests.post(f"{BASE_URL}/api/gamma-match", json=payload2)
        
        assert response1.status_code == 200
        assert response2.status_code == 200
        
        data1 = response1.json()
        data2 = response2.json()
        
        print(f"  Without rod_diameter: rod_diameter={data1['rod_diameter_m']*1000:.1f}mm")
        print(f"  With rod_diameter=6mm: rod_diameter={data2['rod_diameter_m']*1000:.1f}mm")
        
        # Default should be element_diameter/2 = 5mm
        assert abs(data1['rod_diameter_m'] - 0.005) < 0.001
        # Explicit should be 6mm
        assert abs(data2['rod_diameter_m'] - 0.006) < 0.001
        
        print("✓ Optional rod_diameter parameter works correctly")
    
    def test_gamma_match_error_for_invalid_input(self):
        """Test gamma match returns 400 for invalid input"""
        # Test with very low resistance (should fail)
        payload = {
            "impedance_real": 0.1,  # Very low R
            "impedance_imag": 0,
            "frequency_mhz": 144.0,
            "element_diameter_m": 0.01,
            "element_half_length_m": 0.5,
        }
        
        response = requests.post(f"{BASE_URL}/api/gamma-match", json=payload)
        # Should return 400 for unmatchable impedance
        assert response.status_code == 400
        print("✓ Gamma match returns 400 for invalid/unmatchable input")


class TestGammaMatchIntegration:
    """Test gamma match with actual antenna calculation results"""
    
    def test_gamma_match_with_yagi_calculation(self):
        """
        End-to-end test: Calculate Yagi impedance, then compute gamma match
        """
        # First, get Yagi preset and calculate
        preset_response = requests.get(f"{BASE_URL}/api/presets/yagi", 
                                       params={"frequency": 144.0, "elements": 3})
        assert preset_response.status_code == 200
        preset = preset_response.json()
        
        calc_payload = {
            "design": {
                "name": "Test Yagi Gamma",
                "antenna_type": "yagi",
                "frequency": 144.0,
                "wires": preset["wires"],
                "sources": preset["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "perfect",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        calc_response = requests.post(f"{BASE_URL}/api/calculate", json=calc_payload)
        assert calc_response.status_code == 200
        calc_result = calc_response.json()[0]
        
        R_in = calc_result["impedance_real"]
        X_in = calc_result["impedance_imag"]
        
        print(f"Yagi calculated impedance: Z = {R_in:.1f} + j{X_in:.1f} Ω")
        
        # Get driven element dimensions for gamma match
        driven_wire = next(w for w in preset["wires"] if w["element_type"] == "driven")
        dx = driven_wire["x2"] - driven_wire["x1"]
        dy = driven_wire["y2"] - driven_wire["y1"]
        dz = driven_wire["z2"] - driven_wire["z1"]
        half_length = (dx**2 + dy**2 + dz**2)**0.5 / 2
        
        # Now compute gamma match
        gamma_payload = {
            "impedance_real": R_in,
            "impedance_imag": X_in,
            "frequency_mhz": 144.0,
            "element_diameter_m": driven_wire["radius"] * 2,
            "element_half_length_m": half_length,
        }
        
        gamma_response = requests.post(f"{BASE_URL}/api/gamma-match", json=gamma_payload)
        assert gamma_response.status_code == 200
        gamma_result = gamma_response.json()
        
        print(f"Gamma match result:")
        print(f"  Rod length: {gamma_result['rod_length_m']*100:.2f} cm")
        print(f"  Spacing: {gamma_result['rod_spacing_m']*100:.2f} cm")
        print(f"  Capacitor: {gamma_result['capacitor_pF']:.1f} pF")
        print(f"  Matched SWR: {gamma_result['swr_matched']:.2f}:1")
        
        # SWR should be very close to 1:1
        assert gamma_result['swr_matched'] < 1.5, \
            f"Matched SWR {gamma_result['swr_matched']:.2f}:1 should be < 1.5:1"
        
        print("✓ Gamma match integrates correctly with antenna calculation")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
