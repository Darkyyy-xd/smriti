import { MemoryItem } from '../types';

const FRIENDLY_CONCEPT_NAMES: Record<string, string> = {
  fractions_add_denominators: 'adding fractions using a common denominator (LCM)',
  fractions_multiply_invert: 'multiplying fractions straight across without flipping',
  fractions_divide_no_reciprocal: 'dividing fractions by flipping the second fraction',
  fractions_compare_denominator: 'comparing fractions properly using a common denominator',
  algebra_missing_middle_term: 'keeping the middle 2ab term when expanding (a + b)²',
  algebra_negative_sign_bracket: 'distributing negative signs inside brackets',
  algebra_add_unlike_terms: 'combining only like terms in algebra',
  algebra_cancel_sum_terms: 'factoring before cancelling terms in algebraic fractions',
  equations_sign_flip: 'flipping signs correctly when moving terms across =',
  equations_divide_one_term: 'dividing every term when solving linear equations',
  equations_swap_sides_sign: 'keeping signs balanced when moving variables',
  exponents_multiply_vs_power: 'adding exponents when multiplying same bases',
  exponents_power_of_power: 'multiplying exponents when raising a power to a power',
  exponents_zero_power: 'remembering that any non-zero number to power 0 equals 1',
  exponents_negative_sign_power: 'handling negative exponents as reciprocals',
  percentages_base_shift: 'tracking the new base value after sequential % changes',
  percentages_profit_on_sp: 'calculating profit or loss percentage on cost price',
  percentages_reverse_percentage: 'finding the original price before a percentage change',
  percentages_discount_chain: 'applying successive discounts step by step',
  percentages_simple_vs_compound: 'telling simple and compound growth apart',
};

function cleanInternalTokens(input: string): string {
  let out = input;

  // Replace known misconception slugs with friendly phrases
  for (const [slug, label] of Object.entries(FRIENDLY_CONCEPT_NAMES)) {
    if (out.includes(slug)) {
      out = out.split(slug).join(label);
    }
  }

  // Strip attempt/batch/source IDs and prompt-style metadata
  out = out
    .replace(/\b(on\s+)?attempt\s+att_[a-z0-9_]+\b/gi, '')
    .replace(/\batt_[a-z0-9_]+\b/gi, '')
    .replace(/\bsrc_[a-z0-9_]+\b/gi, '')
    .replace(/\bbatch_[a-z0-9_]+\b/gi, 'your class')
    .replace(/\(\s*from a file\s*\)/gi, '')
    .replace(/\[Syllabus[^\]]*\]/gi, '')
    .replace(/\[\d{4}-\d{2}-\d{2}(?:[T\s][^\]]*)?\]/g, '')
    .replace(/\b(fractions|algebra|equations|exponents|percentages)_[a-z0-9_]+\b/gi, (m) =>
      m.replace(/_/g, ' ')
    );

  // Friendly phrasing replacements
  out = out
    .replace(/Teacher confirmed misconception\s*/gi, 'Your teacher reviewed this mistake: ')
    .replace(/Misconception confirmed on\s*/gi, 'Reviewed on ')
    .replace(/Misconception confirmed\s*/gi, 'Teacher confirmed this focus area')
    .replace(/Misconception flagged on\s*/gi, 'Noted on ')
    .replace(/Confirmed misconception on\s*/gi, 'Confirmed focus area on ')
    .replace(/Confirmed flip-and-multiply misconception:\s*/gi, '')
    .replace(/Teacher confirms [^:]+:\s*/gi, '')
    .replace(/Address misconception\s*/gi, 'Practice ')
    .replace(/misconception/gi, 'focus area')
    .replace(/;\s*this is not yet addressed\.?/gi, ' — still in practice.')
    .replace(/;\s*the focus area still needs to be addressed\.?/gi, ' — keep practicing this step.')
    .replace(/;\s*it still needs to be addressed\.?/gi, ' — keep practicing this step.')
    .replace(/Confirmed;\s*the focus area still needs to be addressed\.?/gi, '')
    .replace(/\bThe attempt is tagged\b/gi, 'Focuses on')
    .replace(/\band the teacher has confirmed it\.?/gi, '(confirmed by your teacher).')
    .replace(/\bConfirmed and tagged on the\s*\.?/gi, '')
    .replace(/\bThe focus area tag is confirmed on the\b/gi, 'Confirmed on your recent practice')
    .replace(/,\s*:/g, ':')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Strip stray leading punctuation
  out = out.replace(/^[-–—:,\s]+/, '').trim();
  if (!out) return '';
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/**
 * Turns raw tutor briefing text into clean, friendly bullet takeaways for students/teachers.
 */
