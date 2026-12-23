import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { selectedOptionsFirst } from './SearchableSelect';

test('selected options come first without changing the order within either group', () => {
  const options = ['a', 'b', 'c', 'd'].map(id => ({ id, label: id }));
  assert.deepEqual(selectedOptionsFirst(options, ['d', 'b']).map(option => option.id), ['b', 'd', 'a', 'c']);
  assert.deepEqual(options.map(option => option.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(selectedOptionsFirst(options, []).map(option => option.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(selectedOptionsFirst(options.slice(0, 3), ['d', 'c']).map(option => option.id), ['c', 'a', 'b']);
});
