export function clean(s: string | null | undefined): string {
  return (s || '').replace(/\u00a0/g, ' ').trim().replace(/\s+/g, ' ');
}

export function directRows(table: HTMLTableElement): HTMLTableRowElement[] {
  const rows: HTMLTableRowElement[] = [];
  for (const child of Array.from(table.children)) {
    const tag = child.tagName.toUpperCase();
    if (tag === 'TR') {
      rows.push(child as HTMLTableRowElement);
    } else if (tag === 'TBODY' || tag === 'THEAD' || tag === 'TFOOT') {
      for (const r of Array.from(child.children)) {
        if (r.tagName.toUpperCase() === 'TR') rows.push(r as HTMLTableRowElement);
      }
    }
  }
  return rows;
}

export function directCells(row: HTMLTableRowElement): HTMLTableCellElement[] {
  return Array.from(row.children).filter((el) => {
    const tag = el.tagName.toUpperCase();
    return tag === 'TD' || tag === 'TH';
  }) as HTMLTableCellElement[];
}

export function textWithBreaks(el: Element | null | undefined): string {
  if (!el) return '';
  return clean((el.innerHTML || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '));
}
