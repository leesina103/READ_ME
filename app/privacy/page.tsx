import type { Metadata } from "next";
import Link from "next/link";
import { PrivacyDetails } from "@/components/PrivacyNotice";
import styles from "@/components/OperationsDocument.module.css";

export const metadata: Metadata = {
  title: "개인정보처리방침",
  description: "READ ME가 인터뷰 예약부터 모임 참여까지 이용하는 정보와 보관 기준, 회원의 권리를 안내합니다.",
  alternates: { canonical: "/privacy" }
};

const sections = [
  ["interview", "인터뷰 예약"], ["payment", "입금 확인"], ["application", "가입 신청"], ["membership", "회원 활동"],
  ["retention", "보관과 파기"], ["services", "외부 서비스"], ["rights", "권리와 문의"]
];

export default function PrivacyPage() {
  return (
    <main className={`section section-shell ${styles.document}`}>
      <header className={styles.header}>
        <p className="eyebrow">READ ME · PRIVACY</p>
        <h1>개인정보처리방침</h1>
        <p className={styles.lead}>READ ME는 인터뷰를 예약하고 모임에 참여할 때 어떤 정보를 받는지, 함께 나눈 이야기는 누가 읽을 수 있는지 안내합니다.</p>
        <p className="mt-4 text-sm text-[var(--muted)]">검토용 초안 · 2026년 12월 17일 작성</p>
      </header>
      <nav aria-label="개인정보처리방침 목차" className={styles.navigation}>
        {sections.map(([id, title]) => <a key={id} href={"#" + id}>{title}</a>)}
      </nav>
      <div className={`${styles.content} break-keep leading-8 [&_section]:scroll-mt-28`}>
        <section id="interview">
          <h2>인터뷰 예약</h2>
          <PrivacyDetails kind="interview" />
          <p>동의를 거부할 수 있습니다. 이름과 연락처 등 필수 정보가 없으면 인터뷰를 예약할 수 없습니다. 참석 기록에 오류가 있으면 운영자에게 정정을 요청해 주세요.</p>
        </section>
        <section id="payment">
          <h2>입금 확인</h2>
          <PrivacyDetails kind="payment" />
          <p>동의를 거부할 수 있습니다. 동의하지 않으면 웹에서 입금 확인을 요청할 수 없습니다.</p>
        </section>
        <section id="application">
          <h2>가입 신청</h2>
          <PrivacyDetails kind="application" />
          <p>필수 정보 수집에 동의하지 않으면 가입 신청을 진행할 수 없습니다. 유입 경로에서 ‘응답하지 않음’을 선택하거나 남기고 싶은 말을 비워 두어도 신청과 심사에 불이익이 없습니다.</p>
          <ul className="list-disc">
            <li>READ ME를 알게 된 경로는 여러 개 선택할 수 있습니다. 응답한 경로는 기수별 홍보 효과를 파악하는 데 사용합니다. 기수별 신청 접수를 닫으면 신청서에서 경로와 기타 설명을 지우고 기수별 응답 수와 경로별 선택 수만 남깁니다.</li>
            <li>남기고 싶은 말은 신청 검토와 문의 응대에만 사용하며, 처리가 끝날 때까지 보관합니다.</li>
          </ul>
        </section>
        <section id="membership">
          <h2>회원가입과 독서 활동</h2>
          <p>승인된 이름과 이메일을 확인하고 이메일 인증을 거쳐 계정을 만듭니다. 로그인과 계정 보호를 위해 이메일, 비밀번호 인증 정보와 로그인 상태를 유지하는 쿠키를 이용합니다. 브라우저에서 쿠키를 차단하면 로그인에 제한이 생길 수 있습니다.</p>
          <p><strong>기수가 끝나도 계정과 독서 기록은 탈퇴할 때까지 보관합니다.</strong> 나의 서재에서 지난 활동을 돌아보고 기존 계정으로 다시 참여할 수 있도록 닉네임, 참여 기수, 자기소개, 사전 질문 답변, 실천 기록을 관리합니다.</p>
          <p>계정 설정에서 비밀번호를 확인한 뒤 탈퇴를 신청하고, 운영자가 처리하기 전까지 취소할 수 있습니다. 탈퇴 후에도 ‘책과 글 나눔’ 게시글은 남습니다. 운영자가 내용을 확인한 뒤 계정 연결과 외부 링크를 없애고 작성자를 ‘탈퇴한 회원’으로 표시합니다. 제목과 본문, 책 정보, 기수와 작성일은 ‘책과 글 나눔’에 계속 표시됩니다. 본인을 알아볼 수 있는 내용은 미리 수정하고, 남기고 싶지 않은 글은 탈퇴 전에 직접 삭제해 주세요.</p>
          <p>같은 기수의 다른 모임 동료들과도 이야기를 나눌 수 있도록 닉네임과 자기소개는 같은 기수 회원, 담당 가이드와 운영자에게 보입니다. 온라인 대화에서는 각 질문의 공개 조건에 따라 답변을 함께 읽습니다. 연락처와 출생연도는 멤버 소개에 표시하지 않습니다.</p>
        </section>
        <section id="analytics">
          <h2>방문 분석 쿠키 선택</h2>
          <p>동의하면 Google Analytics 4에서 쿠키 식별자, 기기 및 브라우저 정보, 공개 페이지 경로, 유입 사이트와 홍보 캠페인, 인터뷰 예약 버튼 클릭과 예약 완료 여부를 이용해 모집 과정을 분석합니다. Google이 데이터를 국외에서 처리할 수 있습니다.</p>
          <p>이름, 전화번호, 신청서 내용과 예약 관리 주소는 분석 항목에서 제외합니다. 거절해도 홈페이지 이용과 예약에는 영향이 없습니다. 선택은 이 브라우저에 저장하며, 화면 하단의 ‘방문 분석 설정’에서 언제든 변경할 수 있습니다.</p>
        </section>
        <section id="retention">
          <h2>보관과 파기</h2>
          <p>입금자명, 입금액, 입금일은 회비 확인과 정산·환불 처리에 필요할 때까지 이용합니다. 법령에 따라 보존해야 하는 기록은 해당 기간 동안 별도로 관리합니다.</p>
          <p>보유 기간이 끝나거나 이용 목적을 달성한 정보는 운영자가 저장 위치와 대상을 확인해 지체 없이 파기하는 것이 원칙입니다. 전자 기록은 복구할 수 없도록 삭제하고 종이 자료는 분쇄합니다.</p>
          <p>현재 예약과 신청 내역은 자동으로 파기되지 않습니다. 신청서를 보관함으로 옮겨도 기록은 남습니다. 삭제 요청을 받으면 홈페이지와 운영 문서, 일정, 메일에 남은 정보도 함께 확인합니다.</p>
          <p>반복 요청을 제한하기 위해 IP 주소와 전화번호를 각각 서버에서 해시값으로 변환해 요청 시각과 함께 기록합니다. 24시간이 지난 기록은 다음 횟수 확인 시 정리합니다.</p>
        </section>
        <section id="services">
          <h2>외부 서비스와 정보 보호</h2>
          <ul className="list-disc">
            <li>Vercel과 Supabase를 이용해 홈페이지를 운영하고 계정 인증, 예약, 신청, 회원 활동 기록을 관리합니다.</li>
            <li>Google Calendar와 Meet으로 인터뷰 일정을 관리하고, Google 문서와 Notion으로 인터뷰 기록, 참여 명단과 입금 내역을 관리합니다.</li>
            <li>Resend로 이메일 인증번호와 운영 알림을 보냅니다. 후기 작성 시에는 Tally 설문을 이용합니다.</li>
          </ul>
          <p>외부 서비스의 처리 위치에 따라 정보가 국외에서 처리될 수 있습니다. 서비스별 이전 국가와 보유 조건은 게시 전 확인 중입니다.</p>
          <p>회원, 가이드, 운영자의 역할에 따라 접근 권한을 구분하고 서버 전용 인증키는 브라우저에 전달하지 않습니다. <Link href="/operations/privacy">운영 자동화 개인정보 처리 안내</Link>에서 일정과 알림에 쓰이는 정보를 확인할 수 있습니다.</p>
        </section>
        <section id="rights">
          <h2>내 정보에 대한 권리와 문의</h2>
          <p>본인 또는 법정대리인은 개인정보 열람, 정정, 삭제, 처리 정지, 동의 철회와 회원 탈퇴를 요청할 수 있습니다. 가입한 이메일로 요청 내용을 보내 주세요. 계정이 없다면 신청한 이름과 예약일을 알려 주세요. 본인 확인 후 처리 결과를 안내합니다.</p>
          <p>READ ME 개인정보 문의 담당 · <a href="mailto:readmebook.kr@gmail.com">readmebook.kr@gmail.com</a></p>
          <p>개인정보 침해에 대한 상담은 <a href="https://privacy.kisa.or.kr/">개인정보침해 신고센터</a>에 요청할 수 있습니다.</p>
        </section>
      </div>
      <footer className={styles.footer}>
        <p>처리방침이 바뀌면 이 페이지에 변경 내용과 적용일을 안내합니다.</p>
        <Link className="button button--secondary" href="/">READ ME 홈으로</Link>
      </footer>
    </main>
  );
}
