import { NextRequest, NextResponse } from "next/server";
import type { AnalysisResult } from "@/lib/analyzeMeetingText";

export const runtime = "nodejs";

const startUploadEndpoint = "https://generativelanguage.googleapis.com/upload/v1beta/files";
const fileEndpoint = "https://generativelanguage.googleapis.com/v1beta";
const defaultGeminiModels = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-3.5-flash"];
const retryableStatuses = new Set([429, 500, 502, 503, 504]);

const textExtensions = [".txt", ".md"];
const mediaExtensions = [".mp4", ".m4a"];

const mimeByExtension: Record<string, string> = {
  ".md": "text/markdown",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".txt": "text/plain",
};

const resultShape = `{
  "summary": ["핵심 요약 문장"],
  "decisions": ["이미 결정된 사항"],
  "decisionNeeded": ["결정이 필요한 사항"],
  "discussions": ["추가 논의 또는 확인이 필요한 사항"],
  "schedules": ["일정, 마감, 날짜 관련 내용"],
  "actionItems": ["담당자와 할 일이 드러나는 액션 아이템"],
  "stats": { "sentenceCount": 0 }
}`;

const analysisResponseSchema = {
  type: "object",
  properties: {
    summary: {
      type: "array",
      items: { type: "string" },
    },
    decisions: {
      type: "array",
      items: { type: "string" },
    },
    decisionNeeded: {
      type: "array",
      items: { type: "string" },
    },
    discussions: {
      type: "array",
      items: { type: "string" },
    },
    schedules: {
      type: "array",
      items: { type: "string" },
    },
    actionItems: {
      type: "array",
      items: { type: "string" },
    },
    stats: {
      type: "object",
      properties: {
        sentenceCount: {
          type: "number",
        },
      },
      required: ["sentenceCount"],
    },
  },
  required: [
    "summary",
    "decisions",
    "decisionNeeded",
    "discussions",
    "schedules",
    "actionItems",
    "stats",
  ],
};

type GeminiFile = {
  name?: string;
  uri?: string;
  mimeType?: string;
  mime_type?: string;
};

type GeminiFileResponse = {
  file?: GeminiFile;
};

type GeminiTextPart = {
  text?: unknown;
};

type GeminiGenerateResponse = {
  candidates?: Array<{
    content?: {
      parts?: GeminiTextPart[];
    };
  }>;
};

function getExtension(fileName: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex === -1 ? "" : fileName.slice(dotIndex).toLowerCase();
}

function getFileKind(file: File) {
  const extension = getExtension(file.name);

  if (textExtensions.includes(extension)) {
    return "text";
  }

  if (mediaExtensions.includes(extension)) {
    return "media";
  }

  return null;
}

function getMimeType(file: File) {
  return file.type || mimeByExtension[getExtension(file.name)] || "application/octet-stream";
}

function getGeminiModels() {
  const configuredModel = process.env.GEMINI_MODEL?.trim();

  if (!configuredModel) {
    return defaultGeminiModels;
  }

  return Array.from(new Set([configuredModel, ...defaultGeminiModels]));
}

function getGenerateContentEndpoint(model: string) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

function sleep(ms: number) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function coerceStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function normalizeAnalysisResult(value: unknown): AnalysisResult | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const candidate = value as Partial<AnalysisResult>;
  const sentenceCount =
    typeof candidate.stats?.sentenceCount === "number"
      ? candidate.stats.sentenceCount
      : 0;

  return {
    summary: coerceStringArray(candidate.summary),
    decisions: coerceStringArray(candidate.decisions),
    decisionNeeded: coerceStringArray(candidate.decisionNeeded),
    discussions: coerceStringArray(candidate.discussions),
    schedules: coerceStringArray(candidate.schedules),
    actionItems: coerceStringArray(candidate.actionItems),
    stats: {
      sentenceCount,
    },
  };
}

function extractJsonObject(text: string) {
  const jsonBlock = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const source = jsonBlock?.[1] ?? text;
  const start = source.indexOf("{");
  const end = source.lastIndexOf("}");

  if (start === -1 || end === -1 || end <= start) {
    throw new Error("Gemini 응답에서 JSON 객체를 찾지 못했습니다.");
  }

  return JSON.parse(source.slice(start, end + 1));
}

function extractGenerateContentText(value: GeminiGenerateResponse) {
  return (
    value.candidates
      ?.flatMap((candidate) => candidate.content?.parts ?? [])
      .map((part) => (typeof part.text === "string" ? part.text : ""))
      .filter(Boolean)
      .join("\n") ?? ""
  );
}

function buildAnalysisPrompt(sourceLabel: string, participantContext: string, sourceContent?: string) {
  const participantInstruction = participantContext
    ? [
        "참석자/화자 매핑 참고:",
        participantContext,
        "위 정보에 참석자1=홍길동 같은 매핑이 있으면 모든 결과에서 익명 화자 라벨을 실제 이름으로 치환하세요.",
        "참석자 이름 목록만 있으면 발화 내용에서 합리적으로 연결되는 경우에만 실제 이름을 사용하세요.",
        "연결 근거가 부족한 담당자는 이름을 추측하지 말고 '담당자 미확인'으로 표시하세요.",
      ].join("\n")
    : [
        "실제 참석자 이름을 확인할 수 없으면 참석자1, 참석자2 같은 익명 라벨을 그대로 확정 이름처럼 쓰지 마세요.",
        "담당자를 특정할 수 없는 액션 아이템은 '담당자 미확인'으로 표시하세요.",
      ].join("\n");

  return [
    `${sourceLabel}를 한국어로 분석해 주세요.`,
    "반드시 설명 없이 유효한 JSON 객체 하나만 반환하세요.",
    "배열 항목은 원문을 그대로 복사하기보다 회의록 대시보드에 맞게 짧고 명확하게 정리하세요.",
    "회사 컨플루언스에 바로 붙여넣을 수 있도록 사람 이름, 결정사항, 담당자 표현을 명확하게 작성하세요.",
    "누락된 항목은 빈 배열로 두세요.",
    "stats.sentenceCount는 분석에 사용한 회의 발화 또는 문장 수를 추정해 숫자로 입력하세요.",
    participantInstruction,
    `반환 형식: ${resultShape}`,
    sourceContent ? "\n회의 텍스트:" : "",
    sourceContent ?? "",
  ].join("\n");
}

