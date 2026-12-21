import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Field, Tabs } from './ui';

afterEach(cleanup);

it('associates a checkout field with its label and shows its validation error', () => {
  render(<Field label="Guest phone" error="Enter a valid phone number"><input type="tel" /></Field>);
  expect(screen.getByRole('textbox', { name: /Guest phone/ }).getAttribute('type')).toBe('tel');
  expect(screen.getByRole('alert').textContent).toBe('Enter a valid phone number');
});

it('identifies the selected inventory tab and sends the requested tab on click', () => {
  const onChange = vi.fn();
  render(<Tabs value="inventory" onChange={onChange} tabs={[
    { id: 'inventory', label: 'Inventory calendar' },
    { id: 'bookings', label: 'Bookings' },
  ]} />);
  expect(screen.getByRole('tab', { name: 'Inventory calendar' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByRole('tab', { name: 'Bookings' }).getAttribute('aria-selected')).toBe('false');
  fireEvent.click(screen.getByRole('tab', { name: 'Bookings' }));
  expect(onChange).toHaveBeenCalledWith('bookings');
});
