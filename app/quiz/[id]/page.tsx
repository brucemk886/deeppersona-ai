import { notFound } from "next/navigation";
import { listQuestions, listTests } from "@/db/quiz-store";
import { publicQuestion, publicTest } from "@/lib/public-quiz";
import { astroId, available, quizPath } from "@/lib/hall";
import { AstroQuiz } from "@/app/_components/astro-quiz";
import { TradeoffQuiz } from "@/app/_components/tradeoff-quiz";
import { SceneQuiz } from "@/app/_components/scene-quiz";
import { QuizApp } from "@/app/quiz-app";
import { isTradeoffQuizId, publicTradeoffQuiz } from "@/lib/tradeoff-quizzes";
import { isSceneQuizId, publicSceneQuiz } from "@/lib/scene-quizzes";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

async function lookup({ params }: Props) {
  const { id } = await params;
  return (await listTests()).find((item) => item.id === id && available(item));
}
export async function generateMetadata(props: Props) {
  const test = await lookup(props);
  return test
    ? {
        title: test.title + " | DeepPersona",
        description: test.description,
        alternates: { canonical: quizPath(test.id) },
      }
    : {};
}
export default async function Quiz(props: Props) {
  const test = await lookup(props);
  if (!test) notFound();
  if (test.id === astroId) return <AstroQuiz />;
  if (isTradeoffQuizId(test.id)) return <TradeoffQuiz quiz={publicTradeoffQuiz(test.id)!} />;
  if (isSceneQuizId(test.id)) return <SceneQuiz quiz={publicSceneQuiz(test.id)!} />;
  const questions = await listQuestions(test.id);
  if (!questions.length) notFound();
  return (
    <QuizApp
      initialTestId={test.id}
      initialTests={[publicTest(test)]}
      initialQuestions={questions.map(publicQuestion)}
    />
  );
}
