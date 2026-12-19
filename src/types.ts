export type Language = 'en' | 'bn';

export interface BilingualText {
  en: string;
  bn: string;
}

export interface StudentSummary {
  id: string;
  name: string;
  nameBn: string;
  grade: string;
  gradeBn: string;
  batch: string;
  targetExam: string;
  avatarInitials: string;
  spaceName: string;
  activeMisconceptions: string[];
  masteredMisconceptions: string[];
  streakByMisconception: Record<string, number>;
  totalAttempts: number;
  sessionDay: number;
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
  batchCountHint: number;
}

export interface MemoryItem {
  id: string;
  text: string;
  createdAt: string;
  status: 'active' | 'corrected' | 'superseded';
  topic?: string;
  misconceptionId?: string;
  replacedBy?: string;
  previousText?: string;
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
  memoryMode: 'live' | 'preview';
  llmMode: 'gemini' | 'openai' | 'adaptive-engine';
  currentProblem: Problem;
  activeMisconception: Misconception | null;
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

export interface AttemptResult {
  isCorrect: boolean;
  detectedMisconception: Misconception | null;
  masteredNow: boolean;
  masteryStreak: number;
  feedbackMessage: BilingualText;
  workedSolution: BilingualText;
  savedMemory: {
    id: string;
    sourceId: string;
    text: string;
    requestId: string;
  };
  correctionEvent: {
    oldMemoryId: string;
    oldText: string;
    newText: string;
    requestId: string;
  } | null;
  state: SessionState;
}

export interface TeacherBatchData {
  batchSpace: string;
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
    sampleStudents: string[];
    activeStudents: string[];
    masteredStudents: string[];
    sharePct: number;
    recommendedMinutes: number;
  }[];
  tomorrowPlan: {
    title: BilingualText;
    blocks: {
      duration: string;
      focus: BilingualText;
      reason: BilingualText;
      misconceptionId: string;
    }[];
  };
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
