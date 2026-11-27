import type { Metadata } from "next";
import { quizMetadata } from "@/lib/quiz-metadata";
import StudentQuizPage from "./student-quiz";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { title } = await quizMetadata("/public/quizzes/" + encodeURIComponent((await params).token));
  const description = "Mở liên kết để vào bài kiểm tra được giao trên Quiz.";
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { type: "website", locale: "vi_VN", siteName: "Quiz", title, description },
    twitter: { card: "summary", title, description },
  };
}

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  return <StudentQuizPage key={(await params).token} />;
}
