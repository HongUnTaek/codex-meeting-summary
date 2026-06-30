export type AnalysisResult = {
  summary: string[];
  decisions: string[];
  decisionNeeded: string[];
  discussions: string[];
  schedules: string[];
  actionItems: string[];
  stats: {
    sentenceCount: number;
  };
};

const decisionKeywords = ["결정", "확정", "하기로", "진행하기로", "반영하기로", "채택", "합의"];
const decisionNeededKeywords = ["결정 필요", "정해야", "선택해야", "의사결정", "컨펌", "승인"];
const discussionKeywords = ["논의", "검토", "고민", "추가 확인", "확인 필요", "재논의", "이슈"];
const scheduleKeywords = [
  "일정",
  "마감",
  "기한",
  "이번주",
  "다음주",
  "오늘",
  "내일",
  "월요일",
  "화요일",
  "수요일",
  "목요일",
  "금요일",
  "주말",
  "까지",
];
const actionKeywords = ["TODO", "액션", "해야", "진행", "담당", "처리", "작성", "공유", "수정", "준비"];

function normalizeLine(line: string) {
  return line
    .replace(/^#{1,6}\s*/, "")
    .replace(/^[-*+]\s*/, "")
    .replace(/^\d+[.)]\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function splitIntoSentences(text: string) {
  const sentenceCandidates = text
    .split(/\n+|(?<=[.!?。！？])\s+/)
    .map(normalizeLine)
    .filter(Boolean);

  return Array.from(new Set(sentenceCandidates));
}

function includesAny(value: string, keywords: string[]) {
  const upperValue = value.toUpperCase();
  return keywords.some((keyword) => upperValue.includes(keyword.toUpperCase()));
}

function takeMatches(sentences: string[], keywords: string[], limit = 5) {
  return sentences.filter((sentence) => includesAny(sentence, keywords)).slice(0, limit);
}

function makeSummary(sentences: string[], decisions: string[], actionItems: string[]) {
  const importantSentences = [...decisions, ...actionItems, ...sentences].filter(Boolean);
  return Array.from(new Set(importantSentences)).slice(0, 3);
}

export function analyzeMeetingText(text: string): AnalysisResult {
  const sentences = splitIntoSentences(text);
  const decisions = takeMatches(sentences, decisionKeywords);
  const decisionNeeded = takeMatches(sentences, decisionNeededKeywords);
  const discussions = takeMatches(sentences, discussionKeywords);
  const schedules = takeMatches(sentences, scheduleKeywords);
  const actionItems = takeMatches(sentences, actionKeywords, 8);

  return {
    summary: makeSummary(sentences, decisions, actionItems),
    decisions,
    decisionNeeded,
    discussions,
    schedules,
    actionItems,
    stats: {
      sentenceCount: sentences.length,
    },
  };
}
