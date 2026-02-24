import requests
import sys
import json
from datetime import datetime

class AntennaAPITester:
    def __init__(self, base_url="https://antenna-designer.preview.emergentagent.com/api"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []

    def run_test(self, name, method, endpoint, expected_status, data=None, params=None):
        """Run a single API test"""
        url = f"{self.base_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}

        self.tests_run += 1
        print(f"\n🔍 Testing {name}...")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, params=params)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers)

            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                print(f"✅ Passed - Status: {response.status_code}")
                try:
                    response_data = response.json() if response.content else {}
                except:
                    response_data = {}
            else:
                print(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_data = response.json() if response.content else {}
                    print(f"   Error: {error_data}")
                except:
                    print(f"   Raw response: {response.text[:200]}")
                response_data = {}

            self.test_results.append({
                "name": name,
                "method": method,
                "endpoint": endpoint,
                "expected_status": expected_status,
                "actual_status": response.status_code,
                "success": success,
                "response_size": len(response.content) if response.content else 0
            })

            return success, response_data

        except Exception as e:
            print(f"❌ Failed - Error: {str(e)}")
            self.test_results.append({
                "name": name,
                "method": method,
                "endpoint": endpoint,
                "expected_status": expected_status,
                "actual_status": "ERROR",
                "success": False,
                "error": str(e)
            })
            return False, {}

    def test_root_endpoint(self):
        """Test API root endpoint"""
        return self.run_test("API Root", "GET", "", 200)

    def test_get_presets(self):
        """Test all antenna preset endpoints"""
        preset_types = ["yagi", "dipole", "quad", "log-periodic"]
        results = []
        
        for preset_type in preset_types:
            success, data = self.run_test(
                f"Get {preset_type} preset",
                "GET",
                f"presets/{preset_type}",
                200,
                params={"frequency": 144.0, "elements": 3}
            )
            results.append((preset_type, success, data))
            
            if success and data:
                # Validate preset structure
                if 'wires' in data and 'sources' in data:
                    print(f"   ✓ Preset has {len(data['wires'])} wires and {len(data['sources'])} sources")
                else:
                    print(f"   ⚠️ Preset missing wires or sources")
        
        return results

    def test_antenna_calculation(self):
        """Test antenna calculation with Yagi preset"""
        # First get a preset
        success, preset_data = self.run_test(
            "Get Yagi preset for calculation",
            "GET",
            "presets/yagi",
            200,
            params={"frequency": 144.0, "elements": 3}
        )
        
        if not success or not preset_data:
            print("❌ Cannot test calculation - preset failed")
            return False, {}
        
        # Create calculation request
        calc_request = {
            "design": {
                "name": "Test Yagi",
                "description": "Test calculation",
                "antenna_type": "yagi",
                "frequency": 144.0,
                "wires": preset_data["wires"],
                "sources": preset_data["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space",
                "ground_conductivity": 5.0,
                "ground_permittivity": 13.0
            }
        }
        
        success, calc_data = self.run_test(
            "Calculate antenna",
            "POST",
            "calculate",
            200,
            data=calc_request
        )
        
        if success and calc_data:
            result = calc_data[0] if isinstance(calc_data, list) and len(calc_data) > 0 else calc_data
            if isinstance(result, dict):
                print(f"   ✓ SWR: {result.get('swr', 'N/A')}")
                print(f"   ✓ Gain: {result.get('gain', 'N/A')} dBi")
                print(f"   ✓ Impedance: {result.get('impedance_real', 'N/A')}+j{result.get('impedance_imag', 'N/A')} Ω")
                print(f"   ✓ F/B Ratio: {result.get('fb_ratio', 'N/A')} dB")
                print(f"   ✓ Take-off Angle: {result.get('elevation_angle', 'N/A')}°")
                
                # Validate required fields
                required_fields = ['frequency', 'impedance_real', 'impedance_imag', 'swr', 'gain', 'fb_ratio', 'elevation_angle']
                missing_fields = [f for f in required_fields if f not in result]
                if missing_fields:
                    print(f"   ⚠️ Missing fields: {missing_fields}")
                else:
                    print(f"   ✓ All required calculation fields present")
        
        return success, calc_data

    def test_frequency_sweep(self):
        """Test frequency sweep calculation"""
        # Get preset first
        success, preset_data = self.run_test(
            "Get preset for sweep",
            "GET", 
            "presets/yagi",
            200,
            params={"frequency": 144.0}
        )
        
        if not success:
            return False, {}
        
        # Create sweep request
        sweep_request = {
            "design": {
                "name": "Test Sweep",
                "antenna_type": "yagi",
                "frequency": 144.0,
                "wires": preset_data["wires"],
                "sources": preset_data["sources"],
                "loads": [],
                "height": 10.0,
                "ground_type": "free_space"
            },
            "freq_start": 140.0,
            "freq_end": 148.0,
            "freq_steps": 9
        }
        
        success, sweep_data = self.run_test(
            "Frequency sweep calculation",
            "POST",
            "calculate",
            200,
            data=sweep_request
        )
        
        if success and sweep_data:
            print(f"   ✓ Sweep returned {len(sweep_data)} frequency points")
            if len(sweep_data) >= 9:
                print(f"   ✓ Expected frequency points received")
            else:
                print(f"   ⚠️ Expected 9 points, got {len(sweep_data)}")
        
        return success, sweep_data

    def test_design_crud(self):
        """Test design CRUD operations"""
        # Get preset for test design
        success, preset_data = self.run_test(
            "Get preset for CRUD test",
            "GET",
            "presets/dipole", 
            200,
            params={"frequency": 28.0}
        )
        
        if not success:
            return False
        
        # Create design
        test_design = {
            "name": f"Test Design {datetime.now().strftime('%H%M%S')}",
            "description": "Automated test design",
            "antenna_type": "dipole",
            "frequency": 28.0,
            "wires": preset_data["wires"],
            "sources": preset_data["sources"],
            "loads": [],
            "height": 15.0,
            "ground_type": "real"
        }
        
        success, created_design = self.run_test(
            "Create design",
            "POST",
            "designs",
            200,
            data=test_design
        )
        
        if not success or not created_design:
            return False
        
        design_id = created_design.get("id")
        if not design_id:
            print("❌ Created design missing ID")
            return False
        
        print(f"   ✓ Created design with ID: {design_id}")
        
        # Get single design
        success, retrieved_design = self.run_test(
            "Get single design",
            "GET",
            f"designs/{design_id}",
            200
        )
        
        if success and retrieved_design:
            print(f"   ✓ Retrieved design: {retrieved_design.get('name')}")
        
        # Get all designs
        success, all_designs = self.run_test(
            "Get all designs",
            "GET",
            "designs",
            200
        )
        
        if success and all_designs:
            print(f"   ✓ Found {len(all_designs)} total designs")
        
        # Update design
        updated_design = test_design.copy()
        updated_design["name"] = f"Updated {test_design['name']}"
        updated_design["frequency"] = 29.0
        
        success, updated = self.run_test(
            "Update design",
            "PUT",
            f"designs/{design_id}",
            200,
            data=updated_design
        )
        
        if success and updated:
            print(f"   ✓ Updated design name: {updated.get('name')}")
        
        # Delete design
        success, _ = self.run_test(
            "Delete design",
            "DELETE",
            f"designs/{design_id}",
            200
        )
        
        if success:
            print(f"   ✓ Deleted design {design_id}")
        
        # Verify deletion
        success, _ = self.run_test(
            "Verify design deleted",
            "GET",
            f"designs/{design_id}",
            404
        )
        
        if success:
            print(f"   ✓ Design properly deleted (404 returned)")
        
        return True

def main():
    print("🚀 Starting Antenna Design Pro API Tests")
    print("=" * 50)
    
    tester = AntennaAPITester()
    
    # Test API root
    tester.test_root_endpoint()
    
    # Test presets
    print("\n📡 Testing Antenna Presets...")
    preset_results = tester.test_get_presets()
    
    # Test calculations
    print("\n🧮 Testing Antenna Calculations...")
    tester.test_antenna_calculation()
    tester.test_frequency_sweep()
    
    # Test CRUD operations
    print("\n💾 Testing Design CRUD Operations...")
    tester.test_design_crud()
    
    # Print summary
    print("\n" + "=" * 50)
    print(f"📊 Test Summary:")
    print(f"   Tests Run: {tester.tests_run}")
    print(f"   Tests Passed: {tester.tests_passed}")
    print(f"   Success Rate: {(tester.tests_passed/tester.tests_run*100):.1f}%")
    
    # Print failed tests
    failed_tests = [t for t in tester.test_results if not t["success"]]
    if failed_tests:
        print(f"\n❌ Failed Tests ({len(failed_tests)}):")
        for test in failed_tests:
            error_msg = test.get('error', f'Status {test["actual_status"]}')
            print(f"   - {test['name']}: {error_msg}") 
    
    return 0 if tester.tests_passed == tester.tests_run else 1

if __name__ == "__main__":
    sys.exit(main())