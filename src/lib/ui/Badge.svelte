<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from './cn';

	type Tone = 'neutral' | 'accent' | 'good' | 'warn' | 'danger' | 'outline';

	let {
		tone = 'neutral',
		class: className = '',
		title,
		children
	}: { tone?: Tone; class?: string; title?: string; children: Snippet } = $props();

	const tones: Record<Tone, string> = {
		neutral: 'bg-surface-2 text-ink-2',
		accent: 'bg-accent-soft text-accent',
		good: 'bg-good-soft text-good',
		warn: 'bg-warn-soft text-warn',
		danger: 'bg-danger-soft text-danger',
		outline: 'border border-line-strong text-ink-2'
	};
</script>

<span
	{title}
	class={cn(
		'inline-flex h-5 items-center gap-1 rounded-sm px-1.5 text-[0.75rem] leading-none font-medium whitespace-nowrap',
		tones[tone],
		className
	)}
>
	{@render children()}
</span>
