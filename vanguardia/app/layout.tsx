import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { Shell } from "@/components/Shell";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Patel’s Financial AI Advisor",
  description: "Track spending, budget by category, catch recurring charges and grow net worth.",
  appleWebApp: { capable: true, title: "Patel’s Advisor", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#090d16",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
