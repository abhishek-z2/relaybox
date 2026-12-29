import type { ReactNode } from "react"
import { Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useTheme } from "@/components/theme/theme-context"

type AuthLayoutProps = {
	title: string
	description: string
	children: ReactNode
	footer?: ReactNode
}

export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
	const { theme, toggleTheme } = useTheme()

	return (
		<div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
			<div className="absolute right-6 top-6">
				<Button
					variant="outline"
					size="icon"
					onClick={toggleTheme}
					aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
					className="bg-surface-low"
				>
					{theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
				</Button>
			</div>

			<div className="w-full max-w-md">
				<div className="mb-8 flex items-center gap-3">
					<div className="flex size-10 items-center justify-center rounded-lg border border-border bg-primary-container text-primary">
						<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
							<path d="M4 7h11l3 5-3 5H4l3-5-3-5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
							<path d="M9 7l3 5-3 5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
						</svg>
					</div>
					<div>
						<p className="text-[20px] font-semibold tracking-[-0.02em] text-foreground">relaybox</p>
						<p className="text-[13px] text-muted-foreground">Webhook delivery console</p>
					</div>
				</div>

				<div className="rounded-xl border border-border bg-surface-low p-6">
					<div className="mb-5">
						<h1 className="text-[18px] font-semibold tracking-[-0.01em] text-foreground">{title}</h1>
						<p className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p>
					</div>

					{children}

					{footer && <p className="mt-4 text-center text-[12px] leading-5 text-muted-foreground">{footer}</p>}
				</div>
			</div>
		</div>
	)
}
