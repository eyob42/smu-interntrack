import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APPRAISAL_AREAS,
  validateAppraisalRatings,
} from '../config/appraisalAreas.js';

function ratingsWith(overrides = {}, omitted = []) {
  const ratings = {};
  for (const key of APPRAISAL_AREAS) ratings[key] = 3;
  for (const [key, value] of Object.entries(overrides)) ratings[key] = value;
  for (const key of omitted) delete ratings[key];
  return ratings;
}

test('the appraisal area list matches SDD Table 3.10 exactly', () => {
  assert.equal(APPRAISAL_AREAS.length, 23);
  assert.equal(APPRAISAL_AREAS[0], 'area_01_appearance');
  assert.equal(APPRAISAL_AREAS[1], 'area_02_initiative_resourcefulness');
  assert.equal(APPRAISAL_AREAS[12], 'area_13_planning_organizing');
  assert.equal(APPRAISAL_AREAS[17], 'area_18_time_management');
  assert.equal(APPRAISAL_AREAS[22], 'area_23_overall_performance');
  assert.equal(new Set(APPRAISAL_AREAS).size, 23);
});

test('accepts a valid mix of integers 1..5 and null (NA)', () => {
  const ratings = ratingsWith({
    area_01_appearance: 1,
    area_07_attitude: 5,
    area_11_judgment: null,
    area_18_time_management: 2,
    area_23_overall_performance: 4,
  });
  const result = validateAppraisalRatings(ratings);
  assert.equal(result.valid, true);
  assert.deepEqual(result.errors, []);
});

test('rejects a missing area key', () => {
  const result = validateAppraisalRatings(
    ratingsWith({}, ['area_12_ability_to_analyze_problems'])
  );
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some((e) => e.startsWith('area_12_ability_to_analyze_problems')),
    'missing-key error names the area'
  );
});

test('rejects out-of-range integers 0 and 6', () => {
  const zero = validateAppraisalRatings(ratingsWith({ area_05_interpersonal_relations: 0 }));
  assert.equal(zero.valid, false);
  assert.ok(
    zero.errors.some((e) => e.startsWith('area_05_interpersonal_relations')),
    '0 is rejected by value rule'
  );

  const six = validateAppraisalRatings(ratingsWith({ area_16_oral_communication: 6 }));
  assert.equal(six.valid, false);
  assert.ok(six.errors.some((e) => e.startsWith('area_16_oral_communication')));
});

test('rejects float ratings such as 3.5 and non-numeric strings', () => {
  const float = validateAppraisalRatings(ratingsWith({ area_17_leadership: 3.5 }));
  assert.equal(float.valid, false);
  assert.ok(float.errors.some((e) => e.startsWith('area_17_leadership')));

  const stringy = validateAppraisalRatings(ratingsWith({ area_20_precision_detail: '4' }));
  assert.equal(stringy.valid, false);

  const missing = validateAppraisalRatings(undefined);
  assert.equal(missing.valid, false);
});
