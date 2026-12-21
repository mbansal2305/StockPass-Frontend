export function scrollCurrentMonthRows(
  container: HTMLElement | null,
  selector: string,
  initializedRows: WeakSet<HTMLElement>
): void {
  container?.querySelectorAll<HTMLElement>(selector).forEach(row => {
    if (initializedRows.has(row) || row.clientWidth === 0) return;
    const month = row.querySelector<HTMLElement>('[data-current-month]');
    if (!month) return;
    row.scrollLeft += month.getBoundingClientRect().left - row.getBoundingClientRect().left
      - (row.clientWidth - month.offsetWidth) / 2;
    initializedRows.add(row);
  });
}
