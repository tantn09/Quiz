import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { ErrorToastProvider } from "@/components/ui/toast";
import { ThemeBootstrap } from "@/components/theme-bootstrap";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({ subsets: ["latin", "vietnamese"], weight: ["400", "500", "600", "700", "800", "900"], display: "swap", variable: "--font-be-vietnam-pro" });

const siteName = "Quiz";
const title = "Quiz – Bài kiểm tra lớp học";
const description = "Tạo đề trắc nghiệm và tự luận, giao bài bằng liên kết, chấm điểm và xem kết quả học tập.";

export const metadata: Metadata = {
  title: { default: title, template: `%s | ${siteName}` },
  description,
  applicationName: siteName,
  openGraph: { type: "website", locale: "vi_VN", siteName, title, description },
  twitter: { card: "summary", title, description },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="vi" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: 'try{var theme=localStorage.getItem("quiz-theme");document.documentElement.dataset.theme=theme==="dark"||theme==="light"?theme:window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}catch(e){}' }} /></head><body className={beVietnamPro.variable}><ThemeBootstrap /><ErrorToastProvider>{children}</ErrorToastProvider></body></html>;
}
