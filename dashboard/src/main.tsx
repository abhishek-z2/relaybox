import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'

import './index.css'
import App from './App.tsx'
import { ThemeProvider } from './components/theme/theme-provider'

const queryClient = new QueryClient()

createRoot(document.getElementById('root')!).render(
	<StrictMode>
		<ThemeProvider>
			<QueryClientProvider client={queryClient}>
				<BrowserRouter>
					<App />
					<Toaster richColors closeButton />
				</BrowserRouter>
			</QueryClientProvider>
		</ThemeProvider>
	</StrictMode>
)
