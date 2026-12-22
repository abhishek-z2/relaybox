import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
	"inline-flex items-center gap-1.5 rounded px-2 py-0.5 font-mono text-[11px] font-medium tracking-[0.02em] uppercase",
	{
		variants: {
			variant: {
				default: "bg-surface-high text-muted-foreground border border-border",
				succeeded: "bg-status-succeeded-bg text-status-succeeded-fg",
				pending: "bg-status-pending-bg text-status-pending-fg",
				processing: "bg-status-processing-bg text-status-processing-fg",
				dead: "bg-status-dead-bg text-status-dead-fg",
				disabled: "bg-status-disabled-bg text-status-disabled-fg",
				outline: "border border-border text-muted-foreground",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	}
)

export interface BadgeProps
	extends React.HTMLAttributes<HTMLDivElement>,
	VariantProps<typeof badgeVariants> { }

function Badge({ className, variant, ...props }: BadgeProps) {
	return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
