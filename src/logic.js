// Pure, testable logic extracted from index.html.
// No DOM, no network — safe to import from Node for unit tests.

export function memberName(membersMap, id) {
  return membersMap.get(id)?.name ?? id;
}

// Map a raw DB row (snake_case) to the note shape the UI uses (camelCase).
export function mapNoteRow(r) {
  return {
    id: r.id,
    title: r.title,
    content: r.content,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function mapNoteRows(rows) {
  return (rows ?? []).map(mapNoteRow);
}

// Fields the in-app search matches against (see hub-sdk searchMatch). Title and
// content both count, so a note is findable by anything written in its body,
// not just its title.
export function searchableFields(note) {
  return [note.title, note.content];
}

/**
 * A reader for a table that may outgrow one answer. The hub refuses a read of
 * more than 5,000 rows or 2 MB (HTTP 413), and a refused read shows nothing at
 * all. `whole()` asks for everything at once, as the page always has; once that
 * is refused, `page(afterId, limit)` is asked for the rows in id order, a page
 * at a time, and from then on. A page that is itself too large is asked for
 * again at half the size. Paged rows come back in id order: sort them.
 */
export function makeRowReader(whole, page, size = 1000) {
  let fits = true;
  return async () => {
    if (fits) {
      try { return await whole(); } catch (err) {
        if (err?.status !== 413) throw err;
        fits = false;
      }
    }
    const rows = [];
    for (let after = ""; ;) {
      let got;
      try { got = await page(after, size); } catch (err) {
        if (err?.status !== 413 || size <= 1) throw err;
        size = Math.floor(size / 2);
        continue;
      }
      rows.push(...got);
      if (got.length < size) return rows;
      after = got[got.length - 1].id;
    }
  };
}