async function uploadFileToGemini(file: File, apiKey: string) {
  const mimeType = getMimeType(file);
  const startResponse = await fetch(`${startUploadEndpoint}?key=${apiKey}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Upload-Header-Content-Length": String(file.size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
    },
    body: JSON.stringify({
      file: {
        display_name: file.name,
      },
    }),
  });

  if (!startResponse.ok) {
    const errorText = await startResponse.text();
    throw new Error(`Gemini 파일 업로드 준비에 실패했습니다. (${startResponse.status}) ${errorText}`);
  }

  const uploadUrl = startResponse.headers.get("x-goog-upload-url");

  if (!uploadUrl) {
    throw new Error("Gemini 파일 업로드 URL을 받지 못했습니다.");
  }

  const uploadResponse = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(file.size),
      "X-Goog-Upload-Command": "upload, finalize",
      "X-Goog-Upload-Offset": "0",
    },
    body: await file.arrayBuffer(),
  });

  if (!uploadResponse.ok) {
    const errorText = await uploadResponse.text();
    throw new Error(`Gemini 파일 업로드에 실패했습니다. (${uploadResponse.status}) ${errorText}`);
  }

  const uploadData = (await uploadResponse.json()) as GeminiFileResponse;

  if (!uploadData.file?.uri) {
    throw new Error("Gemini 파일 URI를 받지 못했습니다.");
  }

  return {
    file: uploadData.file,
    mimeType: uploadData.file.mimeType ?? uploadData.file.mime_type ?? mimeType,
  };
}

async function deleteGeminiFile(fileName: string | undefined, apiKey: string) {
  if (!fileName) {
    return;
  }

  await fetch(`${fileEndpoint}/${fileName}?key=${apiKey}`, {
    method: "DELETE",
  }).catch(() => undefined);
}

async function requestGeminiAnalysis(
  apiKey: string,
  parts: Array<Record<string, unknown>>,
) {
  let lastError = "";

  for (const model of getGeminiModels()) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const geminiResponse = await fetch(`${getGenerateContentEndpoint(model)}?key=${apiKey}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: analysisResponseSchema,
            temperature: 0.2,
          },
        }),
      });

      if (!geminiResponse.ok) {
        const errorText = await geminiResponse.text();
        lastError = `Gemini API 분석 요청에 실패했습니다. model=${model} (${geminiResponse.status}) ${errorText}`;

        if (retryableStatuses.has(geminiResponse.status)) {
          await sleep(700 * (attempt + 1));
          continue;
        }

        throw new Error(lastError);
      }

      const geminiData = (await geminiResponse.json()) as GeminiGenerateResponse;
      const outputText = extractGenerateContentText(geminiData);
      const parsed = extractJsonObject(outputText);
      const analysis = normalizeAnalysisResult(parsed);

      if (!analysis) {
        throw new Error("Gemini API 응답 형식이 올바르지 않습니다.");
      }

      return analysis;
    }
  }

  throw new Error(lastError || "Gemini API 분석 요청에 실패했습니다.");
}

export async function POST(request: NextRequest) {
  let uploadedGeminiFileName: string | undefined;

  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: ".env.local에 GEMINI_API_KEY를 설정해 주세요." },
        { status: 500 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const participantContextValue = formData.get("participantContext");
    const participantContext =
      typeof participantContextValue === "string" ? participantContextValue.trim() : "";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "분석할 파일이 없습니다." },
        { status: 400 },
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: "파일이 비어 있습니다. 회의 내용이 들어 있는 파일을 업로드해 주세요." },
        { status: 400 },
      );
    }

    const fileKind = getFileKind(file);

    if (!fileKind) {
      return NextResponse.json(
        { error: ".txt, .md, .mp4, .m4a 파일만 업로드할 수 있습니다." },
        { status: 400 },
      );
    }

    if (fileKind === "text") {
      const text = (await file.text()).trim();

      if (!text) {
        return NextResponse.json(
          { error: "파일이 비어 있습니다. 회의 내용이 들어 있는 파일을 업로드해 주세요." },
          { status: 400 },
        );
      }

      const analysis = await requestGeminiAnalysis(apiKey, [
        { text: buildAnalysisPrompt("다음 회의 텍스트", participantContext, text) },
      ]);

      return NextResponse.json(analysis);
    }

    const { file: geminiFile, mimeType } = await uploadFileToGemini(file, apiKey);
    uploadedGeminiFileName = geminiFile.name;

    const analysis = await requestGeminiAnalysis(apiKey, [
      {
        fileData: {
          fileUri: geminiFile.uri,
          mimeType,
        },
      },
      {
        text: buildAnalysisPrompt(
          "첨부된 회의 녹음 또는 회의 영상 파일의 음성 내용",
          participantContext,
        ),
      },
    ]);

    return NextResponse.json(analysis);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gemini API 분석 중 알 수 없는 오류가 발생했습니다.",
      },
      { status: 502 },
    );
  } finally {
    await deleteGeminiFile(uploadedGeminiFileName, process.env.GEMINI_API_KEY ?? "");
  }
}
