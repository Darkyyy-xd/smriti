export type Language = 'en' | 'bn';
export type UserRole = 'student' | 'teacher';

export interface BilingualText {
  en: string;
  bn: string;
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

export interface StudentSummary {
  id: string;
  name: string;
  nameBn: string;
  phone?: string;
  rollNumber?: number | null;
  grade: string;
  gradeBn?: string;
  batch: string;
  batchId?: string;
  targetExam?: string;
  avatarInitials: string;
  spaceName?: string;
  isMinor?: boolean;
  activeMisconceptions: string[];
  recheckPendingMisconceptions?: string[];
  recheckPending?: string[];
  masteredMisconceptions?: string[];
  retiredMisconceptions?: string[];
  streakByMisconception?: Record<string, number>;
  totalAttempts: number;
  sessionDay: number;
  isRosterOnly?: boolean;
  details?: string;
}

export interface StudentProfileData {
  student: {
    id: string;
    name: string;
    nameBn: string;
    phone: string;
    rollNumber: number | null;
    grade: string;
    gradeBn: string;
    batchId: string;
    batchName: string;
    targetExam: string;
    avatarInitials: string;
    isMinor: boolean;
    sessionDay: number;
    joinedAt: string;
    isRosterOnly?: boolean;
    details?: string;
  };
  states: Array<{
    misconceptionId: string;
    topic: string;
    status: 'active' | 'recheck_pending' | 'retired';
    streak: number;
    failCount: number;
    recheckStage: number;
    lastSeenAt: string;
  }>;
  attempts: Array<{
    id: string;
    problemId: string;
    expression: string;
    prompt: BilingualText;
    correctAnswer: string;
    topic: string;
    selectedAnswer: string;
    isCorrect: boolean;
    reasoning: string;
    misconceptionId: string | null;
    reasoningTag: string;
    reasoningConfidence: number;
    reviewStatus: string;
    sessionDay: number;
    createdAt: string;
  }>;
  memorySummary: string;
  memoryContextText: string;
  memoryItems: MemoryItem[];
}

export interface Problem {
  id: string;
  topic: string;
  topicLabel: BilingualText;
  misconceptionId: string;
  difficulty: 'foundation' | 'target' | 'mastery-check';
  prompt: BilingualText;
  expression: string;
  options: {
    value: string;
    label: BilingualText;
    triggersMisconception?: string;
  }[];
  correctAnswer: string;
  expectedReasoningHint: BilingualText;
  workedSolution: BilingualText;
  wrongHint: BilingualText;
  defaultWrongReasoning: BilingualText;
  defaultRightReasoning: BilingualText;
}

export interface Misconception {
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
  approved: boolean;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface MemoryItem {
  id: string;
  numericId?: number;
  text: string;
  createdAt: string;
  status: 'active' | 'corrected' | 'superseded';
  topic?: string;
  misconceptionId?: string;
  sourceId?: string;
  kind: 'attempt' | 'misconception' | 'mastered' | 'syllabus' | 'note';
}

export interface MemoryLogEntry {
  timestamp: string;
  op: 'briefing' | 'context' | 'memories.add' | 'memories.correct' | 'memories.addFile' | 'forgetSpace' | 'sources.wait';
  space: string;
  requestId: string;
  summary: string;
  mode: 'live' | 'preview';
  latencyMs: number;
}

export interface SessionState {
  student: StudentSummary;
  consent: ConsentRecord | null;
  memoryMode: 'live' | 'preview';
  llmMode: 'gemini' | 'openai' | 'adaptive-engine';
  currentProblem: Problem;
  activeMisconception: Misconception | null;
  isRecheckDue: boolean;
  recheckStage: number;
  masteredList: Misconception[];
  briefingText: string;
  openingMessage: BilingualText;
  systemPromptPreview: string;
  demoSteps: {
    saved: boolean;
    returned: boolean;
    retrieved: boolean;
    continued: boolean;
  };
  syllabusLoaded: boolean;
  syllabusFilename: string | null;
  lastUpdated: string;
}

export interface ReasoningAnalysis {
  tag: string;
  isCorrectConcept: boolean;
  confidence: number;
  rationale: string;
  provider: 'gemini' | 'openai' | 'heuristic';
  needsTeacherReview: boolean;
}

export interface AttemptResult {
  attemptId: string;
  isCorrect: boolean;
  detectedMisconception: Misconception | null;
  reasoningAnalysis: ReasoningAnalysis;
  queuedForReview: boolean;
  masteredNow: boolean;
  masteryStatus: string;
  masteryStreak: number;
  recheckStage: number;
  feedbackMessage: BilingualText;
  workedSolution: BilingualText;
  savedMemory: {
    id: string;
    sourceId: string;
    memoryId: number | null;
    requestId: string;
  } | null;
  correctionEvent: {
    oldMemoryId: string;
    newSourceId: string | null;
    requestId: string;
    correctedExact: boolean;
  } | null;
  state: SessionState;
}

export interface ReviewQueueItem {
  attemptId: string;
  studentName: string;
  studentNameBn: string;
  problemId: string;
  expression: string;
  topic: string;
  selectedAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  reasoning: string;
  detectedMisconceptionId: string | null;
  reasoningTag: string;
  reasoningConfidence: number;
  reasoningRationale: string;
  needsTeacherReview: boolean;
  reviewStatus: string;
  createdAt: string;
}

export interface TeacherBatchData {
  batchSpace: string;
  batchName?: string;
  batchSize: number;
  memoryMode: 'live' | 'preview';
  syllabus: {
    loaded: boolean;
    filename: string | null;
    summary: string;
    uploadedAt: string | null;
  };
  clusters: {
    misconception: Misconception;
    studentCount: number;
    recheckPendingCount: number;
    retiredCount: number;
    attemptErrorCount: number;
    sharePct: number;
    recommendedMinutes: number;
    activeStudents: string[];
    retiredStudents: string[];
  }[];
  tomorrowPlan: {
    title: BilingualText;
    blocks: {
      duration: string;
      focus: BilingualText;
      reason: BilingualText;
      misconceptionId: string;
    }[];
  } | null;
  lastAggregatedAt: string | null;
  pendingReviewCount: number;
  recentStudents: StudentSummary[];
}

export interface MemoryInspectData {
  spaceName: string;
  memoryMode: 'live' | 'preview';
  briefing: string;
  contextText: string;
  items: MemoryItem[];
  batchSyllabusContext: string;
  logs: MemoryLogEntry[];
}
