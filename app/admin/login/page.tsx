import { BrandLogo } from "@/app/_components/brand";
import Link from "next/link";

export const dynamic = "force-dynamic";

const errors = new Map([
  ["credentials", "账号、密码或邮箱不正确，请核对后重试。"],
  ["wait", "验证码已发送，请等待一分钟后再申请。"],
  ["delivery", "邮件暂时无法发送，请稍后重试。"],
  ["code", "验证码错误或已失效。连续错误 5 次需重新登录。"],
  ["limit", "操作过于频繁，请一分钟后再试。"],
]);

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string; step?: string }> }) {
  const { error, step } = await searchParams;
  const verify = step === "verify";
  return <main className="admin-login-shell"><section className="admin-login-card">
    <Link href="/" className="admin-login-brand"><BrandLogo /></Link>
    <p className="admin-kicker">管理后台</p>
    <h1>{verify ? "验证邮箱" : "管理员登录"}</h1>
    <p>{verify ? "请在当前浏览器输入邮件中的 6 位验证码，5 分钟内有效。" : "请输入后台账号、密码和已授权的收件邮箱。"}</p>
    {error && <div role="alert" className="admin-login-error">{errors.get(error) || "服务暂时不可用，请稍后重试。"}</div>}
    <form action="/api/admin/login" method="post">
      {verify ? <>
        <input type="hidden" name="step" value="verify" />
        <label>邮箱验证码<input autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} name="code" required /></label>
      </> : <>
        <label>账号<input autoComplete="username" autoFocus name="username" required /></label>
        <label>密码<input autoComplete="current-password" name="password" required type="password" /></label>
        <label>管理员邮箱<input type="email" autoComplete="email" name="email" required /></label>
      </>}
      <button className="admin-primary-button" type="submit">{verify ? "验证并登录 →" : "发送验证码 →"}</button>
    </form>
    <Link href={verify ? "/admin/login" : "/"}>{verify ? "返回登录 / 重新获取验证码" : "返回网站首页"}</Link>
  </section></main>;
}
