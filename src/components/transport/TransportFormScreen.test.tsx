import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SearchableSelect } from '../common/SearchableSelect';
import { getRouteWeightPayload, isRouteWeightSplitValid, RouteWeightSplit, SecondaryLocations } from './TransportFormScreen';
import { TransportRouteClient } from '../../types';

test('secondary route controls add, change and remove a location', () => {
  const changes: TransportRouteClient[][] = [];
  const tree = SecondaryLocations({
    kind: 'origin',
    values: [{ id: '12', grossWeight: 3 }, { id: '13', grossWeight: 7 }],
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
  select.props.onChange('12');
  assert.ok(React.isValidElement<{ onClick: () => void }>(removeButton));
  removeButton.props.onClick();
  const addButton = children[children.length - 1];
  assert.ok(React.isValidElement<{ onClick: () => void }>(addButton));
  addButton.props.onClick();
  assert.deepEqual(changes, [
    [{ id: '14', grossWeight: 0 }, { id: '13', grossWeight: 7 }],
    [{ id: '12', grossWeight: 3 }, { id: '13', grossWeight: 7 }],
    [{ id: '13', grossWeight: 7 }],
    [{ id: '12', grossWeight: 3 }, { id: '13', grossWeight: 7 }, { id: '', grossWeight: 0 }]
  ]);
});

test('secondary route selectors display saved names and enforce the four-location limit', () => {
  for (const kind of ['origin', 'destination'] as const) {
    const options = ['12', '13', '14', '16'].map(id => ({ id, name: `Location ${id}` }));
    const render = (values: string[]) => renderToStaticMarkup(
      <SecondaryLocations kind={kind} values={values.map(id => ({ id }))} options={options} onChange={() => {}} />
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

test('route weight totals reconcile exactly to the gross weight at input precision', () => {
  const clients = [{ id: '12', grossWeight: 0.1 }, { id: '13', grossWeight: 0.2 }];
  assert.equal(isRouteWeightSplitValid(0.6, 0.3, clients), true);
  assert.equal(isRouteWeightSplitValid(0.61, 0.3, clients), false);
  assert.equal(isRouteWeightSplitValid(0.6, -0.3, [{ id: '12', grossWeight: 0.9 }]), false);
  assert.equal(isRouteWeightSplitValid(0.6, NaN, clients), false);
});

test('route weight payload defaults an unsplit side to gross and preserves secondary weights', () => {
  assert.deepEqual(getRouteWeightPayload(20, 3, []), { mainWeight: 20, clients: [] });
  assert.deepEqual(getRouteWeightPayload(20, 12, [{ id: '1', name: 'Depot', grossWeight: 8 }]), {
    mainWeight: 12, clients: [{ id: '1', grossWeight: 8 }]
  });
  assert.deepEqual(getRouteWeightPayload(20, 20, [{ id: '1' }]).clients, [{ id: '1', grossWeight: 0 }]);
});

test('route weight fields appear only for selected secondary clients', () => {
  const props = {
    kind: 'origin' as const, mainName: 'Main', mainWeight: 6,
    options: [{ id: '12', name: 'Depot' }], unit: 'kg' as const, grossWeight: 10,
    onMainChange: () => {}, onClientsChange: () => {}
  };
  assert.equal(renderToStaticMarkup(<RouteWeightSplit {...props} clients={[{ id: '' }]} />), '');
  const markup = renderToStaticMarkup(<RouteWeightSplit {...props} clients={[{ id: '12', grossWeight: 4 }]} error="Mismatch" />);
  assert.match(markup, /Main origin: Main/);
  assert.match(markup, /Secondary origin 1: Depot/);
  assert.match(markup, /Kilogram \(KG\)/);
  assert.match(markup, /Mismatch/);
});

test('route split status reflects whether each total equals gross weight', () => {
  for (const kind of ['origin', 'destination'] as const) {
    const props = {
      kind, mainName: 'Main', mainWeight: 6,
      clients: [{ id: '12', grossWeight: 4 }], options: [], unit: 'kg' as const,
      onMainChange: () => {}, onClientsChange: () => {}
    };
    const reconciled = renderToStaticMarkup(<RouteWeightSplit {...props} grossWeight={10} />);
    assert.match(reconciled, new RegExp(`${kind === 'origin' ? 'Origin' : 'Destination'} vs gross:`));
    assert.match(reconciled, /text-emerald-700/);
    assert.match(reconciled, /Reconciled/);
    assert.doesNotMatch(reconciled, /Not reconciled/);
    for (const grossWeight of [9, 11]) {
      const mismatch = renderToStaticMarkup(<RouteWeightSplit {...props} grossWeight={grossWeight} />);
      assert.match(mismatch, /text-amber-700/);
      assert.match(mismatch, /Not reconciled/);
    }
  }
});
