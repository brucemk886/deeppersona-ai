'use client';
import { useState } from 'react';

import {
  ADMIN_STATS_RANGE_LABELS,
  ADMIN_STATS_RANGES,
  isHourlyAdminStatsRange,
  type AdminStatsRange,
} from "@/lib/admin-stats-range";

type Counts = { started:number; finished:number; submitted:number; checkout:number; paid:number };
export type TrafficData = {
  updatedAt:string; range?:AdminStatsRange; anonymous:{pageviews:number}; operations:Counts & {emails:number};
  quizzes?:{test_id:string;title:string;sessions:number;starts:number;answered:number;finished:number;submitted:number;views:number;checkout:number;paid:number}[];
  days:{day:string;started:number;finished:number}[];
  sources:(Counts & {source:string;campaign:string;medium:string;content:string})[];
  editions?:{edition:string;started:number;finished:number;submitted:number;result_viewed:number;checkout_clicked:number;paid:number;paid_opened:number}[];
  questions:{test_id:string;question_id:string;test_title:string;prompt:string;reached:number;answered:number}[];
};
const rate = (part:number,total:number) => total ? `${(100*part/total).toFixed(1)}%` : '—';

function formatTrafficDay(day: string, range: AdminStatsRange) {
  if (isHourlyAdminStatsRange(range)) return day.slice(11, 16);
  return day.slice(5).replace('-', '/');
}

