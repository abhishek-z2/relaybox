import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { createWorkspace } from "../api/workspaces";
import { ApiError } from "../api/client";
import { AuthLayout } from "../components/auth/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "../context/workspace-context";

export default function CreateWorkspacePage() {
  const [name, setName] = useState("");
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { workspaces, selectWorkspace } = useWorkspace();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError("Workspace name must be at least 2 characters.");
      return;
    }

    setFormError("");
    setIsSubmitting(true);

    try {
      const res = await createWorkspace(trimmedName);
      await queryClient.invalidateQueries({ queryKey: ["workspaces"] });
      selectWorkspace(res.workspace.id);
      navigate("/overview", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message);
      } else {
        setFormError("Unable to create workspace. Please try again.");
      }
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Create workspace"
      description="Create a workspace to start sending and tracking webhook deliveries."
      footer={
        workspaces.length > 0 ? (
          <Link to="/overview" className="font-medium text-primary hover:underline">
            Back to dashboard
          </Link>
        ) : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block">
          <span className="mb-2 block text-[12px] font-medium text-muted-foreground">Workspace name</span>
          <Input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="My workspace"
            autoComplete="organization"
            minLength={2}
            maxLength={100}
            required
            disabled={isSubmitting}
          />
        </label>

        {formError && (
          <div role="alert" className="rounded-md border border-status-dead/20 bg-status-dead-bg px-3 py-2 text-[12px] text-status-dead-fg">
            {formError}
          </div>
        )}

        <Button type="submit" className="w-full" disabled={isSubmitting || name.trim().length < 2}>
          {isSubmitting && <Loader2 className="size-4 animate-spin" />}
          {isSubmitting ? "Creating workspace..." : "Create workspace"}
        </Button>
      </form>
    </AuthLayout>
  );
}
