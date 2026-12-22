import JsonView from '@uiw/react-json-view'
import { githubLightTheme } from '@uiw/react-json-view/githubLight'
import { githubDarkTheme } from '@uiw/react-json-view/githubDark'
import { useTheme } from '@/components/theme/theme-provider'

type JsonViewerProps = {
	value: unknown
}

const baseStyle = {
	fontFamily: 'var(--font-mono)',
	fontSize: '12px',
	lineHeight: '1.6',
	backgroundColor: 'transparent',
}

export function JsonViewer({ value }: JsonViewerProps) {
	const { theme } = useTheme()
	const themeStyle = theme === 'dark' ? githubDarkTheme : githubLightTheme

	return (
		<div className="overflow-x-auto bg-surface-lowest p-4">
			<JsonView
				value={(value ?? null) as object}
				style={{ ...themeStyle, ...baseStyle }}
				displayDataTypes={false}
				displayObjectSize={true}
				enableClipboard={true}
				collapsed={2}
				shortenTextAfterLength={80}
			/>
		</div>
	)
}
