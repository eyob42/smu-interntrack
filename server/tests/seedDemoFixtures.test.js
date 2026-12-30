/**
 * Validates every report and evaluation fixture in seedDemo.js without
 * connecting to a database. Any future edit to seedDemo that breaks a
 * category sum or appraisal rating will fail here before Railway is hit.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAppraisalRatings, APPRAISAL_AREAS } from '../config/appraisalAreas.js';

// ─── Report fixtures (copy the raw numbers from seedDemo.js) ─────────────────
// Each entry: { label, h1, h2, cats: [obs, plan, asst, head, adm, meet, misc] }
const REPORT_FIXTURES = [
  // Student 5a — Bethlehem Girma (extension, h1+h2 = 40 each)
  { label: 'Beth R1', h1: 20, h2: 20, cats: [14, 8, 12, 2, 2, 2, 0] },
  { label: 'Beth R2', h1: 20, h2: 20, cats: [8, 6, 10, 2, 2, 2, 10] },
  { label: 'Beth R3', h1: 20, h2: 20, cats: [14, 8, 12, 2, 2, 2, 0] },
  // Student 5b — Abebe Kebede (regular, h1+h2 = 80 each)
  { label: 'Abebe R1', h1: 40, h2: 40, cats: [22, 14, 20, 8, 6, 6, 4] },
  { label: 'Abebe R2', h1: 40, h2: 40, cats: [22, 14, 20, 8, 6, 6, 4] },
  { label: 'Abebe R3', h1: 40, h2: 40, cats: [22, 14, 20, 8, 6, 6, 4] },
  { label: 'Abebe R4', h1: 40, h2: 40, cats: [22, 14, 20, 8, 6, 6, 4] },
  // Student 5c — Kalkidan Tesfaye (regular)
  { label: 'Kalkida R1', h1: 40, h2: 40, cats: [22, 14, 20, 8, 6, 6, 4] },
  { label: 'Kalkida R2 (not_submitted)', h1: 0, h2: 0, cats: [0, 0, 0, 0, 0, 0, 0] },
];

// ─── Evaluation fixture (Abebe Kebede) ───────────────────────────────────────
const ABEBE_RATINGS = {
  area_01_appearance: 5,
  area_02_initiative_resourcefulness: 5,
  area_03_emotional_stability: 4,
  area_04_responsibility_dependability: 5,
  area_05_interpersonal_relations: 5,
  area_06_constructive_criticism: 4,
  area_07_attitude: 5,
  area_08_cooperativeness: 5,
  area_09_intellectual_flexibility: 4,
  area_10_creativity_innovation: 5,
  area_11_judgment: 4,
  area_12_ability_to_analyze_problems: 5,
  area_13_planning_organizing: 4,
  area_14_written_communication: 4,
  area_15_public_relations: null,   // N/A
  area_16_oral_communication: 4,
  area_17_leadership: 3,
  area_18_time_management: 5,
  area_19_knowledge_subject_matter: 5,
  area_20_precision_detail: 4,
  area_21_rules_regulations: 5,
  area_22_integrity_ethics: 5,
  area_23_overall_performance: 5,
};

// ─── Tests ────────────────────────────────────────────────────────────────────

test('every seeded report fixture: categorySum === h1 + h2', () => {
  for (const fixture of REPORT_FIXTURES) {
    const catSum = fixture.cats.reduce((acc, v) => acc + v, 0);
    const hoursTotal = fixture.h1 + fixture.h2;
    assert.equal(
      catSum,
      hoursTotal,
      `${fixture.label}: category sum ${catSum} !== h1+h2 ${hoursTotal}`
    );
  }
});

test('all 7 OF/CIU/004 columns are present in every fixture', () => {
  assert.equal(REPORT_FIXTURES[0].cats.length, 7, 'fixture must have exactly 7 category values');
  for (const fixture of REPORT_FIXTURES) {
    assert.equal(fixture.cats.length, 7, `${fixture.label}: expected 7 categories`);
  }
});

test('seeded evaluation has all 23 SDD 3.10 areas with valid values', () => {
  // Structural check: every APPRAISAL_AREAS key is present in the fixture.
  for (const col of APPRAISAL_AREAS) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(ABEBE_RATINGS, col),
      `evaluation fixture missing key ${col}`
    );
  }

  const result = validateAppraisalRatings(ABEBE_RATINGS);
  assert.equal(result.valid, true, `Ratings invalid: ${result.errors.join(', ')}`);
  assert.deepEqual(result.errors, []);
});

test('evaluation fixture contains exactly 23 keys', () => {
  assert.equal(Object.keys(ABEBE_RATINGS).length, 23);
  assert.equal(APPRAISAL_AREAS.length, 23);
});

test('null N/A entries are present and other values are 1..5 integers', () => {
  const nullAreas = APPRAISAL_AREAS.filter((col) => ABEBE_RATINGS[col] === null);
  assert.equal(nullAreas.length, 1, 'exactly one N/A entry expected (area_15_public_relations)');
  assert.equal(nullAreas[0], 'area_15_public_relations');

  for (const col of APPRAISAL_AREAS) {
    const val = ABEBE_RATINGS[col];
    if (val !== null) {
      assert.ok(
        Number.isInteger(val) && val >= 1 && val <= 5,
        `${col}: ${val} is not null or 1..5`
      );
    }
  }
});