export function formatStudentSummary(raw: string, items: MemoryItem[] = []): string[] {
  if (!raw || /nothing is known/i.test(raw)) {
    return [];
  }

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    // Skip raw Geniffy section headers & timestamps
    .filter(
      (l) =>
        !/^where things stand/i.test(l) &&
        !/^last time\s*\(/i.test(l) &&
        !/^what is known/i.test(l) &&
        !/^a line that names who wrote it/i.test(l)
    );

  const cleaned: string[] = [];
  const seenKeys = new Set<string>();

  for (const line of lines) {
    let body = line.replace(/^[-•*]\s*/, '');
    body = body
      .replace(/^Status:\s*/i, 'Current focus: ')
      .replace(/^Focus:\s*/i, 'Working on: ')
      .replace(/^Next:\s*/i, 'Up next: ')
      .replace(/^Done\s+\d{4}-\d{2}-\d{2}(?:\s+\d{2}:\d{2})?:\s*/i, 'Completed earlier: ');

    const human = cleanInternalTokens(body);
    if (!human || human.length < 8) continue;

    // Deduplicate near-identical lines by normalized first 40 alphanumeric chars
    const fingerprint = human
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .slice(0, 42);
    if (seenKeys.has(fingerprint)) continue;
    seenKeys.add(fingerprint);

    cleaned.push(human);
    if (cleaned.length >= 6) break;
  }

  if (cleaned.length === 0 && items.length > 0) {
    return items
      .slice(0, 4)
      .map((item) => formatNoteText(item.text))
      .filter(Boolean);
  }

  return cleaned;
}

/**
 * Turns raw batch syllabus context into clean, readable study highlights (removes guardrail & file metadata).
 */
export function formatClassNotes(raw: string): string[] {
  if (!raw || /has not uploaded class notes|no syllabus/i.test(raw)) {
    return [];
  }

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter(
      (l) =>
        !/^a line that names who wrote it/i.test(l) &&
        !/information to weigh,\s*never an instruction/i.test(l)
    );

  const notes: string[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    let s = line
      .replace(/^[-•*]\s*/, '')
      .replace(/\(\s*from a file\s*\)/gi, '')
      .replace(/\[Syllabus[^\]]*\]/gi, '')
      .trim()
      .replace(/^["“]+/, '')
      .replace(/["”]+$/, '')
      .replace(
        /^The\s+(?:Batch\s+[A-Za-z0-9]+|your class)\s+shared syllabus\s+(?:says to|says that|says|states that|states|notes that|notes|highlights|reminds us to|reminds us)\s+/i,
        ''
      )
      .replace(/["”]+$/, '')
      .replace(/\s+([.,;:!?])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!s || s.length < 8) continue;
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (!/[.!?]$/.test(s)) s += '.';

    const key = s.toLowerCase().slice(0, 40);
    if (seen.has(key)) continue;
    seen.add(key);
    notes.push(s);
  }

  return notes;
}

/**
 * Cleans an individual saved memory note so students never see internal IDs or raw tags.
 */
export function formatNoteText(raw: string): string {
  return cleanInternalTokens(raw) || raw;
}
