export const BATCH_SPACE_ID = 'batch_10a_foundation';
export const BATCH_SIZE = 60;
export const MISCONCEPTIONS = {
    fractions_add_denominators: {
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
            en: 'Use the sanity check: 1/2 is 0.5, so adding a positive number MUST make the result bigger than 0.5 (not 2/5 = 0.4).',
            bn: 'সহজ যাচাই: 1/2 মানে 0.5। এর সাথে ধনাত্মক সংখ্যা যোগ করলে উত্তর 0.5-এর চেয়ে বড় হবেই (2/5 = 0.4 অসম্ভব)।',
        },
        batchCountHint: 24,
    },
    algebra_binomial_square: {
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
            en: 'Draw the (x+3) × (x+3) square grid — there are two missing 3x rectangles besides x² and 9.',
            bn: '(x+3) × (x+3) বর্গক্ষেত্র এঁকে দেখো — x² আর 9 ছাড়াও দুটি 3x আয়তক্ষেত্র আছে।',
        },
        batchCountHint: 19,
    },
    linear_transpose_sign: {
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
            en: 'Read it as "subtract 5 from both sides" rather than magically moving the number.',
            bn: 'সংখ্যা সরানো নয়, ভাবো "উভয় পক্ষ থেকে 5 বিয়োগ করছি"।',
        },
        batchCountHint: 14,
    },
    exponents_multiply_powers: {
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
            en: 'Expand it once: (2×2×2) × (2×2×2×2) — count the total number of 2s: 7!',
            bn: 'একবার ভেঙে লেখো: (2×2×2) × (2×2×2×2) — মোট কটি 2 হলো গুনে দেখো: 7টি!',
        },
        batchCountHint: 11,
    },
    percent_reverse_base: {
        id: 'percent_reverse_base',
        topic: 'percentages',
        topicLabel: { en: 'Percentages', bn: 'শতকরা' },
        title: {
            en: 'Uses wrong base when reversing a percentage change',
            bn: 'শতকরা হ্রাস-বৃদ্ধি উল্টানোর সময় ভুল মূল মান ধরে',
        },
        summary: {
            en: 'Assumes +20% followed by -20% returns to the original value 100.',
            bn: 'মনে করে +20% বাড়িয়ে আবার -20% কমালে আগের মান 100-ই ফিরে আসে।',
        },
        shortTag: { en: 'Wrong % base', bn: 'ভুল শতকরা ভিত্তি' },
        whyItMatters: {
            en: 'Frequent trap in Madhyamik Profit & Loss and WBJEE aptitude problems.',
            bn: 'মাধ্যমিকের লাভ-ক্ষতি ও WBJEE-এর অঙ্কে খুব সাধারণ ফাঁদ।',
        },
        exampleWrong: '100 + 20% = 120, then -20% = 100',
        exampleRight: '100 + 20% = 120, then -20% of 120 = 96',
        remediationTip: {
            en: 'Always ask: "Percent of WHAT number right now?"',
            bn: 'সব সময় প্রশ্ন করো: "এই মুহূর্তে কোন সংখ্যার শতকরা বের করছি?"',
        },
        batchCountHint: 9,
    },
};
export const PROBLEMS = [
    // Fractions — initial + 2 targeted return checks + 1 bonus check
    {
        id: 'frac_1',
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_add_denominators',
        difficulty: 'foundation',
        prompt: {
            en: 'Add the two fractions below and explain why you picked that answer.',
            bn: 'নিচের দুটি ভগ্নাংশ যোগ করো এবং কেন এই উত্তরটি বেছে নিলে তা লিখো।',
        },
        expression: '1/2 + 1/3 = ?',
        options: [
            { value: '2/5', label: { en: '2/5', bn: '2/5' }, triggersMisconception: 'fractions_add_denominators' },
            { value: '5/6', label: { en: '5/6', bn: '5/6' } },
            { value: '1/6', label: { en: '1/6', bn: '1/6' } },
            { value: '2/6', label: { en: '2/6', bn: '2/6' } },
        ],
        correctAnswer: '5/6',
        expectedReasoningHint: {
            en: 'Explain how you made the denominators equal first.',
            bn: 'কীভাবে হর দুটিকে সমান করলে তা সংক্ষেপে লেখো।',
        },
        workedSolution: {
            en: 'LCM of 2 and 3 is 6. Convert: 1/2 = 3/6 and 1/3 = 2/6. Now add only the numerators: (3 + 2)/6 = 5/6.',
            bn: '2 ও 3-এর ল.সা.গু. 6। তাই 1/2 = 3/6 এবং 1/3 = 2/6। এখন শুধু লব যোগ করো: (3 + 2)/6 = 5/6।',
        },
        wrongHint: {
            en: 'Hold on — you added the bottoms (2 + 3 = 5). Notice 2/5 = 0.4, which is smaller than 1/2 (0.5)! Convert both to denominator 6 first.',
            bn: 'একটু থামো — তুমি হর দুটিকে সরাসরি যোগ করেছ (2 + 3 = 5)। দেখো, 2/5 = 0.4, যা 1/2 (0.5)-এর চেয়েও ছোট! আগে দুটোরই হর 6 করো।',
        },
        defaultWrongReasoning: {
            en: 'I added the top numbers (1+1=2) and the bottom numbers (2+3=5) to get 2/5.',
            bn: 'আমি উপরের সংখ্যা (1+1=2) আর নিচের সংখ্যা (2+3=5) আলাদা করে যোগ করে 2/5 পেয়েছি।',
        },
        defaultRightReasoning: {
            en: 'I took the LCM of 2 and 3, which is 6, converted to 3/6 + 2/6, and added the numerators to get 5/6.',
            bn: '2 এবং 3-এর ল.সা.গু. 6 নিয়ে 3/6 + 2/6 করেছি, তারপর শুধু লব যোগ করে 5/6 পেয়েছি।',
        },
    },
    {
        id: 'frac_2',
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_add_denominators',
        difficulty: 'target',
        prompt: {
            en: 'Targeted check: solve this without adding denominators directly.',
            bn: 'লক্ষ্যভিত্তিক অনুশীলন: হর সরাসরি যোগ না করে নিচের যোগফলটি বের করো।',
        },
        expression: '1/4 + 1/3 = ?',
        options: [
            { value: '2/7', label: { en: '2/7', bn: '2/7' }, triggersMisconception: 'fractions_add_denominators' },
            { value: '7/12', label: { en: '7/12', bn: '7/12' } },
            { value: '3/7', label: { en: '3/7', bn: '3/7' } },
            { value: '1/12', label: { en: '1/12', bn: '1/12' } },
        ],
        correctAnswer: '7/12',
        expectedReasoningHint: {
            en: 'What is the LCM of 4 and 3?',
            bn: '4 এবং 3-এর ল.সা.গু. কত?',
        },
        workedSolution: {
            en: 'LCM of 4 and 3 is 12. So 1/4 = 3/12 and 1/3 = 4/12. Adding numerators gives 7/12.',
            bn: '4 ও 3-এর ল.সা.গু. 12। তাই 1/4 = 3/12 এবং 1/3 = 4/12। লব যোগ করলে পাই 7/12।',
        },
        wrongHint: {
            en: 'Same denominator trap again! 2/7 ≈ 0.28 is barely bigger than 1/4 (0.25). Use LCM(4, 3) = 12.',
            bn: 'আবার একই হর যোগের ভুল হয়েছে! 2/7 ≈ 0.28 যা 1/4 (0.25)-এর চেয়ে খুব সামান্য বড়। ল.সা.গু. 12 ব্যবহার করো।',
        },
        defaultWrongReasoning: {
            en: 'Added 1+1 on top and 4+3 on bottom to get 2/7.',
            bn: 'উপরে 1+1 আর নিচে 4+3 যোগ করে 2/7 লিখেছি।',
        },
        defaultRightReasoning: {
            en: 'Found LCM of 4 and 3 = 12, converted to 3/12 + 4/12, kept denominator 12, and got 7/12.',
            bn: '4 ও 3-এর ল.সা.গু. 12 বের করে 3/12 + 4/12 করেছি, হর 12 রেখে উত্তর 7/12 পেয়েছি।',
        },
    },
    {
        id: 'frac_3',
        topic: 'fractions',
        topicLabel: { en: 'Fractions', bn: 'ভগ্নাংশ' },
        misconceptionId: 'fractions_add_denominators',
        difficulty: 'mastery-check',
        prompt: {
            en: 'Mastery check (2 of 2): add these fractions with different denominators.',
            bn: 'দক্ষতা যাচাই (২ এর ২): ভিন্ন হরযুক্ত এই দুটি ভগ্নাংশ যোগ করো।',
        },
        expression: '2/5 + 1/4 = ?',
        options: [
            { value: '3/9', label: { en: '3/9', bn: '3/9' }, triggersMisconception: 'fractions_add_denominators' },
            { value: '13/20', label: { en: '13/20', bn: '13/20' } },
            { value: '3/20', label: { en: '3/20', bn: '3/20' } },
            { value: '8/20', label: { en: '8/20', bn: '8/20' } },
        ],
        correctAnswer: '13/20',
        expectedReasoningHint: {
            en: 'Convert both fractions to twentieths.',
            bn: 'দুটি ভগ্নাংশকেই হর 20-এ রূপান্তর করো।',
        },
        workedSolution: {
            en: 'LCM of 5 and 4 is 20. 2/5 = 8/20 and 1/4 = 5/20. Sum = (8 + 5)/20 = 13/20.',
            bn: '5 ও 4-এর ল.সা.গু. 20। 2/5 = 8/20 এবং 1/4 = 5/20। যোগফল = (8 + 5)/20 = 13/20।',
        },
        wrongHint: {
            en: 'Check the denominator: 5 + 4 = 9 is NOT a common multiple. Use 20 instead.',
            bn: 'হরটি দেখো: 5 + 4 = 9 সাধারণ গুণিতক নয়। 20 ব্যবহার করো।',
        },
        defaultWrongReasoning: {
            en: 'I added 2+1=3 and 5+4=9 to get 3/9.',
            bn: 'আমি 2+1=3 এবং 5+4=9 যোগ করে 3/9 করেছি।',
        },
        defaultRightReasoning: {
            en: 'LCM of 5 and 4 is 20. 2/5 becomes 8/20 and 1/4 becomes 5/20, so (8+5)/20 = 13/20.',
            bn: '5 ও 4-এর ল.সা.গু. 20। 2/5 = 8/20 আর 1/4 = 5/20, তাই যোগফল 13/20।',
        },
    },
    // Algebra
    {
        id: 'alg_1',
        topic: 'algebra',
        topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
        misconceptionId: 'algebra_binomial_square',
        difficulty: 'target',
        prompt: {
            en: 'Expand the binomial square carefully.',
            bn: 'নিচের দ্বিপদী বর্গটি সতর্কভাবে বিস্তার করো।',
        },
        expression: '(x + 3)² = ?',
        options: [
            { value: 'x² + 9', label: { en: 'x² + 9', bn: 'x² + 9' }, triggersMisconception: 'algebra_binomial_square' },
            { value: 'x² + 6x + 9', label: { en: 'x² + 6x + 9', bn: 'x² + 6x + 9' } },
            { value: 'x² + 3x + 9', label: { en: 'x² + 3x + 9', bn: 'x² + 3x + 9' } },
            { value: '2x + 6', label: { en: '2x + 6', bn: '2x + 6' } },
        ],
        correctAnswer: 'x² + 6x + 9',
        expectedReasoningHint: {
            en: 'Multiply (x + 3)(x + 3) term by term.',
            bn: '(x + 3)(x + 3) পদ ধরে ধরে গুণ করে লেখো।',
        },
        workedSolution: {
            en: '(x + 3)² = (x + 3)(x + 3) = x² + 3x + 3x + 9 = x² + 6x + 9.',
            bn: '(x + 3)² = (x + 3)(x + 3) = x² + 3x + 3x + 9 = x² + 6x + 9।',
        },
        wrongHint: {
            en: 'You squared each term separately and dropped the 2ab middle term (2 · x · 3 = 6x).',
            bn: 'তুমি আলাদা করে বর্গ করে মাঝের 2ab পদটি (2 · x · 3 = 6x) বাদ দিয়েছ।',
        },
        defaultWrongReasoning: {
            en: 'I squared x to get x² and squared 3 to get 9.',
            bn: 'আমি x-এর বর্গ করে x² এবং 3-এর বর্গ করে 9 লিখেছি।',
        },
        defaultRightReasoning: {
            en: 'Using (a+b)² = a² + 2ab + b², I got x² + 2(x)(3) + 3² = x² + 6x + 9.',
            bn: '(a+b)² = a² + 2ab + b² সূত্র ধরে x² + 2(x)(3) + 3² = x² + 6x + 9 পেয়েছি।',
        },
    },
    {
        id: 'alg_2',
        topic: 'algebra',
        topicLabel: { en: 'Algebra', bn: 'বীজগণিত' },
        misconceptionId: 'algebra_binomial_square',
        difficulty: 'mastery-check',
        prompt: {
            en: 'Mastery check: expand (2a + 1)².',
            bn: 'দক্ষতা যাচাই: (2a + 1)² বিস্তার করো।',
        },
        expression: '(2a + 1)² = ?',
        options: [
            { value: '4a² + 1', label: { en: '4a² + 1', bn: '4a² + 1' }, triggersMisconception: 'algebra_binomial_square' },
            { value: '4a² + 4a + 1', label: { en: '4a² + 4a + 1', bn: '4a² + 4a + 1' } },
            { value: '2a² + 4a + 1', label: { en: '2a² + 4a + 1', bn: '2a² + 4a + 1' } },
            { value: '4a² + 2a + 1', label: { en: '4a² + 2a + 1', bn: '4a² + 2a + 1' } },
        ],
        correctAnswer: '4a² + 4a + 1',
        expectedReasoningHint: {
            en: 'Compute a², 2ab, and b² separately.',
            bn: 'a², 2ab এবং b² আলাদা করে হিসাব করো।',
        },
        workedSolution: {
            en: '(2a)² + 2(2a)(1) + 1² = 4a² + 4a + 1.',
            bn: '(2a)² + 2(2a)(1) + 1² = 4a² + 4a + 1।',
        },
        wrongHint: {
            en: 'Remember the middle term: 2 × (2a) × 1 = 4a.',
            bn: 'মাঝের পদটি মনে রাখো: 2 × (2a) × 1 = 4a।',
        },
        defaultWrongReasoning: {
            en: 'Squared 2a and 1 separately to get 4a² + 1.',
            bn: '2a আর 1-এর আলাদা বর্গ করে 4a² + 1 লিখেছি।',
        },
        defaultRightReasoning: {
            en: 'Used (2a)² + 2(2a)(1) + 1² to get 4a² + 4a + 1.',
            bn: '(2a)² + 2(2a)(1) + 1² বসিয়ে 4a² + 4a + 1 পেয়েছি।',
        },
    },
    // Linear Equations
    {
        id: 'eq_1',
        topic: 'equations',
        topicLabel: { en: 'Linear Equations', bn: 'রৈখিক সমীকরণ' },
        misconceptionId: 'linear_transpose_sign',
        difficulty: 'target',
        prompt: {
            en: 'Solve for x and write your first step.',
            bn: 'x-এর মান বের করো এবং তোমার প্রথম ধাপটি লিখো।',
        },
        expression: '3x + 5 = 20',
        options: [
            { value: '25/3', label: { en: '25/3', bn: '25/3' }, triggersMisconception: 'linear_transpose_sign' },
            { value: '5', label: { en: '5', bn: '5' } },
            { value: '15', label: { en: '15', bn: '15' } },
            { value: '7', label: { en: '7', bn: '7' } },
        ],
        correctAnswer: '5',
        expectedReasoningHint: {
            en: 'What do you do to both sides to remove +5?',
            bn: '+5 সরাতে উভয় পক্ষে কী করবে?',
        },
        workedSolution: {
            en: 'Subtract 5 from both sides: 3x = 20 - 5 = 15. Divide by 3: x = 5.',
            bn: 'উভয় পক্ষ থেকে 5 বিয়োগ করো: 3x = 20 - 5 = 15। তারপর 3 দিয়ে ভাগ করো: x = 5।',
        },
        wrongHint: {
            en: 'When +5 crosses the equals sign it becomes -5, not +5.',
            bn: '+5 সমান চিহ্নের ওপাশে গেলে -5 হয়, +5 নয়।',
        },
        defaultWrongReasoning: {
            en: 'I moved 5 to the right side and added 20 + 5 = 25, then divided by 3.',
            bn: 'আমি 5 কে ডানদিকে নিয়ে 20 + 5 = 25 করে 3 দিয়ে ভাগ করেছি।',
        },
        defaultRightReasoning: {
            en: 'Subtracted 5 from both sides to get 3x = 15, then divided by 3 to get x = 5.',
            bn: 'উভয় পক্ষ থেকে 5 বিয়োগ করে 3x = 15, তারপর 3 দিয়ে ভাগ করে x = 5 পেয়েছি।',
        },
    },
    // Exponents
    {
        id: 'exp_1',
        topic: 'exponents',
        topicLabel: { en: 'Exponents', bn: 'সূচক' },
        misconceptionId: 'exponents_multiply_powers',
        difficulty: 'target',
        prompt: {
            en: 'Simplify the product of powers.',
            bn: 'নিচের সূচক রাশিটির গুণফল সরল করো।',
        },
        expression: '2³ × 2⁴ = ?',
        options: [
            { value: '2¹²', label: { en: '2¹²', bn: '2¹²' }, triggersMisconception: 'exponents_multiply_powers' },
            { value: '2⁷', label: { en: '2⁷', bn: '2⁷' } },
            { value: '4⁷', label: { en: '4⁷', bn: '4⁷' } },
            { value: '4¹²', label: { en: '4¹²', bn: '4¹²' } },
        ],
        correctAnswer: '2⁷',
        expectedReasoningHint: {
            en: 'How many factors of 2 are multiplied in total?',
            bn: 'মোট কটি 2 একসাথে গুণ করা হচ্ছে?',
        },
        workedSolution: {
            en: 'Same base 2: add the exponents! 2³ × 2⁴ = 2^(3+4) = 2⁷.',
            bn: 'নিধান একই (2), তাই সূচক যোগ করতে হবে: 2³ × 2⁴ = 2^(3+4) = 2⁷।',
        },
        wrongHint: {
            en: 'Multiplying powers is for (2³)⁴. Here we multiply equal bases, so ADD the exponents.',
            bn: '(2³)⁴ হলে সূচক গুণ হয়। এখানে একই নিধান গুণ হচ্ছে, তাই সূচক যোগ করো।',
        },
        defaultWrongReasoning: {
            en: 'Multiplied 3 and 4 to get 2¹².',
            bn: '3 আর 4 গুণ করে 2¹² লিখেছি।',
        },
        defaultRightReasoning: {
            en: 'Since the base 2 is the same, I added the exponents: 3 + 4 = 7, giving 2⁷.',
            bn: 'নিধান 2 একই থাকায় সূচক যোগ করেছি: 3 + 4 = 7, তাই উত্তর 2⁷।',
        },
    },
    // Percentages
    {
        id: 'pct_1',
        topic: 'percentages',
        topicLabel: { en: 'Percentages', bn: 'শতকরা' },
        misconceptionId: 'percent_reverse_base',
        difficulty: 'foundation',
        prompt: {
            en: 'A book costs ₹100. Its price rises by 20%, then drops by 20%. Final price?',
            bn: 'একটি বইয়ের দাম ₹100। দাম প্রথমে 20% বাড়ল, পরে 20% কমল। শেষ দাম কত?',
        },
        expression: '₹100 → +20% → -20% = ?',
        options: [
            { value: '₹100', label: { en: '₹100', bn: '₹100' }, triggersMisconception: 'percent_reverse_base' },
            { value: '₹96', label: { en: '₹96', bn: '₹96' } },
            { value: '₹104', label: { en: '₹104', bn: '₹104' } },
            { value: '₹98', label: { en: '₹98', bn: '₹98' } },
        ],
        correctAnswer: '₹96',
        expectedReasoningHint: {
            en: 'What is 20% taken OF in the second step?',
            bn: 'দ্বিতীয় ধাপে 20% কোন সংখ্যার ওপর হিসাব করা হচ্ছে?',
        },
        workedSolution: {
            en: 'First: ₹100 + 20% = ₹120. Next: 20% of ₹120 is ₹24, so ₹120 - ₹24 = ₹96.',
            bn: 'প্রথমে: ₹100 + 20% = ₹120। পরে ₹120-এর 20% হলো ₹24, তাই ₹120 - ₹24 = ₹96।',
        },
        wrongHint: {
            en: 'The second 20% is on ₹120 (a bigger base), not ₹100!',
            bn: 'দ্বিতীয় 20% কমানো হয়েছে ₹120-এর ওপর (বড় ভিত্তি), ₹100-এর ওপর নয়!',
        },
        defaultWrongReasoning: {
            en: '+20% and -20% cancel out, so it stays ₹100.',
            bn: '+20% আর -20% কাটাকাটি হয়ে ₹100 থাকবে।',
        },
        defaultRightReasoning: {
            en: 'After +20% it becomes ₹120. Then 20% of ₹120 is ₹24, leaving ₹96.',
            bn: '20% বাড়লে ₹120 হয়। তারপর ₹120-এর 20% = ₹24 কমলে ₹96 থাকে।',
        },
    },
];
export const STUDENT_PROFILES = [
    {
        id: 'arjun_das',
        name: 'Arjun Das',
        nameBn: 'অর্জুন দাস',
        grade: 'Class 10 · Madhyamik',
        gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
        batch: 'Batch 10A',
        targetExam: 'Madhyamik + WBJEE Foundation',
        avatarInitials: 'AD',
        seedFresh: true, // Starts clean so judge can run the full Save -> Return -> Retrieve -> Continue demo from scratch!
    },
    {
        id: 'ananya_roy',
        name: 'Ananya Roy',
        nameBn: 'অনন্যা রায়',
        grade: 'Class 10 · Madhyamik',
        gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
        batch: 'Batch 10A',
        targetExam: 'Madhyamik',
        avatarInitials: 'AR',
        seedFresh: false,
    },
    {
        id: 'sourav_ghosh',
        name: 'Sourav Ghosh',
        nameBn: 'সৌরভ ঘোষ',
        grade: 'Class 12 · HS / WBJEE',
        gradeBn: 'দ্বাদশ শ্রেণি · HS / WBJEE',
        batch: 'Batch 10A',
        targetExam: 'WBJEE',
        avatarInitials: 'SG',
        seedFresh: false,
    },
    {
        id: 'priya_sen',
        name: 'Priya Sen',
        nameBn: 'প্রিয়া সেন',
        grade: 'Class 10 · Madhyamik',
        gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
        batch: 'Batch 10A',
        targetExam: 'Madhyamik',
        avatarInitials: 'PS',
        seedFresh: false,
    },
];
export function pickNextProblem(topic, activeMisconceptionId, masteredIds, attemptedProblemIds) {
    // 1. If student has an active unmastered misconception on this topic, serve a targeted or mastery-check problem for it!
    if (activeMisconceptionId && !masteredIds.includes(activeMisconceptionId)) {
        const targeted = PROBLEMS.filter((p) => p.misconceptionId === activeMisconceptionId && !attemptedProblemIds.includes(p.id));
        if (targeted.length > 0)
            return targeted[0];
        const anyForMisc = PROBLEMS.filter((p) => p.misconceptionId === activeMisconceptionId);
        if (anyForMisc.length > 0)
            return anyForMisc[anyForMisc.length - 1];
    }
    // 2. Otherwise pick an unattempted problem in the requested topic (or move to next topic once mastered!)
    if (topic && topic !== 'auto') {
        const inTopic = PROBLEMS.filter((p) => p.topic === topic && !masteredIds.includes(p.misconceptionId));
        const freshInTopic = inTopic.filter((p) => !attemptedProblemIds.includes(p.id));
        if (freshInTopic.length > 0)
            return freshInTopic[0];
        if (inTopic.length > 0)
            return inTopic[0];
    }
    // 3. Pick any unmastered problem across other topics (showing mastered mistakes stop coming back!)
    const unmastered = PROBLEMS.filter((p) => !masteredIds.includes(p.misconceptionId) && !attemptedProblemIds.includes(p.id));
    if (unmastered.length > 0)
        return unmastered[0];
    const remainingUnmastered = PROBLEMS.filter((p) => !masteredIds.includes(p.misconceptionId));
    if (remainingUnmastered.length > 0)
        return remainingUnmastered[0];
    return PROBLEMS[PROBLEMS.length - 1];
}
