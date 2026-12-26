import type { ProblemDef, ProblemOption } from './types.js';

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function fmtFrac(num: number, den: number): string {
  if (den === 0) return '0';
  const sign = (num < 0) !== (den < 0) ? '-' : '';
  const an = Math.abs(num);
  const ad = Math.abs(den);
  const g = gcd(an, ad);
  const rn = an / g;
  const rd = ad / g;
  if (rd === 1) return `${sign}${rn}`;
  return `${sign}${rn}/${rd}`;
}

function makeUniqueOptions(
  correct: string,
  distractors: Array<{ value: string; misconceptionId: string }>,
  fallbackPool: string[]
): ProblemOption[] {
  const seen = new Set<string>([correct]);
  const opts: ProblemOption[] = [{ value: correct, label: { en: correct, bn: correct } }];

  for (const d of distractors) {
    if (opts.length >= 4) break;
    if (d.value && !seen.has(d.value)) {
      seen.add(d.value);
      opts.push({
        value: d.value,
        label: { en: d.value, bn: d.value },
        triggersMisconception: d.misconceptionId,
      });
    }
  }

  for (const f of fallbackPool) {
    if (opts.length >= 4) break;
    if (!seen.has(f)) {
      seen.add(f);
      opts.push({
        value: f,
        label: { en: f, bn: f },
        triggersMisconception: distractors[0]?.misconceptionId,
      });
    }
  }

  // Deterministic rotation so the correct answer is not always option A
  const shift = correct.length % opts.length;
  return [...opts.slice(shift), ...opts.slice(0, shift)];
}

export const ITEMS_PER_TOPIC = 320;