export default function TrafficPanel({
  data,
  onRangeChange,
  range,
  rangeLabel,
}: {
  data?: TrafficData;
  onRangeChange: (value: AdminStatsRange) => void;
  range: AdminStatsRange;
  rangeLabel: string;
}) {
  const [questionEdition, setQuestionEdition] = useState('all');
  if (!data) return <p>正在读取流量数据…</p>;
  const steps:[string,number][]=[['测试会话',data.operations.started],['完成答题',data.operations.finished],['提交邮箱',data.operations.submitted],['收银台已创建',data.operations.checkout],['付款成功',data.operations.paid]];
  const max=Math.max(1,...data.days.map(d=>d.started));
  const hourly = isHourlyAdminStatsRange(range);
  return <>
    <div className="admin-page-heading">
      <div>
        <span className="admin-kicker">获客与转化</span>
        <h1>流量分析</h1>
        <p>{rangeLabel} · 北京时间 · 排除已标记测试、沙盒及内部预览。更新于 {new Date(data.updatedAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})}</p>
      </div>
      <div className="admin-heading-tools">
        <div aria-label="统计时间范围" className="stats-range-switcher" role="tablist">
          {ADMIN_STATS_RANGES.map((item) => (
            <button
              aria-selected={range === item}
              className={range === item ? "active" : undefined}
              key={item}
              onClick={() => onRangeChange(item)}
              role="tab"
              type="button"
            >
              {ADMIN_STATS_RANGE_LABELS[item]}
            </button>
          ))}
        </div>
      </div>
    </div>
    <p className="email-guidance">访问次数为页面浏览次数，刷新也计数，不是独立人数；历史访问无法补回。上方测试与订单统计排除已标记测试、沙盒及内部预览；版本转化表保留沙盒中的页面行为用于验收，成交仍只计算正式订单。邮箱软删除不改变历史转化。</p>
    <section className="metric-grid four">{[['访问次数',data.anonymous.pageviews],['测试会话',data.operations.started],['完成测试',data.operations.finished],['付款成功',data.operations.paid]].map(([label,value])=><div className="admin-card" key={label}><p>{label}</p><h2>{value}</h2><small>{rangeLabel}</small></div>)}</section>
    <section className="admin-card"><h2>各测试转化</h2>
      <p>按会话去重。开始取自 quiz_started，作答取自 answer_selected，收银台取自正式订单。各阶段独立统计。</p>
      <div className="table-scroll"><table className="lead-table-cn"><thead><tr>
        {['测试','会话','开始','至少答一题','答完','提交邮箱','查看结果','收银台','付款','付款 / 开始'].map(t=><th key={t}>{t}</th>)}
      </tr></thead><tbody>{data.quizzes?.map(q=><tr key={q.test_id}><td>{q.title}</td>
        {[q.sessions,q.starts,q.answered,q.finished,q.submitted,q.views,q.checkout,q.paid,rate(q.paid,q.starts)].map((v,i)=><td key={i}>{v}</td>)}
      </tr>)}</tbody></table></div>
    </section>
    <section className="admin-card"><h2>测试到付款</h2><p>按测试开始日期统计，重做算一次新测试；含免费测试，退款不抹除成交记录。当前区间：{rangeLabel}。</p><div className="table-scroll"><table className="lead-table-cn"><thead><tr><th>阶段</th><th>测试会话数</th><th>较上一步</th></tr></thead><tbody>{steps.map(([name,value],i)=><tr key={name}><td>{name}</td><td>{value}</td><td>{i?rate(value,steps[i-1][1]):'—'}</td></tr>)}</tbody></table></div></section>
    <section className="admin-card"><h2>{hourly ? "各时段测试会话与完成情况" : "每日测试会话与完成情况"}</h2><div className={`order-trend${hourly ? " hourly" : ""}`}>{data.days.map(d=><div className="order-trend-day" key={d.day} title={`${d.day}：开始 ${d.started}，完成 ${d.finished}`}><strong>{d.started}</strong><div className="order-trend-track"><span style={{height:`${d.started/max*100}%`}} /></div><small>{formatTrafficDay(d.day, range)}</small><p>完成 {d.finished}</p></div>)}</div></section>
    <section className="admin-card"><h2>来源、账号与视频活动</h2><p>推广链接使用 utm_source、utm_campaign、utm_medium、utm_content。建议 campaign 填账号代号、content 填视频代号，不要放邮箱等个人信息。unknown 表示历史来源无法确定。</p><div className="table-scroll"><table className="lead-table-cn"><thead><tr>{['来源','活动 / 账号','媒介','内容 / 视频','开始','完成','邮箱提交','收银台','成交'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.sources.map((r,i)=><tr key={i}>{[r.source,r.campaign||'—',r.medium||'—',r.content||'—',r.started,r.finished,r.submitted,r.checkout,r.paid].map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div></section>
    <section className="admin-card"><h2>题目版本与转化</h2><p>星座测试按生成报告时的版本分组：v1 是改版前，v2 是 PR #23 钩子改版；没走到生成报告的星座访客归为「未生成报告」。固定解析 V2 与首轮 V1 各自从上线时开始累计，历史数据无法补回。结果查看与付费报告打开来自页面实际呈现后的回传；支付点击表示准备跳转，不代表收银台已成功加载。各阶段独立去重，邮件找回或事件缺失可能跳过前序步骤；成交以服务端订单为准。</p><div className="table-scroll"><table className="lead-table-cn"><thead><tr>{['版本','开始','答完','完成率','提交邮箱','查看结果','前往支付','支付点击 / 结果查看','成交','成交 / 开始','付费后打开'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.editions?.map(e=><tr key={e.edition}><td>{e.edition === 'astro-v2' ? '星座 v2（钩子改版）' : e.edition === 'astro-v1' ? '星座 v1（改版前）' : e.edition === 'astro-vx' ? '星座（未生成报告）' : e.edition === 'attachment-fixed-v2' ? '固定解析 V2' : e.edition === 'attachment-launch-v1' ? '首轮 V1' : '旧版 / 未识别'}</td><td>{e.started}</td><td>{e.finished}</td><td>{rate(e.finished,e.started)}</td><td>{e.submitted}</td><td>{e.result_viewed}</td><td>{e.checkout_clicked}</td><td>{rate(e.checkout_clicked,e.result_viewed)}</td><td>{e.paid}</td><td>{rate(e.paid,e.started)}</td><td>{e.paid_opened}</td></tr>)}</tbody></table></div></section>
    <section className="admin-card"><h2>逐题流失</h2><label>题目版本 <select value={questionEdition} onChange={e=>setQuestionEdition(e.target.value)}><option value="all">全部</option><option value="v2">固定解析 V2</option><option value="v1">首轮 V1</option><option value="legacy">旧版 / 其他</option></select></label><p>按测试会话去重。未作答包含仍在答题的用户；历史上报遗漏可能影响到达人数。当前区间：{rangeLabel}。</p><div className="table-scroll"><table className="lead-table-cn"><thead><tr>{['版本','测试','题目','到达','作答','未作答','作答率'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{data.questions.filter(q=>questionEdition === 'all' || (questionEdition === 'v2' ? q.question_id.startsWith('attachment-style-fixed-v2-q') : questionEdition === 'v1' ? q.question_id.startsWith('attachment-style-launch-v1-q') : !q.question_id.startsWith('attachment-style-fixed-v2-q') && !q.question_id.startsWith('attachment-style-launch-v1-q'))).map(q=><tr key={`${q.test_id}:${q.question_id}`}><td>{q.question_id.startsWith('attachment-style-fixed-v2-q') ? '固定解析 V2' : q.question_id.startsWith('attachment-style-launch-v1-q') ? '首轮 V1' : '旧版 / 其他'}</td><td>{q.test_title}</td><td>{q.prompt}</td><td>{q.reached}</td><td>{q.answered}</td><td>{q.reached-q.answered}</td><td>{rate(q.answered,q.reached)}</td></tr>)}</tbody></table></div></section>
  </>;
}
