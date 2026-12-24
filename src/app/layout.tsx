import type { Metadata } from 'next';
import './globals.css';
import './responsive.css';

export const metadata: Metadata = {
  title: 'Code-to-Video Studio Pro — Hybrid Motion & Video Editor',
  description:
    'Hybrid browser-based Motion Graphics & Multi-Track Video Editor powered by Next.js, HTML5 Canvas, Web Audio API, and WebCodecs (Mediabunny).',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
