import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SearchableSelect } from '../common/SearchableSelect';
import { SecondaryLocations } from './TransportFormScreen';

test('secondary route controls add, change and remove a location', () => {
  const changes: string[][] = [];
  const tree = SecondaryLocations({
    kind: 'origin',
    values: ['12', '13'],
    options: [],
    onChange: values => changes.push(values)
  });
  assert.ok(React.isValidElement<{ children: React.ReactNode }>(tree));
  const children = React.Children.toArray(tree.props.children);
  const firstRow = children[0];
  assert.ok(React.isValidElement<{ children: React.ReactNode }>(firstRow));
  const rowChildren = React.Children.toArray(firstRow.props.children);
  const controls = rowChildren[1];
  assert.ok(React.isValidElement<{ children: React.ReactNode }>(controls));
  const [selectContainer, removeButton] = React.Children.toArray(controls.props.children);
  assert.ok(React.isValidElement<{ children: React.ReactNode }>(selectContainer));
  const select = selectContainer.props.children;
  assert.ok(React.isValidElement<{ onChange: (value: string) => void }>(select));
  assert.equal(select.type, SearchableSelect);
  select.props.onChange('14');
  assert.ok(React.isValidElement<{ onClick: () => void }>(removeButton));
  removeButton.props.onClick();
  const addButton = children[children.length - 1];
  assert.ok(React.isValidElement<{ onClick: () => void }>(addButton));
  addButton.props.onClick();
  assert.deepEqual(changes, [['14', '13'], ['13'], ['12', '13', '']]);
});

test('secondary route selectors display saved names and enforce the four-location limit', () => {
  for (const kind of ['origin', 'destination'] as const) {
    const options = ['12', '13', '14', '16'].map(id => ({ id, name: `Location ${id}` }));
    const render = (values: string[]) => renderToStaticMarkup(
      <SecondaryLocations kind={kind} values={values} options={options} onChange={() => {}} />
    );
    const belowLimit = render(['12', '13', '14']);
    assert.match(belowLimit, /value="Location 12"/);
    assert.doesNotMatch(belowLimit, /<button type="button" disabled=""/);

    const atLimit = render(['12', '13', '14', '16']);
    assert.equal((atLimit.match(/role="combobox"/g) || []).length, 4);
    assert.match(atLimit, /<button type="button" disabled=""/);
    assert.match(atLimit, new RegExp(`Remove secondary ${kind} 4`));
  }
});
