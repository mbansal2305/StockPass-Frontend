import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { changedFields, formFromPolicy, InsuranceAmountInput, InsurancePolicyRow, payloadFromForm } from './PersonalInsuranceTab';

test('insurance form displays whole amounts and sends only edited fields', () => {
  const policy = {
    id: 42, member_id: 7, dob: '1985-04-12', policy_number: 'POL-12345', insurer: 'ABC Life',
    start_date: '2020-01-15', maturity_date: '2040-01-15', insured_amount: '500000.00',
    premium_amount: '15000.00', notes: 'Annual premium'
  };
  const form = formFromPolicy(policy);
  const original = payloadFromForm(form);
  assert.equal(original.member_id, 7);
  assert.equal(original.insured_amount, '500000');
  assert.equal(original.premium_amount, '15000');
  assert.deepEqual(changedFields(original, payloadFromForm({
    ...form, premium_amount: '16000', notes: ' Updated ', dob: ''
  })), { dob: null, premium_amount: '16000', notes: 'Updated' });
  assert.deepEqual(changedFields(original, payloadFromForm(form)), {});
});

test('insurance row groups member and policy details, formats dates, and copies the policy number', () => {
  const policy = {
    id: 42, member_id: 7, dob: '1985-04-12', policy_number: 'POL-12345', insurer: 'ABC Life',
    start_date: '2026-12-26', maturity_date: '2040-01-15', insured_amount: '500000.00',
    premium_amount: '15000.00', notes: 'Annual premium'
  };
  let copied = '';
  const props = { policy, memberName: 'Alex', onCopy: (value: string) => { copied = value; }, onEdit: () => {}, onDelete: () => {} };
  const markup = renderToStaticMarkup(React.createElement(InsurancePolicyRow, props));
  const cells = [...markup.matchAll(/<td\b[^>]*>(.*?)<\/td>/g)].map(match => match[1]);

  assert.equal(cells.length, 7);
  assert.match(cells[0], /font-semibold[^"]*"[^>]*>Alex<\/div>.*12 Apr 1985/);
  assert.match(cells[1], /POL-12345.*Copy policy number POL-12345.*ABC Life/);
  assert.match(cells[2], /26 Dec 2026.*15 Jan 2040/);
  assert.match(cells[3], /bg-emerald-50[^>]*>500000<\/span>/);
  assert.match(cells[4], /bg-blue-50[^>]*>15000<\/span>/);
  assert.match(cells[5], /Annual premium/);

  const findCopyHandler = (node: React.ReactNode): (() => void) | undefined => {
    for (const child of React.Children.toArray(node)) {
      if (!React.isValidElement<{ children?: React.ReactNode; onClick?: () => void; 'aria-label'?: string }>(child)) continue;
      if (child.props['aria-label'] === 'Copy policy number POL-12345' && child.props.onClick) {
        return child.props.onClick;
      }
      const found = findCopyHandler(child.props.children);
      if (found) return found;
    }
    return undefined;
  };
  const copy = findCopyHandler(InsurancePolicyRow(props));
  assert.ok(copy);
  copy();
  assert.equal(copied, 'POL-12345');
});

test('amount inputs accept only whole numbers and flag unexpected fractional values', () => {
  const values: string[] = [];
  const element = InsuranceAmountInput({ label: 'Insured amount', value: '12.50', onChange: value => values.push(value) });
  const markup = renderToStaticMarkup(element);
  assert.match(markup, /inputMode="numeric"/);
  assert.match(markup, /pattern="\[0-9\]\*"/);
  assert.match(markup, /Enter a non-negative whole number/);
  const input = React.Children.toArray(element.props.children).find(child =>
    React.isValidElement(child) && child.type === 'input'
  );
  assert.ok(React.isValidElement<{ onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }>(input));
  for (const value of ['123', '12.3', '-1', 'abc', '']) {
    input.props.onChange({ target: { value } } as React.ChangeEvent<HTMLInputElement>);
  }
  assert.deepEqual(values, ['123', '']);
});

test('non-integer stored amounts are not rounded or silently overwritten', () => {
  const policy = {
    id: 1, member_id: 7, dob: null, policy_number: 'P1', insurer: '',
    start_date: null, maturity_date: null, insured_amount: '12.50', premium_amount: '9007199254740993123.00', notes: ''
  };
  const form = formFromPolicy(policy);
  assert.equal(form.insured_amount, '12.50');
  assert.equal(form.premium_amount, '9007199254740993123');
  const markup = renderToStaticMarkup(React.createElement(InsurancePolicyRow, {
    policy, memberName: 'Alex', onCopy: () => {}, onEdit: () => {}, onDelete: () => {}
  }));
  assert.match(markup, /Non-integer amount/);
  assert.match(markup, /9007199254740993123<\/span>/);
});

test('insurance row displays placeholders for missing dates and amounts', () => {
  const policy = {
    id: 1, member_id: 7, dob: null, policy_number: 'P1', insurer: '',
    start_date: null, maturity_date: null, insured_amount: null, premium_amount: null, notes: ''
  };
  const markup = renderToStaticMarkup(React.createElement(InsurancePolicyRow, {
    policy, memberName: 'Alex', onCopy: () => {}, onEdit: () => {}, onDelete: () => {}
  }));
  const cells = [...markup.matchAll(/<td\b[^>]*>(.*?)<\/td>/g)].map(match => match[1]);
  assert.match(cells[0], /Alex<\/div>.*>-<\/div>/);
  assert.match(cells[2], />-<\/div>.*>-<\/div>/);
  assert.match(cells[3], />-<\/span>/);
  assert.match(cells[4], />-<\/span>/);
});
