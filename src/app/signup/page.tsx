// 이메일로 가입 신청 (2026-10-16 의뢰인 권한-6)은 로그인 화면 오른쪽 칸으로 옮겼다 (2026-12-19 의뢰인: 전체 화면일 이유가 없다, 좌우 2분할로).
// 옛 주소로 들어오면 로그인 화면에서 가입 칸을 연 채로 보여 준다. 양식은 같은 폴더의 SignupForm.
import { redirect } from 'next/navigation';

export default function SignupPage() {
  redirect('/login?signup');
}
