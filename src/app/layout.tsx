import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Webhook Inspector",
  description: "See why a booking event failed, and send it again safely.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
