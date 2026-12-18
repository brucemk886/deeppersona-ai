import type { Metadata } from "next";
import { listTests } from "@/db/quiz-store";
import { available, toCard } from "@/lib/hall";
import { QuizHall } from "./_components/quiz-hall";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  return <QuizHall cards={(await listTests()).filter(available).map(toCard)} />;
}
