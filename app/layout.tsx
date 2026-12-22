import "./globals.css";

export const metadata = {
  title: "GagBolão",
  description: "Projeto Fábio Gagliano",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
