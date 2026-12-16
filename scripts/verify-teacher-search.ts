/**
 * Timetable "Assigned Teacher" picker: search logic and what the picker shows.
 * Run: npx tsx scripts/verify-teacher-search.ts
 */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { filterTeachers, teacherPhoto, teacherSubtitle, type PickableTeacher } from '../src/utils/teacherSearch';
import { TeacherSearchPicker } from '../src/components/common/TeacherSearchPicker';

let pass = 0, fail = 0;
const check = (n: string, ok: boolean, d = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? '  — ' + d : ''}`); };

const T: PickableTeacher[] = [
  { id: 't1', name: 'RAM VINAY KUMAR', employeeId: 'PDS0001', designation: 'Super Administrator', department: 'Administration' },
  { id: 't2', name: 'Sunita Verma', employeeId: 'PDS0004', designation: 'PGT Teacher', department: 'Mathematics', photo: 'school/staff/sunita.jpg' },
  { id: 't3', name: 'Anil Kumar', employeeId: 'PDS0010', designation: 'TGT Teacher', department: 'Science' },
  { id: 't4', name: 'Mathura Prasad', employeeId: 'PDS0011', designation: 'Clerk', department: '' },
];
const ids = (q: string) => filterTeachers(T, q).map((t) => t.id).join(',');

check('empty search lists everyone, A-Z', ids('') === 't3,t4,t1,t2');
check('search by name (case-insensitive)', ids('sunita') === 't2' && ids('SUNITA') === 't2');
check('search by employee ID', ids('pds0004') === 't2' && ids('0010') === 't3');
check('search by department / subject', ids('mathematics') === 't2');
check('search by designation', ids('pgt') === 't2' && ids('clerk') === 't4');
check('several words must all match (ID + subject)', ids('pds0004 math') === 't2' && ids('pds0001 math') === '');
check('"kumar" finds both teachers named Kumar', [...ids('kumar').split(',')].sort().join(',') === 't1,t3');
check('an exact employee ID ranks first', filterTeachers([{ id: 'a', name: 'PDS0004 Fan' }, { id: 'b', name: 'Z', employeeId: 'PDS0004' }], 'pds0004')[0].id === 'b');
check('names starting with the text rank before names containing it', filterTeachers(T, 'ma').map((t) => t.id)[0] === 't4');
check('no match returns an empty list', ids('zzz') === '');
check('does not modify the list it is given', T[0].id === 't1' && T.length === 4);
check('subtitle joins designation and department, skips blanks', teacherSubtitle(T[1]) === 'PGT Teacher · Mathematics' && teacherSubtitle(T[3]) === 'Clerk');
check('photo falls back to the uploaded file key', teacherPhoto({ photoFileKey: 'k1' }) === 'k1' && teacherPhoto({ photo: 'p', photoFileKey: 'k' }) === 'p' && teacherPhoto({}) === undefined);

// what the closed picker shows for the chosen teacher: name, ID, designation, department, photo or initials
const html = renderToStaticMarkup(React.createElement(TeacherSearchPicker, { teachers: T, value: 't2', onChange: () => {} }));
check('closed picker shows the teacher name', html.includes('Sunita Verma'));
check('closed picker shows the employee ID', html.includes('PDS0004'));
check('closed picker shows designation and department', html.includes('PGT Teacher') && html.includes('Mathematics'));
check('closed picker shows the photo when there is one', /<img/.test(html));
const noPhoto = renderToStaticMarkup(React.createElement(TeacherSearchPicker, { teachers: T, value: 't1', onChange: () => {} }));
check('without a photo it shows initials (RV)', noPhoto.includes('>RV<') && !/<img/.test(noPhoto));
const none = renderToStaticMarkup(React.createElement(TeacherSearchPicker, { teachers: T, value: '', onChange: () => {} }));
check('with nobody chosen it shows the placeholder', none.includes('Select teacher'));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
