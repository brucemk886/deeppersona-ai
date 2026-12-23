import { BrandLogo } from "@/app/_components/brand";
import Link from "next/link";

export const dynamic = "force-dynamic";

const errors = new Map([
  ["credentials", "邮箱或密码不正确。首次登录请先设置密码。"],
  ["password", "密码需为 12 至 256 个字符，两次输入须一致。"],
  ["wait", "验证码已发送，请等待一分钟后再申请。"],
  ["delivery", "邮件暂时无法发送，请稍后重试。"],
  ["code", "验证码错误或已失效。连续错误 5 次需重新登录。"],
  ["limit", "操作过于频繁，请一分钟后再试。"],
]);

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ error?: string; step?: string; mode?: string }> }) {
  const { error, step, mode } = await searchParams;
  const reset = mode === "reset";
  const verify = step === "verify";
  return <main className="admin-login-shell"><section className="admin-login-card">
    <Link href="/" className="admin-login-brand"><BrandLogo /></Link>
    <p className="admin-kicker">管理后台</p>
    <h1>{reset ? "设置密码" : verify ? "验证邮箱" : "管理员登录"}</h1>
    <p>{verify ? "请在当前浏览器输入邮件中的 6 位验证码，5 分钟内有效。" : reset ? "首次登录或重置密码，请先验证管理员邮箱。" : "请输入管理员邮箱和密码，再通过邮箱验证。"}</p>
    {error && <div role="alert" className="admin-login-error">{errors.get(error) || "服务暂时不可用，请稍后重试。"}</div>}
    <form action="/api/admin/login" method="post">
      {reset && <input type="hidden" name="mode" value="reset" />}
      {verify ? <>
        <input type="hidden" name="step" value="verify" />
        <label>邮箱验证码<input autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} name="code" required /></label>
        {reset && <>
          <label>新密码（至少 12 位）<input name="newPassword" autoComplete="new-password" type="password" minLength={12} maxLength={256} required /></label>
          <label>确认新密码<input name="confirm" autoComplete="new-password" type="password" minLength={12} maxLength={256} required /></label>
        </>}
      </> : <>
        <label>管理员邮箱<input type="email" autoComplete="email" name="email" required /></label>
        {!reset && <label>密码<input autoComplete="current-password" name="password" required type="password" /></label>}
      </>}
      <button className="admin-primary-button" type="submit">{verify ? reset ? "保存密码并登录 →" : "验证并登录 →" : "发送验证码 →"}</button>
    </form>
    {reset || verify ? <Link href="/admin/login">返回登录</Link> :
      <Link href="/admin/login?mode=reset">首次设置密码 / 忘记密码</Link>}
  </section></main>;
}
