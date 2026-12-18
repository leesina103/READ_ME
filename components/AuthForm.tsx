"use client";

import Link from "next/link";
import { startTransition, useActionState } from "react";
import { loginAction, resendConfirmationAction, signupAction, type AuthField, type AuthFormState } from "@/app/auth/actions";
import { FormField, FormMessage, inputClassName } from "@/components/FormField";
import { PasswordInput } from "@/components/PasswordInput";

const initialState: AuthFormState = { status: "idle", message: "" };

type AuthFormProps = {
  mode: "login" | "signup";
  configured: boolean;
  next?: string;
  notice?: string;
  guideToken?: string;
};

export function AuthForm({ mode, configured, next = "/my", notice, guideToken }: AuthFormProps) {
  const isLogin = mode === "login";
  const [state, formAction, pending] = useActionState(isLogin ? loginAction : signupAction, initialState);
  const [resendState, resendAction, resendPending] = useActionState(resendConfirmationAction, initialState);
  const errorField = state.status === "error" ? state.field : undefined;
  const errorFor = (field: AuthField) => (errorField === field ? state.message : undefined);
  const generalMessage = errorField ? "" : state.message || notice || (configured ? "" : "Supabase 프로젝트 연결 후 로그인할 수 있습니다.");
  const values = resendState.values ?? state.values;
  const memberSignup = !isLogin && !guideToken;
  const locked = Boolean(state.challenge || state.proof);
  const showResend = isLogin && state.status === "error" && state.canResendConfirmation;

  return (
    <form action={formAction} className="mt-8 space-y-4">
      {guideToken && <input type="hidden" name="guideToken" value={guideToken} />}
      {!isLogin && (
        <FormField label="이름" error={errorFor("displayName")}>
          <input className={inputClassName(errorField === "displayName")} name="displayName" readOnly={locked} autoComplete="name" minLength={2} maxLength={30} required placeholder={guideToken ? "운영자가 확인할 실명" : "가입 신청서에 적은 이름"} defaultValue={values?.displayName ?? ""} />
        </FormField>
      )}
      <FormField label="이메일" error={errorFor("email")}>
        <input
          className={inputClassName(errorField === "email")}
          type={isLogin ? "text" : "email"}
          name="email"
          readOnly={locked}
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete={isLogin ? "username" : "email"}
          required
          placeholder="hello@example.com"
          defaultValue={values?.email ?? ""}
        />
      </FormField>
      {showResend && (resendState.status === "success" ? (
        <FormMessage tone="success">{resendState.message}</FormMessage>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            disabled={resendPending}
            onClick={(event) => {
              const formData = new FormData(event.currentTarget.form ?? undefined);
              startTransition(() => resendAction(formData));
            }}
            className="font-medium text-[var(--forest)] underline underline-offset-4 disabled:opacity-50"
          >
            {resendPending ? "보내는 중..." : "인증 메일 다시 보내기"}
          </button>
          {resendState.status === "error" && <span className="text-[var(--error)]">{resendState.message}</span>}
        </div>
      ))}
      {state.challenge && (
        <FormField label="이메일 인증번호">
          <input type="hidden" name="challenge" value={state.challenge} />
          <input className={inputClassName(false)} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="숫자 6자리" />
        </FormField>
      )}
      {state.proof && <input type="hidden" name="proof" value={state.proof} />}
      {(!memberSignup || state.proof) && <FormField label="비밀번호" error={errorFor("password")}>
        <PasswordInput invalid={errorField === "password"} name="password" autoComplete={isLogin ? "current-password" : "new-password"} minLength={8} required placeholder="8자 이상" />
      </FormField>}
      {isLogin && <input type="hidden" name="next" value={next} />}
      {generalMessage && (
        <FormMessage tone={state.status === "success" ? "success" : "error"}>
          <span className="break-keep whitespace-pre-line">{generalMessage}</span>
        </FormMessage>
      )}
      <div className="flex gap-3">
        {state.showLogin && <Link href="/login" className="button button--primary flex-1">로그인하기</Link>}
        <button type="submit" disabled={pending || !configured} className={state.showLogin ? "button button--ghost flex-1" : "w-full rounded-2xl bg-[var(--ink)] px-4 py-3 font-medium text-[var(--cream)] disabled:cursor-not-allowed disabled:opacity-50"}>
          {pending ? "처리 중..." : isLogin ? "로그인" : state.challenge ? "인증번호 확인" : memberSignup && !state.proof ? "인증번호 받기" : "회원가입"}
        </button>
      </div>
      {locked && (
        <div className="flex justify-center gap-4 text-sm text-[var(--forest)]">
          {state.challenge && <button type="submit" name="resend" formNoValidate disabled={pending}>인증번호 다시 받기</button>}
          <a href="/signup">처음부터 다시 하기</a>
        </div>
      )}
      {memberSignup && !state.showLogin && (
        <p className="pt-2 text-center text-sm text-[var(--muted)]">이미 회원이신가요? <Link href="/login" className="font-medium text-[var(--forest)]">로그인</Link></p>
      )}
    </form>
  );
}
