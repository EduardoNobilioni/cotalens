import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: "600",
  display: "swap",
  variable: "--font-newsreader",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
});

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains",
});

export const metadata: Metadata = {
  title: "CotaLens — Dados abertos da Cota Parlamentar",
  description:
    "Pergunte qualquer coisa sobre os gastos oficiais da Câmara dos Deputados (2025–2026) e veja gráficos e tabelas na hora.",
  applicationName: "CotaLens",
  authors: [{ name: "Eduardo Nobilioni" }],
  keywords: ["CEAP", "dados abertos", "Câmara dos Deputados", "DuckDB", "generative UI", "transparência"],
  icons: { icon: "/cotalens-logo.svg" },
  openGraph: {
    title: "CotaLens",
    description: "Gastos oficiais da Câmara dos Deputados (2025–2026), em gráficos e tabelas.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#EAF0F6" },
    { media: "(prefers-color-scheme: dark)", color: "#111315" },
  ],
};

const themeScript = `
try {
  var stored = localStorage.getItem('cotalens-theme');
  var theme = stored === 'dark' || stored === 'light'
    ? stored
    : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  var lang = localStorage.getItem('cotalens-lang');
  document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR';
} catch (e) {}
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="pt-BR"
      data-theme="light"
      className={`${newsreader.variable} ${jakarta.variable} ${inter.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
