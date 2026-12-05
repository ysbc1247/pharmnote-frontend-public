# 팜노트 웹 관리 콘솔

약국 영업팀의 거래처, 주문, 출고, 재고와 정산을 관리하는 React · TypeScript 애플리케이션입니다. 본사 담당자는 주문을 검토하고 재고와 장부를 확인합니다. 매입처는 같은 주문에서 자신에게 배정된 출고 요청과 명세서를 확인합니다.

## 코드를 따라 읽는 순서

| 업무 | 구현에서 확인할 내용 |
| --- | --- |
| 역할별 주문 처리 | [라우터](src/App.tsx)가 같은 주문 URL에서 사용자의 역할에 맞는 화면을 고르는 과정과 [매입처 주문 상세](src/supplier/SupplierPurchaseRequestDetailPage.tsx)의 출고 처리를 볼 수 있습니다. |
| 재고 실사 | [실사 API](src/inventory/inventoryCountApi.ts)는 수량과 단가를 전송합니다. 정밀도가 필요한 단가는 자바스크립트 부동소수점 변환을 거치지 않고 요청 본문에 직렬화합니다. |
| 상품 삭제 | [삭제 흐름](src/pages/catalog/useCatalogDeletion.ts)에서 서버가 돌려준 삭제 가능 여부와 차단 사유를 확인합니다. 검토한 대상과 요청 키를 함께 보존해 재시도를 처리합니다. |
| 수기 매출 | [거래 작성 화면](src/pages/manualSales/ManualSalesPage.tsx)과 [요청 코드](src/api/manualSales.ts)에서 초안 저장과 확정을 나눈 과정, 버전과 중복 방지 키를 보내는 위치를 볼 수 있습니다. |
| 장부 탐색 | [장부 화면](src/pages/TransactionsPage.tsx)과 [필터 처리](src/pages/transactions/ledgerUrl.ts)가 조회 조건을 탭별 URL에 저장하고 조건이 바뀌면 페이지를 초기화합니다. |

API 응답 형태는 [생성된 타입](src/api/generated/types.gen.ts), 요청 오류 처리는 [공통 클라이언트](src/api/client.ts)에서 확인할 수 있습니다.

## 로컬 빌드

Node.js 22.23에서 다음 명령으로 TypeScript 검사와 Vite 프로덕션 빌드를 확인했습니다.

```sh
npm ci
npm run build
```

이 저장소는 웹 관리 화면의 공개용 소스입니다. 업무 화면을 사용하려면 호환되는 별도 API와 로그인 계정이 필요합니다. 개인정보와 거래 데이터는 제외했고 연락처와 테넌트 호스트 예시는 일반 값으로 바꿨습니다. [팜노트 서비스 소개](https://pharm-note.com/features)

[핵심 코드 짧게 보기](https://gist.github.com/ysbc1247/4cd81f7bfd93141fa2173280a6052fdc)
