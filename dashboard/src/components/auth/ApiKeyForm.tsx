import { useState } from "react";

type ApiKeyFormProps = {
	onSubmit: (apiKey: string) => void;
	error?: string;
};

function ApiKeyForm({ onSubmit, error }: ApiKeyFormProps) {
	const [apiKey, setApiKey] = useState("");

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();

		const trimmedKey = apiKey.trim();
		if (!trimmedKey) return;

		onSubmit(trimmedKey);
	}

	return (
		<form onSubmit={handleSubmit}>
			<input
				type="password"
				value={apiKey}
				onChange={(event) => setApiKey(event.target.value)}
				placeholder="Enter your API key"
			/>

			<button type="submit">Connect</button>

			{error && (
				<p role="alert" className="text-red-600">
					{error}
				</p>
			)}
		</form>
	);
}

export default ApiKeyForm;

