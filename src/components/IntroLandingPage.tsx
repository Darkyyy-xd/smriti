import React, { lazy, Suspense, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  MessageSquareText,
  Repeat,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import TechText from './TechText';
import GooeyNav from './GooeyNav';
import BorderGlow from './BorderGlow';
import { ThemeToggle } from './ThemeToggle';
import { ThemeMode } from '../hooks/useTheme';
import { useScrollReveal } from '../hooks/useScrollReveal';

const PaperCrumple = lazy(() => import('./PaperCrumple'));

function PaperFallback() {
  return (
    <div className="relative flex h-[300px] w-full items-center justify-center sm:h-[360px]">
      <img
        src="/paper-note.svg"
        alt="Crumple this math mistake — Smriti remembers why it happened"
        loading="eager"
        decoding="sync"
        draggable={false}
        className="h-[252px] w-[252px] object-contain sm:h-[312px] sm:w-[312px]"
        style={{
          transform: 'rotate(4deg)',
          filter:
            'drop-shadow(0 2px 2px rgb(0 0 0 / 0.12)) drop-shadow(0 10px 12px rgb(0 0 0 / 0.16))',
        }}
      />
    </div>
  );
}

interface IntroLandingPageProps {
  theme: ThemeMode;
  onToggleTheme: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onSignIn: () => void;
  onSignUp: () => void;
}

interface TopicCard {
  branch: string;
  name: string;
  bn: string;
  wrong: string;
  right: string;
  note: string;
}

const TOPICS: TopicCard[] = [
  // Foundations (existing core practice modules)
  {
    branch: 'Foundations',
    name: 'Fractions & Rational Numbers',
    bn: 'ভগ্নাংশ ও মূলদ রাশি',
    wrong: '1/2 + 1/3 = 2/5',
    right: '3/6 + 2/6 = 5/6',
    note: 'Stops students from adding denominators directly by reinforcing LCM.',
  },
  {
    branch: 'Foundations',
    name: 'Algebraic Identities',
    bn: 'বীজগণিতের সূত্র',
    wrong: '(x + 3)² = x² + 9',
    right: 'x² + 6x + 9',
    note: 'Catches missing middle terms and negative bracket sign flips early.',
  },
  {
    branch: 'Foundations',
    name: 'Linear Equations',
    bn: 'রৈখিক সমীকরণ',
    wrong: '3x + 5 = 20 → 3x = 25',
    right: '3x = 15 → x = 5',
    note: 'Builds the habit of flipping operations across the equals sign.',
  },
  {
    branch: 'Foundations',
    name: 'Exponents & Powers',
    bn: 'সূচকের নিয়ম',
    wrong: '2³ × 2⁴ = 2¹²',
    right: '2³ × 2⁴ = 2⁷',
    note: 'Separates multiplying powers from raising a power to another power.',
  },
  {
    branch: 'Foundations',
    name: 'Percentages & Profit/Loss',
    bn: 'শতকরা ও লাভ-ক্ষতি',
    wrong: '₹100 +20% −20% = ₹100',
    right: '₹100 → ₹120 → ₹96',
    note: 'Teaches students to track the right base value at every step.',
  },

  // Algebra (WBBSE Ganit Prakash)
  {
    branch: 'Algebra',
    name: 'Quadratic Equations in One Variable',
    bn: 'একচলবিশিষ্ট দ্বিঘাত সমীকরণ',
    wrong: 'x² = 9 → x = 3',
    right: 'x² = 9 → x = ±3',
    note: 'Prevents dropping the negative root and catches Sridhar Acharya sign errors.',
  },
  {
    branch: 'Algebra',
    name: 'Quadratic Surds',
    bn: 'দ্বিঘাত করণী',
    wrong: '√9 + √16 = √25',
    right: '√9 + √16 = 3 + 4 = 7',
    note: 'Reinforces rationalizing denominators with conjugate surds correctly.',
  },
  {
    branch: 'Algebra',
    name: 'Ratio & Proportion',
    bn: 'অনুপাত ও সমানুপাত',
    wrong: 'a:b = 2:3 ⇒ a=2, b=3',
    right: 'a = 2k, b = 3k (k ≠ 0)',
    note: 'Builds proper k-method setup for continued proportion and componendo-dividendo.',
  },
  {
    branch: 'Algebra',
    name: 'Variation',
    bn: 'ভেদ',
    wrong: 'x ∝ 1/y ⇒ x = ky',
    right: 'x ∝ 1/y ⇒ x = k/y',
    note: 'Separates direct, inverse, and joint variation constants cleanly.',
  },
  {
    branch: 'Algebra',
    name: 'Partnership Business',
    bn: 'অংশীদারি কারবার',
    wrong: 'Splits profit equally',
    right: 'Uses capital × time ratio',
    note: 'Ensures compound partnerships weight each partner’s investment duration.',
  },

  // Arithmetic
  {
    branch: 'Arithmetic',
    name: 'Simple Interest',
    bn: 'সরল সুদকষা',
    wrong: 'Treats months as years',
    right: 'I = (P × R × T) / 100',
    note: 'Checks unit conversion of time into years and separates interest from amount.',
  },
  {
    branch: 'Arithmetic',
    name: 'Compound Interest & Growth Rate',
    bn: 'চক্রবৃদ্ধি সুদ ও সমহার বৃদ্ধি বা হ্রাস',
    wrong: 'Uses P × R × n/100',
    right: 'A = P(1 + R/100)ⁿ',
    note: 'Handles half-yearly compounding, population growth, and depreciation.',
  },

  // Geometry
  {
    branch: 'Geometry',
    name: 'Theorems Related to Circle',
    bn: 'বৃত্ত সম্পর্কিত উপপাদ্য',
    wrong: 'Assumes any chord = diameter',
    right: 'Perpendicular from center bisects chord',
    note: 'Sharpens theorem reasoning with exact chord-to-center distance properties.',
  },
  {
    branch: 'Geometry',
    name: 'Angles in a Circle',
    bn: 'বৃত্তস্থ কোণ সম্পর্কিত উপপাদ্য',
    wrong: 'Central = inscribed angle',
    right: 'Central = 2 × inscribed angle',
    note: 'Fixes half-vs-double confusion and angle-in-a-semicircle proofs.',
  },
  {
    branch: 'Geometry',
    name: 'Cyclic Quadrilateral',
    bn: 'বৃত্তস্থ চতুর্ভুজ সম্পর্কিত উপপাদ্য',
    wrong: 'Opposite angles are equal',
    right: 'Opposite angles sum to 180°',
    note: 'Practices supplementary opposite angles and exterior angle equality.',
  },
  {
    branch: 'Geometry',
    name: 'Tangent to a Circle',
    bn: 'বৃত্তের স্পর্শক সম্পর্কিত উপপাদ্য',
    wrong: 'Tangent crosses at 60°',
    right: 'Radius ⊥ tangent (90°)',
    note: 'Reinforces equal tangent lengths from an external point and contact geometry.',
  },
  {
    branch: 'Geometry',
    name: 'Similarity of Triangles',
    bn: 'সদৃশতা',
    wrong: 'Mixes non-corresponding sides',
    right: 'Matches angle-ordered side ratios',
    note: 'Applies Thales theorem, AAA/SAS similarity, and right-triangle ratios.',
  },

  // Constructions
  {
    branch: 'Constructions',
    name: 'Circumcircle & Incircle',
    bn: 'ত্রিভুজের পরিবৃত্ত ও অন্তর্বৃত্ত অঙ্কন',
    wrong: 'Confuses side & angle bisectors',
    right: 'Perp bisectors → circum; angle → in',
    note: 'Keeps compass centers clear between circumcircle and incircle tasks.',
  },
  {
    branch: 'Constructions',
    name: 'Construction of Tangent to a Circle',
    bn: 'বৃত্তের স্পর্শক অঙ্কন',
    wrong: 'Draws tangent from center',
    right: 'Bisects OP for semicircle cut',
    note: 'Guides accurate construction from a point on or outside the circle.',
  },
  {
    branch: 'Constructions',
    name: 'Mean Proportional (Geometric Mean)',
    bn: 'মধ্যসমানুপাতী নির্ণয়',
    wrong: 'Uses (a + b) / 2',
    right: '√(ab) via semicircle altitude',
    note: 'Connects geometric construction directly to the algebraic square root.',
  },

  // Mensuration
  {
    branch: 'Mensuration',
    name: 'Cuboid & Cube',
    bn: 'আয়তঘন ও ঘনক',
    wrong: 'Confuses volume & TSA units',
    right: 'V = lbh · TSA = 2(lb+bh+hl)',
    note: 'Fixes open-box vs closed-box surface area and cubic unit traps.',
  },
  {
    branch: 'Mensuration',
    name: 'Right Circular Cylinder',
    bn: 'লম্ব বৃত্তাকার চোঙ',
    wrong: 'Forgets 2πr² in TSA',
    right: 'CSA = 2πrh · V = πr²h',
    note: 'Distinguishes hollow pipes from solid cylinders and uses r, not d.',
  },
  {
    branch: 'Mensuration',
    name: 'Right Circular Cone',
    bn: 'লম্ব বৃত্তাকার শঙ্কু',
    wrong: 'Uses height h in CSA = πrl',
    right: 'l = √(r² + h²) · V = ⅓πr²h',
    note: 'Prevents mixing up slant height (l) with perpendicular height (h).',
  },
  {
    branch: 'Mensuration',
    name: 'Sphere & Hemisphere',
    bn: 'গোলক ও অর্ধগোলক',
    wrong: 'Hemisphere TSA = 2πr²',
    right: 'Hemisphere TSA = 3πr²',
    note: 'Catches the missing flat circular base on solid hemispheres.',
  },
  {
    branch: 'Mensuration',
    name: 'Combined Solid Objects',
    bn: 'বিভিন্ন ঘনবস্তু সংক্রান্ত সমস্যা',
    wrong: 'Sums both hidden faces',
    right: 'Conserves volume when recasting',
    note: 'Solves melting, recasting, and real-life composite solid problems.',
  },

  // Trigonometry
  {
    branch: 'Trigonometry',
    name: 'Measurement of Angles',
    bn: 'কোণ পরিমাপের ধারণা',
    wrong: '1 rad = 1°',
    right: 'π rad = 180° · s = rθ',
    note: 'Converts smoothly between sexagesimal degrees and circular radians.',
  },
  {
    branch: 'Trigonometry',
    name: 'Trig Ratios & Identities',
    bn: 'ত্রিকোণমিতিক অনুপাত ও অভেদাবলি',
    wrong: 'sin²θ − cos²θ = 1',
    right: 'sin²θ + cos²θ = 1',
    note: 'Fixes opposite/adjacent swaps and reciprocal identity mistakes.',
  },
  {
    branch: 'Trigonometry',
    name: 'Complementary Angles',
    bn: 'পূরক কোণের ত্রিকোণমিতিক অনুপাত',
    wrong: 'sin(90° − θ) = sin θ',
    right: 'sin(90° − θ) = cos θ',
    note: 'Pairs sine-cosine, tangent-cotangent, and secant-cosecant cleanly.',
  },
  {
    branch: 'Trigonometry',
    name: 'Heights & Distances',
    bn: 'উচ্চতা ও দূরত্ব',
    wrong: 'Flips elevation & depression',
    right: 'Angles measured from horizontal',
    note: 'Draws clean right triangles before picking tan, sin, or cos.',
  },

  // Statistics
  {
    branch: 'Statistics',
    name: 'Mean, Median, Ogive & Mode',
    bn: 'রাশিবিজ্ঞান: গড়, মধ্যমা, ওজাইভ, সংখ্যাগুরুমান',
    wrong: 'Uses raw freq for median class',
    right: 'Uses cumulative frequency & class boundary',
    note: 'Covers step-deviation mean, median formula, ogive intersection, and mode.',
  },
];

const TOPIC_BRANCHES = [
  'All',
  'Foundations',
  'Algebra',
  'Arithmetic',
  'Geometry',
  'Constructions',
  'Mensuration',
  'Trigonometry',
  'Statistics',
];

const STEPS = [
  {
    icon: MessageSquareText,
    title: '1. Practice with Reasoning',
    desc: 'Students solve focused problems and write a short note explaining why they chose their answer—in English or Bengali.',
  },
  {
    icon: Brain,
    title: '2. Pinpoint the Real Mistake',
    desc: 'Instead of only marking right or wrong, Smriti remembers the specific concept gap behind every slip.',
  },
  {
    icon: Repeat,
    title: '3. Smart Follow-Up Check-Ins',
    desc: 'Two right answers with clear reasoning unlock 3-day and 7-day check-ins so the fix actually sticks.',
  },
  {
    icon: ClipboardCheck,
    title: '4. Tomorrow’s Class Plan',
    desc: 'Teachers see the top mistakes across their whole batch and get a ready-to-teach 45-minute remediation plan.',
  },
];

const FAQS = [
  {
    q: 'Do teachers need any coding to upload syllabus or questions?',
    a: 'No. Teachers upload syllabus files, add or bulk-import questions and answers via CSV/JSON, manage common mistakes, and add students straight from the Teacher Dashboard.',
  },
  {
    q: 'Can students learn in both English and Bengali?',
    a: 'Yes. Every question, hint, worked solution, and common mistake label supports English and বাংলা with one-click switching.',
  },
  {
    q: 'How is student privacy handled for under-18 learners?',
    a: 'Students sign in with phone verification, and parent or guardian permission is recorded before saving practice answers. Families can withdraw permission and delete all saved history at any time.',
  },
  {
    q: 'What happens when the tutor isn’t sure about a student’s explanation?',
    a: 'Unclear explanations are never saved as confirmed mistakes. They wait in the teacher’s Review Queue so the educator can confirm or adjust the label in one click.',
  },
];

const NAV_ITEMS = [
  { label: 'Home', href: '#home' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Topics', href: '#topics' },
  { label: 'Schools', href: '#for-schools' },
  { label: 'FAQ', href: '#faq' },
];

const PAPER_CARD = 'modern-card rounded-2xl';

export const IntroLandingPage: React.FC<IntroLandingPageProps> = ({
  theme,
  onToggleTheme,
  onSignIn,
  onSignUp,
}) => {
  const isDark = theme === 'dark';
  const [activeBranch, setActiveBranch] = useState<string>('All');
  const pageRef = useRef<HTMLDivElement>(null);
  const topicsTrackRef = useRef<HTMLDivElement>(null);
  const { scrolled } = useScrollReveal(pageRef);

  const visibleTopics =
    activeBranch === 'All' ? TOPICS : TOPICS.filter((t) => t.branch === activeBranch);

  const scrollTopics = (dir: -1 | 1) => {
    topicsTrackRef.current?.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  return (
    <div
      ref={pageRef}
      id="home"
      className="relative min-h-screen overflow-x-clip text-[#1f2937] transition-colors duration-300 dark:text-slate-100"
    >
      {/* Decorative top aurora (absolute, not fixed — zero scroll repaint cost) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px]"
        style={{
          background: isDark
            ? 'radial-gradient(ellipse 65% 55% at 50% -10%, rgba(251,191,36,0.14), rgba(56,189,248,0.06) 50%, transparent 80%)'
            : 'radial-gradient(ellipse 65% 55% at 50% -10%, rgba(245,158,11,0.11), rgba(235,222,199,0.22) 55%, transparent 82%)',
        }}
      />

      {/* Header with GooeyNav & ThemeToggle */}
      <header
        className={`smriti-header sticky top-0 z-30 border-b border-[#e3dac7]/90 bg-[#f7f4ee]/96 dark:border-white/10 dark:bg-[#0c1017]/96 ${
          scrolled ? 'scrolled border-[#d8ceb8] dark:border-white/15' : ''
        }`}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 pb-2.5 pt-3 sm:gap-4 sm:px-6 sm:pb-3.5 sm:pt-7">
          <a href="#home" className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <BorderGlow
              edgeSensitivity={30}
              glowColor="40 80 80"
              backgroundColor="#1f2937"
              borderRadius={12}
              glowRadius={24}
              glowIntensity={1}
              coneSpread={28}
              animated={false}
              colors={['#c084fc', '#f472b6', '#38bdf8']}
              className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-[1.1]"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-[10.5px] bg-[#1f2937] text-amber-300 shadow-sm sm:h-9 sm:w-9">
                <Brain className="h-4 w-4 sm:h-5 sm:w-5" />
              </div>
            </BorderGlow>
            <div className="flex items-baseline">
              <span className="font-display text-sm font-bold tracking-tight text-[#171717] sm:text-base">
                Smriti
              </span>
              <span className="ml-1.5 text-sm font-medium text-[#a15513]">স্মৃতি</span>
            </div>
          </a>

          <div className="hidden md:block">
            <GooeyNav
              items={NAV_ITEMS}
              initialActiveIndex={0}
              theme={isDark ? 'dark' : 'light'}
              size="md"
              frame
              particleCount={15}
              spread={56}
              animationTime={600}
              timeVariance={300}
              gooeyness={0.5}
              wobble={0.5}
              hoverEffect
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />

            <button
              type="button"
              onClick={onSignUp}
              className="smriti-btn-hover inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl border border-[#d8d0c0] bg-[#fffdf8]/85 px-3 py-1.5 text-xs font-semibold text-[#1f2937] shadow-xs hover:border-[#a15513] hover:text-[#a15513] dark:border-white/12 dark:bg-[#1a2230] dark:text-slate-100 dark:hover:border-amber-400/50 dark:hover:text-amber-300 sm:px-3.5 sm:py-2"
            >
              Sign Up
            </button>

            <div className="relative">
              {/* Small cursive "Already registered" with flying dotted line & arrow pointing to Sign In (desktop/tablet) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-6 right-1 hidden items-end gap-1 whitespace-nowrap text-[#a15513] sm:flex"
              >
                <span
                  className="text-[11px] italic tracking-wide"
                  style={{ fontFamily: '"Fraunces", "Georgia", cursive' }}
                >
                  Already registered
                </span>
                <svg width="26" height="20" viewBox="0 0 26 20" fill="none" className="translate-y-1">
                  <path
                    d="M2 3 C12 2, 18 7, 19 16"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeDasharray="2.5 2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M15.5 13.5 L19 17 L22 13"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              <button
                type="button"
                onClick={onSignIn}
                className="smriti-btn-hover inline-flex min-h-[36px] items-center gap-1 whitespace-nowrap rounded-xl bg-[#1f2937] px-3 py-1.5 text-xs font-semibold text-[#fffdf8] shadow-[0_8px_18px_-8px_rgba(31,41,55,0.45)] hover:bg-[#111827] dark:bg-amber-400 dark:text-[#0c1017] dark:hover:bg-amber-300 sm:gap-1.5 sm:px-4 sm:py-2"
              >
                Sign In
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile section jump strip */}
        <nav
          aria-label="Page sections"
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-[#e3dac7]/60 px-4 py-2 md:hidden"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="shrink-0 whitespace-nowrap rounded-full border border-[#e3dac7] bg-[#fffdf9]/80 px-3 py-1 text-[11px] font-semibold text-[#57534e] transition active:bg-[#1f2937] active:text-[#fffdf8]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* HERO */}
        <section className="pb-12 pt-7 sm:pb-16 sm:pt-10 lg:pt-14">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="relative z-20 lg:col-span-7">
              <span
                className="hero-rise inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-[#b45309] sm:text-xs"
                style={{ '--d': '0ms' } as React.CSSProperties}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                Adaptive Math Tutoring · WBBSE Madhyamik
              </span>

              <div
                className="hero-rise relative z-30 mt-5 h-[132px] w-full overflow-visible sm:mt-4 sm:h-[200px] lg:h-[240px]"
                style={{ '--d': '70ms' } as React.CSSProperties}
              >
                <TechText
                  text="Smriti"
                  fontWeight={600}
                  fontSize={150}
                  reveal="letter"
                  dashLength={4}
                  dashGap={2}
                  specks={12}
                  intro="none"
                  introDuration={2}
                  clickKick
                  guides={false}
                  fontFamily=""
                  letterSpacing={-0.05}
                  accentColor={isDark ? '#fbbf24' : '#b45309'}
                  reach={200}
                  softness={0.7}
                  lineStyle="dashed"
                  strokeWidth={1.5}
                  speed={1}
                  bounce={0.4}
                  selection
                  labels
                  color={isDark ? '#f1f5f9' : '#1e293b'}
                  align="left"
                  draggable
                  sweep
                />
              </div>

              <p
                className="hero-rise mt-2 max-w-xl text-[15px] leading-relaxed text-[#475569] sm:text-lg"
                style={{ '--d': '140ms' } as React.CSSProperties}
              >
                Most practice apps forget <em>why</em> you got a question wrong.{' '}
                <strong className="text-[#171717]">Smriti</strong> remembers the exact thought behind every mistake—so students fix gaps for good and teachers know what to teach tomorrow.
              </p>

              <div
                className="hero-rise mt-6 flex flex-col gap-2.5 sm:mt-7 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3"
                style={{ '--d': '210ms' } as React.CSSProperties}
              >
                <button
                  type="button"
                  onClick={onSignUp}
                  className="smriti-btn-hover inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1e293b] px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#0f172a] dark:bg-amber-400 dark:text-[#0c1017] dark:hover:bg-amber-300 sm:w-auto"
                >
                  Create Free Account
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="smriti-btn-hover inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#d8d0c0] bg-white px-5 py-3 text-sm font-semibold text-[#334155] hover:border-[#1e293b] sm:w-auto"
                >
                  Sign In
                </button>
              </div>

              <div
                className="hero-rise mt-7 grid max-w-lg grid-cols-3 gap-2.5 border-t border-[#e6e1d6] pt-5 sm:mt-8 sm:gap-4 sm:pt-6"
                style={{ '--d': '280ms' } as React.CSSProperties}
              >
                <div>
                  <p className="font-display text-lg font-bold text-[#171717] sm:text-2xl">20+</p>
                  <p className="text-[11px] leading-snug text-[#64748b] sm:text-xs">Madhyamik mistakes mapped</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-[#171717] sm:text-2xl">1,600</p>
                  <p className="text-[11px] leading-snug text-[#64748b] sm:text-xs">Tagged practice questions</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-[#171717] sm:text-2xl">EN / বাংলা</p>
                  <p className="text-[11px] leading-snug text-[#64748b] sm:text-xs">Bilingual hints &amp; solutions</p>
                </div>
              </div>
            </div>

            <div
              className="hero-rise relative z-10 mx-auto flex w-full max-w-[340px] flex-col items-center sm:max-w-[420px] lg:col-span-5 lg:max-w-none"
              style={{ '--d': '120ms' } as React.CSSProperties}
            >
              {/* Soft spotlight behind paper sheet in dark mode (pure gradient, zero blur filter) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 -z-10 rounded-full opacity-0 transition-opacity duration-300 dark:opacity-100"
                style={{
                  background:
                    'radial-gradient(circle, rgba(251,191,36,0.14) 0%, rgba(56,189,248,0.06) 42%, transparent 70%)',
                }}
              />
              <Suspense fallback={<PaperFallback />}>
                <PaperCrumple
                  src="/paper-note.svg"
                  alt="Crumple this math mistake — Smriti remembers why it happened"
                  width={400}
                  height={400}
                  sceneHeight={340}
                  releaseBehavior="restore"
                  crumpleAmount={0.85}
                  crumpleDuration={0.55}
                  releaseDuration={0.4}
                  foldCount={6}
                  foldSharpness={0.6}
                  wrinkleDepth={0.65}
                  creaseStrength={0.18}
                  paperColor="#f4f0e8"
                  paperTexture={0.24}
                  draggable
                  returnToOrigin
                  imageFit="contain"
                  roughness={0.92}
                  lightIntensity={1.8}
                  lightAngle={-35}
                  shadow
                  shadowOpacity={0.16}
                  dragRotation={10}
                  dragRadius={160}
                  rotation={-4}
                  seed={7}
                  detail={36}
                  disabled={false}
                />
              </Suspense>
              <p className="mt-1 text-center text-xs text-[#64748b]">
                Go ahead—grab and crumple that mistake.
              </p>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS */}
        <section id="how-it-works" className="border-t border-[#e6e1d6] py-12 sm:py-16">
          <div data-reveal className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-[#b45309]">
              How It Works
            </span>
            <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">
              Turning everyday mistakes into lasting understanding
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#64748b]">
              A calm four-step rhythm designed for busy students and large coaching batches.
            </p>
          </div>

          <div data-stagger className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
            {STEPS.map((s, idx) => (
              <div
                key={s.title}
                style={{ '--i': idx } as React.CSSProperties}
                className={`${PAPER_CARD} smriti-card-hover p-5 hover:border-[#c8b89b] hover:shadow-[0_18px_36px_-16px_rgba(68,52,32,0.22)]`}
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-[#b45309]">
                  <s.icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-bold text-[#171717]">{s.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#64748b]">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* TOPICS COVERED (Full WBBSE Madhyamik "Ganit Prakash" syllabus — horizontal scroll) */}
        <section id="topics" className="border-t border-[#e6e1d6] py-12 sm:py-16">
          <div data-reveal className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-wider text-[#b45309]">
                Curriculum Coverage · Full WBBSE Madhyamik Syllabus
              </span>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">
                Built around the mistakes that actually cost marks
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#64748b]">
                Covers all branches of WBBSE Madhyamik mathematics (Ganit Prakash) plus core foundations—and teachers can add new ones anytime.
              </p>
            </div>

            {/* Horizontal scroll buttons */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollTopics(-1)}
                aria-label="Scroll topics left"
                className="smriti-btn-hover inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#d8d0c0] bg-[#fffdf9] text-[#1f2937] shadow-xs hover:border-[#a15513] hover:text-[#a15513]"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => scrollTopics(1)}
                aria-label="Scroll topics right"
                className="smriti-btn-hover inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#d8d0c0] bg-[#fffdf9] text-[#1f2937] shadow-xs hover:border-[#a15513] hover:text-[#a15513]"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Branch filter pills — single-row scroll on mobile, wrap on desktop */}
          <div
            data-reveal
            className="no-scrollbar mt-5 flex flex-nowrap gap-2 overflow-x-auto pb-1 sm:mt-6 sm:flex-wrap sm:overflow-visible"
          >
            {TOPIC_BRANCHES.map((branch) => {
              const active = activeBranch === branch;
              const count =
                branch === 'All'
                  ? TOPICS.length
                  : TOPICS.filter((t) => t.branch === branch).length;
              return (
                <button
                  key={branch}
                  type="button"
                  onClick={() => {
                    setActiveBranch(branch);
                    topicsTrackRef.current?.scrollTo({ left: 0, behavior: 'smooth' });
                  }}
                  className={`smriti-btn-hover shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${
                    active
                      ? 'bg-[#1f2937] text-[#fffdf8] shadow-xs dark:bg-amber-400 dark:text-[#0c1017]'
                      : 'border border-[#e3dac7] bg-[#fffdf9]/80 text-[#57534e] hover:border-[#a15513] hover:text-[#1f2937] dark:border-white/10 dark:bg-[#1a2230]/80 dark:text-slate-300 dark:hover:border-amber-400/50 dark:hover:text-amber-300'
                  }`}
                >
                  {branch} <span className="opacity-65">({count})</span>
                </button>
              );
            })}
          </div>

          {/* Horizontal scrollable card strip */}
          <div
            ref={topicsTrackRef}
            data-stagger
            className="subtle-scroll mt-5 flex snap-x snap-mandatory gap-3.5 overflow-x-auto pb-4 pt-1 sm:mt-6 sm:gap-4"
          >
            {visibleTopics.map((topic, idx) => (
              <div
                key={topic.name}
                style={{ '--i': Math.min(idx, 6) } as React.CSSProperties}
                className={`${PAPER_CARD} smriti-card-hover w-[82vw] max-w-[320px] shrink-0 snap-start p-5 hover:border-[#c8b89b] hover:shadow-[0_18px_36px_-16px_rgba(68,52,32,0.22)]`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#a15513]">
                    {topic.branch}
                  </span>
                  <span className="truncate text-[11px] font-semibold text-[#b45309]">
                    {topic.bn}
                  </span>
                </div>
                <h3 className="mt-2 text-base font-bold text-[#171717]">{topic.name}</h3>
                <div className="mt-3 space-y-1.5 rounded-xl bg-[#faf8f4] p-3 text-xs">
                  <p className="font-medium text-rose-700">✗ {topic.wrong}</p>
                  <p className="font-semibold text-emerald-700">✓ {topic.right}</p>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#64748b]">{topic.note}</p>
              </div>
            ))}
          </div>
        </section>

        {/* STUDENTS & TEACHERS */}
        <section id="for-schools" className="border-t border-[#e6e1d6] py-12 sm:py-16">
          <div data-stagger className="grid gap-5 sm:gap-6 lg:grid-cols-2">
            <div
              style={{ '--i': 0 } as React.CSSProperties}
              className={`${PAPER_CARD} smriti-card-hover p-5 hover:border-[#c8b89b] hover:shadow-[0_18px_36px_-16px_rgba(68,52,32,0.22)] sm:p-7`}
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <BookOpen className="h-5 w-5" />
              </div>
              <h3 className="font-display text-xl font-bold text-[#171717]">For Students</h3>
              <p className="mt-1 text-xs text-[#64748b]">
                Practice at your own pace without repeating things you already know.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-[#334155]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Questions focus on your active mistakes and fade away once mastered.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Clear step-by-step hints and worked solutions in English and বাংলা.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>Transparent learning notes you can inspect or erase anytime.</span>
                </li>
              </ul>
            </div>

            <div
              style={{ '--i': 1 } as React.CSSProperties}
              className={`${PAPER_CARD} smriti-card-hover p-5 hover:border-[#c8b89b] hover:shadow-[0_18px_36px_-16px_rgba(68,52,32,0.22)] sm:p-7`}
            >
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-[#b45309]">
                <Users className="h-5 w-5" />
              </div>
              <h3 className="font-display text-xl font-bold text-[#171717]">For Teachers</h3>
              <p className="mt-1 text-xs text-[#64748b]">
                Run your entire class from one clean dashboard—no technical setup needed.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-[#334155]">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]" />
                  <span>Upload your syllabus, questions, and answers straight from the website.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]" />
                  <span>Review unclear student explanations and adjust mistake labels in one click.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#b45309]" />
                  <span>Get a ready 45-minute lesson plan based on real class-wide gaps.</span>
                </li>
              </ul>
            </div>
          </div>

          <div
            data-reveal
            className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 text-xs text-emerald-950"
          >
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" />
            <span>
              <strong>Designed for student safety:</strong> School-verified phone sign-in, parent or guardian permission for under-18 learners, and instant history deletion whenever requested.
            </span>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-[#e6e1d6] py-12 sm:py-16">
          <div data-reveal className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-wider text-[#b45309]">FAQ</span>
            <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-[#171717] sm:text-3xl">
              Common questions
            </h2>
          </div>

          <div data-stagger className="mt-6 grid gap-4 sm:mt-8 md:grid-cols-2">
            {FAQS.map((item, idx) => (
              <div
                key={item.q}
                style={{ '--i': idx } as React.CSSProperties}
                className={`${PAPER_CARD} smriti-card-hover p-5 hover:border-[#c8b89b]`}
              >
                <h3 className="text-sm font-bold text-[#171717]">{item.q}</h3>
                <p className="mt-2 text-xs leading-relaxed text-[#64748b]">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CLOSING CTA */}
        <section
          data-reveal
          className={`${PAPER_CARD} mb-12 mt-4 rounded-3xl p-6 text-center sm:mb-16 sm:p-12`}
        >
          <h2 className="font-display text-2xl font-bold text-[#171717] sm:text-3xl">
            Ready to turn mistakes into mastery?
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-[#64748b]">
            Sign in with your phone number to start practicing or open your teacher dashboard.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:gap-3">
            <button
              type="button"
              onClick={onSignUp}
              className="smriti-btn-hover inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1e293b] px-7 py-3 text-sm font-semibold text-white hover:bg-[#0f172a] dark:bg-amber-400 dark:text-[#0c1017] dark:hover:bg-amber-300 sm:w-auto"
            >
              Sign Up Free
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onSignIn}
              className="smriti-btn-hover inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#d8d0c0] bg-white px-6 py-3 text-sm font-semibold text-[#334155] hover:border-[#1e293b] sm:w-auto"
            >
              Sign In
            </button>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e6e1d6] bg-white px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6 text-center text-xs text-[#94a3b8] dark:border-white/10 dark:bg-[#0c1017]/90">
        Smriti স্মৃতি · Adaptive Mathematics Tutoring for Students &amp; Teachers
      </footer>
    </div>
  );
};
