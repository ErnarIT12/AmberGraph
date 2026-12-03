import { act, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { PeriodicTable } from './PeriodicTable';
import { SolubilityTable } from './SolubilityTable';

describe('reference tables', () => {
  it('keeps lanthanides and actinides out from under the group headers', () => {
    render(<PeriodicTable />);
    const main = screen.getByRole('table', { name: 'Periodic table' });
    const series = screen.getByRole('table', { name: 'Lanthanides and actinides' });
    expect(within(main).getAllByRole('columnheader')).toHaveLength(19);
    expect(within(main).queryByText('Ce')).toBeNull();
    expect(within(series).queryAllByRole('columnheader')).toHaveLength(0);
    expect(within(series).getAllByRole('cell')).toHaveLength(30);
    expect(within(series).getByRole('rowheader', { name: '89–103' })).toBeInTheDocument();
  });

  it('shows masses with the decimal mark of the language', async () => {
    render(<PeriodicTable />);
    const iron = () => screen.getByText('Fe').closest('td');
    expect(iron()).toHaveTextContent('26Fe55.85');
    for (const language of ['ru', 'kk']) {
      await act(() => i18n.changeLanguage(language));
      expect(iron()).toHaveTextContent('26Fe55,85');
    }
    await act(() => i18n.changeLanguage('en'));
  });

  it('sets hydrogen apart in the activity series by more than colour', () => {
    render(<SolubilityTable />);
    const series = screen.getByRole('list', { name: 'Activity series of metals' });
    const metals = within(series).getAllByRole('listitem');
    expect(metals).toHaveLength(19);
    expect(metals[14]).toHaveTextContent('H₂');
    expect(metals[14]).toHaveClass('border', 'font-bold');
    expect(metals[13]).not.toHaveClass('font-bold');
  });

  it('says every solubility in words, the water cell too', () => {
    render(<SolubilityTable />);
    const row = screen.getByRole('rowheader', { name: 'OH⁻' }).closest('tr')!;
    const cells = within(row).getAllByRole('cell');
    expect(cells[0]).toHaveTextContent(/^water$/);
    // The letter is for the eye only.
    expect(within(cells[1]).getByText('S')).toHaveAttribute('aria-hidden', 'true');
    expect(within(cells[1]).getByText('soluble')).toHaveClass('sr-only');
    expect(within(cells[5]).getByText('decomposes in water or does not exist')).toBeInTheDocument();
  });
});