function generateFractions(count: number): ProblemDef[] {
  const items: ProblemDef[] = [];
  const used = new Set<string>();
  const dens = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12];
  let idx = 0;

  // Mix across all 4 fractions misconceptions
  while (items.length < count && idx < 10000) {
    const mode = items.length % 4;
    const b = dens[(idx * 3 + 1) % dens.length];
    const d = dens[(idx * 5 + 2) % dens.length];
    const a = (idx % Math.max(1, b - 1)) + 1;
    const c = ((idx * 2) % Math.max(1, d - 1)) + 1;
    idx++;
    if (b === d) continue;

    if (mode === 0) {
      // fractions_add_denominators
      const expr = `${a}/${b} + ${c}/${d}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = fmtFrac(a * d + c * b, b * d);
      const wrongAddDen = fmtFrac(a + c, b + d);
      const wrongMul = fmtFrac(a * c, b * d);
      const wrongSub = fmtFrac(Math.abs(a * d - c * b), b * d);
      items.push({
        id: `frac_${items.length + 1}`,
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_add_denominators',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Evaluate the sum of the two fractions:', bn: 'দুটি ভগ্নাংশের যোগফল নির্ণয় করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: wrongAddDen, misconceptionId: 'fractions_add_denominators' },
            { value: wrongMul, misconceptionId: 'fractions_multiply_invert' },
            { value: wrongSub, misconceptionId: 'fractions_subtract_numerators_only' },
          ],
          [`${a + c}/${b * d}`, `${a * d}/${b + d}`, `1/${b + d}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: {
          en: 'Find the LCM of denominators before adding numerators.',
          bn: 'লব যোগ করার আগে হরগুলোর ল.সা.গু. বের করো।',
        },
        workedSolution: {
          en: `Common denominator = ${b * d / gcd(b, d)}. ${a}/${b} + ${c}/${d} = ${correct}.`,
          bn: `সাধারণ হর = ${b * d / gcd(b, d)}। ${a}/${b} + ${c}/${d} = ${correct}।`,
        },
        wrongHint: {
          en: 'Do not add denominators directly! Find the LCM first.',
          bn: 'হর সরাসরি যোগ কোরো না! আগে ল.সা.গু. বের করো।',
        },
        defaultWrongReasoning: {
          en: 'I added numerators and denominators directly.',
          bn: 'আমি লব ও হর সরাসরি যোগ করেছি।',
        },
        defaultRightReasoning: {
          en: `I converted both fractions using LCM ${b * d / gcd(b, d)} to a common denominator and added numerators.`,
          bn: `আমি ল.সা.গু. ${b * d / gcd(b, d)} নিয়ে সাধারণ হরে রূপান্তর করে লব যোগ করেছি।`,
        },
      });
    } else if (mode === 1) {
      // fractions_subtract_numerators_only
      const val1 = a / b;
      const val2 = c / d;
      const [n1, d1, n2, d2] = val1 >= val2 ? [a, b, c, d] : [c, d, a, b];
      if (n1 * d2 === n2 * d1) continue;
      const expr = `${n1}/${d1} - ${n2}/${d2}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = fmtFrac(n1 * d2 - n2 * d1, d1 * d2);
      const wrongSubDen = d1 !== d2 ? fmtFrac(n1 - n2, Math.abs(d1 - d2)) : fmtFrac(n1 - n2, d1);
      const wrongAdd = fmtFrac(n1 * d2 + n2 * d1, d1 * d2);
      const wrongAddDen = fmtFrac(Math.abs(n1 - n2), d1 + d2);
      items.push({
        id: `frac_${items.length + 1}`,
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_subtract_numerators_only',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Evaluate the difference:', bn: 'বিয়োগফল নির্ণয় করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: wrongSubDen, misconceptionId: 'fractions_subtract_numerators_only' },
            { value: wrongAdd, misconceptionId: 'fractions_add_denominators' },
            { value: wrongAddDen, misconceptionId: 'fractions_add_denominators' },
          ],
          [`${n1 + 1}/${d1 * d2}`, `1/${d1 + d2}`, `${Math.max(1, n1 - n2)}/${d1 * d2}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Convert to common denominator (LCM) before subtracting.', bn: 'বিয়োগের আগে সাধারণ হরে (ল.সা.গু.) রূপান্তর করো।' },
        workedSolution: { en: `Using LCM ${d1 * d2 / gcd(d1, d2)}, ${expr} = ${correct}.`, bn: `ল.সা.গু. ${d1 * d2 / gcd(d1, d2)} ব্যবহার করে ${expr} = ${correct}।` },
        wrongHint: { en: 'Never subtract denominators directly — use LCM.', bn: 'হর সরাসরি বিয়োগ কোরো না — ল.সা.গু. ব্যবহার করো।' },
        defaultWrongReasoning: { en: 'I subtracted denominators directly.', bn: 'আমি হর সরাসরি বিয়োগ করেছি।' },
        defaultRightReasoning: { en: `I found the LCM ${d1 * d2 / gcd(d1, d2)}, made equivalent fractions, and subtracted numerators.`, bn: `ল.সা.গু. ${d1 * d2 / gcd(d1, d2)} নিয়ে সমতুল ভগ্নাংশ করে লব বিয়োগ করেছি।` },
      });
    } else if (mode === 2) {
      // fractions_multiply_invert
      const expr = `(${a}/${b}) × (${c}/${d})`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = fmtFrac(a * c, b * d);
      const wrongInvert = fmtFrac(a * d, b * c);
      const wrongAddDen = fmtFrac(a + c, b + d);
      const wrongFlipFirst = fmtFrac(b * c, a * d);
      items.push({
        id: `frac_${items.length + 1}`,
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_multiply_invert',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Multiply the two fractions:', bn: 'ভগ্নাংশ দুটি গুণ করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: wrongInvert, misconceptionId: 'fractions_multiply_invert' },
            { value: wrongAddDen, misconceptionId: 'fractions_add_denominators' },
            { value: wrongFlipFirst, misconceptionId: 'fractions_multiply_invert' },
          ],
          [`${a * c}/${b + d}`, `${a + c}/${b * d}`, `1/${b * d}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Multiply straight across (only flip for division).', bn: 'লব×লব ও হর×হর করো (শুধু ভাগে উল্টাতে হয়)।' },
        workedSolution: { en: `Multiply numerators and denominators straight across: (${a}×${c})/(${b}×${d}) = ${correct}.`, bn: `সরাসরি গুণ করো: (${a}×${c})/(${b}×${d}) = ${correct}।` },
        wrongHint: { en: 'Only flip the second fraction when dividing, not multiplying.', bn: 'দ্বিতীয় ভগ্নাংশ শুধু ভাগে উল্টাতে হয়, গুণে নয়।' },
        defaultWrongReasoning: { en: 'I flipped the second fraction and multiplied.', bn: 'আমি দ্বিতীয় ভগ্নাংশটি উল্টে গুণ করেছি।' },
        defaultRightReasoning: { en: 'For multiplication we multiply straight across: numerator times numerator over denominator times denominator.', bn: 'গুণে সরাসরি লব গুণ লব এবং হর গুণ হর করতে হয়।' },
      });
    } else {
      // fractions_cancel_terms_not_factors
      const k = (idx % 17) + 2;
      const m = ((idx * 3 + Math.floor(idx / 17)) % 19) + 1;
      const expr = `(${m}x + ${k}) / ${k}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${m}x/${k} + 1`;
      items.push({
        id: `frac_${items.length + 1}`,
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_cancel_terms_not_factors',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Simplify the expression correctly:', bn: 'রাশিটি সঠিকভাবে সরল করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${m}x`, misconceptionId: 'fractions_cancel_terms_not_factors' },
            { value: `${m}x + 1`, misconceptionId: 'fractions_cancel_terms_not_factors' },
            { value: `${m}x/${k}`, misconceptionId: 'fractions_cancel_terms_not_factors' },
          ],
          [`x + ${k}`, `${m} + 1`, `x/${k} + ${k}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Split over the common denominator; do not cancel added terms.', bn: 'যোগের পদ সরাসরি কাটা যায় না; প্রতিটি পদকে আলাদা করে ভাগ করো।' },
        workedSolution: { en: `(${m}x + ${k})/${k} = ${m}x/${k} + ${k}/${k} = ${correct}.`, bn: `(${m}x + ${k})/${k} = ${m}x/${k} + ${k}/${k} = ${correct}।` },
        wrongHint: { en: 'You cannot cancel common terms across addition — only common factors!', bn: 'যোগের মধ্যে পদ কাটা যায় না — কেবল সাধারণ উৎপাদক কাটা যায়!' },
        defaultWrongReasoning: { en: `I cancelled ${k} from top and bottom.`, bn: `আমি ওপর-নিচ থেকে ${k} কেটে দিয়েছি।` },
        defaultRightReasoning: { en: `Cannot cancel across addition, so I split both terms by ${k} to get ${correct}.`, bn: `যোগের পদ কাটা যায় না, তাই দুটি পদকেই ${k} দিয়ে ভাগ করে ${correct} পেয়েছি।` },
      });
    }
  }
  return items;
}

function generateAlgebra(count: number): ProblemDef[] {
  const items: ProblemDef[] = [];
  const used = new Set<string>();
  let idx = 0;

  while (items.length < count && idx < 20000) {
    const mode = items.length % 4;
    const a = (idx % 6) + 1;
    const b = ((idx * 3 + Math.floor(idx / 6)) % 18) + 1;
    idx++;

    if (mode === 0) {
      // algebra_binomial_square
      const aPart = a === 1 ? 'x' : `${a}x`;
      const expr = `(${aPart} + ${b})²`;
      if (used.has(expr)) continue;
      used.add(expr);
      const a2 = a === 1 ? 'x²' : `${a * a}x²`;
      const correct = `${a2} + ${2 * a * b}x + ${b * b}`;
      items.push({
        id: `alg_${items.length + 1}`,
        topic: 'algebra',
        topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
        misconceptionId: 'algebra_binomial_square',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Expand the binomial square:', bn: 'বর্গের সূত্র ব্যবহার করে বিস্তৃত করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${a2} + ${b * b}`, misconceptionId: 'algebra_binomial_square' },
            { value: `${a2} + ${a * b}x + ${b * b}`, misconceptionId: 'algebra_binomial_square' },
            { value: `${a2} - ${2 * a * b}x + ${b * b}`, misconceptionId: 'algebra_binomial_minus_sign' },
          ],
          [`${a2} + ${2 * b}x + ${b * b}`, `${a2} + ${2 * a * b} + ${b * b}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Remember the middle term 2ab in (a+b)².', bn: '(a+b)²-এ মাঝের 2ab পদটি ভুলো না।' },
        workedSolution: { en: `(${aPart})² + 2(${aPart})(${b}) + ${b}² = ${correct}.`, bn: `(${aPart})² + 2(${aPart})(${b}) + ${b}² = ${correct}।` },
        wrongHint: { en: 'Do not drop the 2ab cross term when expanding a binomial square!', bn: 'মাঝের 2ab পদটি বাদ দিও না!' },
        defaultWrongReasoning: { en: 'I squared each term individually.', bn: 'আমি প্রতিটি পদকে আলাদাভাবে বর্গ করেছি।' },
        defaultRightReasoning: { en: `Using (a+b)² = a² + 2ab + b², the middle term 2ab gives ${2 * a * b}x.`, bn: `(a+b)² = a² + 2ab + b² সূত্র অনুযায়ী মাঝের 2ab পদটি ${2 * a * b}x।` },
      });
    } else if (mode === 1) {
      // algebra_binomial_minus_sign
      const aPart = a === 1 ? 'x' : `${a}x`;
      const expr = `(${aPart} - ${b})²`;
      if (used.has(expr)) continue;
      used.add(expr);
      const a2 = a === 1 ? 'x²' : `${a * a}x²`;
      const correct = `${a2} - ${2 * a * b}x + ${b * b}`;
      items.push({
        id: `alg_${items.length + 1}`,
        topic: 'algebra',
        topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
        misconceptionId: 'algebra_binomial_minus_sign',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Expand the binomial square:', bn: 'বর্গের সূত্র ব্যবহার করে বিস্তৃত করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${a2} - ${2 * a * b}x - ${b * b}`, misconceptionId: 'algebra_binomial_minus_sign' },
            { value: `${a2} - ${b * b}`, misconceptionId: 'algebra_binomial_square' },
            { value: `${a2} + ${2 * a * b}x + ${b * b}`, misconceptionId: 'algebra_binomial_minus_sign' },
          ],
          [`${a2} - ${a * b}x + ${b * b}`, `${a2} + ${b * b}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Check the sign of the middle term (-2ab) and last term (+b²).', bn: 'মাঝের (-2ab) ও শেষ (+b²) পদের চিহ্ন যাচাই করো।' },
        workedSolution: { en: `(${aPart})² - 2(${aPart})(${b}) + (-${b})² = ${correct}.`, bn: `(${aPart})² - 2(${aPart})(${b}) + (-${b})² = ${correct}।` },
        wrongHint: { en: 'Remember (-b)² is POSITIVE (+b²) and the middle term is -2ab.', bn: 'মনে রাখো (-b)² ধনাত্মক (+b²) এবং মাঝের পদ -2ab।' },
        defaultWrongReasoning: { en: 'I kept a minus sign on the squared last term.', bn: 'আমি শেষ পদের বর্গে মাইনাস চিহ্ন রেখেছি।' },
        defaultRightReasoning: { en: `Middle term is -2ab = -${2 * a * b}x and (-${b})² = +${b * b} (positive).`, bn: `মাঝের পদ -2ab = -${2 * a * b}x এবং (-${b})² = +${b * b} (ধনাত্মক)।` },
      });
    } else if (mode === 2) {
      // algebra_negative_bracket_distribute
      const expr = `${a + 1}x - (${a}x - ${b})`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `x + ${b}`;
      items.push({
        id: `alg_${items.length + 1}`,
        topic: 'algebra',
        topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
        misconceptionId: 'algebra_negative_bracket_distribute',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Simplify by removing the parentheses:', bn: 'বন্ধনী তুলে সরল করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `x - ${b}`, misconceptionId: 'algebra_negative_bracket_distribute' },
            { value: `${2 * a + 1}x - ${b}`, misconceptionId: 'algebra_negative_bracket_distribute' },
            { value: `${b + 1}x`, misconceptionId: 'algebra_combine_unlike_terms' },
          ],
          [`x + ${b + 1}`, `${2 * a + 1}x + ${b}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Distribute the negative sign to EVERY term inside the bracket.', bn: 'মাইনাস চিহ্ন বন্ধনীর ভেতরের প্রতিটি পদে গুণ করো।' },
        workedSolution: { en: `${a + 1}x - ${a}x + ${b} = ${correct}.`, bn: `${a + 1}x - ${a}x + ${b} = ${correct}।` },
        wrongHint: { en: 'Multiplying minus by minus gives plus!', bn: 'মাইনাস × মাইনাস = প্লাস!' },
        defaultWrongReasoning: { en: 'I applied the minus sign only to the first term inside the bracket.', bn: 'আমি শুধু বন্ধনীর প্রথম পদে মাইনাস চিহ্ন দিয়েছি।' },
        defaultRightReasoning: { en: `Distributed -1 to every term: -(${a}x - ${b}) = -${a}x + ${b}, giving ${correct}.`, bn: `প্রতিটি পদে -1 গুণ করেছি: -(${a}x - ${b}) = -${a}x + ${b}, উত্তর ${correct}।` },
      });
    } else {
      // algebra_combine_unlike_terms
      const c1 = (idx % 12) + 2;
      const c2 = ((idx * 2 + Math.floor(idx / 12)) % 11) + 1;
      const k = ((idx * 3 + Math.floor(idx / 7)) % 15) + 2;
      const expr = `${c1}x + ${k} + ${c2}x`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${c1 + c2}x + ${k}`;
      items.push({
        id: `alg_${items.length + 1}`,
        topic: 'algebra',
        topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
        misconceptionId: 'algebra_combine_unlike_terms',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Combine like terms to simplify:', bn: 'সদৃশ পদগুলো যোগ করে সরল করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${c1 + c2 + k}x`, misconceptionId: 'algebra_combine_unlike_terms' },
            { value: `${c1 + k}x + ${c2}`, misconceptionId: 'algebra_combine_unlike_terms' },
            { value: `${c1 + c2}x² + ${k}`, misconceptionId: 'exponents_multiply_powers' },
          ],
          [`${c1 + c2}x + ${k + 1}`, `${c1 * c2}x + ${k}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Only combine like terms (same variable and power).', bn: 'শুধু সদৃশ পদ (একই চলক ও ঘাত) যোগ করা যায়।' },
        workedSolution: { en: `(${c1}x + ${c2}x) + ${k} = ${correct}.`, bn: `(${c1}x + ${c2}x) + ${k} = ${correct}।` },
        wrongHint: { en: 'Constants and x-terms are unlike terms — do not add them together.', bn: 'ধ্রুবক ও x-যুক্ত পদ অসদৃশ — এগুলো একসাথে যোগ করা যায় না।' },
        defaultWrongReasoning: { en: 'I added all the numbers together onto x.', bn: 'আমি সব সংখ্যা একসাথে যোগ করে x বসিয়েছি।' },
        defaultRightReasoning: { en: `Combined only like terms ${c1}x and ${c2}x, leaving constant ${k} separate.`, bn: `শুধু সদৃশ পদ ${c1}x ও ${c2}x যোগ করেছি, ধ্রুবক ${k} আলাদা রেখেছি।` },
      });
    }
  }
  return items;
}

function generateEquations(count: number): ProblemDef[] {
  const items: ProblemDef[] = [];
  const used = new Set<string>();
  let idx = 0;

  while (items.length < count && idx < 20000) {
    const mode = items.length % 4;
    const a = (idx % 9) + 2;
    const x = ((idx * 3 + Math.floor(idx / 9)) % 15) + 2;
    const b = ((idx * 5 + Math.floor(idx / 13)) % 19) + 1;
    idx++;

    if (mode === 0) {
      // linear_transpose_sign
      const rhs = a * x + b;
      const expr = `${a}x + ${b} = ${rhs}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `x = ${x}`;
      const wrongTranspose = fmtFrac(rhs + b, a);
      items.push({
        id: `eq_${items.length + 1}`,
        topic: 'equations',
        topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
        misconceptionId: 'linear_transpose_sign',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Solve for x:', bn: 'x-এর মান নির্ণয় করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `x = ${wrongTranspose}`, misconceptionId: 'linear_transpose_sign' },
            { value: `x = ${rhs - b - a}`, misconceptionId: 'linear_divide_wrong_side' },
            { value: `x = -${x}`, misconceptionId: 'linear_order_of_isolation' },
          ],
          [`x = ${x + 1}`, `x = ${x + 2}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Subtract the constant from both sides before dividing.', bn: 'ভাগের আগে উভয় পক্ষ থেকে ধ্রুবকটি বিয়োগ করো।' },
        workedSolution: { en: `${a}x = ${rhs} - ${b} = ${a * x} → x = ${x}.`, bn: `${a}x = ${rhs} - ${b} = ${a * x} → x = ${x}।` },
        wrongHint: { en: 'Moving +b across "=" becomes -b (flip the sign)!', bn: '+b সমান চিহ্নের ওপাশে গেলে -b হয় (চিহ্ন বদলায়)!' },
        defaultWrongReasoning: { en: `I moved +${b} to the right side and kept it positive.`, bn: `আমি +${b} ডানদিকে নিয়ে একই চিহ্ন রেখে যোগ করেছি।` },
        defaultRightReasoning: { en: `Subtracted ${b} from both sides to get ${a}x = ${a * x}, then divided by ${a}.`, bn: `উভয় পক্ষ থেকে ${b} বিয়োগ করে ${a}x = ${a * x} পেলাম, তারপর ${a} দিয়ে ভাগ করলাম।` },
      });
    } else if (mode === 1) {
      // linear_divide_wrong_side
      const rhs = a * x;
      const expr = `${a}x = ${rhs}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `x = ${x}`;
      items.push({
        id: `eq_${items.length + 1}`,
        topic: 'equations',
        topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
        misconceptionId: 'linear_divide_wrong_side',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Solve for x:', bn: 'x-এর মান নির্ণয় করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `x = ${rhs - a}`, misconceptionId: 'linear_divide_wrong_side' },
            { value: `x = ${rhs + a}`, misconceptionId: 'linear_transpose_sign' },
            { value: `x = -${x}`, misconceptionId: 'linear_order_of_isolation' },
          ],
          [`x = ${x + 1}`, `x = ${x + 3}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Undo multiplication by dividing both sides.', bn: 'গুণ সরাতে উভয় পক্ষকে ভাগ করো।' },
        workedSolution: { en: `Divide both sides by ${a}: x = ${rhs}/${a} = ${x}.`, bn: `উভয় পক্ষকে ${a} দিয়ে ভাগ করো: x = ${rhs}/${a} = ${x}।` },
        wrongHint: { en: `${a}x means ${a} × x, so divide by ${a} rather than subtracting!`, bn: `${a}x মানে ${a} × x, তাই বিয়োগ নয় ${a} দিয়ে ভাগ করো!` },
        defaultWrongReasoning: { en: `I subtracted ${a} from ${rhs}.`, bn: `আমি ${rhs} থেকে ${a} বিয়োগ করেছি।` },
        defaultRightReasoning: { en: `Since ${a} multiplies x, I divided both sides by ${a} to get x = ${x}.`, bn: `${a} এর সাথে x গুণ আছে, তাই উভয় পক্ষকে ${a} দিয়ে ভাগ করে x = ${x} পেলাম।` },
      });
    } else if (mode === 2) {
      // linear_partial_division
      const k = (idx % 6) + 2;
      const c = ((idx * 2 + Math.floor(idx / 6)) % 12) + 1;
      const rhs = k * (x + c);
      const expr = `${k}x + ${k * c} = ${rhs}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `x = ${x}`;
      const wrongPartial = rhs / k - k * c;
      items.push({
        id: `eq_${items.length + 1}`,
        topic: 'equations',
        topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
        misconceptionId: 'linear_partial_division',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Solve for x by dividing every term cleanly:', bn: 'প্রতিটি পদকে সঠিকভাবে ভাগ করে x-এর মান বের করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `x = ${wrongPartial}`, misconceptionId: 'linear_partial_division' },
            { value: `x = ${x + 2 * c}`, misconceptionId: 'linear_transpose_sign' },
            { value: `x = ${rhs - k * c - k}`, misconceptionId: 'linear_divide_wrong_side' },
          ],
          [`x = ${x + 1}`, `x = ${x + c}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Divide EVERY term on both sides by the common factor.', bn: 'ভাগ করলে উভয় পক্ষের প্রতিটি পদকেই ভাগ করতে হবে।' },
        workedSolution: { en: `Divide every term by ${k}: x + ${c} = ${x + c} → x = ${x}.`, bn: `প্রতিটি পদকে ${k} দিয়ে ভাগ করো: x + ${c} = ${x + c} → x = ${x}।` },
        wrongHint: { en: 'Do not forget to divide the constant term too!', bn: 'ধ্রুবক পদটিকেও ভাগ করতে ভুলো না!' },
        defaultWrongReasoning: { en: `I only divided ${k}x and ${rhs} by ${k}.`, bn: `আমি শুধু ${k}x ও ${rhs}-কে ${k} দিয়ে ভাগ করেছি।` },
        defaultRightReasoning: { en: `I divided every term by ${k}: x + ${c} = ${x + c}, then subtracted ${c}.`, bn: `প্রতিটি পদকে ${k} দিয়ে ভাগ করে x + ${c} = ${x + c} পেলাম, পরে ${c} বিয়োগ করলাম।` },
      });
    } else {
      // linear_order_of_isolation (negative coefficient)
      const rhs = a * x;
      const expr = `-${a}x = ${rhs}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `x = -${x}`;
      items.push({
        id: `eq_${items.length + 1}`,
        topic: 'equations',
        topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
        misconceptionId: 'linear_order_of_isolation',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Solve for x (watch the negative sign):', bn: 'x-এর মান নির্ণয় করো (মাইনাস চিহ্ন খেয়াল রাখো):' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `x = ${x}`, misconceptionId: 'linear_order_of_isolation' },
            { value: `x = ${rhs + a}`, misconceptionId: 'linear_transpose_sign' },
            { value: `x = -${rhs - a}`, misconceptionId: 'linear_divide_wrong_side' },
          ],
          [`x = -${x + 1}`, `x = ${x + 1}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Divide both sides by the full negative coefficient.', bn: 'সম্পূর্ণ ঋণাত্মক সহগ দিয়ে উভয় পক্ষকে ভাগ করো।' },
        workedSolution: { en: `Divide both sides by -${a}: x = ${rhs} / (-${a}) = -${x}.`, bn: `উভয় পক্ষকে -${a} দিয়ে ভাগ করো: x = -${x}।` },
        wrongHint: { en: 'Positive divided by negative is NEGATIVE!', bn: 'ধনাত্মক ÷ ঋণাত্মক = ঋণাত্মক!' },
        defaultWrongReasoning: { en: 'I dropped the minus sign when dividing.', bn: 'ভাগ করার সময় আমি মাইনাস চিহ্ন বাদ দিয়েছি।' },
        defaultRightReasoning: { en: `Divided both sides by negative coefficient -${a} to get x = -${x}.`, bn: `উভয় পক্ষকে ঋণাত্মক সহগ -${a} দিয়ে ভাগ করে x = -${x} পেয়েছি।` },
      });
    }
  }
  return items;
}

function generateExponents(count: number): ProblemDef[] {
  const items: ProblemDef[] = [];
  const used = new Set<string>();
  const bases = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  let idx = 0;

  while (items.length < count && idx < 10000) {
    const mode = items.length % 4;
    const base = bases[idx % bases.length];
    const m = ((idx * 2) % 9) + 2;
    const n = ((idx * 3) % 8) + 2;
    idx++;

    if (mode === 0) {
      // exponents_multiply_powers
      const expr = `${base}^${m} × ${base}^${n}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${base}^${m + n}`;
      items.push({
        id: `exp_${items.length + 1}`,
        topic: 'exponents',
        topicLabel: { en: 'Exponents', bn: 'সূচক' },
        misconceptionId: 'exponents_multiply_powers',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Simplify using laws of exponents:', bn: 'সূচকের নিয়ম ব্যবহার করে সরল করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${base}^${m * n}`, misconceptionId: 'exponents_multiply_powers' },
            { value: `${base * base}^${m + n}`, misconceptionId: 'exponents_multiply_bases' },
            { value: `${base * base}^${m * n}`, misconceptionId: 'exponents_multiply_bases' },
          ],
          [`${base}^${m + n + 1}`, `${base}^${Math.abs(m - n)}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'When multiplying equal bases, add the exponents.', bn: 'একই নিধান গুণ হলে সূচক যোগ করতে হয়।' },
        workedSolution: { en: `${base}^(${m}+${n}) = ${correct}.`, bn: `${base}^(${m}+${n}) = ${correct}।` },
        wrongHint: { en: 'Same base multiplied → ADD exponents, do not multiply them!', bn: 'একই নিধান গুণ হলে সূচক যোগ হয়, গুণ নয়!' },
        defaultWrongReasoning: { en: 'I multiplied the exponents together.', bn: 'আমি সূচক দুটি গুণ করেছি।' },
        defaultRightReasoning: { en: `Same base ${base}, so I add exponents: ${m} + ${n} = ${m + n}.`, bn: `একই নিধান ${base}, তাই সূচক যোগ করি: ${m} + ${n} = ${m + n}।` },
      });
    } else if (mode === 1) {
      // exponents_multiply_bases
      const expr = `${base}^${m} · ${base}^${n}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${base}^${m + n}`;
      items.push({
        id: `exp_${items.length + 1}`,
        topic: 'exponents',
        topicLabel: { en: 'Exponents', bn: 'সূচক' },
        misconceptionId: 'exponents_multiply_bases',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Express as a single power:', bn: 'একটি ঘাতে প্রকাশ করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${base * base}^${m + n}`, misconceptionId: 'exponents_multiply_bases' },
            { value: `${base}^${m * n}`, misconceptionId: 'exponents_multiply_powers' },
            { value: `${base * 2}^${m * n}`, misconceptionId: 'exponents_multiply_bases' },
          ],
          [`${base}^${m + n + 2}`, `${base}^${m + n - 1}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Keep the same base unchanged and add exponents.', bn: 'নিধান একই রাখো এবং সূচক যোগ করো।' },
        workedSolution: { en: `Keep base ${base}: ${base}^(${m}+${n}) = ${correct}.`, bn: `নিধান ${base} অপরিবর্তিত রেখে ${correct}।` },
        wrongHint: { en: 'Do NOT multiply the base by itself — keep it unchanged!', bn: 'নিধান গুণ কোরো না — এটি অপরিবর্তিত থাকবে!' },
        defaultWrongReasoning: { en: 'I multiplied the bases together.', bn: 'আমি নিধান দুটি গুণ করেছি।' },
        defaultRightReasoning: { en: `Keep the same base ${base} unchanged and add the exponents to get ${correct}.`, bn: `নিধান ${base} একই রেখে সূচক যোগ করে ${correct} পেয়েছি।` },
      });
    } else if (mode === 2) {
      // exponents_zero_equals_zero
      const k = idx + 2;
      const coeff = (idx % 9) + 1;
      const expr = `${coeff} × (${k})⁰`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${coeff}`;
      items.push({
        id: `exp_${items.length + 1}`,
        topic: 'exponents',
        topicLabel: { en: 'Exponents', bn: 'সূচক' },
        misconceptionId: 'exponents_zero_equals_zero',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Evaluate the expression:', bn: 'মান নির্ণয় করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: '0', misconceptionId: 'exponents_zero_equals_zero' },
            { value: `${coeff * k}`, misconceptionId: 'exponents_zero_equals_zero' },
            { value: `${coeff + 1}`, misconceptionId: 'exponents_zero_equals_zero' },
          ],
          [`${coeff + 2}`, `${coeff + 3}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Any nonzero number raised to the power 0 equals 1.', bn: 'যেকোনো অশূন্য সংখ্যার ঘাত 0 হলে তার মান 1।' },
        workedSolution: { en: `${k}⁰ = 1, so ${coeff} × 1 = ${coeff}.`, bn: `${k}⁰ = 1, তাই ${coeff} × 1 = ${coeff}।` },
        wrongHint: { en: 'a⁰ is 1 (not 0) for any nonzero base a.', bn: 'যেকোনো অশূন্য নিধানের জন্য a⁰ = 1 (0 নয়)।' },
        defaultWrongReasoning: { en: 'Anything to the zero power is zero.', bn: 'শূন্য ঘাত মানে উত্তর শূন্য।' },
        defaultRightReasoning: { en: `Since ${k}⁰ equals 1, ${coeff} × 1 = ${coeff}.`, bn: `যেহেতু ${k}⁰-এর মান 1, তাই ${coeff} × 1 = ${coeff}।` },
      });
    } else {
      // exponents_power_of_power_add
      const expr = `(${base}^${m})^${n}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${base}^${m * n}`;
      items.push({
        id: `exp_${items.length + 1}`,
        topic: 'exponents',
        topicLabel: { en: 'Exponents', bn: 'সূচক' },
        misconceptionId: 'exponents_power_of_power_add',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Simplify the power of a power:', bn: 'ঘাতের ঘাতটি সরল করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${base}^${m + n}`, misconceptionId: 'exponents_power_of_power_add' },
            { value: `${base * n}^${m}`, misconceptionId: 'exponents_multiply_bases' },
            { value: `${base}^${m * n + 1}`, misconceptionId: 'exponents_power_of_power_add' },
          ],
          [`${base}^${m * n + 2}`, `${base}^${Math.max(1, m * n - 1)}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'For (aᵐ)ⁿ, multiply the exponents.', bn: '(aᵐ)ⁿ হলে সূচক দুটি গুণ করতে হবে।' },
        workedSolution: { en: `(${base}^${m})^${n} = ${base}^(${m}×${n}) = ${correct}.`, bn: `(${base}^${m})^${n} = ${base}^(${m}×${n}) = ${correct}।` },
        wrongHint: { en: 'For a power raised to a power, MULTIPLY the exponents!', bn: 'ঘাতের ওপর ঘাত থাকলে সূচক গুণ করতে হয়!' },
        defaultWrongReasoning: { en: 'I added the two exponents together.', bn: 'আমি সূচক দুটি যোগ করেছি।' },
        defaultRightReasoning: { en: `Power of a power rule multiplies exponents: ${m} × ${n} = ${m * n}.`, bn: `ঘাতের ঘাতের সূত্রে সূচক গুণ হয়: ${m} × ${n} = ${m * n}।` },
      });
    }
  }
  return items;
}

function generatePercentages(count: number): ProblemDef[] {
  const items: ProblemDef[] = [];
  const used = new Set<string>();
  const pcts = [10, 15, 20, 25, 30, 40, 50];
  let idx = 0;

  while (items.length < count && idx < 10000) {
    const mode = items.length % 4;
    const p = pcts[idx % pcts.length];
    const base = ((idx % 20) + 1) * 100;
    idx++;

    if (mode === 0) {
      // percent_reverse_base
      const expr = `₹${base} + ${p}% then - ${p}%`;
      if (used.has(expr)) continue;
      used.add(expr);
      const afterUp = base * (1 + p / 100);
      const finalVal = Math.round(afterUp * (1 - p / 100) * 100) / 100;
      const correct = `₹${finalVal}`;
      items.push({
        id: `pct_${items.length + 1}`,
        topic: 'percentages',
        topicLabel: { en: 'Percentages', bn: 'শতকরা' },
        misconceptionId: 'percent_reverse_base',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Find the final price after both percentage changes:', bn: 'পরপর দুটি শতকরা পরিবর্তনের পর চূড়ান্ত দাম কত?' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `₹${base}`, misconceptionId: 'percent_reverse_base' },
            { value: `₹${base + p}`, misconceptionId: 'percent_reverse_base' },
            { value: `₹${Math.max(1, base - p)}`, misconceptionId: 'percent_add_successive' },
          ],
          [`₹${finalVal + 5}`, `₹${Math.max(1, finalVal - 5)}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Take the second % on the new increased value.', bn: 'দ্বিতীয় শতকরা হিসাবটি নতুন বর্ধিত মানের ওপর করো।' },
        workedSolution: { en: `₹${base} + ${p}% = ₹${afterUp}. Then -${p}% of ₹${afterUp} = ₹${finalVal}.`, bn: `₹${base} + ${p}% = ₹${afterUp}। তারপর ₹${afterUp}-এর ${p}% কমালে হয় ₹${finalVal}।` },
        wrongHint: { en: 'The second % applies to the new bigger base, not the original!', bn: 'দ্বিতীয় % নতুন বড় ভিত্তির ওপর প্রযোজ্য, আগের মানের ওপর নয়!' },
        defaultWrongReasoning: { en: `+${p}% and -${p}% cancel out so it stays ₹${base}.`, bn: `+${p}% ও -${p}% কাটাকাটি হয়ে ₹${base} থাকে।` },
        defaultRightReasoning: { en: `After +${p}% the new base is ₹${afterUp}; subtracting ${p}% of ₹${afterUp} leaves ₹${finalVal}.`, bn: `+${p}% পরে নতুন মান ₹${afterUp}; তার ${p}% কমিয়ে ₹${finalVal} পেলাম।` },
      });
    } else if (mode === 1) {
      // percent_add_successive
      const p2 = pcts[(idx + 2) % pcts.length];
      const expr = `Discounts ${p}% then ${p2}% on ₹${base}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const eff = Math.round((1 - (1 - p / 100) * (1 - p2 / 100)) * 10000) / 100;
      const correct = `${eff}% off`;
      items.push({
        id: `pct_${items.length + 1}`,
        topic: 'percentages',
        topicLabel: { en: 'Percentages', bn: 'শতকরা' },
        misconceptionId: 'percent_add_successive',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'What single discount equals these successive discounts?', bn: 'পরপর দুটি ছাড়ের সমতুল্য একক ছাড় কত?' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `${p + p2}% off`, misconceptionId: 'percent_add_successive' },
            { value: `${Math.abs(p - p2)}% off`, misconceptionId: 'percent_reverse_base' },
            { value: `${Math.round((p + p2) / 2)}% off`, misconceptionId: 'percent_add_successive' },
          ],
          [`${eff + 2}% off`, `${Math.max(1, eff - 2)}% off`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Apply discounts step by step (multiply remaining factors).', bn: 'ধাপে ধাপে ছাড় হিসাব করো।' },
        workedSolution: { en: `(1 - ${p}/100)(1 - ${p2}/100) → ${correct}.`, bn: `ধাপে ধাপে হিসাব করলে সমতুল্য ছাড় = ${correct}।` },
        wrongHint: { en: 'Do not simply add the two discount percentages!', bn: 'দুটি ছাড়ের শতকরা সরাসরি যোগ কোরো না!' },
        defaultWrongReasoning: { en: `I added ${p}% and ${p2}% directly.`, bn: `আমি ${p}% ও ${p2}% সরাসরি যোগ করেছি।` },
        defaultRightReasoning: { en: `Applied step by step by multiplying remaining fractions to get ${correct}.`, bn: `ধাপে ধাপে বাকি মানের ওপর ছাড় হিসাব করে ${correct} পেয়েছি।` },
      });
    } else if (mode === 2) {
      // percent_profit_on_selling_price
      const cp2 = ((idx % 120) + 2) * 20;
      const rateIdx = Math.floor(idx / 4) % 3;
      const profitRate = rateIdx === 0 ? 25 : rateIdx === 1 ? 20 : 50;
      const profitVal = (cp2 * profitRate) / 100;
      if (!Number.isInteger(profitVal)) continue;
      const sp2 = cp2 + profitVal;
      const expr = `CP = ₹${cp2}, SP = ₹${sp2}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const correct = `${profitRate}%`;
      const wrongOnSp = `${Math.round((profitVal / sp2) * 100)}%`;
      items.push({
        id: `pct_${items.length + 1}`,
        topic: 'percentages',
        topicLabel: { en: 'Percentages', bn: 'শতকরা' },
        misconceptionId: 'percent_profit_on_selling_price',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Calculate the profit percentage (on cost price):', bn: 'শতকরা লাভের হার নির্ণয় করো (ক্রয়মূল্যের ওপর):' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: wrongOnSp, misconceptionId: 'percent_profit_on_selling_price' },
            { value: `${Math.max(5, profitRate - 10)}%`, misconceptionId: 'percent_reverse_base' },
            { value: `${profitRate + 5}%`, misconceptionId: 'percent_profit_on_selling_price' },
          ],
          ['10%', '35%', '40%']
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Divide profit by Cost Price (CP), not Selling Price.', bn: 'লাভকে ক্রয়মূল্য (CP) দিয়ে ভাগ করো, বিক্রয়মূল্য নয়।' },
        workedSolution: { en: `Profit = ₹${profitVal}. Profit% = (${profitVal}/${cp2}) × 100 = ${correct}.`, bn: `লাভ = ₹${profitVal}। লাভ% = (${profitVal}/${cp2}) × 100 = ${correct}।` },
        wrongHint: { en: 'Profit % is ALWAYS calculated on Cost Price (CP)!', bn: 'শতকরা লাভ সর্বদা ক্রয়মূল্যের (CP) ওপর হিসাব করতে হয়!' },
        defaultWrongReasoning: { en: 'I divided profit by selling price.', bn: 'আমি লাভকে বিক্রয়মূল্য দিয়ে ভাগ করেছি।' },
        defaultRightReasoning: { en: `Profit% uses cost price (CP = ₹${cp2}) as base, giving ${correct}.`, bn: `ক্রয়মূল্য (CP = ₹${cp2})-কে ভিত্তি ধরে লাভ% = ${correct} পেয়েছি।` },
      });
    } else {
      // percent_decimal_shift
      const smallPct = (idx % 12) + 1;
      const amt = ((Math.floor(idx / 3) % 60) + 1) * 50;
      const expr = `${smallPct}% of ₹${amt}`;
      if (used.has(expr)) continue;
      used.add(expr);
      const ans = (smallPct * amt) / 100;
      const correct = `₹${ans}`;
      items.push({
        id: `pct_${items.length + 1}`,
        topic: 'percentages',
        topicLabel: { en: 'Percentages', bn: 'শতকরা' },
        misconceptionId: 'percent_decimal_shift',
        difficulty: items.length < 100 ? 'foundation' : items.length < 220 ? 'target' : 'mastery-check',
        prompt: { en: 'Compute the percentage amount:', bn: 'শতকরা মানটি নির্ণয় করো:' },
        expression: expr,
        options: makeUniqueOptions(
          correct,
          [
            { value: `₹${ans * 10}`, misconceptionId: 'percent_decimal_shift' },
            { value: `₹${ans / 10}`, misconceptionId: 'percent_decimal_shift' },
            { value: `₹${ans + smallPct}`, misconceptionId: 'percent_reverse_base' },
          ],
          [`₹${ans + 10}`, `₹${ans + 5}`]
        ),
        correctAnswer: correct,
        expectedReasoningHint: { en: 'Divide by 100 (move decimal two places left).', bn: '১০০ দিয়ে ভাগ করো (দশমিক দুই ঘর বামে সরাও)।' },
        workedSolution: { en: `${smallPct}% = ${smallPct}/100 = 0.0${smallPct}. 0.0${smallPct} × ${amt} = ₹${ans}.`, bn: `${smallPct}% = ${smallPct}/100 = 0.0${smallPct}। 0.0${smallPct} × ${amt} = ₹${ans}।` },
        wrongHint: { en: `${smallPct}% is 0.0${smallPct}, NOT 0.${smallPct}!`, bn: `${smallPct}% মানে 0.0${smallPct}, 0.${smallPct} নয়!` },
        defaultWrongReasoning: { en: `I wrote ${smallPct}% as 0.${smallPct} and multiplied.`, bn: `আমি ${smallPct}% কে 0.${smallPct} ধরে গুণ করেছি।` },
        defaultRightReasoning: { en: `Divided by 100 to convert ${smallPct}% to 0.0${smallPct}, then multiplied by ${amt}.`, bn: `১০০ দিয়ে ভাগ করে 0.0${smallPct} পেয়ে ${amt} দিয়ে গুণ করেছি।` },
      });
    }
  }
  return items;
}

let cachedBank: ProblemDef[] | null = null;

export function buildFullItemBank(): ProblemDef[] {
  if (cachedBank) return cachedBank;
  cachedBank = [
    ...generateFractions(ITEMS_PER_TOPIC),
    ...generateAlgebra(ITEMS_PER_TOPIC),
    ...generateEquations(ITEMS_PER_TOPIC),
    ...generateExponents(ITEMS_PER_TOPIC),
    ...generatePercentages(ITEMS_PER_TOPIC),
  ];
  return cachedBank;
}

export function getItemBankSummary(): Record<string, number> {
  const bank = buildFullItemBank();
  const counts: Record<string, number> = {};
  for (const p of bank) {
    counts[p.topic] = (counts[p.topic] || 0) + 1;
  }
  return counts;
}
