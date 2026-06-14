import "@/app/globals.css"

export const metadata = {
  title: "Rollup",
  description: "A personal life optimisation graph",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
