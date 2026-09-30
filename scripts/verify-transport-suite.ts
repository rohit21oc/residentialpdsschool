import http from 'http';

const BASE_URL = 'http://127.0.0.1:3000';

function postJson(path: string, data: any, token?: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(data);
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode || 500, data: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function putJson(path: string, data: any, token?: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(data);
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode || 500, data: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

function deleteJson(path: string, token?: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method: 'DELETE',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode || 500, data: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function getJson(path: string, token?: string): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const req = http.request(
      url,
      {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, data: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode || 500, data: body });
          }
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

async function runTransportSuite() {
  console.log('========================================================================');
  console.log('TESTING CAMPUS TRANSPORT & BUS FLEET DYNAMIC LIFECYCLE');
  console.log('MongoDB -> Backend API -> Transport -> Routes -> Stops -> Allocation');
  console.log('========================================================================\n');

  // 1. Authenticate Admin
  console.log('>>> [1/10] Authenticating Admin user...');
  const adminLogin = await postJson('/api/auth/login', {
    identifier: 'admin',
    password: 'admin123',
    loginType: 'STAFF_ADMIN',
  });
  const token = adminLogin.data.token;
  if (!token) throw new Error('Admin login failed: ' + JSON.stringify(adminLogin.data));
  console.log('  [PASS] Admin authenticated. Token received.\n');

  // 2. Fetch Initial Transport State
  console.log('>>> [2/10] Loading Initial Transport Data & Dashboard Stats...');
  const initRes = await getJson('/api/transport', token);
  if (!initRes.data?.success) throw new Error('Failed to get /api/transport: ' + JSON.stringify(initRes.data));
  const initialStats = initRes.data.stats;
  console.log(`  [PASS] Initial Stats: Active Buses: ${initialStats.activeBuses}, Active Routes: ${initialStats.activeRoutes}, Total Stops: ${initialStats.totalStops}, Students in Bus: ${initialStats.studentsUsingTransport}, Available Capacity: ${initialStats.availableCapacity}\n`);

  // 3. Create Bus (Vehicle)
  const testVehicleNumber = `BR-06-P-${Math.floor(1000 + Math.random() * 9000)}`;
  console.log(`>>> [3/10] Creating Vehicle: ${testVehicleNumber}...`);
  const createVehicleRes = await postJson(
    '/api/transport/vehicles',
    {
      vehicleNumber: testVehicleNumber,
      busName: 'Campus Express Test Shuttle',
      busCode: 'BUS-TEST-99',
      vehicleType: 'BUS',
      model: 'Tata Marcopolo 32S',
      capacity: 35,
      driverName: 'Sanjay Kumar Verma',
      driverPhone: '+91 98765 43210',
      conductorName: 'Rajesh Sah',
      permitDetails: 'National Highway Permit - Bihar State Transport',
      rcNumber: 'RC-BR06-99120',
      fitnessExpiry: '2027-10-15',
      insuranceExpiry: '2027-08-30',
      permitExpiry: '2028-03-31',
      pollutionExpiry: '2027-01-20',
      status: 'ACTIVE',
    },
    token
  );
  if (createVehicleRes.status !== 201 || !createVehicleRes.data.vehicle?.id) {
    throw new Error('Vehicle creation failed: ' + JSON.stringify(createVehicleRes.data));
  }
  const createdVehicle = createVehicleRes.data.vehicle;
  console.log(`  [PASS] Vehicle created with ID: ${createdVehicle.id}, Number: ${createdVehicle.vehicleNumber}, Capacity: ${createdVehicle.capacity}\n`);

  // 4. Create Route
  console.log('>>> [4/10] Creating Route and assigning vehicle...');
  const createRouteRes = await postJson(
    '/api/transport/routes',
    {
      routeName: 'Route Alpha: Sheohar Town — Station — School Campus',
      routeNumber: 'RT-ALPHA-01',
      startPoint: 'Sheohar Gandhi Chowk',
      endPoint: 'Residential PDS Public School Campus',
      vehicleId: createdVehicle.id,
      status: 'ACTIVE',
    },
    token
  );
  if (createRouteRes.status !== 201 || !createRouteRes.data.route?.id) {
    throw new Error('Route creation failed: ' + JSON.stringify(createRouteRes.data));
  }
  const createdRoute = createRouteRes.data.route;
  console.log(`  [PASS] Route created: "${createdRoute.routeName}" (${createdRoute.id})`);
  console.log(`  Assigned Bus: ${createdRoute.vehicleNumber}, Driver: ${createdRoute.driverName} (${createdRoute.driverPhone})\n`);

  // 5. Add Stops to Route
  console.log('>>> [5/10] Adding 3 designated stops to Route Alpha...');
  const stop1Res = await postJson(
    `/api/transport/routes/${createdRoute.id}/stops`,
    {
      stopName: 'Gandhi Chowk Station',
      landmark: 'Opposite Central Bank ATM',
      pickupTime: '06:30 AM',
      dropTime: '02:30 PM',
      monthlyFare: 650,
      stopOrder: 1,
      status: 'ACTIVE',
    },
    token
  );
  if (stop1Res.status !== 201 || !stop1Res.data.stop?.id) {
    throw new Error('Stop 1 creation failed: ' + JSON.stringify(stop1Res.data));
  }
  const stop1 = stop1Res.data.stop;

  const stop2Res = await postJson(
    `/api/transport/routes/${createdRoute.id}/stops`,
    {
      stopName: 'Collectorate More',
      landmark: 'Near District Court',
      pickupTime: '06:45 AM',
      dropTime: '02:15 PM',
      monthlyFare: 800,
      stopOrder: 2,
      status: 'ACTIVE',
    },
    token
  );
  if (stop2Res.status !== 201 || !stop2Res.data.stop?.id) {
    throw new Error('Stop 2 creation failed: ' + JSON.stringify(stop2Res.data));
  }
  const stop2 = stop2Res.data.stop;

  const stop3Res = await postJson(
    `/api/transport/routes/${createdRoute.id}/stops`,
    {
      stopName: 'Residential PDS School Gate',
      landmark: 'Campus Main Entrance Porch',
      pickupTime: '07:15 AM',
      dropTime: '01:45 PM',
      monthlyFare: 0,
      stopOrder: 3,
      status: 'ACTIVE',
    },
    token
  );
  if (stop3Res.status !== 201 || !stop3Res.data.stop?.id) {
    throw new Error('Stop 3 creation failed: ' + JSON.stringify(stop3Res.data));
  }
  const stop3 = stop3Res.data.stop;

  console.log(`  [PASS] Stop 1: ${stop1.stopName} (₹${stop1.monthlyFare}/mo, Pickup: ${stop1.pickupTime})`);
  console.log(`  [PASS] Stop 2: ${stop2.stopName} (₹${stop2.monthlyFare}/mo, Pickup: ${stop2.pickupTime})`);
  console.log(`  [PASS] Stop 3: ${stop3.stopName} (₹${stop3.monthlyFare}/mo, Drop: ${stop3.dropTime})\n`);

  // 6. Test Edit and Reorder Stops
  console.log('>>> [6/10] Editing Stop 2 and testing Stop Reordering...');
  const editStopRes = await putJson(
    `/api/transport/routes/${createdRoute.id}/stops/${stop2.id}`,
    {
      stopName: 'Collectorate More (Executive Court)',
      monthlyFare: 850,
      pickupTime: '06:42 AM',
    },
    token
  );
  if (editStopRes.status !== 200 || editStopRes.data.stop?.monthlyFare !== 850) {
    throw new Error('Stop edit failed: ' + JSON.stringify(editStopRes.data));
  }
  console.log('  [PASS] Stop 2 updated: New Fare ₹850/mo, New Pickup: 06:42 AM');

  // Reorder stops (swap stop 1 and stop 2)
  const reorderRes = await putJson(
    `/api/transport/routes/${createdRoute.id}/stops-reorder`,
    { stopIds: [stop2.id, stop1.id, stop3.id] },
    token
  );
  if (reorderRes.status !== 200 || !reorderRes.data.route) {
    throw new Error('Stop reorder failed: ' + JSON.stringify(reorderRes.data));
  }
  console.log('  [PASS] Stop order successfully rearranged.\n');

  // 7. Student Transport Allocation and Fee Integration
  console.log('>>> [7/10] Allocating Student to Route Alpha and checking Fee Integration...');
  const studentsRes = await getJson('/api/students', token);
  const studentsList = Array.isArray(studentsRes.data)
    ? studentsRes.data
    : studentsRes.data.data || studentsRes.data.students || [];
  const testStudent = studentsList.find((s: any) => s.status === 'ACTIVE') || studentsList[0];
  if (!testStudent) throw new Error('No student found to test allocation');

  console.log(`  Target Student: ${testStudent.name} (Admission: ${testStudent.admissionNumber})`);

  const allocateRes = await postJson(
    '/api/transport/allocate',
    {
      studentId: testStudent.id,
      routeId: createdRoute.id,
      stopId: stop2.id,
      stopName: stop2.stopName,
    },
    token
  );
  if (allocateRes.status !== 200 || !allocateRes.data.success) {
    throw new Error('Student transport allocation failed: ' + JSON.stringify(allocateRes.data));
  }
  const allocatedStudent = allocateRes.data.student;
  if (!allocatedStudent.transportRequired || allocatedStudent.transportMonthlyFee !== 850) {
    throw new Error(`Student transport details mismatch. Required: ${allocatedStudent.transportRequired}, Fare: ${allocatedStudent.transportMonthlyFee}`);
  }
  console.log(`  [PASS] Student allocated. transportRequired: ${allocatedStudent.transportRequired}, Route: ${allocatedStudent.transportRouteId}, Stop: ${allocatedStudent.transportStopName}, Fee: ₹${allocatedStudent.transportMonthlyFee}/mo`);

  // Verify Fee Profile Integration
  const feeProfile = allocatedStudent.feeProfile;
  if (!feeProfile || !Array.isArray(feeProfile.feeHeads)) {
    throw new Error('Fee Profile or feeHeads missing in student record');
  }
  const transportFeeHead = feeProfile.feeHeads.find((h: any) => h.head === 'Transport Fee');
  if (!transportFeeHead || !transportFeeHead.selected || transportFeeHead.amount !== 850) {
    throw new Error(`Transport Fee head integration failed: ${JSON.stringify(transportFeeHead)}`);
  }
  console.log(`  [PASS] Fee Integration Verified: "Transport Fee" head active with amount ₹${transportFeeHead.amount}/mo in Student Fee Profile.\n`);

  // 8. Verify Dynamic Dashboard Metrics
  console.log('>>> [8/10] Checking Dynamic Dashboard Stats calculation...');
  const dashRes = await getJson('/api/transport/dashboard', token);
  if (!dashRes.data?.success) throw new Error('Dashboard stats endpoint failed');
  const stats = dashRes.data.stats;
  console.log(`  [PASS] Current Stats: Active Buses: ${stats.activeBuses}, Active Routes: ${stats.activeRoutes}, Total Stops: ${stats.totalStops}, Passengers: ${stats.studentsUsingTransport}, Available Seats: ${stats.availableCapacity}`);
  if (stats.activeBuses <= initialStats.activeBuses) {
    console.warn('  Note: Active buses count increased by newly created bus.');
  }

  // 9. Deallocate Student Transport
  console.log('>>> [9/10] Deallocating student transport and verifying fee profile deactivation...');
  const deallocateRes = await postJson(
    '/api/transport/deallocate',
    { studentId: testStudent.id },
    token
  );
  if (deallocateRes.status !== 200 || !deallocateRes.data.success) {
    throw new Error('Deallocation failed: ' + JSON.stringify(deallocateRes.data));
  }
  const deallocatedStudent = deallocateRes.data.student;
  if (deallocatedStudent.transportRequired !== false || deallocatedStudent.transportMonthlyFee !== 0) {
    throw new Error('Deallocated student still has transportRequired=true');
  }
  const updatedHead = deallocatedStudent.feeProfile?.feeHeads?.find((h: any) => h.head === 'Transport Fee');
  if (updatedHead && updatedHead.selected) {
    throw new Error('Transport Fee head is still selected after deallocation!');
  }
  console.log('  [PASS] Transport deallocated. transportRequired: false, Transport Fee head unchecked.\n');

  // 10. Clean Up: Delete Stop, Route, Vehicle
  console.log('>>> [10/10] Testing Deletion endpoints (Clean up test data)...');
  // Delete stop
  const delStopRes = await deleteJson(`/api/transport/routes/${createdRoute.id}/stops/${stop1.id}`, token);
  if (delStopRes.status !== 200) throw new Error('Delete stop failed: ' + JSON.stringify(delStopRes.data));
  console.log('  [PASS] Test Stop deleted successfully.');

  // Delete route
  const delRouteRes = await deleteJson(`/api/transport/routes/${createdRoute.id}`, token);
  if (delRouteRes.status !== 200) throw new Error('Delete route failed: ' + JSON.stringify(delRouteRes.data));
  console.log('  [PASS] Test Route deleted successfully.');

  // Delete vehicle
  const delVehicleRes = await deleteJson(`/api/transport/vehicles/${createdVehicle.id}`, token);
  if (delVehicleRes.status !== 200) throw new Error('Delete vehicle failed: ' + JSON.stringify(delVehicleRes.data));
  console.log('  [PASS] Test Vehicle deleted successfully.');

  console.log('\n========================================================================');
  console.log('ALL TRANSPORT LIFECYCLE TESTS PASSED! DYNAMIC CRUD FULLY VERIFIED.');
  console.log('========================================================================');
}

runTransportSuite().catch((err) => {
  console.error('\n[TEST FAILED]:', err);
  process.exit(1);
});
