export type Language = 'en' | 'bn';

export type UserRole = 'student' | 'teacher';

export interface BilingualText {
  en: string;
  bn: string;
}

export interface MisconceptionDef {
  id: string;
  topic: string;
  topicLabel: BilingualText;
  title: BilingualText;
  summary: BilingualText;
  shortTag: BilingualText;
  whyItMatters: BilingualText;
  exampleWrong: string;
  exampleRight: string;
  remediationTip: BilingualText;
  correctConceptKeywords: string[];
  wrongReasoningKeywords: string[];
  approved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface ProblemOption {
  value: string;
  label: BilingualText;
  triggersMisconception?: string;
}

export interface ProblemDef {
  id: string;
  topic: string;
  topicLabel: BilingualText;
  misconceptionId: string;
  difficulty: 'foundation' | 'target' | 'mastery-check';
  prompt: BilingualText;
  expression: string;
  options: ProblemOption[];
  correctAnswer: string;
  expectedReasoningHint: BilingualText;
  workedSolution: BilingualText;
  wrongHint: BilingualText;
  defaultWrongReasoning: BilingualText;
  defaultRightReasoning: BilingualText;
}

export interface AuthUser {
  id: string;
  phone: string;
  role: UserRole;
  name: string;
  nameBn: string;
  grade: string;
  gradeBn: string;
  batchId: string;
  targetExam: string;
  avatarInitials: string;
  isMinor: boolean;
  geniffySpace: string;
  sessionDay: number;
  demoSteps: {
    saved: boolean;
    returned: boolean;
    retrieved: boolean;
    continued: boolean;
  };
}

export type MisconceptionStatus = 'active' | 'recheck_pending' | 'retired';

export interface MisconceptionStateRow {
  userId: string;
  misconceptionId: string;
  topic: string;
  status: MisconceptionStatus;
  streak: number;
  failCount: number;
  recheckStage: 0 | 3 | 7;
  recheckDueAt: string | null;
  geniffySourceId: string | null;
  geniffyMemoryId: number | null;
  lastSeenAt: string;
  updatedAt: string;
}

export interface ConsentRecord {
  id: string;
  userId: string;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: string | null;
  purpose: string;
  isMinorConsent: boolean;
  consentVersion: string;
  status: 'active' | 'withdrawn';
  grantedAt: string;
  withdrawnAt: string | null;
}

export interface ReasoningAnalysis {
  tag: string; // misconceptionId | 'correct_concept' | 'unclear'
  isCorrectConcept: boolean;
  confidence: number; // 0..1
  rationale: string;
  provider: 'gemini' | 'openai' | 'heuristic';
  needsTeacherReview: boolean;
}
