"use client";

import { ChangeEvent, useMemo, useRef, useState } from "react";
import type { AnalysisResult } from "@/lib/analyzeMeetingText";

type UploadedFile = {
  name: string;
  size: number;
  kind: "text" | "media";
  content?: string;
  extension: string;
};

const acceptedExtensions = [".txt", ".md", ".mp4", ".m4a"];
const textExtensions = [".txt", ".md"];
const lastUpdated = "2026-07-01";

function getExtension(fileName: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex === -1 ? "" : fileName.slice(dotIndex).toLowerCase();
}

function getFileKind(fileName: string) {
  const extension = getExtension(fileName);

  if (textExtensions.includes(extension)) {
    return "text";
  }

  if (extension === ".mp4" || extension === ".m4a") {
    return "media";
  }

  return null;
}

function isAcceptedFile(fileName: string) {
  const lowerName = fileName.toLowerCase();
  return acceptedExtensions.some((extension) => lowerName.endsWith(extension));
}

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function ResultList({ items, emptyText }: { items: string[]; emptyText: string }) {
  if (items.length === 0) {
    return <p className="empty-text">{emptyText}</p>;
  }

  return (
    <ul className="result-list">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function formatMarkdownSection(title: string, items: string[], emptyText: string) {
  const body = items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : `- ${emptyText}`;
  return `## ${title}\n\n${body}`;
}

function buildAnalysisMarkdown(analysis: AnalysisResult, fileName?: string, participantContext?: string) {
  return [
    "# 회의 분석 결과",
    fileName ? `- 파일명: ${fileName}` : "",
    `- 분석 문장 수: ${analysis.stats.sentenceCount}`,
    participantContext ? `- 참석자 참고: ${participantContext.replace(/\n+/g, ", ")}` : "",
    "",
    formatMarkdownSection("회의 요약", analysis.summary, "요약할 수 있는 문장이 부족합니다."),
    formatMarkdownSection("결정된 사항", analysis.decisions, "결정된 사항을 찾지 못했습니다."),
    formatMarkdownSection("결정 필요", analysis.decisionNeeded, "결정이 필요한 항목을 찾지 못했습니다."),
    formatMarkdownSection("추가 논의", analysis.discussions, "추가 논의 항목을 찾지 못했습니다."),
    formatMarkdownSection("일정", analysis.schedules, "일정 관련 내용을 찾지 못했습니다."),
    formatMarkdownSection("액션 아이템", analysis.actionItems, "액션 아이템을 찾지 못했습니다."),
  ]
    .filter(Boolean)
    .join("\n\n");
}

export default function Home() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedFile, setUploadedFile] = useState<UploadedFile | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [participantContext, setParticipantContext] = useState("");

  const preview = useMemo(() => {
    if (!uploadedFile || uploadedFile.kind !== "text" || !uploadedFile.content) {
      return "";
    }

    return uploadedFile.content.slice(0, 900);
  }, [uploadedFile]);

  const previewText = useMemo(() => {
    if (!uploadedFile) {
      return "회의 텍스트 또는 녹음 파일을 업로드하면 이곳에 미리보기가 표시됩니다.";
    }

    if (uploadedFile.kind === "media") {
      return [
        "음성/영상 파일은 원문 미리보기를 제공하지 않습니다.",
        `파일명: ${uploadedFile.name}`,
        `파일 형식: ${uploadedFile.extension}`,
        `크기: ${formatBytes(uploadedFile.size)}`,
      ].join("\n");
    }

    return preview || "회의 텍스트 파일을 업로드하면 이곳에 원문 일부가 표시됩니다.";
  }, [preview, uploadedFile]);

  const analysisMarkdown = useMemo(() => {
    if (!analysis) {
      return "";
    }

    return buildAnalysisMarkdown(analysis, uploadedFile?.name, participantContext.trim());
  }, [analysis, participantContext, uploadedFile?.name]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setError("");
    setAnalysis(null);
    setCopyStatus("");

    if (!file) {
      return;
    }

    if (!isAcceptedFile(file.name)) {
      setUploadedFile(null);
      setError(".txt, .md, .mp4, .m4a 회의 파일만 업로드할 수 있습니다.");
      setCopyStatus("");
      event.target.value = "";
      return;
    }

    if (file.size === 0) {
      setUploadedFile(null);
      setError("파일이 비어 있습니다. 회의 내용이 들어 있는 파일을 업로드해 주세요.");
      setCopyStatus("");
      event.target.value = "";
      return;
    }

    const fileKind = getFileKind(file.name);
    const extension = getExtension(file.name);
    const content = fileKind === "text" ? await file.text() : undefined;

    if (fileKind === "text" && (!content || content.trim().length === 0)) {
      setUploadedFile(null);
      setError("파일이 비어 있습니다. 회의 내용이 들어 있는 파일을 업로드해 주세요.");
      setCopyStatus("");
      event.target.value = "";
      return;
    }

    setUploadedFile({
      name: file.name,
      size: file.size,
      kind: fileKind ?? "media",
      content,
      extension,
    });

    setIsAnalyzing(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("participantContext", participantContext.trim());

      const response = await fetch("/api/analyze", {
        method: "POST",
        body: formData,
      });

      const result = (await response.json()) as AnalysisResult | { error?: string; detail?: string };

      if (!response.ok) {
        const message = "error" in result && result.error ? result.error : "분석에 실패했습니다.";
        const detail = "detail" in result && result.detail ? ` ${result.detail}` : "";
        throw new Error(`${message}${detail}`);
      }

      setAnalysis(result as AnalysisResult);
      setCopyStatus("");
    } catch (analyzeError) {
      setAnalysis(null);
      setError(
        analyzeError instanceof Error
          ? analyzeError.message
          : "분석 중 알 수 없는 오류가 발생했습니다.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  function resetUpload() {
    setUploadedFile(null);
    setAnalysis(null);
    setError("");
    setIsAnalyzing(false);
    setCopyStatus("");

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  async function copyAnalysisMarkdown() {
    if (!analysisMarkdown) {
      return;
    }

    try {
      await navigator.clipboard.writeText(analysisMarkdown);
      setCopyStatus("Markdown 복사 완료");
    } catch {
      setCopyStatus("");
      setError("브라우저가 클립보드 복사를 허용하지 않았습니다.");
    }
  }

  return (
    <main className="page-shell">
      <div className="last-updated">최종수정일 {lastUpdated}</div>
      <section className="intro-section">
        <div>
          <p className="eyebrow">Frontend Meeting Analyzer</p>
          <h1>회의 텍스트를 올리면 바로 정리합니다.</h1>
          <p className="intro-copy">
            브라우저에서 `.txt`, `.md`, `.mp4`, `.m4a` 파일을 읽고 Gemini API로
            요약, 결정사항, 논의사항, 일정, 액션 아이템을 정리하는 MVP입니다.
          </p>
        </div>
      </section>

      <section className="workspace">
        <div className="upload-panel">
          <div>
            <h2>파일 업로드</h2>
            <p>회의록 텍스트 또는 녹음 파일 하나를 선택하세요.</p>
          </div>

          <div className="participant-field">
            <label htmlFor="participant-context">참석자 / 화자 매핑</label>
            <textarea
              id="participant-context"
              value={participantContext}
              onChange={(event) => {
                setParticipantContext(event.target.value);
                setCopyStatus("");
              }}
              placeholder={"예: 참석자1=김민수\n참석자2=이지은\n김민수, 이지은, 박서연"}
              rows={4}
            />
          </div>

          <label className="drop-zone">
            <input
              ref={inputRef}
              type="file"
              accept=".txt,.md,.mp4,.m4a,text/plain,text/markdown,video/mp4,audio/mp4,audio/x-m4a"
              onChange={handleFileChange}
            />
            <span className="drop-title">.txt, .md, .mp4, .m4a 파일 선택</span>
            <span className="drop-subtitle">Gemini API로 분석되며 앱에는 저장되지 않습니다.</span>
          </label>

          {error ? <p className="error-message">{error}</p> : null}

          {uploadedFile ? (
            <div className="file-summary">
              <div>
                <span className="label">파일명</span>
                <strong>{uploadedFile.name}</strong>
              </div>
              <div>
                <span className="label">크기</span>
                <strong>{formatBytes(uploadedFile.size)}</strong>
              </div>
              <div>
                <span className="label">
                  {uploadedFile.kind === "text" ? "글자 수" : "파일 유형"}
                </span>
                <strong>
                  {uploadedFile.kind === "text"
                    ? uploadedFile.content?.length.toLocaleString("ko-KR")
                    : uploadedFile.extension}
                </strong>
              </div>
              <button className="secondary-button" type="button" onClick={resetUpload}>
                초기화
              </button>
            </div>
          ) : null}
        </div>

        <div className="preview-panel">
          <div className="panel-heading">
            <h2>원문 미리보기</h2>
            <span>{uploadedFile ? "업로드 완료" : "대기 중"}</span>
          </div>
          <pre>{previewText}</pre>
        </div>
      </section>

      <section className="results-section">
        <div className="panel-heading">
          <div>
            <h2>분석 결과</h2>
            <p>{isAnalyzing ? "파일 업로드 및 Gemini 분석 중입니다." : "회의록 대시보드"}</p>
          </div>
          {analysis ? (
            <div className="result-actions">
              <span>{analysis.stats.sentenceCount}개 문장 분석</span>
              <button className="copy-button" type="button" onClick={copyAnalysisMarkdown}>
                MD 복사
              </button>
            </div>
          ) : null}
        </div>

        {copyStatus ? <p className="copy-status">{copyStatus}</p> : null}

        {isAnalyzing ? (
          <div className="empty-dashboard">
            <p>파일을 업로드하고 Gemini API로 회의 내용을 분석하고 있습니다.</p>
          </div>
        ) : error && uploadedFile ? (
          <div className="empty-dashboard error-dashboard">
            <p>{error}</p>
          </div>
        ) : analysis ? (
          <div className="dashboard-grid">
            <article className="result-card wide">
              <h3>회의 요약</h3>
              <ResultList items={analysis.summary} emptyText="요약할 수 있는 문장이 부족합니다." />
            </article>
            <article className="result-card">
              <h3>결정된 사항</h3>
              <ResultList items={analysis.decisions} emptyText="결정된 사항을 찾지 못했습니다." />
            </article>
            <article className="result-card">
              <h3>결정 필요</h3>
              <ResultList
                items={analysis.decisionNeeded}
                emptyText="결정이 필요한 항목을 찾지 못했습니다."
              />
            </article>
            <article className="result-card">
              <h3>추가 논의</h3>
              <ResultList items={analysis.discussions} emptyText="추가 논의 항목을 찾지 못했습니다." />
            </article>
            <article className="result-card">
              <h3>일정</h3>
              <ResultList items={analysis.schedules} emptyText="일정 관련 내용을 찾지 못했습니다." />
            </article>
            <article className="result-card wide">
              <h3>액션 아이템</h3>
              <ResultList items={analysis.actionItems} emptyText="액션 아이템을 찾지 못했습니다." />
            </article>
          </div>
        ) : (
          <div className="empty-dashboard">
            <p>아직 분석 결과가 없습니다. 회의 텍스트 파일을 업로드하세요.</p>
          </div>
        )}
      </section>
    </main>
  );
}
