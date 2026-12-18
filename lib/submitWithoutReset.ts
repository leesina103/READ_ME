import { startTransition, type FormEvent } from "react";

// 오류를 반환한 액션도 정상 종료로 처리되어 폼이 초기화되므로 직접 제출합니다.
export function submitWithoutReset(dispatch: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => dispatch(data));
  };
}
