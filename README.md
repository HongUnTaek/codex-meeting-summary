# Front Meeting Analyzer MVP

## 목표

매주 진행하는 프론트엔드 회의의 텍스트 파일 또는 녹음 파일을 업로드하면, 회의 내용을 분석해 요약과 실행 항목을 정리해 주는 간단한 프로토타입 MVP 앱을 만든다.

## 현재 범위

- Next.js 화면과 Gemini API 호출용 서버 라우트를 구현한다.
- 데이터베이스는 셋업하지 않는다.
- 업로드된 파일과 분석 결과는 저장하지 않는다.
- 1단계에서는 회의 텍스트 파일과 mp4/m4a 녹음 파일 업로드를 지원한다.
- 우선은 빠르게 검증 가능한 간단한 MVP 형태로 만든다.

## 핵심 기능

- 회의 텍스트 파일 업로드
- 회의 녹음 파일 업로드
- 참석자/화자 매핑 입력
- 업로드된 회의 내용 분석
- 회의 요약 생성
- 회의 중 나온 일정 정리
- 결정이 필요한 항목 정리
- 이미 결정된 항목 정리
- 추가 논의가 필요한 항목 정리
- 액션 아이템 생성

## MVP 가정

- 초기 프론트엔드는 업로드 화면과 분석 결과 화면을 중심으로 구성한다.
- 텍스트 파일은 브라우저에서 미리보기를 제공하고, 녹음 파일은 파일 메타데이터를 표시한다.
- 참석자/화자 매핑은 세션 안에서 분석 프롬프트에만 사용하며 저장하지 않는다.
- 분석 결과는 Gemini API를 활용해 생성한다.
- 녹음 파일은 Gemini Files API 업로드 후 음성 내용을 분석한다.

## 주요 화면 초안

1. 파일 업로드 화면
2. 분석 진행 상태 화면
3. 분석 결과 대시보드
4. 액션 아이템 목록

## 1단계 제외 범위

- 데이터베이스 저장
- 전체 전사문 표시
- 녹음 파일 영구 저장

## 실행 방법

`.env.local`에 Gemini API 키를 설정한다.

```bash
GEMINI_API_KEY=your_api_key_here
# Optional. 기본값은 gemini-2.5-flash이며, 실패 시 다른 Flash 모델로 재시도한다.
GEMINI_MODEL=gemini-2.5-flash
```

```bash
npm install
npm run dev
```

브라우저에서 `http://localhost:3300`으로 접속한다.

## Render 배포

이 앱은 Gemini API 키를 서버에서만 사용하므로 Render의 Static Site가 아니라 Web Service로 배포한다.

1. GitHub 저장소를 Render에 연결한다.
2. `render.yaml` Blueprint를 사용해 Web Service를 생성한다.
3. Render Environment에 `GEMINI_API_KEY`를 등록한다.
4. 기본 모델은 `GEMINI_MODEL=gemini-2.5-flash`를 사용한다.

Render가 제공하는 `PORT` 환경변수에 맞춰 `npm run start`가 실행된다.
