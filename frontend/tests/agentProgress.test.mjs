import test from 'node:test';
import assert from 'node:assert/strict';
import { agentProgress } from '../src/services/agentProgress.ts';

test('Quick only runs the market scan and audit', () => {
  const result = agentProgress({options:{profile:'quick'}, market:{}, fact_check:{}}, null);
  assert.equal(result.steps.length, 2);
  assert.ok(result.steps.every(s => s.done));
  assert.equal(result.reviewed, false);
  assert.equal(result.debate, 'Off');
});

test('Standard shows template work and actual reviews separately from skipped debate', () => {
  const run = {options:{profile:'standard'}, status:'needs_review', market:{}, prd:{},
    architecture:{}, pitch:{layout:'validation'}, scores:{market:[6,8],prd:[8],architecture:[8],pitch:[8]}};
  const result = agentProgress(run,null);
  assert.equal(result.reviews,4);
  assert.equal(result.debate,'Skipped');
  assert.match(result.steps[3].label,/template/);
  assert.equal(result.steps[4].done,false);
  assert.equal(agentProgress({...run,debate_messages:[{}]},null).debate,'Recorded');
});

test('an unscored draft is not a review', () => {
  const result = agentProgress({status:'running',market:{},options:{profile:'standard'}},'pm');
  assert.equal(result.reviews,0);
  assert.equal(result.steps[0].status,'Draft saved');
  assert.equal(result.steps[1].status,'Running');
});
