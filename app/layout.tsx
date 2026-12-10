import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CotaLens — Dados abertos da Cota Parlamentar",
  description:
    "Explore a CEAP (Cota para o Exercício da Atividade Parlamentar) com perguntas em linguagem natural. SQL gerado por IA e executado no seu navegador, sobre os dados abertos oficiais da Câmara dos Deputados.",
  applicationName: "CotaLens",
  authors: [{ name: "Eduardo Nobilioni" }],
  keywords: ["CEAP", "dados abertos", "Câmara dos Deputados", "DuckDB", "generative UI", "transparência"],
  icons: { icon: "/cotalens-logo.svg" },
  openGraph: {
    title: "CotaLens",
    description: "Perguntas em linguagem natural sobre a cota parlamentar, respondidas com SQL local.",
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
    <html lang="pt-BR" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
