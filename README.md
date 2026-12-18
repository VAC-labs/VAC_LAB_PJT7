# 부동산 실거래가 분석 (VAC_LAB_PJT7)

물건 유형(집합 / 토건)과 주소, 공간·시간 범위로 실거래 사례를 조회하고
목록·지도·산포도로 비교하고 엑셀로 내보내는 Next.js 웹앱입니다.
원본은 ChatGPT로 만든 `VAAS_부동산실거래가분석` 화면 ZIP이며, 서버는 새로 작성했습니다.
화면 스타일·상단 바·메뉴 드로워는 [가치형성요인 비교](https://vac-lab-pjt-1.vercel.app)와 같습니다.

## 구성

| 위치 | 내용 |
|---|---|
| `lib/markup.ts` | 원본 화면 본문(HTML) |
| `public/vaas/app.js` | 원본 화면 스크립트 (엑셀 내보내기 → 산포도 → 화면 동작 순) |
| `app/vaas.css` | 원본 스타일 (색·글꼴·상단 높이만 공통 스타일로 맞춤) |
| `app/globals.css` | VAC lab. 공통 상단 바·메뉴 드로워 |
| `lib/server/building.ts` | 건축물대장 (동 → 호 → 호 상세) |
| `lib/server/trades.ts` | 국토교통부 실거래가 공개자료 |

## 서버 경로

- `GET /api/config` — 카카오 JavaScript 키, 실거래가 조회 가능 여부
- `GET /api/building-register?pnu=` — 동 목록 / `&dong=` 호 목록 / `&dong=&ho=` 용도지역·용도·전유면적·층·사용승인일
- `GET /api/trade-zoning?pnu=` — 사례 필지 용도지역 (건축물대장 지역지구 → 없으면 브이월드)
- `GET /api/region?layer=standard|landprice|zoning|building&bbox=minLng,minLat,maxLng,maxLat` — 지역 분석 지도 레이어 (브이월드)
  - 표준지공시지가: NED WFS `getReferLandPriceWFS`(dt_d152) + `getReferLandPriceAttr`(용도지역·이용상황 이름)
  - 개별공시지가: 2D 데이터 API `LP_PA_CBND_BUBUN`(jiga), 최대 2㎢
  - 토지용도: 2D 데이터 API `LT_C_UQ111~114`(uname)
  - 건물용도: NED WFS `getBldgisSpceWFS`(dt_d010) 주용도코드 → 주거용(01·02)·상업용(03·04·07·15·16)·업무용(14)·그 외, 최대 2㎢
- `GET /api/trades?type=unit|land&lawd=&ym=&region=&dong=` — 한 달 치 매매 거래
  - 집합: 아파트 · 연립다세대 · 오피스텔 · 상업업무용(집합건물만). 대상 용도가 아파트·연립다세대·오피스텔이 아니면 상업업무용 거래와 비교
  - 토건: 토지 · 단독다가구 · 상업업무용(일반건물만)
  - 해제된 거래는 제외. 지번이 가려진 거래는 위치를 추정하지 않음

## 환경변수 (Vercel → Settings → Environment Variables)

| 이름 | 설명 |
|---|---|
| `DATA_GO_KR_KEY` | 공공데이터포털 일반 인증키(Decoding). 아래 서비스 활용신청 필요 |
| `KAKAO_JS_KEY` | 카카오 JavaScript 키 (지도·주소 검색). 카카오 Developers 플랫폼 Web에 배포 도메인 등록 |
| `VWORLD_KEY`, `VWORLD_DOMAIN` | 지역 분석 탭(표준지·개별공시지가·토지용도·건물용도)과 건물이 없는 필지의 용도지역 확인. `VWORLD_DOMAIN`은 인증키 발급 때 등록한 서비스 URL |
| `LOGIN_URL` | 선택. 공통 로그인 사이트 주소 (비우면 menu.json 의 `login`) |

공공데이터포털 활용신청 목록: 국토교통부_건축HUB_건축물대장정보, 국토교통부_아파트 매매 실거래가 자료,
연립다세대 매매, 오피스텔 매매, 토지 매매, 단독/다가구 매매, 상업업무용 부동산 매매 실거래가 자료.

키가 없어도 화면의 "예시 데이터 보기"로 기능을 확인할 수 있습니다.

## 로컬 실행

```bash
npm install
cp .env.example .env.local   # 키 입력
npm run dev
```

## 공통 메뉴

로고를 누르면 `https://vac-lab-pjt-1.vercel.app/menu.json`의 메뉴가 열립니다.
이 사이트는 제목 "실거래가 분석"으로 항상 "현재" 표시됩니다(`lib/menu.ts` SITE_TITLE).
다른 사이트에서 이동하려면 VAC_LAB_PJT1 저장소 `public/menu.json`의 "실거래가 분석" `href`에 이 사이트 주소를 넣으세요.

## 접속 보호

VAC lab 공통 로그인(VAC_LAB_LOGIN)으로 보호됩니다. 쿠키가 없으면 로그인 사이트로 이동했다가 PIN 확인 후 `/api/auth/callback` 으로 돌아옵니다.
관련 파일: `lib/sso.ts`, `middleware.ts`, `app/api/auth/callback/route.ts`.
로그인 후 이 사이트로 돌아오려면 PJT1 `public/menu.json`의 "실거래가 분석" `href`에 이 사이트 주소가 등록되어 있어야 합니다.
