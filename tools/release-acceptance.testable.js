'use strict';
const allowed = new Set(['pending', 'blocked', 'passed']);
function validate(data) {
  const errors = [];
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.gates)) return { errors: ['Invalid evidence ledger: expected schemaVersion 1 and a gates array.'], passed: false };
  const ids = new Set();
  for (const gate of data.gates) {
    if (!gate || typeof gate.id !== 'string' || !gate.id.trim() || ids.has(gate.id)) { errors.push('Every gate must have a unique non-empty id.'); continue; }
    ids.add(gate.id);
    if (!allowed.has(gate.status)) errors.push(gate.id + ': invalid status "' + gate.status + '".');
    if (gate.status === 'passed') {
      if (!gate.owner || !gate.reviewer || !gate.approval) errors.push(gate.id + ': passed gate requires owner, reviewer and approval.');
      if (!gate.reviewedAt || Number.isNaN(Date.parse(gate.reviewedAt))) errors.push(gate.id + ': passed gate requires a valid reviewedAt date.');
      if (!Array.isArray(gate.evidence) || gate.evidence.length === 0 || gate.evidence.some(item => typeof item !== 'string' || !item.trim())) errors.push(gate.id + ': passed gate requires at least one evidence reference.');
    } else errors.push(gate.id + ': ' + (gate.status === 'blocked' ? 'blocked' : 'pending') + ' — ' + (gate.title || 'untitled gate'));
  }
  if (data.gates.length === 0) errors.push('No release gates are defined.');
  return { errors, passed: errors.length === 0 };
}
module.exports = { validate };
