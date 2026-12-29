import { useState } from "react";
import { LogOut, Moon, Sun } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme/theme-context";
import { authClient } from "@/lib/auth-client";
import { useWorkspace } from "../../context/workspace-context";
import { ACTIVE_WORKSPACE_STORAGE_KEY } from "../../context/workspace-context";

const NEW_WORKSPACE_VALUE = "__new_workspace__";

function Header() {
	const { theme, toggleTheme } = useTheme();
	const location = useLocation();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { workspaces, activeWorkspace, selectWorkspace } = useWorkspace();
	const [isSigningOut, setIsSigningOut] = useState(false);

	const section = location.pathname.startsWith("/overview")
		? "Overview"
		: location.pathname.startsWith("/events")
			? "Events"
			: location.pathname.startsWith("/deliveries")
				? "Deliveries"
				: location.pathname.startsWith("/endpoints")
					? "Endpoints"
					: "Dashboard";

	async function handleSignOut() {
		setIsSigningOut(true);

		try {
			const { error } = await authClient.signOut();
			if (error) {
				toast.error(error.message || "Failed to sign out. Please try again.");
				setIsSigningOut(false);
				return;
			}
		} catch {
			toast.error("Failed to sign out. Please try again.");
			setIsSigningOut(false);
			return;
		}

		queryClient.clear();
		localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
		navigate("/sign-in", { replace: true });
	}

	function handleWorkspaceChange(value: string) {
		if (value === NEW_WORKSPACE_VALUE) {
			navigate("/workspaces/new");
			return;
		}
		if (value !== activeWorkspace?.id) {
			queryClient.removeQueries({ queryKey: ["ws"] });
			selectWorkspace(value);
		}
	}

	return (
		<header className="flex h-14 items-center justify-between border-b border-border bg-surface px-6">
			<div className="flex items-center gap-2 text-[13px]">
				<select
					aria-label="Select workspace"
					value={activeWorkspace?.id ?? ""}
					onChange={(event) => handleWorkspaceChange(event.target.value)}
					className="h-8 max-w-[220px] rounded-md border border-border bg-surface-low px-2 text-[13px] text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					{workspaces.map((workspace) => (
						<option key={workspace.id} value={workspace.id}>
							{workspace.name}
						</option>
					))}
					<option value={NEW_WORKSPACE_VALUE}>+ New workspace</option>
				</select>
				<span className="text-muted-foreground/60">/</span>
				<span className="font-medium text-foreground">{section}</span>
			</div>

			<div className="flex items-center gap-3">
				<div className="hidden items-center gap-2 rounded-md border border-border bg-surface-low px-3 py-1.5 sm:flex">
					<span className="size-1.5 rounded-full bg-status-succeeded" />
					<span className="font-mono text-[11px] text-muted-foreground">Signed in</span>
				</div>

				<Button
					variant="outline"
					size="icon"
					onClick={toggleTheme}
					aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
					title={theme === "dark" ? "Light mode" : "Dark mode"}
					className="bg-surface-low"
				>
					{theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
				</Button>

				<Button
					variant="outline"
					size="icon"
					onClick={() => void handleSignOut()}
					disabled={isSigningOut}
					aria-label="Sign out"
					title="Sign out"
					className="bg-surface-low"
				>
					<LogOut className="size-4" />
				</Button>
			</div>
		</header>
	);
}

export default Header;
