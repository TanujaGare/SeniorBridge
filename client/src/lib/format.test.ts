import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtDate, fmtDateTime, timeAgo, titleCase, yearLabel } from './format.ts';

describe('client display helpers', () => {
  test('dates render in campus time (IST) regardless of the viewer timezone', () => {
    // 20:00 UTC is 01:30 the next day in IST
    assert.match(fmtDateTime('2026-03-01T20:00:00Z'), /2 Mar.*1:30.*IST$/i);
    // Date-only values are pinned to midday IST so they never shift a day
    assert.equal(fmtDate('2026-03-01'), '1 Mar 2026');
  });

  test('relative times use the largest whole unit', () => {
    const ago = (sec: number) => new Date(Date.now() - sec * 1000).toISOString();
    assert.equal(timeAgo(ago(5)), 'just now');
    assert.equal(timeAgo(ago(5 * 60)), '5m ago');
    assert.equal(timeAgo(ago(3 * 3600)), '3h ago');
    assert.equal(timeAgo(ago(2 * 86400)), '2d ago');
  });

  test('labels are humanised from slugs and years', () => {
    assert.equal(titleCase('interview-tips'), 'Interview Tips');
    assert.equal(titleCase('research_assistant'), 'Research Assistant');
    assert.equal(yearLabel(2), '2nd year');
    assert.equal(yearLabel(null), '');
  });
});
