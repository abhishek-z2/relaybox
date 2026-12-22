import { useState } from "react";
import { KeyRound, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/components/theme/theme-provider";

type ApiKeyFormProps = {
	onSubmit: (apiKey: string) => void;
	error?: string;
};

function ApiKeyForm({ onSubmit, error }: ApiKeyFormProps) {
	const [apiKey, setApiKey] = useState("");
	const { theme, toggleTheme } = useTheme();

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const trimmedKey = apiKey.trim();
		if (!trimmedKey) return;

		onSubmit(trimmedKey);
	}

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
						<h1 className="text-[18px] font-semibold tracking-[-0.01em] text-foreground">Connect workspace</h1>
						<p className="mt-1 text-[13px] leading-5 text-muted-foreground">
							Enter your API key to inspect events and delivery attempts.
						</p>
					</div>

					<form onSubmit={handleSubmit} className="space-y-4">
						<label className="block">
							<span className="mb-2 block text-[12px] font-medium text-muted-foreground">API key</span>
							<div className="relative">
								<KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
								<Input
									type="password"
									value={apiKey}
									onChange={(event) => setApiKey(event.target.value)}
									placeholder="rbx_live_..."
									className="pl-9 font-mono text-[12px]"
									autoComplete="off"
									spellCheck={false}
								/>
							</div>
						</label>

						{error && (
							<div role="alert" className="rounded-md border border-status-dead/20 bg-status-dead-bg px-3 py-2 text-[12px] text-status-dead-fg">
								{error}
							</div>
						)}

						<Button type="submit" className="w-full" disabled={!apiKey.trim()}>
							Connect
						</Button>
					</form>

					<p className="mt-4 text-[12px] leading-5 text-muted-foreground">
						Stored in this browser session only.
					</p>
				</div>
			</div>
		</div>
	);
}

export default ApiKeyForm;
