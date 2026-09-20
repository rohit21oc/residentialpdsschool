// Comprehensive End-to-End Fee Setup Verification Test
import fetch from 'node-fetch';

const BASE_URL = 'http://localhost:3000';

async function runTests() {
  console.log('--- STARTING END-TO-END FEE SETUP VERIFICATION ---');

  // 1. Fetch current fee configurations and sessions
  console.log('\n[TEST 1] Fetching active academic session & fee configurations...');
  const sessionRes = await fetch(`${BASE_URL}/api/academic-sessions`);
  const sessions: any = await sessionRes.json();
  const activeSession = sessions.find((s: any) => s.isCurrent)?.name || '2026-2027';
  console.log(`Active session: ${activeSession}`);

  const feeConfigRes = await fetch(`${BASE_URL}/api/fee-configurations`);
  const existingConfigs: any = await feeConfigRes.json();
  console.log(`Current fee configurations count: ${existingConfigs.length}`);

  // 2. Class Default Configuration: Set for Class 10 (Section ALL, Category ALL)
  console.log('\n[TEST 2] Setting Class-level Default Fee for Class 10...');
  const class10DefaultId = `fc-class-10-all-${activeSession}`;
  const class10DefaultConfig = {
    id: class10DefaultId,
    classId: 'class-10',
    className: 'Class 10',
    academicSession: activeSession,
    section: 'ALL',
    isSectionOverride: false,
    admissionFee: 6500,
    monthlySchoolFee: 2800,
    monthlyTuitionFee: 2800,
    dressCodeFee: 2400,
    booksFee: 1900,
    booksStationeryFee: 1900,
    idCardFee: 250,
    computerFee: 350,
    sportsFee: 150,
    hostelFee: 6200,
    messFee: 3400,
  };

  const saveDefaultRes = await fetch(`${BASE_URL}/api/fee-configurations/${class10DefaultId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(class10DefaultConfig),
  });
  if (!saveDefaultRes.ok) {
    throw new Error(`Failed to save Class Default Fee: ${saveDefaultRes.statusText}`);
  }
  const savedDefault: any = await saveDefaultRes.json();
  console.log('Saved Class Default:', {
    id: savedDefault.id,
    monthlySchoolFee: savedDefault.monthlySchoolFee,
    admissionFee: savedDefault.admissionFee,
  });

  // 3. Section Override Configuration: Set for Class 10 Section B (e.g. Science/Premium Section)
  console.log('\n[TEST 3] Setting Section Override for Class 10 Section B...');
  const sectionBOverrideId = `fc-class-10-b-${activeSession}`;
  const sectionBOverrideConfig = {
    id: sectionBOverrideId,
    classId: 'class-10',
    className: 'Class 10',
    academicSession: activeSession,
    section: 'B',
    isSectionOverride: true,
    admissionFee: 7500,
    monthlySchoolFee: 3400,
    monthlyTuitionFee: 3400,
    dressCodeFee: 2600,
    booksFee: 2100,
    booksStationeryFee: 2100,
    idCardFee: 300,
    computerFee: 500,
    sportsFee: 200,
    hostelFee: 6500,
    messFee: 3600,
  };

  const saveSectionBRes = await fetch(`${BASE_URL}/api/fee-configurations/${sectionBOverrideId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sectionBOverrideConfig),
  });
  if (!saveSectionBRes.ok) {
    throw new Error(`Failed to save Section B Override: ${saveSectionBRes.statusText}`);
  }
  const savedSectionB: any = await saveSectionBRes.json();
  console.log('Saved Section B Override:', {
    id: savedSectionB.id,
    monthlySchoolFee: savedSectionB.monthlySchoolFee,
    admissionFee: savedSectionB.admissionFee,
  });

  // 4. Student Category Override: Set for Class 10 Section A with category 'RTE' (Concession)
  console.log('\n[TEST 4] Setting Category Override for Class 10, Category RTE...');
  const rteOverrideId = `fc-class-10-all-rte-${activeSession}`;
  const rteOverrideConfig = {
    id: rteOverrideId,
    classId: 'class-10',
    className: 'Class 10',
    academicSession: activeSession,
    section: 'ALL',
    studentCategory: 'RTE',
    isSectionOverride: false,
    admissionFee: 0,
    monthlySchoolFee: 500,
    monthlyTuitionFee: 500,
    dressCodeFee: 0,
    booksFee: 0,
    booksStationeryFee: 0,
    idCardFee: 0,
    computerFee: 0,
    sportsFee: 0,
    hostelFee: 0,
    messFee: 0,
  };

  const saveRteRes = await fetch(`${BASE_URL}/api/fee-configurations/${rteOverrideId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(rteOverrideConfig),
  });
  if (!saveRteRes.ok) {
    throw new Error(`Failed to save RTE Category Override: ${saveRteRes.statusText}`);
  }
  const savedRte: any = await saveRteRes.json();
  console.log('Saved RTE Override:', {
    id: savedRte.id,
    monthlySchoolFee: savedRte.monthlySchoolFee,
    admissionFee: savedRte.admissionFee,
  });

  // 5. Verify Persistence: Reload all fee configs from the server / MongoDB
  console.log('\n[TEST 5] Verifying MongoDB / Server Reload of Saved Configurations...');
  const reloadRes = await fetch(`${BASE_URL}/api/fee-configurations`);
  const reloadedConfigs: any = await reloadRes.json();
  const foundDefault = reloadedConfigs.find((c: any) => c.id === savedDefault.id);
  const foundSectionB = reloadedConfigs.find((c: any) => c.id === savedSectionB.id);
  const foundRte = reloadedConfigs.find((c: any) => c.id === savedRte.id);

  if (!foundDefault || foundDefault.monthlySchoolFee !== 2800) {
    throw new Error('Verification failed: Class 10 Default was not persisted correctly in MongoDB!');
  }
  if (!foundSectionB || foundSectionB.monthlySchoolFee !== 3400) {
    throw new Error('Verification failed: Section B Override was not persisted correctly in MongoDB!');
  }
  if (!foundRte || foundRte.monthlySchoolFee !== 500) {
    throw new Error('Verification failed: RTE Category Override was not persisted correctly in MongoDB!');
  }
  console.log('Persistence verified! All 3 configurations retrieved accurately from database.');

  // 6. Test Admission Flow with Section Override vs Class Default vs Category
  console.log('\n[TEST 6] Testing Student Admissions and Initial Ledgers...');
  
  // Student 1: Class 10, Section A (General Category) -> Should get Class Default (Admission: 6500, Tuition: 2800)
  const student1Data = {
    name: 'Test Student General ClassDefault',
    gender: 'Male',
    dob: '2010-05-15',
    category: 'GENERAL',
    classId: 'class-10',
    className: 'Class 10',
    section: 'A',
    academicSession: activeSession,
    status: 'ACTIVE',
    dressCodeSelected: true,
    booksSelected: true,
    transportRequired: false,
    hostelRequired: false,
  };

  const adm1Res = await fetch(`${BASE_URL}/api/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(student1Data),
  });
  if (!adm1Res.ok) throw new Error(`Admission 1 failed: ${adm1Res.statusText}`);
  const admitted1: any = await adm1Res.json();
  console.log(`Admitted Student 1 (Section A, General): ID ${admitted1.id}`);

  // Fetch student 1 initial fee ledger
  const ledgers1Res = await fetch(`${BASE_URL}/api/fee-ledgers?studentId=${admitted1.id}`);
  const ledgers1: any = await ledgers1Res.json();
  console.log('Student 1 Ledger Items:', ledgers1[0]?.breakdown);
  const s1AdmItem = ledgers1[0]?.breakdown?.find((b: any) => b.head.includes('Admission'));
  const s1SchoolItem = ledgers1[0]?.breakdown?.find((b: any) => b.head.includes('School') || b.head.includes('Tuition'));
  if (!s1AdmItem || s1AdmItem.amount !== 6500) {
    throw new Error(`Expected admission fee 6500 from Class Default, got ${s1AdmItem?.amount}`);
  }
  if (!s1SchoolItem || s1SchoolItem.amount !== 2800) {
    throw new Error(`Expected monthly tuition fee 2800 from Class Default, got ${s1SchoolItem?.amount}`);
  }
  console.log('Student 1 correctly resolved Class Default (Admission: 6500, Tuition: 2800)!');

  // Student 2: Class 10, Section B (General Category) -> Should get Section B Override (Admission: 7500, Tuition: 3400)
  const student2Data = {
    name: 'Test Student SectionB Override',
    gender: 'Female',
    dob: '2010-08-20',
    category: 'GENERAL',
    classId: 'class-10',
    className: 'Class 10',
    section: 'B',
    academicSession: activeSession,
    status: 'ACTIVE',
    dressCodeSelected: true,
    booksSelected: true,
    transportRequired: false,
    hostelRequired: false,
  };

  const adm2Res = await fetch(`${BASE_URL}/api/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(student2Data),
  });
  if (!adm2Res.ok) throw new Error(`Admission 2 failed: ${adm2Res.statusText}`);
  const admitted2: any = await adm2Res.json();
  console.log(`Admitted Student 2 (Section B, General): ID ${admitted2.id}`);

  const ledgers2Res = await fetch(`${BASE_URL}/api/fee-ledgers?studentId=${admitted2.id}`);
  const ledgers2: any = await ledgers2Res.json();
  console.log('Student 2 Ledger Items:', ledgers2[0]?.breakdown);
  const s2AdmItem = ledgers2[0]?.breakdown?.find((b: any) => b.head.includes('Admission'));
  const s2SchoolItem = ledgers2[0]?.breakdown?.find((b: any) => b.head.includes('School') || b.head.includes('Tuition'));
  if (!s2AdmItem || s2AdmItem.amount !== 7500) {
    throw new Error(`Expected admission fee 7500 from Section B Override, got ${s2AdmItem?.amount}`);
  }
  if (!s2SchoolItem || s2SchoolItem.amount !== 3400) {
    throw new Error(`Expected monthly tuition fee 3400 from Section B Override, got ${s2SchoolItem?.amount}`);
  }
  console.log('Student 2 correctly resolved Section B Override (Admission: 7500, Tuition: 3400)!');

  // Student 3: Class 10, Section A, Category 'RTE' -> Should get RTE Category Override (Admission: 0, Tuition: 500)
  const student3Data = {
    name: 'Test Student RTE Category',
    gender: 'Male',
    dob: '2010-12-10',
    category: 'RTE',
    classId: 'class-10',
    className: 'Class 10',
    section: 'A',
    academicSession: activeSession,
    status: 'ACTIVE',
    dressCodeSelected: false,
    booksSelected: false,
    transportRequired: false,
    hostelRequired: false,
  };

  const adm3Res = await fetch(`${BASE_URL}/api/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(student3Data),
  });
  if (!adm3Res.ok) throw new Error(`Admission 3 failed: ${adm3Res.statusText}`);
  const admitted3: any = await adm3Res.json();
  console.log(`Admitted Student 3 (Section A, RTE): ID ${admitted3.id}`);

  const ledgers3Res = await fetch(`${BASE_URL}/api/fee-ledgers?studentId=${admitted3.id}`);
  const ledgers3: any = await ledgers3Res.json();
  console.log('Student 3 Ledger Items:', ledgers3[0]?.breakdown);
  const s3AdmItem = ledgers3[0]?.breakdown?.find((b: any) => b.head.includes('Admission'));
  const s3SchoolItem = ledgers3[0]?.breakdown?.find((b: any) => b.head.includes('School') || b.head.includes('Tuition'));
  if (s3AdmItem && s3AdmItem.amount > 0) {
    throw new Error(`Expected 0 admission fee for RTE, got ${s3AdmItem.amount}`);
  }
  if (!s3SchoolItem || s3SchoolItem.amount !== 500) {
    throw new Error(`Expected 500 monthly fee for RTE, got ${s3SchoolItem?.amount}`);
  }
  console.log('Student 3 correctly resolved RTE Category Override (Admission: 0, Tuition: 500)!');

  // 7. Test Transport Slab and Hostel / Mess on Student 4
  console.log('\n[TEST 7] Testing Transport & Hostel/Mess Facility Charges...');
  // Get a transport slab
  const slabsRes = await fetch(`${BASE_URL}/api/transport-slabs`);
  const slabs: any = await slabsRes.json();
  const testSlab = slabs[0] || { id: 'slab-test-1', monthlyFee: 1650 };
  console.log(`Using Transport Slab: ${testSlab.id}, Fee: ${testSlab.monthlyFee || testSlab.monthlyAmount}`);

  const student4Data = {
    name: 'Test Student Transport & Hostel',
    gender: 'Female',
    dob: '2010-03-25',
    category: 'GENERAL',
    classId: 'class-10',
    className: 'Class 10',
    section: 'A',
    academicSession: activeSession,
    status: 'ACTIVE',
    dressCodeSelected: true,
    booksSelected: true,
    transportRequired: true,
    transportRouteId: testSlab.id,
    transportMonthlyFee: testSlab.monthlyFee || testSlab.monthlyAmount || 1650,
    transportStopName: 'Green Park Stop',
    hostelRequired: true,
    hostelName: 'Mandela Boys Wing',
    hostelMonthlyFee: 6200,
    messMonthlyFee: 3400,
  };

  const adm4Res = await fetch(`${BASE_URL}/api/students`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(student4Data),
  });
  if (!adm4Res.ok) throw new Error(`Admission 4 failed: ${adm4Res.statusText}`);
  const admitted4: any = await adm4Res.json();
  const ledgers4Res = await fetch(`${BASE_URL}/api/fee-ledgers?studentId=${admitted4.id}`);
  const ledgers4: any = await ledgers4Res.json();
  const s4Transport = ledgers4[0]?.breakdown?.find((b: any) => b.head.includes('Transport'));
  const s4Hostel = ledgers4[0]?.breakdown?.find((b: any) => b.head.includes('Hostel'));
  const s4Mess = ledgers4[0]?.breakdown?.find((b: any) => b.head.includes('Mess'));
  console.log('Student 4 Ledger Items:', ledgers4[0]?.breakdown);

  if (!s4Transport || s4Transport.amount !== (testSlab.monthlyFee || 1650)) {
    throw new Error(`Transport charge mismatch: expected ${testSlab.monthlyFee || 1650}, got ${s4Transport?.amount}`);
  }
  if (!s4Hostel || s4Hostel.amount !== 6200) {
    throw new Error(`Hostel charge mismatch: expected 6200, got ${s4Hostel?.amount}`);
  }
  if (!s4Mess || s4Mess.amount !== 3400) {
    throw new Error(`Mess charge mismatch: expected 3400, got ${s4Mess?.amount}`);
  }
  console.log('Transport and Hostel/Mess charges applied correctly!');

  // 8. Test Monthly Invoicing Flow
  console.log('\n[TEST 8] Testing Monthly Invoice Generation for November 2026...');
  const monthlyBillMonth = 'November 2026';
  const genRes = await fetch(`${BASE_URL}/api/fee-ledgers/student/${admitted2.id}/generate-monthly`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetMonth: monthlyBillMonth,
      academicSession: activeSession,
      dueDate: '2026-11-15',
    }),
  });
  if (!genRes.ok) {
    throw new Error(`Monthly invoice generation failed: ${genRes.statusText}`);
  }
  const monthlyInvoice: any = await genRes.json();
  console.log('Generated Monthly Invoice for Student 2 (Section B):', {
    invoiceNumber: monthlyInvoice.invoiceNumber,
    monthYear: monthlyInvoice.monthYear,
    totalAmount: monthlyInvoice.totalAmount,
    breakdown: monthlyInvoice.breakdown,
  });

  // Check that Section B monthly fee (3400) + computer (500) + sports (200) was used
  const tuitionInMonthly = monthlyInvoice.breakdown.find((b: any) => b.head.includes('School') || b.head.includes('Tuition'));
  if (!tuitionInMonthly || tuitionInMonthly.amount !== 3400) {
    throw new Error(`Expected 3400 monthly tuition from Section B override in invoice, got ${tuitionInMonthly?.amount}`);
  }
  console.log('Monthly invoice correctly used Section B override fee!');

  // 9. Test Duplicate Invoice Prevention
  console.log('\n[TEST 9] Verifying Duplicate Monthly Invoice Prevention...');
  const dupRes = await fetch(`${BASE_URL}/api/fee-ledgers/student/${admitted2.id}/generate-monthly`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      targetMonth: monthlyBillMonth,
      academicSession: activeSession,
      dueDate: '2026-11-15',
    }),
  });
  if (dupRes.status !== 409) {
    throw new Error(`Expected 409 Conflict for duplicate monthly invoice, got status ${dupRes.status}`);
  }
  console.log('Duplicate invoice correctly rejected with HTTP 409!');

  // 10. Test Immutability of Historical Invoices when Fee Setup Changes
  console.log('\n[TEST 10] Verifying Historical Invoices are NOT Modified when Fee Setup is Updated...');
  const recordedAmountBefore = monthlyInvoice.totalAmount;
  
  // Now modify Section B fee configuration to 9999
  const modifiedSectionB = {
    ...sectionBOverrideConfig,
    monthlySchoolFee: 9999,
    monthlyTuitionFee: 9999,
  };
  await fetch(`${BASE_URL}/api/fee-configurations/${sectionBOverrideId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(modifiedSectionB),
  });

  // Re-fetch historical invoice for Student 2
  const checkLedgersRes = await fetch(`${BASE_URL}/api/fee-ledgers?studentId=${admitted2.id}`);
  const student2LedgersAfter: any = await checkLedgersRes.json();
  const historicalInvoice = student2LedgersAfter.find((l: any) => l.invoiceNumber === monthlyInvoice.invoiceNumber);
  
  if (!historicalInvoice || historicalInvoice.totalAmount !== recordedAmountBefore) {
    throw new Error(`Historical invoice was mutated! Before: ${recordedAmountBefore}, After: ${historicalInvoice?.totalAmount}`);
  }
  console.log(`Historical invoice preserved immutably at ₹${historicalInvoice.totalAmount} despite fee setup change!`);

  // Restore Section B configuration
  await fetch(`${BASE_URL}/api/fee-configurations/${sectionBOverrideId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sectionBOverrideConfig),
  });

  console.log('\n======================================================');
  console.log('ALL 10 END-TO-END FEE SETUP VERIFICATION TESTS PASSED!');
  console.log('======================================================');
}

runTests().catch((err) => {
  console.error('TEST RUNNER FAILED:', err);
  process.exit(1);
});
