import type { MisconceptionDef } from './types.js';

export const DEFAULT_BATCH_ID = 'batch_10a_foundation';
export const REVIEW_CONFIDENCE_THRESHOLD = 0.65;

const APPROVED_BY = 'subject_teacher_subhasish';
const APPROVED_AT = '2026-12-01T09:00:00.000Z';

/**
 * 20 most common WBBSE Madhyamik Mathematics misconceptions.
 * Authored and approved with bilingual (EN/BN) labels, wrong/right examples,
 * and concept/error keywords used for reasoning analysis fallback.
 * No hardcoded batch counts or sample names live here.
 */
export const INITIAL_TAXONOMY: MisconceptionDef[] = [
  // --- FRACTIONS (4) ---
  {
    id: 'fractions_add_denominators',
    topic: 'fractions',
    topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
    title: {
      en: 'Adds denominators directly when adding fractions',
      bn: 'ভগ্নাংশ যোগ করার সময় হর সরাসরি যোগ করে',
    },
    summary: {
      en: 'Computes a/b + c/d as (a+c)/(b+d) instead of finding the LCM / common denominator.',
      bn: 'ল.সা.গু. (সাধারণ হর) না নিয়ে a/b + c/d = (a+c)/(b+d) হিসেবে যোগ করে।',
    },
    shortTag: { en: 'Adds denominators', bn: 'হর যোগ করে' },
    whyItMatters: {
      en: 'Blocks rational expressions, probability sums, and algebraic fractions in Madhyamik & WBJEE.',
      bn: 'মাধ্যমিক ও WBJEE-তে বীজগাণিতিক ভগ্নাংশ এবং সম্ভাবনার অঙ্কে একই ভুল হতে থাকে।',
    },
    exampleWrong: '1/2 + 1/3 = 2/5',
    exampleRight: '1/2 + 1/3 = 3/6 + 2/6 = 5/6',
    remediationTip: {
      en: 'Convert to a common denominator (LCM) first; only numerators add once denominators match.',
      bn: 'আগে ল.সা.গু. করে হর সমান করো; হর সমান হলেই শুধু লব যোগ করা যায়।',
    },
    correctConceptKeywords: ['lcm', 'common denominator', 'equivalent', 'same denominator', 'ল.সা.গু', 'লসাগু', 'সাধারণ হর', 'সমান হর'],
    wrongReasoningKeywords: ['added denominators', 'add denominators', 'numerator and denominator', 'হর যোগ', 'লব ও হর যোগ', 'সরাসরি যোগ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'fractions_subtract_numerators_only',
    topic: 'fractions',
    topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
    title: {
      en: 'Subtracts denominators directly when subtracting fractions',
      bn: 'ভগ্নাংশ বিয়োগে হর সরাসরি বিয়োগ করে',
    },
    summary: {
      en: 'Computes a/b - c/d as (a-c)/(b-d) or ignores negative/common denominator conversion.',
      bn: 'সাধারণ হর না নিয়ে হর সরাসরি বিয়োগ করে দেয়।',
    },
    shortTag: { en: 'Subtracts denominators', bn: 'হর বিয়োগ করে' },
    whyItMatters: {
      en: 'Produces impossible results and breaks ratio/mixture word problems.',
      bn: 'অনুপাত ও মিশ্রণের অঙ্কে ভুল উত্তর আসে।',
    },
    exampleWrong: '3/4 - 1/2 = 2/2',
    exampleRight: '3/4 - 1/2 = 3/4 - 2/4 = 1/4',
    remediationTip: {
      en: 'Always rewrite both fractions over the LCM before subtracting numerators.',
      bn: 'বিয়োগের আগে দুটি ভগ্নাংশকেই ল.সা.গু. হরে রূপান্তর করো।',
    },
    correctConceptKeywords: ['lcm', 'common denominator', 'convert', 'equivalent', 'ল.সা.গু', 'লসাগু', 'সাধারণ হর'],
    wrongReasoningKeywords: ['subtracted denominators', 'subtract denominator', 'হর বিয়োগ', 'নিচে বিয়োগ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'fractions_multiply_invert',
    topic: 'fractions',
    topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
    title: {
      en: 'Reciprocates (flips) when multiplying instead of dividing',
      bn: 'ভাগের বদলে গুণের সময় ভগ্নাংশ উল্টে দেয়',
    },
    summary: {
      en: 'Confuses fraction multiplication rule with division rule (keep-change-flip).',
      bn: 'ভগ্নাংশের গুণ ও ভাগের নিয়ম গুলিয়ে ফেলে।',
    },
    shortTag: { en: 'Flips on multiply', bn: 'গুণে উল্টে দেয়' },
    whyItMatters: {
      en: 'Causes systematic errors in algebraic fractions and probability chains.',
      bn: 'বীজগাণিতিক ভগ্নাংশ ও সম্ভাবনার গুণে ভুল হয়।',
    },
    exampleWrong: '(2/3) × (4/5) = (2/3) × (5/4) = 5/6',
    exampleRight: '(2/3) × (4/5) = 8/15',
    remediationTip: {
      en: 'Flip the second fraction ONLY for division (÷); for multiplication (×), multiply straight across.',
      bn: 'দ্বিতীয় ভগ্নাংশ কেবল ভাগের (÷) সময় উল্টাবে; গুণের (×) সময় লব×লব এবং হর×হর।',
    },
    correctConceptKeywords: ['straight across', 'numerator times numerator', 'only flip for division', 'লব গুণ', 'হর গুণ'],
    wrongReasoningKeywords: ['flip', 'reciprocal', 'invert', 'উল্টে'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'fractions_cancel_terms_not_factors',
    topic: 'fractions',
    topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
    title: {
      en: 'Cancels added terms instead of common factors',
      bn: 'উৎপাদকের বদলে যোগের পদ কেটে দেয়',
    },
    summary: {
      en: 'Cancels shared digits or terms across addition like (a+c)/(b+c) → a/b.',
      bn: '(a+c)/(b+c) থেকে c কেটে a/b লিখে ফেলে।',
    },
    shortTag: { en: 'Cancels added terms', bn: 'যোগের পদ কাটে' },
    whyItMatters: {
      en: 'One of the most frequent simplification errors in Madhyamik algebra.',
      bn: 'মাধ্যমিক বীজগণিতে সরলীকরণের সবচেয়ে সাধারণ ভুল।',
    },
    exampleWrong: '(x + 3)/3 = x',
    exampleRight: '(x + 3)/3 = x/3 + 1',
    remediationTip: {
      en: 'You can only cancel common FACTORS (multiplication), never individual terms separated by + or -.',
      bn: 'শুধু গুণের সাধারণ উৎপাদক কাটা যায়; + বা - দিয়ে যুক্ত পদ কাটা যায় না।',
    },
    correctConceptKeywords: ['factor', 'common factor', 'cannot cancel across addition', 'উৎপাদক', 'যোগে কাটা যায় না'],
    wrongReasoningKeywords: ['cancel', 'crossed out', 'cut the', 'কেটে'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },

  // --- ALGEBRA (4) ---
  {
    id: 'algebra_binomial_square',
    topic: 'algebra',
    topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
    title: {
      en: 'Drops the 2ab middle term in (a + b)²',
      bn: '(a + b)² ভাঙতে গিয়ে মাঝের 2ab পদটি বাদ দেয়',
    },
    summary: {
      en: 'Expands (x + 3)² as x² + 9 instead of x² + 6x + 9.',
      bn: '(x + 3)² কে x² + 6x + 9 না লিখে x² + 9 লেখে।',
    },
    shortTag: { en: 'Drops 2ab term', bn: '2ab বাদ দেয়' },
    whyItMatters: {
      en: 'Causes systematic errors in quadratics, completing the square, and coordinate geometry.',
      bn: 'দ্বিঘাত সমীকরণ ও স্থানাঙ্ক জ্যামিতিতে বারবার ভুল হয়।',
    },
    exampleWrong: '(x + 3)² = x² + 9',
    exampleRight: '(x + 3)² = x² + 6x + 9',
    remediationTip: {
      en: 'Use (a+b)² = a² + 2ab + b² or expand (a+b)(a+b) so you never lose the middle 2ab term.',
      bn: '(a+b)² = a² + 2ab + b² সূত্রটি ব্যবহার করো অথবা (a+b)(a+b) গুণ করে দেখো।',
    },
    correctConceptKeywords: ['2ab', 'middle term', 'cross term', 'a^2 + 2ab + b^2', 'মাঝের পদ', '2ab পদ'],
    wrongReasoningKeywords: ['squared each term', 'square both', 'just square', 'আলাদা বর্গ', 'দুটিকে বর্গ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'algebra_binomial_minus_sign',
    topic: 'algebra',
    topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
    title: {
      en: 'Wrong sign on -2ab or +b² in (a - b)²',
      bn: '(a - b)² সূত্রে -2ab বা +b²-এর চিহ্ন ভুল করে',
    },
    summary: {
      en: 'Writes (x - 4)² as x² - 16 or x² + 8x - 16 instead of x² - 8x + 16.',
      bn: '(x - 4)² কে x² - 16 বা x² - 8x - 16 লেখে।',
    },
    shortTag: { en: 'Sign error in (a-b)²', bn: '(a-b)² চিহ্ন ভুল' },
    whyItMatters: {
      en: 'Breaks factorization and quadratic discriminant calculations.',
      bn: 'উৎপাদকে বিশ্লেষণ ও দ্বিঘাত সমীকরণের নিরূপকে ভুল হয়।',
    },
    exampleWrong: '(x - 4)² = x² - 8x - 16',
    exampleRight: '(x - 4)² = x² - 8x + 16',
    remediationTip: {
      en: 'Remember (-b)×(-b) = +b², so the last term is always positive and the middle term is -2ab.',
      bn: 'মনে রাখো (-b)×(-b) = +b², তাই শেষ পদ সর্বদা ধনাত্মক ও মাঝের পদ -2ab।',
    },
    correctConceptKeywords: ['positive', '-2ab', '+b^2', 'minus times minus', 'ধনাত্মক', '-2ab'],
    wrongReasoningKeywords: ['minus squared is minus', 'negative 16', 'সব মাইনাস', 'শেষেরটা মাইনাস'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'algebra_negative_bracket_distribute',
    topic: 'algebra',
    topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
    title: {
      en: 'Fails to distribute negative sign across parentheses',
      bn: 'বন্ধনীর বাইরে মাইনাস চিহ্ন সব পদে গুণ করে না',
    },
    summary: {
      en: 'Expands -(x - 3) as -x - 3 instead of -x + 3.',
      bn: '-(x - 3) কে -x + 3 না লিখে -x - 3 লেখে।',
    },
    shortTag: { en: 'Bracket minus trap', bn: 'বন্ধনীর মাইনাস ভুল' },
    whyItMatters: {
      en: 'Causes silent sign flips in linear systems, identities, and polynomials.',
      bn: 'সমীকরণ ও বহুপদী রাশিতে বারবার চিহ্নের ভুল হয়।',
    },
    exampleWrong: '-(x - 3) = -x - 3',
    exampleRight: '-(x - 3) = -x + 3',
    remediationTip: {
      en: 'Multiply -1 by EVERY term inside the bracket.',
      bn: 'বন্ধনীর ভেতরের প্রতিটি পদকে -1 দিয়ে গুণ করো।',
    },
    correctConceptKeywords: ['distribute', 'every term', 'minus times minus', 'flip sign', 'প্রতিটি পদ', 'চিহ্ন বদলায়'],
    wrongReasoningKeywords: ['only first term', 'kept minus', 'প্রথম পদে', 'একই চিহ্ন'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'algebra_combine_unlike_terms',
    topic: 'algebra',
    topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
    title: {
      en: 'Combines unlike terms (e.g., x² + x = 2x³ or 2x + 3 = 5x)',
      bn: 'অসদৃশ পদ যোগ করে ফেলে (যেমন 2x + 3 = 5x)',
    },
    summary: {
      en: 'Treats variables and constants or different powers as addable like terms.',
      bn: 'ভিন্ন ঘাতের পদ বা চলক ও ধ্রুবককে একসাথে যোগ করে।',
    },
    shortTag: { en: 'Adds unlike terms', bn: 'অসদৃশ পদ যোগ' },
    whyItMatters: {
      en: 'Prevents correct simplification of algebraic expressions and equations.',
      bn: 'বীজগাণিতিক রাশির সরলীকরণ ও সমীকরণ সমাধান নষ্ট করে।',
    },
    exampleWrong: '2x + 3 = 5x',
    exampleRight: '2x + 3 (already simplified)',
    remediationTip: {
      en: 'Only terms with the exact same variable and exponent can be combined.',
      bn: 'শুধু একই চলক ও একই ঘাতবিশিষ্ট সদৃশ পদ যোগ-বিয়োগ করা যায়।',
    },
    correctConceptKeywords: ['like terms', 'same variable', 'same power', 'cannot combine', 'সদৃশ পদ', 'অসদৃশ'],
    wrongReasoningKeywords: ['added 2 and 3', 'combined together', 'সব যোগ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },

  // --- LINEAR EQUATIONS (4) ---
  {
    id: 'linear_transpose_sign',
    topic: 'equations',
    topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
    title: {
      en: 'Forgets to flip the sign when transposing across "="',
      bn: 'সমান চিহ্নের ওপাশে নিয়ে গেলে চিহ্ন বদলাতে ভুলে যায়',
    },
    summary: {
      en: 'Solves 3x + 5 = 20 by writing 3x = 20 + 5 instead of 3x = 20 - 5.',
      bn: '3x + 5 = 20 সমাধান করতে গিয়ে 3x = 20 - 5 না লিখে 3x = 20 + 5 লেখে।',
    },
    shortTag: { en: 'Transpose sign flip', bn: 'পক্ষান্তরের চিহ্ন ভুল' },
    whyItMatters: {
      en: 'Derails word problems, simultaneous equations, and physics formula rearrangements.',
      bn: 'পাটিগণিতের কথার অঙ্ক ও পদার্থবিদ্যার সূত্র বদলানোর সময় উত্তর ভুল হয়।',
    },
    exampleWrong: '3x + 5 = 20 → 3x = 25',
    exampleRight: '3x + 5 = 20 → 3x = 15 → x = 5',
    remediationTip: {
      en: 'Apply the inverse operation to both sides (subtract 5 from both sides).',
      bn: 'উভয় পক্ষ থেকে একই সংখ্যা বিয়োগ বা যোগ করো।',
    },
    correctConceptKeywords: ['subtract', 'both sides', 'inverse', 'flip sign', 'opposite', 'বিয়োগ', 'উভয় পক্ষ', 'চিহ্ন বদলে', 'পক্ষান্তর'],
    wrongReasoningKeywords: ['kept it positive', 'moved and added', 'same sign', 'একই চিহ্ন রেখে'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'linear_divide_wrong_side',
    topic: 'equations',
    topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
    title: {
      en: 'Subtracts coefficient instead of dividing (e.g., 4x = 20 → x = 16)',
      bn: 'ভাগের বদলে সহগ বিয়োগ করে (4x = 20 → x = 16)',
    },
    summary: {
      en: 'Misreads coefficient multiplication 4x as 4 + x when isolating x.',
      bn: '4x কে 4×x না ভেবে 4+x ভেবে বিয়োগ করে।',
    },
    shortTag: { en: 'Subtracts coeff', bn: 'সহগ বিয়োগ করে' },
    whyItMatters: {
      en: 'Breaks final step of nearly every algebraic equation.',
      bn: 'প্রায় সব সমীকরণের শেষ ধাপে ভুল উত্তর আসে।',
    },
    exampleWrong: '4x = 20 → x = 20 - 4 = 16',
    exampleRight: '4x = 20 → x = 20 / 4 = 5',
    remediationTip: {
      en: '4x means 4 times x; undo multiplication by dividing both sides by 4.',
      bn: '4x মানে 4 × x; তাই উভয় পক্ষকে 4 দিয়ে ভাগ করতে হবে।',
    },
    correctConceptKeywords: ['divide', 'both sides', 'multiplication', 'ভাগ', 'গুণ'],
    wrongReasoningKeywords: ['subtracted 4', 'moved 4 and subtracted', 'বিয়োগ করেছি'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'linear_partial_division',
    topic: 'equations',
    topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
    title: {
      en: 'Divides only one term on a side instead of the whole equation',
      bn: 'এক পক্ষের একটি পদকেই ভাগ করে, সব পদকে নয়',
    },
    summary: {
      en: 'From 2x + 6 = 14, writes x + 6 = 7 instead of x + 3 = 7.',
      bn: '2x + 6 = 14 থেকে x + 3 = 7 না লিখে x + 6 = 7 লেখে।',
    },
    shortTag: { en: 'Partial division', bn: 'আংশিক ভাগ' },
    whyItMatters: {
      en: 'Frequent mistake in simultaneous equations and linear rearrangement.',
      bn: 'সহ-সমীকরণ ও সূত্র রূপান্তরে প্রায়ই ঘটে।',
    },
    exampleWrong: '2x + 6 = 14 → x + 6 = 7',
    exampleRight: '2x + 6 = 14 → x + 3 = 7 → x = 4',
    remediationTip: {
      en: 'When dividing an equation by k, divide EVERY term on both sides by k.',
      bn: 'সমীকরণকে কোনো সংখ্যা দিয়ে ভাগ করলে উভয় পক্ষের প্রতিটি পদকেই ভাগ করতে হবে।',
    },
    correctConceptKeywords: ['every term', 'whole side', 'subtract first', 'প্রতিটি পদ', 'আগে বিয়োগ'],
    wrongReasoningKeywords: ['only divided x', 'divided 2x and 14', 'শুধু x'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'linear_order_of_isolation',
    topic: 'equations',
    topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
    title: {
      en: 'Flips sign of multiplier when dividing by a negative coefficient',
      bn: 'ঋণাত্মক সহগ দিয়ে ভাগ করার সময় চিহ্ন ভুল করে',
    },
    summary: {
      en: 'Solves -3x = 12 as x = 4 instead of x = -4.',
      bn: '-3x = 12 থেকে x = -4 না লিখে x = 4 লেখে।',
    },
    shortTag: { en: 'Negative coeff divide', bn: 'ঋণাত্মক সহগ ভাগ' },
    whyItMatters: {
      en: 'Produces opposite-sign answers in coordinate geometry and inequalities.',
      bn: 'স্থানাঙ্ক জ্যামিতি ও অসমতায় চিহ্ন উল্টে যায়।',
    },
    exampleWrong: '-3x = 12 → x = 4',
    exampleRight: '-3x = 12 → x = -4',
    remediationTip: {
      en: 'Dividing by -3 carries the negative sign along: 12 ÷ (-3) = -4.',
      bn: '-3 দিয়ে ভাগ করার সময় ঋণাত্মক চিহ্নটি সাথেই থাকবে: 12 ÷ (-3) = -4।',
    },
    correctConceptKeywords: ['negative', 'divide by -', 'minus sign', 'ঋণাত্মক', 'মাইনাস চিহ্ন'],
    wrongReasoningKeywords: ['dropped minus', 'turned positive', 'মাইনাস বাদ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },

  // --- EXPONENTS (4) ---
  {
    id: 'exponents_multiply_powers',
    topic: 'exponents',
    topicLabel: { en: 'Exponents', bn: 'সূচক' },
    title: {
      en: 'Multiplies exponents instead of adding them for same bases',
      bn: 'একই নিধানের গুণের সময় সূচক যোগ না করে গুণ করে',
    },
    summary: {
      en: 'Evaluates 2³ × 2⁴ as 2¹² instead of 2⁷.',
      bn: '2³ × 2⁴ কে 2⁷ না লিখে 2¹² লেখে।',
    },
    shortTag: { en: 'Multiplies exponents', bn: 'সূচক গুণ করে' },
    whyItMatters: {
      en: 'Shows up constantly in logarithms, scientific notation, and JEE algebra.',
      bn: 'লগারিদম ও বৈজ্ঞানিক সংখ্যার অঙ্কে বড় ভুল ঘটায়।',
    },
    exampleWrong: '2³ × 2⁴ = 2¹²',
    exampleRight: '2³ × 2⁴ = 2⁷',
    remediationTip: {
      en: 'Same base multiplied → ADD exponents: aᵐ × aⁿ = aᵐ⁺ⁿ.',
      bn: 'একই নিধান গুণ হলে সূচক যোগ হয়: aᵐ × aⁿ = aᵐ⁺ⁿ।',
    },
    correctConceptKeywords: ['add exponents', 'sum of powers', 'same base add', 'a^(m+n)', 'সূচক যোগ', 'যোগ করি'],
    wrongReasoningKeywords: ['multiplied exponents', 'multiplied the powers', '3 times 4', 'সূচক গুণ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'exponents_multiply_bases',
    topic: 'exponents',
    topicLabel: { en: 'Exponents', bn: 'সূচক' },
    title: {
      en: 'Multiplies the bases when bases are already equal',
      bn: 'একই নিধানের গুণে নিধানও গুণ করে ফেলে',
    },
    summary: {
      en: 'Writes 2³ × 2⁴ as 4⁷ instead of keeping base 2 to get 2⁷.',
      bn: '2³ × 2⁴ কে 2⁷ না লিখে 4⁷ লেখে।',
    },
    shortTag: { en: 'Multiplies bases', bn: 'নিধান গুণ করে' },
    whyItMatters: {
      en: 'Confuses the base-keeping rule in exponential equations.',
      bn: 'সূচকীয় সমীকরণ সমাধানে ভুল হয়।',
    },
    exampleWrong: '2³ × 2⁴ = 4⁷',
    exampleRight: '2³ × 2⁴ = 2⁷',
    remediationTip: {
      en: 'Keep the common base unchanged; only add the exponents.',
      bn: 'নিধান অপরিবর্তিত থাকে; শুধু সূচকগুলো যোগ হয়।',
    },
    correctConceptKeywords: ['keep base', 'same base', 'base stays', 'নিধান একই', 'অপরিবর্তিত'],
    wrongReasoningKeywords: ['multiplied bases', '2 times 2', 'নিধান গুণ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'exponents_zero_equals_zero',
    topic: 'exponents',
    topicLabel: { en: 'Exponents', bn: 'সূচক' },
    title: {
      en: 'Thinks a⁰ = 0 instead of 1 (for a ≠ 0)',
      bn: 'মনে করে a⁰ = 0 (সঠিক উত্তর 1)',
    },
    summary: {
      en: 'Confuses raising to the zero power with multiplying by zero.',
      bn: 'শূন্য ঘাতকে শূন্য দিয়ে গুণের সাথে গুলিয়ে ফেলে।',
    },
    shortTag: { en: 'Zero exponent = 0', bn: 'শূন্য সূচক = 0' },
    whyItMatters: {
      en: 'Causes direct mark loss in Madhyamik indices and polynomial constant terms.',
      bn: 'মাধ্যমিক সূচক ও বহুপদী রাশির প্রশ্নে সরাসরি নম্বর কাটা যায়।',
    },
    exampleWrong: '5⁰ = 0',
    exampleRight: '5⁰ = 1',
    remediationTip: {
      en: 'By quotient rule, a⁰ = aᵐ / aᵐ = 1 for any nonzero a.',
      bn: 'ভাগের নিয়ম অনুযায়ী a⁰ = aᵐ / aᵐ = 1 (a ≠ 0)।',
    },
    correctConceptKeywords: ['equals 1', 'one', 'divided by itself', 'a^m / a^m', 'মান 1', 'এক হয়'],
    wrongReasoningKeywords: ['times zero', 'zero power is zero', 'শূন্য হয়'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'exponents_power_of_power_add',
    topic: 'exponents',
    topicLabel: { en: 'Exponents', bn: 'সূচক' },
    title: {
      en: 'Adds exponents in (aᵐ)ⁿ instead of multiplying them',
      bn: '(aᵐ)ⁿ এর ক্ষেত্রে সূচক গুণ না করে যোগ করে',
    },
    summary: {
      en: 'Computes (2³)² as 2⁵ instead of 2⁶.',
      bn: '(2³)² কে 2⁶ না লিখে 2⁵ লেখে।',
    },
    shortTag: { en: 'Adds power-of-power', bn: 'ঘাতের ঘাত যোগ' },
    whyItMatters: {
      en: 'Reverses the two core laws of indices in exams.',
      bn: 'পরীক্ষায় সূচকের দুটি মূল সূত্র উল্টে যায়।',
    },
    exampleWrong: '(2³)² = 2⁵',
    exampleRight: '(2³)² = 2⁶',
    remediationTip: {
      en: 'Power of a power means repeat multiplication: (aᵐ)ⁿ = aᵐˣⁿ.',
      bn: 'ঘাতের ঘাত থাকলে সূচক গুণ হয়: (aᵐ)ⁿ = aᵐˣⁿ।',
    },
    correctConceptKeywords: ['multiply exponents', 'm times n', 'power of a power', 'সূচক গুণ', 'গুণ করতে হবে'],
    wrongReasoningKeywords: ['added 3 and 2', 'added powers', 'যোগ করেছি'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },

  // --- PERCENTAGES (4) ---
  {
    id: 'percent_reverse_base',
    topic: 'percentages',
    topicLabel: { en: 'Percentages', bn: 'শতকরা' },
    title: {
      en: 'Uses wrong base when reversing a percentage change',
      bn: 'শতকরা হ্রাস-বৃদ্ধি উল্টানোর সময় ভুল মূল মান ধরে',
    },
    summary: {
      en: 'Assumes +p% followed by -p% returns to the original value.',
      bn: 'মনে করে +p% বাড়িয়ে আবার -p% কমালে আগের মানেই ফিরে আসে।',
    },
    shortTag: { en: 'Wrong % base', bn: 'ভুল শতকরা ভিত্তি' },
    whyItMatters: {
      en: 'Classic trap in profit & loss, discount, and compound interest problems.',
      bn: 'লাভ-ক্ষতি, ছাড় ও চক্রবৃদ্ধি সুদের অঙ্কে বড় ফাঁদ।',
    },
    exampleWrong: '₹100 +20% then -20% = ₹100',
    exampleRight: '₹100 → ₹120 → ₹96',
    remediationTip: {
      en: 'Compute each percentage on the CURRENT value at that step, not the starting number.',
      bn: 'প্রতিটি ধাপে শতকরা হিসাব করতে হয় সেই মুহূর্তের নতুন মানের ওপর।',
    },
    correctConceptKeywords: ['new base', 'of 120', 'current value', 'different base', 'নতুন মান', 'ভিত্তি বড়'],
    wrongReasoningKeywords: ['cancel out', 'same original', 'কাটাকাটি', 'আগের মান'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'percent_add_successive',
    topic: 'percentages',
    topicLabel: { en: 'Percentages', bn: 'শতকরা' },
    title: {
      en: 'Adds successive percentage discounts or increases directly',
      bn: 'পরপর দুটি শতকরা ছাড় বা বৃদ্ধি সরাসরি যোগ করে',
    },
    summary: {
      en: 'Treats 10% and 20% successive discounts as 30% instead of 28%.',
      bn: 'পরপর 10% ও 20% ছাড়কে 28%-এর বদলে 30% ধরে।',
    },
    shortTag: { en: 'Adds successive %', bn: 'পরপর % যোগ' },
    whyItMatters: {
      en: 'Common error in Madhyamik commercial arithmetic and GST/discount problems.',
      bn: 'পাটিগণিতের ছাড় ও চক্রবৃদ্ধি অঙ্কে খুব সাধারণ ভুল।',
    },
    exampleWrong: '10% then 20% discount = 30% off',
    exampleRight: '100 → 90 → 72 (28% off)',
    remediationTip: {
      en: 'Apply percentages one step at a time (or multiply factors: 0.9 × 0.8 = 0.72).',
      bn: 'ধাপে ধাপে হিসাব করো (যেমন 0.9 × 0.8 = 0.72 → 28% ছাড়)।',
    },
    correctConceptKeywords: ['step by step', 'multiply', 'remaining', '0.9', 'ধাপে ধাপে', 'বাকি মানের'],
    wrongReasoningKeywords: ['added 10 and 20', 'total percent', 'সরাসরি যোগ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'percent_profit_on_selling_price',
    topic: 'percentages',
    topicLabel: { en: 'Percentages', bn: 'শতকরা' },
    title: {
      en: 'Calculates profit/loss % on selling price instead of cost price',
      bn: 'ক্রয়মূল্যের বদলে বিক্রয়মূল্যের ওপর লাভ-ক্ষতি % ধরে',
    },
    summary: {
      en: 'Uses SP as the denominator instead of CP in profit% = (Profit/CP) × 100.',
      bn: 'লাভ/ক্রয়মূল্যের বদলে লাভ/বিক্রয়মূল্য ব্যবহার করে।',
    },
    shortTag: { en: 'Profit % on SP', bn: 'বিক্রয়মূল্যে লাভ %' },
    whyItMatters: {
      en: 'Cost price is the standard baseline in WBBSE profit & loss chapters.',
      bn: 'WBBSE লাভ-ক্ষতির অধ্যায়ে মূল ভিত্তি সর্বদা ক্রয়মূল্য।',
    },
    exampleWrong: 'CP=80, SP=100 → profit% = 20/100 = 20%',
    exampleRight: 'CP=80, SP=100 → profit% = 20/80 = 25%',
    remediationTip: {
      en: 'Always divide profit or loss by COST PRICE (CP) unless explicitly told otherwise.',
      bn: 'বিশেষভাবে বলা না থাকলে সর্বদা ক্রয়মূল্য (CP) দিয়ে ভাগ করে % বের করো।',
    },
    correctConceptKeywords: ['cost price', 'cp', 'original', 'ক্রয়মূল্য'],
    wrongReasoningKeywords: ['selling price', 'sp', 'divided by 100', 'বিক্রয়মূল্য'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
  {
    id: 'percent_decimal_shift',
    topic: 'percentages',
    topicLabel: { en: 'Percentages', bn: 'শতকরা' },
    title: {
      en: 'Misplaces decimal point when converting percent to decimal/fraction',
      bn: 'শতকরাকে দশমিকে রূপান্তরের সময় দশমিক বিন্দু ভুল জায়গায় বসায়',
    },
    summary: {
      en: 'Writes 5% as 0.5 (which is 50%) instead of 0.05.',
      bn: '5% কে 0.05 না লিখে 0.5 (যা 50%) লেখে।',
    },
    shortTag: { en: 'Percent decimal shift', bn: 'দশমিক স্থানের ভুল' },
    whyItMatters: {
      en: 'Creates 10x errors in simple/compound interest calculations.',
      bn: 'সরল ও চক্রবৃদ্ধি সুদের অঙ্কে ১০ গুণ ভুল হয়।',
    },
    exampleWrong: '5% of 200 = 0.5 × 200 = 100',
    exampleRight: '5% of 200 = 0.05 × 200 = 10',
    remediationTip: {
      en: 'Percent means "per 100" — divide by 100 (move decimal TWO places left).',
      bn: 'শতকরা মানে "প্রতি ১০০-এ" — ১০০ দিয়ে ভাগ করো (দশমিক দুই ঘর বামে)।',
    },
    correctConceptKeywords: ['divide by 100', 'per 100', 'two places', '0.05', '১০০ দিয়ে ভাগ'],
    wrongReasoningKeywords: ['0.5', 'one place', 'divided by 10', '১০ দিয়ে ভাগ'],
    approved: true,
    approvedBy: APPROVED_BY,
    approvedAt: APPROVED_AT,
  },
];

export const TAXONOMY_MAP: Record<string, MisconceptionDef> = Object.fromEntries(
  INITIAL_TAXONOMY.map((m) => [m.id, m])
);
