import { clean, directCells, directRows } from './dom';
import type { CampusStatus, ProfileContact, StudentProfile } from './types';

export function parseCampusStatus(
  servDoc: Document | null,
  uspsDoc: Document | null,
  profileDoc: Document | null
): CampusStatus {
  const status: CampusStatus = {
    residenceHall: '',
    roomNumber: '',
    roommate: '',
    chapelSeat: '',
    chapelAbsences: 0,
    chapelAbsencesAsOf: '',
    chapelCredits: 0,
    poBoxNumber: '',
    poBoxCombination: [],
    wifiName: '',
    wifiPassphrase: '',
  };

  if (servDoc) {
    const rows = Array.from(servDoc.querySelectorAll<HTMLTableRowElement>('table.list tr, table tr'));
    for (const row of rows) {
      const cells = Array.from(row.cells);
      if (cells.length < 2) continue;
      const label = clean(cells[0].textContent);
      const valText = clean(cells[1].textContent);
      if (/^Student Address:/i.test(label)) {
        const parts = cells[1].innerHTML
          .split(/<br\s*\/?>/i)
          .map((p: string) => clean(p.replace(/<[^>]+>/g, '')))
          .filter(Boolean);
        status.residenceHall = parts[0] || valText;
        status.roomNumber = parts[1] || '';
      } else if (/^Roommate:/i.test(label)) {
        status.roommate = valText;
      } else if (/^Chapel Seat:/i.test(label)) {
        status.chapelSeat = valText;
      } else if (/^Absences as of/i.test(label)) {
        const dm = label.match(/as of\s+([\d/]+)/i);
        status.chapelAbsencesAsOf = dm ? dm[1] : '';
        status.chapelAbsences = Number(valText) || 0;
      } else if (/^Cumulative Chapel Credits:/i.test(label)) {
        status.chapelCredits = Number(valText) || 0;
      }
    }
  }

  if (uspsDoc) {
    const text = (uspsDoc.body?.innerHTML || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    const boxMatch = text.match(/Box\s*#\s*(\d+)/i);
    if (boxMatch) status.poBoxNumber = boxMatch[1];
    const stops = [...text.matchAll(/stop\s+at\s+(\d+)/gi)].map((m) => m[1]);
    status.poBoxCombination = stops;
  }

  if (profileDoc) {
    const cells = Array.from(profileDoc.querySelectorAll('td'));
    for (let i = 0; i < cells.length - 1; i++) {
      const label = clean(cells[i].textContent);
      if (/^In Room Wi-Fi Name:/i.test(label)) {
        status.wifiName = clean(cells[i + 1].textContent);
      } else if (/^Wi-Fi Passphrase:/i.test(label)) {
        status.wifiPassphrase = clean(cells[i + 1].textContent);
      } else if (!status.poBoxNumber && /^OBU Box:/i.test(label)) {
        status.poBoxNumber = clean(cells[i + 1].textContent);
      }
    }
  }

  return status;
}

export function parseStudentProfile(doc: Document): StudentProfile {
  const profile: StudentProfile = {
    fullName: '',
    preferredName: '',
    campusPhone: '',
    obuBox: '',
    mailingAddress: '',
    email: '',
    extraFields: [],
    contacts: [],
    residenceHall: '',
    wifiName: '',
    wifiPassphrase: '',
  };

  const tables = Array.from(doc.querySelectorAll<HTMLTableElement>('table'));

  // Pick the innermost table containing Name: and Mailing:/OBU Box: (since STUPROFILE wraps tables inside an outer layout table)
  const infoMatches = tables.filter(
    (t) =>
      /Name:/i.test(t.textContent || '') &&
      /Mailing:|OBU Box:/i.test(t.textContent || '') &&
      directRows(t).length >= 3 &&
      directRows(t).length <= 12
  );
  const infoTable = infoMatches[infoMatches.length - 1];

  if (infoTable) {
    const splitBr = (cell: Element): string[] =>
      (cell.innerHTML || '')
        .split(/<br\s*\/?>/gi)
        .map((part) => clean(part.replace(/<[^>]+>/g, '')))
        .filter(Boolean);

    for (const row of directRows(infoTable)) {
      const cellEls = directCells(row);
      for (let i = 0; i < cellEls.length - 1; i += 2) {
        const labelParts = splitBr(cellEls[i]);
        const valParts = splitBr(cellEls[i + 1]);
        const pairs: Array<[string, string]> =
          labelParts.length > 1 && labelParts.length === valParts.length
            ? labelParts.map((lp, idx) => [lp, valParts[idx]])
            : [[clean(cellEls[i].textContent), valParts.join(', ') || clean(cellEls[i + 1].textContent)]];

        for (const [rawLabel, val] of pairs) {
          const label = rawLabel.replace(/:$/, '').trim();
          if (!label || !val) continue;
          const low = label.toLowerCase();
          if (low === 'name') profile.fullName = val;
          else if (low === 'preferred' || low === 'preferred name') profile.preferredName = val;
          else if (low === 'campus phone') profile.campusPhone = val;
          else if (low === 'obu box') profile.obuBox = val;
          else if (low === 'mailing') profile.mailingAddress = val;
          else if (low === 'appl email address' || low === 'email') profile.email = val;
          else profile.extraFields.push({ label, value: val });
        }
      }
    }
  }

  // Parse Primary / Secondary contact tables (2-column tables starting with Relation:)
  const contactTables = tables.filter((t) => {
    const first = clean(directRows(t)[0]?.cells?.[0]?.textContent || '');
    return /^Relation:/i.test(first);
  });

  contactTables.forEach((tbl, idx) => {
    const fields: Array<{ label: string; value: string }> = [];
    const contact: ProfileContact = {
      role: idx === 0 ? 'Primary contact' : idx === 1 ? 'Secondary contact' : `Contact ${idx + 1}`,
      relation: '',
      name: '',
      address: '',
      phone: '',
      email: '',
      fields,
    };

    for (const row of directRows(tbl)) {
      const cells = directCells(row).map((c) => clean(c.textContent));
      if (cells.length < 2) continue;
      const label = cells[0].replace(/:$/, '').trim();
      const val = cells[1];
      if (!label || !val) continue;
      const low = label.toLowerCase();
      if (low === 'relation') contact.relation = val;
      else if (low === 'contact') contact.name = val;
      else if (low === 'address') contact.address = val;
      else if (low.includes('phone') || low.includes('cell')) {
        if (!contact.phone) contact.phone = val;
        else fields.push({ label, value: val });
      } else if (low.includes('email')) contact.email = val;
      else fields.push({ label, value: val });
    }

    if (contact.name || contact.relation || fields.length > 0) {
      profile.contacts.push(contact);
    }
  });

  // Residence hall & Wi-Fi details
  const allCells = Array.from(doc.querySelectorAll('td'));
  for (let i = 0; i < allCells.length - 1; i++) {
    const label = clean(allCells[i].textContent);
    const val = clean(allCells[i + 1].textContent);
    if (/^In Room Wi-Fi Name:/i.test(label) && val) profile.wifiName = val;
    else if (/^Wi-Fi Passphrase:/i.test(label) && val) profile.wifiPassphrase = val;
    else if (/^Student Address:/i.test(label) && val && !profile.residenceHall) profile.residenceHall = val;
  }

  return profile;
}
