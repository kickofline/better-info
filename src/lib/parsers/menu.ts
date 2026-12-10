import type { MenuGroup, MenuLink } from './types';

export interface ParsedMenu {
  studentName: string;
  groups: MenuGroup[];
  allLinks: MenuLink[];
}

export function parsePortalMenu(doc: Document): ParsedMenu {
  const studentEl = doc.querySelector('.StudentIDForm');
  const studentName = (studentEl?.textContent || '').trim() || 'OBU Student';

  const groups: MenuGroup[] = [];
  const allLinks: MenuLink[] = [];
  let currentGroup: MenuGroup | null = null;

  const listItems = Array.from(doc.querySelectorAll('#menu ul > li, nav#menu li'));
  for (const li of listItems) {
    if (li.classList.contains('mm-noresultsmsg')) continue;
    const anchor =
      (Array.from(li.children).find((c) => c.tagName.toUpperCase() === 'A') as HTMLAnchorElement | undefined) ||
      li.querySelector<HTMLAnchorElement>('a[target="I-WORK"]');
    const isGroupHeader =
      !anchor ||
      !anchor.getAttribute('href') ||
      li.classList.contains('mm-divider') ||
      li.classList.contains('Label');

    if (isGroupHeader) {
      const name = (li.textContent || '').trim().replace(/\s+/g, ' ');
      if (!name || name === 'No results found.' || name === 'Menu') continue;
      // Avoid duplicating if mmenu wrapped nested spans
      if (groups.some((g) => g.name === name)) {
        currentGroup = groups.find((g) => g.name === name) || null;
      } else {
        currentGroup = { name, items: [] };
        groups.push(currentGroup);
      }
      continue;
    }

    const href = anchor.getAttribute('href') || '';
    if (!href || href.startsWith('#')) continue;
    const text = (anchor.textContent || '').trim().replace(/\s+/g, ' ');
    if (!text) continue;

    let prog = '';
    try {
      const u = new URL(href, 'https://info.obu.edu');
      prog = u.searchParams.get('P3PROG') || u.pathname.split('/').pop() || '';
    } catch {
      prog = href;
    }

    const groupName = currentGroup?.name || 'General';
    if (!currentGroup) {
      currentGroup = { name: groupName, items: [] };
      groups.push(currentGroup);
    }

    // Deduplicate identical href+text
    if (allLinks.some((l) => l.href === href && l.text === text)) continue;

    const item: MenuLink = { text, href, group: groupName, prog };
    currentGroup.items.push(item);
    allLinks.push(item);
  }

  return { studentName, groups, allLinks };
}
